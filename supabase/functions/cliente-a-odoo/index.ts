// Cliente nuevo de Contactos → contacto en Odoo FEISEN (pedido de Angie, 23/12/2026: solo clientes).
// **ESCRIBE EN ODOO**, pero solo crea: si el NIT o la cédula ya está allá, lo enlaza y no le cambia nada.
// La llama la base (trigger contacto_odoo_encolar, con x-cron-token) y el botón «Reintentar» de la ficha (usuario).
// { contacto_id } · con el token también { simular: true, contacto_id }: dice qué haría, sin escribir.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token' }
const URL_ODOO = 'https://construequiposfranco.odoo.com'
const DB = 'snva-proyectos-master-construequipos-main-28681200'
// Código de documento de la localización colombiana de Odoo
const TIPO: Record<string, string> = { NIT: 'rut', CC: 'national_citizen_id', CE: 'foreign_resident_card', TI: 'id_card', PAS: 'passport', PPT: 'PPT' }
const responder = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

async function odoo(modelo: string, metodo: string, cuerpo: unknown, intento = 1): Promise<any> {
  const res = await fetch(`${URL_ODOO}/json/2/${modelo}/${metodo}`, {
    method: 'POST', body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${Deno.env.get('ODOO_FEISEN_APIKEY')}`, 'X-Odoo-Database': DB },
  })
  if (res.status === 429 && intento < 4) {   // Odoo pide bajar el ritmo: no alcanzó a hacer nada, se repite
    await new Promise(r => setTimeout(r, 2000 * intento))
    return odoo(modelo, metodo, cuerpo, intento + 1)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`Odoo respondió ${res.status}: ${data?.message || res.statusText}`)
  return data
}

export const plano = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
export function digito(nit: string) {
  const p = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]
  const s = [...nit].reverse().reduce((a, d, i) => a + Number(d) * p[i], 0) % 11
  return String(s > 1 ? 11 - s : s)
}
// ¿El vat de Odoo es este documento? Allá hay con guion, sin guion, con puntos y con el DV pegado.
export function mismoDocumento(vat: string, doc: string, esNit: boolean) {
  const [base] = String(vat || '').split('-')
  const limpio = base.replace(/\D/g, '')
  return limpio === doc || (esNit && doc.length === 9 && !String(vat).includes('-') && limpio === doc + digito(doc))
}
type Ciudad = { id: number; name: string; state_id: [number, string] | false; country_id: [number, string] | false }
// «Medellín, Antioquia», «BOGOTA D.C.»… Solo se escoge si queda una sola; si hay dudas va el texto sin enlazar.
export function buscarCiudad(texto: string, lista: Ciudad[]) {
  const partes = (texto || '').split(/[,(\/-]/).map(plano).filter(Boolean)
  if (!partes.length) return null
  const nombre = (t: string) => { const p = plano(t); return /^(SANTAFE DE |SANTA FE DE )?BOGOTA\b/.test(p) ? 'BOGOTA' : p }
  const iguales = lista.filter(c => nombre(c.name) === nombre(partes[0]))
  if (iguales.length === 1) return iguales[0]
  const conDepto = partes[1] ? iguales.filter(c => c.state_id && plano(c.state_id[1]).startsWith(partes[1])) : []
  return conDepto.length === 1 ? conDepto[0] : null
}

async function procesar(c: any, simular: boolean) {
  const doc = String(c.numero_documento || '').split('-')[0].replace(/\D/g, '')
  if (!doc) throw new Error('El contacto no tiene NIT ni cédula.')
  const esNit = c.tipo_documento === 'NIT'
  const codigo = TIPO[c.tipo_documento]
  if (!codigo) throw new Error('Escoge el tipo de documento (NIT, cédula…) en «Editar datos».')

  // 1. ¿Ya está? Se mira también en los archivados, y con puntos de miles
  const puntos = doc.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const hallados = (await odoo('res.partner', 'search_read', {
    domain: ['|', ['vat', '=ilike', `${doc}%`], ['vat', '=ilike', `${puntos}%`]],
    fields: ['vat', 'parent_id', 'active', 'customer_rank'], order: 'id', context: { active_test: false },
  })).filter((p: any) => mismoDocumento(p.vat, doc, esNit))
  if (hallados.length) {
    const peso = (p: any) => (p.active ? 4 : 0) + (p.parent_id ? 0 : 2) + (p.customer_rank > 0 ? 1 : 0)
    const p = hallados.reduce((a: any, b: any) => (peso(b) > peso(a) ? b : a))
    return { odoo_id: p.id as number, ya_estaba: true }
  }

  // 2. No está: se arma con el formato que usa contabilidad allá (NIT con guion y DV)
  const [tipos, ciudades] = await Promise.all([
    odoo('l10n_latam.identification.type', 'search_read', { domain: [['l10n_co_document_code', '=', codigo]], fields: ['id'], limit: 1 }),
    c.ciudad ? odoo('res.city', 'search_read', { domain: [['country_id.code', '=', 'CO']], fields: ['name', 'state_id', 'country_id'] }) : [],
  ])
  if (!tipos.length) throw new Error('Odoo no tiene ese tipo de documento.')
  const paises = await odoo('res.country', 'search_read', { domain: [['code', '=', 'CO']], fields: ['id'], limit: 1 })
  const ciudad = buscarCiudad(c.ciudad, ciudades)
  const vals: Record<string, unknown> = {
    name: c.nombre, vat: esNit ? `${doc}-${c.dv || digito(doc)}` : doc,
    l10n_latam_identification_type_id: tipos[0].id,
    is_company: esNit && /^[89]\d{8}$/.test(doc),   // una persona con RUT también tiene NIT
    customer_rank: 1, lang: 'es_CO', country_id: paises[0].id,
  }
  if (c.direccion) vals.street = c.direccion
  if (c.telefono) vals.phone = c.telefono
  if (c.email) vals.email = c.email
  if (ciudad) { vals.city_id = ciudad.id; vals.city = ciudad.name; if (ciudad.state_id) vals.state_id = ciudad.state_id[0] }
  else if (c.ciudad) vals.city = c.ciudad
  if (simular) return { crearia: Object.keys(vals), empresa: vals.is_company, ciudad: c.ciudad ? (ciudad ? 'enlazada' : `sin enlazar: ${c.ciudad}`) : 'vacía', dv_mal: esNit && !!c.dv && c.dv !== digito(doc) }
  const r = await odoo('res.partner', 'create', { vals_list: [vals] })
  const id = Array.isArray(r) ? r[0] : r
  if (typeof id !== 'number') throw new Error('Odoo no devolvió el contacto creado.')
  return { odoo_id: id, ya_estaba: false }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  try {
    const { contacto_id, simular } = await req.json().catch(() => ({}))
    if (!/^[0-9a-f-]{36}$/.test(contacto_id || '')) return responder({ error: 'Falta el contacto.' }, 400)

    const token = req.headers.get('x-cron-token')
    let interno = false
    if (token) interno = (await admin.rpc('ventas_cron_token_ok', { p_token: token })).data === true
    if (!interno) {
      const auth = req.headers.get('Authorization')
      if (!auth) return responder({ error: 'No autorizado' }, 401)
      const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
      const [{ data: edita }, { data: visto }] = await Promise.all([   // el permiso y la vista de la persona, no los de la función
        cliente.rpc('contacto_puede_editar'), cliente.from('conta_terceros').select('id').eq('id', contacto_id).maybeSingle()])
      if (edita !== true || !visto) return responder({ error: 'No tienes permiso para enviar este contacto a Odoo.' }, 403)
    }
    const { data: c, error } = await admin.from('conta_terceros').select('*').eq('id', contacto_id).maybeSingle()
    if (error) throw error
    if (!c) return responder({ error: 'El contacto no existe.' }, 404)
    if (!c.es_cliente) return responder({ error: 'Solo los clientes pasan a Odoo Feisen.' }, 400)
    if (interno && simular) return responder(await procesar(c, true))

    // Se aparta el turno: dos llamadas a la vez no crean dos. Un turno de más de 3 minutos se da por caído.
    const ahora = new Date().toISOString(), caido = new Date(Date.now() - 180000).toISOString()
    const { data: turno, error: e2 } = await admin.from('contacto_odoo_feisen').update({ estado: 'enviando', error: null, updated_at: ahora })
      .eq('contacto_id', contacto_id).or(`estado.in.(pendiente,error),and(estado.eq.enviando,updated_at.lt.${caido})`).select('contacto_id')
    if (e2) throw e2
    if (!turno?.length) return responder({ estado: 'sin_cambios' })

    let fila: Record<string, unknown>
    try { fila = { estado: 'listo', error: null, ...(await procesar(c, false)) } }
    catch (e) { fila = { estado: 'error', error: ((e as Error).message || 'Odoo no respondió.').slice(0, 400) } }
    const { error: e3 } = await admin.from('contacto_odoo_feisen').update({ ...fila, updated_at: new Date().toISOString() }).eq('contacto_id', contacto_id)
    if (e3) throw e3
    return responder(fila)
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo enviar a Odoo.' }, 500)
  }
})

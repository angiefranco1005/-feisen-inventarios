// Clientes de Odoo FEISEN → Contactos del ERP (Angie, 23/12/2026: el cliente se crea en Odoo, que es más
// riguroso, y acá se actualiza). **SOLO LECTURA en Odoo.** Lo que se hace con ellos está en la base:
// clientes_odoo_feisen_aplicar() (supabase/migraciones/2026-12-23_clientes_desde_odoo_feisen.sql).
// La llama el cron (x-cron-token) y el botón «Actualizar desde Odoo» (usuario de Ventas, Contabilidad o ADMIN).
// Con el token, { ver: true } devuelve lo leído sin aplicar nada.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token' }
const TIPO: Record<string, string> = { rut: 'NIT', national_citizen_id: 'CC', foreign_resident_card: 'CE', id_card: 'TI', passport: 'PAS', PPT: 'PPT' }
const responder = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

async function odoo(modelo: string, metodo: string, cuerpo: unknown, intento = 1): Promise<any> {
  const res = await fetch(`https://construequiposfranco.odoo.com/json/2/${modelo}/${metodo}`, {
    method: 'POST', body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(40000),
    headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${Deno.env.get('ODOO_FEISEN_APIKEY')}`, 'X-Odoo-Database': 'snva-proyectos-master-construequipos-main-28681200' },
  })
  if (res.status === 429 && intento < 4) {
    await new Promise(r => setTimeout(r, 2000 * intento))
    return odoo(modelo, metodo, cuerpo, intento + 1)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`Odoo respondió ${res.status}: ${data?.message || res.statusText}`)
  return data
}

export function digito(nit: string) {
  const p = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]
  const s = [...nit].reverse().reduce((a, d, i) => a + Number(d) * p[i], 0) % 11
  return String(s > 1 ? 11 - s : s)
}
// Allá el NIT viene con guion, sin guion, con puntos o con el DV pegado
export function documento(vat: string, codigo: string) {
  const [a, b] = String(vat || '').split('-')
  let doc = a.replace(/\D/g, ''), dv = (b || '').replace(/\D/g, '').slice(0, 1)
  if (!dv && /^[89]\d{9}$/.test(doc) && codigo !== 'national_citizen_id' && digito(doc.slice(0, 9)) === doc[9]) { dv = doc[9]; doc = doc.slice(0, 9) }
  if (!dv && doc.length === 11 && digito(doc.slice(0, 10)) === doc[10]) { dv = doc[10]; doc = doc.slice(0, 10) }   // cédula de 10 + DV: no hay cédulas de 11
  const tipo = TIPO[codigo] || (dv || /^[89]\d{8}$/.test(doc) ? 'NIT' : 'CC')
  return { tipo, doc, dv: tipo === 'NIT' ? dv || (/^[89]\d{8}$/.test(doc) ? digito(doc) : '') : '' }
}

async function leer() {
  const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '') || null
  const [tipos, socios] = await Promise.all([
    odoo('l10n_latam.identification.type', 'search_read', { domain: [], fields: ['l10n_co_document_code'] }),
    // Clientes: los marcados como tales o con alguna cotización o pedido. Sin documento no se traen.
    odoo('res.partner', 'search_read', {
      domain: ['&', '&', ['parent_id', '=', false], ['vat', '!=', false], '|', ['customer_rank', '>', 0], ['sale_order_ids', '!=', false]],
      fields: ['name', 'vat', 'l10n_latam_identification_type_id', 'street', 'city', 'phone', 'email', 'customer_rank'], order: 'id',
    }),
  ])
  const codigo = Object.fromEntries(tipos.map((t: any) => [t.id, t.l10n_co_document_code]))
  const porDoc = new Map<string, any>()
  for (const p of socios) {
    const d = documento(p.vat, codigo[p.l10n_latam_identification_type_id?.[0]])
    if (d.doc.length < 5 || /^(\d)\1+$/.test(d.doc) || !texto(p.name)) continue   // 222222222222 es «consumidor final»
    const fila = { odoo_id: p.id, ...d, dv: d.dv || null, nombre: texto(p.name)!.toUpperCase(), direccion: texto(p.street), ciudad: texto(p.city), telefono: texto(p.phone), email: texto(p.email), rank: p.customer_rank }
    const otro = porDoc.get(d.doc)   // repetido en Odoo: gana el que más se usa
    if (!otro || fila.rank > otro.rank) porDoc.set(d.doc, fila)
  }
  return { leidos: socios.length, filas: [...porDoc.values()].map(({ rank: _r, ...f }) => f) }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  try {
    const { ver } = await req.json().catch(() => ({}))
    const token = req.headers.get('x-cron-token')
    let interno = false
    if (token) interno = (await admin.rpc('ventas_cron_token_ok', { p_token: token })).data === true
    if (!interno) {
      const auth = req.headers.get('Authorization')
      if (!auth) return responder({ error: 'No autorizado' }, 401)
      const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
      const { data: a } = await cliente.rpc('contacto_areas')
      if (!a?.[0]?.todo && !a?.[0]?.ventas) return responder({ error: 'No tienes permiso para actualizar los clientes.' }, 403)
    }
    const { leidos, filas } = await leer()
    if (interno && ver) return responder({ leidos, filas })
    if (!filas.length) throw new Error('Odoo no devolvió clientes.')
    const { data, error } = await admin.rpc('clientes_odoo_feisen_aplicar', { p_filas: filas })
    if (error) throw new Error(error.message)
    return responder(data)
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo consultar Odoo.' }, 502)
  }
})

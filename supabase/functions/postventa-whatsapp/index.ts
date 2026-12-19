// Encuesta postventa por WhatsApp (Kapso): "¿cómo te fue con tu pedido?" 7 días después de la venta.
// Fuentes: facturas de Odoo Feisen (Feisen no registra despachos en Odoo) y remisiones del ERP (FC).
// Textos aprobados por Angie el 19/12/2026 (no cambiarlos sin preguntarle). Calificación: Bien / Regular / Mal.
//
// Dos clases de llamadas:
//  1. Desde la base (header x-cron-token, token en Vault 'postventa_cron'), con { accion }:
//     - 'prueba'            { destinatario, contacto?, empresa? }  manda la encuesta a un celular del sandbox (es_prueba)
//     - 'vista_previa'      { dias? = 7 }                lista las facturas y remisiones de ese día y a cuáles NO les tocaría (omitir), sin mandar nada
//     - 'registrar_webhook' { url }                      registra en Kapso el aviso de respuestas, firmado con la clave de Vault
//  2. Desde Kapso (header x-webhook-signature, HMAC-SHA256 con la clave de Vault 'postventa_kapso_webhook'):
//     respuestas del cliente → guarda calificación u observación y le contesta.
// Se despliega con verify_jwt = false (Kapso no manda JWT); cada llamada se valida arriba.
// Secretos: KAPSO_API_KEY, KAPSO_PHONE_NUMBER_ID (opcional; por defecto el sandbox), ODOO_FEISEN_APIKEY,
// POSTVENTA_AVISO_A (opcional: a quién avisar cuando califican Mal).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const KAPSO = 'https://api.kapso.ai'
const SANDBOX = '597907523413541'
const DIAS = 7 // la encuesta sale 7 días después de la factura o la remisión (Angie, 19-dic)
const CADA = 15 // a un mismo cliente, máximo una encuesta cada 15 días (Angie, 19-dic)
const ODOO = { url: 'https://construequiposfranco.odoo.com', db: 'snva-proyectos-master-construequipos-main-28681200', secreto: 'ODOO_FEISEN_APIKEY' }

// ---------- Textos (aprobados) ----------
// Se presenta con la empresa que vendió: Feisen (facturas de Odoo) o FC (remisiones del ERP) — Angie, 19-dic
const MARCA: Record<string, string> = { feisen: 'Feisen', fc: 'FC' }
const saludo = (nombre?: string | null, empresa = 'feisen') =>
  `¡Holaaa${nombre ? ` ${nombre}` : ''}! ¿cómo vas? Soy Angie Franco, de ${MARCA[empresa] || 'Feisen'}. Te escribo porque hace unos días te llegó tu pedido y me quedé con la curiosidad… ¿cómo te fue con eso?\n\nCalifícanos acá abajito, que de verdad nos ayuda muchísimo a mejorar 👇`
const BOTONES = [
  { id: 'pv_bien', title: '😊 Bien' },
  { id: 'pv_regular', title: '😐 Regular' },
  { id: 'pv_mal', title: '😞 Mal' },
]
// Calificación de cada botón (pv_excelente: botones de antes del 19-dic, cuenta como bien)
const CALIF: Record<string, string> = { pv_bien: 'bien', pv_regular: 'regular', pv_mal: 'mal', pv_excelente: 'bien' }
const GRACIAS = '¡Graciaaas! 💙 Y si tienes alguna observación, algo que podamos mejorar o simplemente quieres contarme algo, escríbeme por acá, que yo lo leo.'
const MEJORAR = 'Gracias por contarme 🙏🏻 ¿Qué podríamos haber hecho mejor? Escríbeme por acá, para ver cómo podemos mejorar.'
const LO_SIENTO = 'Ay, lo siento 😔 Cuéntame qué pasó, a ver si te puedo ayudar.'
const RESPUESTA: Record<string, string> = { bien: GRACIAS, regular: MEJORAR, mal: LO_SIENTO }
const ANOTADO = '¡Anotadísimo! Gracias por tomarte el tiempo de contarme, lo tendremos en cuenta.'

const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { 'Content-Type': 'application/json' } })
const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const numeroId = () => Deno.env.get('KAPSO_PHONE_NUMBER_ID') || SANDBOX
// A quién le llega el aviso cuando un cliente califica Mal (Angie, 19-dic). Secreto POSTVENTA_AVISO_A
// (celular 57XXXXXXXXXX); por defecto el id de WhatsApp de Angie en el sandbox.
const avisoA = () => (Deno.env.get('POSTVENTA_AVISO_A') || 'CO.1582250423710087').replace(/^\+/, '')
const quien = (enc: any) => `${enc.cliente || 'Un cliente'}${enc.contacto ? ` (${enc.contacto})` : ''}`
const venta = (enc: any) => enc.documento ? `${enc.empresa === 'fc' ? 'FC' : 'Feisen'} · ${enc.documento}` : 'su compra'

// ---------- Kapso ----------
async function kapso(ruta: string, cuerpo: unknown) {
  const clave = Deno.env.get('KAPSO_API_KEY')
  if (!clave) throw new Error('Falta el secreto KAPSO_API_KEY en Supabase.')
  const res = await fetch(`${KAPSO}${ruta}`, {
    method: 'POST', body: JSON.stringify(cuerpo),
    headers: { 'Content-Type': 'application/json', 'X-API-Key': clave },
  })
  const txt = await res.text()
  let data: any = null
  try { data = JSON.parse(txt) } catch { /* no JSON */ }
  if (!res.ok) throw new Error(`Kapso respondió ${res.status}: ${(data && (data.error?.message || data.error || data.message)) || txt.slice(0, 300)}`)
  return data
}

// Celular (solo dígitos) → 'to'; id de WhatsApp (p. ej. CO.123…) → 'recipient'
const para = (d: string) => /^\d+$/.test(d) ? { to: d } : { recipient: d }

const enviar = (destinatario: string, mensaje: Record<string, unknown>) =>
  kapso(`/meta/whatsapp/v24.0/${numeroId()}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', ...para(destinatario), ...mensaje })

const enviarEncuesta = (destinatario: string, nombre?: string | null, empresa?: string) => enviar(destinatario, {
  type: 'interactive',
  interactive: { type: 'button', body: { text: saludo(nombre, empresa) }, action: { buttons: BOTONES.map(b => ({ type: 'reply', reply: b })) } },
})
const enviarTexto = (destinatario: string, texto: string) => enviar(destinatario, { type: 'text', text: { body: texto } })

// ---------- Odoo ----------
async function odoo(modelo: string, metodo: string, cuerpo: unknown) {
  const clave = Deno.env.get(ODOO.secreto)
  if (!clave) throw new Error('Falta la clave API de Odoo Feisen.')
  const res = await fetch(`${ODOO.url}/json/2/${modelo}/${metodo}`, {
    method: 'POST', body: JSON.stringify(cuerpo),
    headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${clave}`, 'X-Odoo-Database': ODOO.db },
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`Odoo respondió ${res.status}: ${data?.message || res.statusText}`)
  return data
}

// Celular colombiano → 57XXXXXXXXXX; fijos y basura → null
export function celular(t?: string | null): string | null {
  if (!t) return null
  for (const parte of String(t).split(/[\/,;@]| - /)) {
    let d = parte.replace(/\D/g, '')
    if (d.startsWith('0057')) d = d.slice(4)
    if (d.length === 12 && d.startsWith('57')) d = d.slice(2)
    if (d.length === 10 && d.startsWith('3')) return `57${d}`
  }
  return null
}
const primerNombre = (n?: string | null) => {
  const p = (n || '').trim().split(/\s+/)[0] || ''
  return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : null
}

// (Odoo 19 ya no tiene el campo 'mobile' en res.partner: el celular viene en 'phone'.)
// Contacto y celular de un cliente de Odoo: si es una persona, ella (con el celular de su empresa si no tiene);
// si es empresa, su primera persona de contacto (de preferencia con celular).
async function contactosOdoo(ids: number[]) {
  const socios = ids.length ? await odoo('res.partner', 'read', { ids, fields: ['name', 'is_company', 'parent_id', 'phone', 'child_ids'] }) : []
  const extra = [...new Set(socios.flatMap((s: any) => s.is_company ? s.child_ids : (s.parent_id ? [s.parent_id[0]] : [])))]
    .filter((i: any) => !ids.includes(i))
  const mas = extra.length ? await odoo('res.partner', 'read', { ids: extra, fields: ['name', 'type', 'phone', 'is_company'] }) : []
  const porId = new Map<number, any>([...socios, ...mas].map((s: any) => [s.id, s]))
  const cel = (x: any) => x ? (celular(x.mobile) || celular(x.phone)) : null
  return (id: number) => {
    const s = porId.get(id)
    if (!s) return { contacto: null, telefono: null }
    if (!s.is_company) return { contacto: primerNombre(s.name), telefono: cel(s) || cel(s.parent_id && porId.get(s.parent_id[0])) }
    const personas = (s.child_ids || []).map((i: number) => porId.get(i)).filter((h: any) => h && !h.is_company && h.type === 'contact' && h.name)
    const conCel = personas.find((h: any) => cel(h))
    const elegido = conCel || personas[0]
    return { contacto: elegido ? primerNombre(elegido.name) : null, telefono: cel(s) || cel(conCel) }
  }
}

// Documentos de hace `dias` días (hora Colombia) a los que les toca la encuesta:
// facturas de cliente publicadas en Odoo Feisen + remisiones contabilizadas del ERP (FC).
async function pendientesDelDia(dias: number, db: ReturnType<typeof admin>) {
  const dia = new Date(Date.now() - 5 * 3600e3 - dias * 86400e3).toISOString().slice(0, 10)
  const lista: any[] = []

  const facturas = await odoo('account.move', 'search_read', {
    domain: [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['invoice_date', '=', dia]],
    fields: ['name', 'partner_id', 'invoice_date'], order: 'id',
  })
  const deOdoo = await contactosOdoo([...new Set(facturas.map((f: any) => f.partner_id?.[0]).filter(Boolean))] as number[])
  for (const f of facturas) {
    lista.push({ empresa: 'feisen', origen: 'odoo_factura', documento_id: String(f.id), documento: f.name, fecha_documento: dia,
      tercero_ref: f.partner_id ? String(f.partner_id[0]) : null, cliente: f.partner_id?.[1] ?? null, ...deOdoo(f.partner_id?.[0]) })
  }

  const { data: rems, error } = await db.from('ventas_remisiones')
    .select('id, numero, odoo_nombre, fecha, tercero:conta_terceros(id, nombre, contacto, telefono)')
    .eq('fecha', dia).eq('estado', 'contabilizada')
  if (error) throw error
  for (const r of rems || []) {
    const t: any = r.tercero
    lista.push({ empresa: 'fc', origen: 'erp_remision', documento_id: r.id, documento: r.odoo_nombre || `RM-${String(r.numero).padStart(4, '0')}`,
      fecha_documento: dia, tercero_ref: t?.id ?? null, cliente: t?.nombre ?? null,
      contacto: primerNombre(t?.contacto), telefono: celular(t?.telefono) })
  }
  // A quién NO se le manda y por qué: sin celular; ya le llegó una en los últimos 15 días;
  // o tiene otra factura/remisión el mismo día (una sola encuesta por cliente).
  const cels = [...new Set(lista.map(d => d.telefono).filter(Boolean))]
  const { data: recientes, error: e2 } = cels.length ? await db.from('postventa_encuestas').select('destinatario')
    .in('destinatario', cels).eq('es_prueba', false).not('enviado_at', 'is', null)
    .gte('enviado_at', new Date(Date.now() - CADA * 86400e3).toISOString()) : { data: [], error: null }
  if (e2) throw e2
  const yaRecibio = new Set((recientes || []).map((r: any) => r.destinatario))
  const hoyVa = new Set<string>()
  for (const d of lista) {
    if (!d.telefono) d.omitir = 'sin celular'
    else if (yaRecibio.has(d.telefono)) d.omitir = `ya recibió una en los últimos ${CADA} días`
    else if (hoyVa.has(d.telefono)) d.omitir = 'otra venta del mismo cliente ese día'
    else hoyVa.add(d.telefono)
  }
  return { dia, documentos: lista, van: lista.filter(d => !d.omitir).length }
}

// ---------- Webhook de Kapso ----------
async function firmaOk(cuerpo: string, firma: string | null, db: ReturnType<typeof admin>) {
  if (!firma) return false
  const { data: clave } = await db.rpc('postventa_webhook_clave')
  if (!clave) return false
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(cuerpo)))
  const hex = [...mac].map(b => b.toString(16).padStart(2, '0')).join('')
  const f = firma.replace(/^sha256=/, '').toLowerCase()
  if (f.length !== hex.length) return false
  let dif = 0
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ f.charCodeAt(i)
  return dif === 0
}

// El aviso nunca debe tumbar la respuesta al cliente: si falla, queda en el log.
async function avisar(texto: string) {
  try { await enviarTexto(avisoA(), texto) } catch (e) { console.error('Aviso a Angie falló:', (e as Error).message) }
}

async function procesarEvento(ev: any, db: ReturnType<typeof admin>) {
  const m = ev?.message
  if (!m || m.kapso?.direction === 'outbound') return { omitido: 'sin mensaje entrante' }
  const conv = ev.conversation || {}
  // Quién escribe: celular o id de WhatsApp (los dos sirven para encontrar la encuesta)
  const quienes = [m.from, conv.phone_number, m.from_user_id, conv.business_scoped_user_id, m.business_scoped_user_id]
    .filter(Boolean).map((x: string) => String(x).replace(/^\+/, ''))
  if (!quienes.length) return { omitido: 'sin remitente' }

  const { data: enc } = await db.from('postventa_encuestas').select('*')
    .in('destinatario', quienes).in('estado', ['enviado', 'calificado'])
    .gte('enviado_at', new Date(Date.now() - 10 * 86400e3).toISOString())
    .order('enviado_at', { ascending: false }).limit(1).maybeSingle()
  if (!enc) return { omitido: 'no hay encuesta abierta para este número' }

  const boton = m.interactive?.button_reply?.id || m.button?.payload || null
  const calif = boton ? CALIF[boton] : null
  if (calif) {
    await db.from('postventa_encuestas').update({ estado: 'calificado', calificacion: calif, calificado_at: new Date().toISOString() }).eq('id', enc.id)
    await enviarTexto(enc.destinatario, RESPUESTA[calif])
    if (calif === 'mal') await avisar(`⚠️ ${quien(enc)} calificó *Mal* ${venta(enc)}.\nSi escribe qué pasó, te lo paso por acá.`)
    return { encuesta: enc.id, calificacion: calif }
  }
  const texto = m.text?.body?.trim()
  if (texto) {
    const obs = enc.observacion ? `${enc.observacion}\n${texto}` : texto
    await db.from('postventa_encuestas').update({ observacion: obs, observado_at: new Date().toISOString() }).eq('id', enc.id)
    // Se contesta solo la primera vez, para no responderle a cada mensaje
    if (!enc.observacion) await enviarTexto(enc.destinatario, ANOTADO)
    if (enc.calificacion === 'mal') await avisar(`💬 ${quien(enc)} (calificó Mal ${venta(enc)}) escribió:\n"${texto}"`)
    return { encuesta: enc.id, observacion: true }
  }
  return { omitido: `tipo ${m.type} sin texto ni botón` }
}

// ---------- Entrada ----------
serve(async (req) => {
  const db = admin()
  try {
    const cuerpo = await req.text()

    const firma = req.headers.get('x-webhook-signature')
    if (firma !== null) {
      if (!(await firmaOk(cuerpo, firma, db))) return json({ error: 'Firma inválida' }, 401)
      const datos = JSON.parse(cuerpo)
      const eventos = Array.isArray(datos?.data) ? datos.data : [datos]
      const res = []
      for (const ev of eventos) {
        try { res.push(await procesarEvento(ev, db)) } catch (e) { console.error(e); res.push({ error: (e as Error).message }) }
      }
      console.log(JSON.stringify(res))
      return json({ ok: true }) // siempre 200 rápido, para que Kapso no reintente
    }

    const token = req.headers.get('x-cron-token')
    if (!token) return json({ error: 'No autorizado' }, 401)
    const { data: ok } = await db.rpc('postventa_cron_token_ok', { p_token: token })
    if (ok !== true) return json({ error: 'No autorizado' }, 401)

    const p = JSON.parse(cuerpo || '{}')
    if (p.accion === 'prueba') {
      const destinatario = String(p.destinatario || '').replace(/^\+/, '')
      if (!destinatario) return json({ error: 'Falta destinatario' }, 400)
      const contacto = p.contacto ?? null
      const empresa = p.empresa === 'fc' ? 'fc' : 'feisen'
      const { data: fila, error } = await db.from('postventa_encuestas')
        .insert({ destinatario, contacto, empresa, cliente: p.cliente ?? 'Prueba sandbox', es_prueba: true, origen: 'prueba', fecha_documento: new Date(Date.now() - DIAS * 86400e3).toISOString().slice(0, 10) })
        .select().single()
      if (error) throw error
      try {
        const r = await enviarEncuesta(destinatario, contacto, empresa)
        const mid = r?.messages?.[0]?.id ?? null
        await db.from('postventa_encuestas').update({ estado: 'enviado', enviado_at: new Date().toISOString(), kapso_message_id: mid }).eq('id', fila.id)
        return json({ ok: true, encuesta: fila.id, mensaje: mid })
      } catch (e) {
        await db.from('postventa_encuestas').update({ estado: 'error', error: (e as Error).message }).eq('id', fila.id)
        throw e
      }
    }
    if (p.accion === 'vista_previa') return json(await pendientesDelDia(Number(p.dias ?? DIAS), db))
    if (p.accion === 'registrar_webhook') {
      const { data: clave } = await db.rpc('postventa_webhook_clave')
      if (!clave || !p.url) return json({ error: 'Falta la clave o la url' }, 400)
      const r = await kapso(`/platform/v1/whatsapp/phone_numbers/${numeroId()}/webhooks`, {
        whatsapp_webhook: { kind: 'kapso', url: p.url, events: ['whatsapp.message.received'], secret_key: clave, active: true },
      })
      return json({ ok: true, webhook: r?.data?.id ?? r?.id ?? null })
    }
    return json({ error: 'Acción desconocida' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message }, 500)
  }
})

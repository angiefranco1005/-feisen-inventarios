// Leads de Kommo para la pestaña "Leads Kommo" del Inicio (gerencia y gerente de ventas).
// Solo LEE de Kommo (API v4): leads, usuarios y embudos. Devuelve una fila por lead SIN datos
// del cliente (ni nombre, ni teléfono, ni correo): fecha de creación, vendedor, tipo de cliente,
// embudo, etapa, grupo (Ganado/Perdido/Basura/Abierto) y días sin movimiento.
// Para Marketing (2026-12-17) además: valor del lead (p), fecha de cierre (c) y fuente u origen (o),
// sacada de los campos de Kommo cuyo nombre o código habla de fuente/origen/canal/UTM. `campos` lista
// los nombres de campos que tienen los leads, para saber qué hay si la fuente sale vacía.
// Permiso: el mismo de los informes de ventas (rpc ventas_puede_ver: ADMIN y JEFE_VENTAS).
// Token: secreto KOMMO_TOKEN (token de larga duración de la integración privada de Kommo).
// Caché en memoria de 10 minutos por instancia, para no golpear la API de Kommo (7 req/s).
// { accion: 'respuesta' } (2026-12-19): tiempos de respuesta en los chats, ver tiempos().
// Con el header x-cron-token (token de Vault ventas_odoo_cron) devuelve el diagnóstico de tiempos.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const KOMMO = 'https://ventasconstruequiposfrancocomco.kommo.com'
const CACHE_MS = 10 * 60 * 1000

// Etapa → grupo. Lo que no está aquí cuenta como Abierto.
const GRUPO: Record<string, string> = {
  'Compra': 'Ganado', 'Closed - won': 'Ganado', 'Postventa': 'Ganado', 'CONFIRMADO': 'Ganado',
  'Leads ganados': 'Ganado', 'POSTVENTA POSITIVA': 'Ganado', 'POSTVENTA NEGATIVA': 'Ganado',
  'No compra': 'Perdido', 'Closed - lost': 'Perdido', 'NO CONFIRMADO': 'Perdido', 'Leads perdidos': 'Perdido',
  'INDESEADOS': 'Basura',
}
const EXCLUIR = new Set(['CHATS INTERNOS'])   // chats del equipo, no son clientes
const FIDELIZADOS = 'CLIENTES FIDELIZADOS'

let cache: { at: number; datos: unknown } | null = null
let cacheResp: { at: number; datos: unknown } | null = null
let leadsInfo: Record<number, { v: string; t: string } | null> | null = null   // lo llena armar()

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const pausa = (ms: number) => new Promise(r => setTimeout(r, ms))

// Con reintentos: Kommo a veces corta la conexión (http2) o responde 429/5xx cuando se pasa del límite
async function kommo(token: string, ruta: string) {
  let res: Response | null = null
  for (let intento = 0; intento < 4; intento++) {
    try {
      res = await fetch(KOMMO + ruta, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
      if (res.status !== 429 && res.status < 500) break
    } catch (e) {
      if (intento === 3) throw e
    }
    await pausa(800 * (intento + 1))
  }
  if (!res) throw new Error('Kommo no respondió.')
  if (res.status === 204) return null
  if (res.status === 401) throw new Error('Kommo rechazó el token (revisa el secreto KOMMO_TOKEN: puede haber vencido o sido revocado).')
  if (!res.ok) throw new Error(`Kommo respondió ${res.status}.`)
  return await res.json()
}

async function todas(token: string, ruta: string, clave: string) {
  const out: any[] = []
  for (let pagina = 1; pagina < 400; pagina++) {
    const d = await kommo(token, `${ruta}${ruta.includes('?') ? '&' : '?'}limit=250&page=${pagina}`)
    if (!d) break
    out.push(...(d._embedded?.[clave] ?? []))
    if (!d._links?.next) break
    await pausa(160)
  }
  return out
}

// Fecha 'YYYY-MM-DD' en hora de Colombia (UTC-5, sin horario de verano)
const fechaCol = (seg: number) => new Date(seg * 1000 - 5 * 3600 * 1000).toISOString().slice(0, 10)

// ¿El campo dice de dónde vino el lead? Primero los que nombran la fuente; UTM como respaldo.
const FUENTE = [/fuente|origen|canal|medio por|c[oó]mo (nos )?(conoci|encontr|supo)/i, /utm_source|^source$/i]
function fuente(l: any): string {
  const cf: any[] = l.custom_fields_values ?? []
  for (const re of FUENTE) {
    for (const c of cf) {
      if (!re.test(String(c.field_name ?? '')) && !re.test(String(c.field_code ?? ''))) continue
      const v = c.values?.map((x: any) => x.value).filter((x: unknown) => x != null && String(x).trim() !== '').join(', ')
      if (v) return String(v).trim()
    }
  }
  return ''
}

async function armar(token: string) {
  const [leads, usuarios, embudos] = await Promise.all([
    todas(token, '/api/v4/leads', 'leads'),
    todas(token, '/api/v4/users', 'users'),
    kommo(token, '/api/v4/leads/pipelines'),
  ])
  const nombre: Record<number, string> = {}
  for (const u of usuarios) nombre[u.id] = String(u.name || '').toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase())
  const emb: Record<number, string> = {}, etapa: Record<string, string> = {}
  for (const p of embudos?._embedded?.pipelines ?? []) {
    emb[p.id] = String(p.name).trim()
    for (const s of p._embedded?.statuses ?? []) etapa[`${p.id}:${s.id}`] = String(s.name).trim()
  }
  const ahora = Date.now() / 1000
  const filas = []
  const porLead: Record<number, { v: string; t: string } | null> = {}
  const campos: Record<string, number> = {}
  for (const l of leads) {
    for (const c of l.custom_fields_values ?? []) { const k = String(c.field_name ?? c.field_code ?? ''); campos[k] = (campos[k] ?? 0) + 1 }
    const e = emb[l.pipeline_id] ?? String(l.pipeline_id)
    if (EXCLUIR.has(e)) { porLead[l.id] = null; continue }
    porLead[l.id] = { v: nombre[l.responsible_user_id] || 'Sin asignar', t: e === FIDELIZADOS ? 'Fidelizado' : 'Nuevo' }
    const et = etapa[`${l.pipeline_id}:${l.status_id}`] ?? String(l.status_id)
    filas.push({
      f: fechaCol(l.created_at),
      v: nombre[l.responsible_user_id] || 'Sin asignar',
      t: e === FIDELIZADOS ? 'Fidelizado' : 'Nuevo',
      emb: e === FIDELIZADOS ? 'Clientes fidelizados' : e,
      e: et,
      g: GRUPO[et] ?? 'Abierto',
      d: Math.max(0, Math.floor((ahora - l.updated_at) / 86400)),
      p: Number(l.price) || 0,
      c: l.closed_at ? fechaCol(l.closed_at) : null,
      o: fuente(l),
    })
  }
  filas.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0))
  // Orden de las etapas como están en Kommo, para pintar el embudo en orden
  const orden: Record<string, string[]> = {}
  for (const p of embudos?._embedded?.pipelines ?? []) {
    const n = String(p.name).trim()
    if (EXCLUIR.has(n)) continue
    orden[n === FIDELIZADOS ? 'Clientes fidelizados' : n] = (p._embedded?.statuses ?? []).map((s: any) => String(s.name).trim())
  }
  leadsInfo = porLead
  return { corte: fechaCol(ahora), generado: new Date().toISOString(), filas, orden, campos }
}

// ===== Tiempo de respuesta en los chats (2026-12-19) =====
// Kommo guarda cada mensaje de chat como evento (incoming_chat_message / outgoing_chat_message) con el
// lead y la hora, sin decir si la salida la escribió una persona o el bot (created_by viene en 0).
// Un "turno" empieza con el primer mensaje del cliente después de la última respuesta y termina con la
// siguiente salida. Las salidas que llegan a menos de BOT_SEG segundos se toman como respuesta
// automática y no cierran el turno. El tiempo se cuenta en horario laboral (HORARIO, hora Colombia;
// sin festivos). Fila por turno: f fecha, v vendedor del lead, t tipo, s segundos hábiles (null = sin
// respuesta), n = 1 si es el primer mensaje del lead en el periodo consultado.
const DIAS_RESP = 90
const BOT_SEG = 20
// [día de la semana 0=domingo]: [hora inicio, hora fin] en horas decimales
// Horario de Feisen (Angie, 19/12/2026): lunes a jueves 7:30–5:30, viernes 7:30–4:00; sábado y domingo no
const HORARIO: Record<number, [number, number]> = { 1: [7.5, 17.5], 2: [7.5, 17.5], 3: [7.5, 17.5], 4: [7.5, 17.5], 5: [7.5, 16] }
function segHabiles(a: number, b: number) {
  if (b <= a) return 0
  let total = 0
  // Recorre día a día en hora Colombia (UTC-5)
  const off = 5 * 3600
  let dia = Math.floor((a - off) / 86400) * 86400 + off   // medianoche Colombia del día de a
  for (; dia < b; dia += 86400) {
    const dow = new Date((dia - off) * 1000 + 12 * 3600 * 1000).getUTCDay()
    const h = HORARIO[dow]; if (!h) continue
    const ini = dia + h[0] * 3600, fin = dia + h[1] * 3600
    total += Math.max(0, Math.min(b, fin) - Math.max(a, ini))
  }
  return total
}
async function tiempos(token: string, diagnostico = false) {
  if (!leadsInfo) await armar(token)
  const desde = Math.floor(Date.now() / 1000) - DIAS_RESP * 86400
  const ev: any[] = []
  let truncado = false
  for (let pagina = 1; ; pagina++) {
    if (pagina > 400) { truncado = true; break }
    const d = await kommo(token, `/api/v4/events?filter[type][]=incoming_chat_message&filter[type][]=outgoing_chat_message&filter[created_at][from]=${desde}&limit=100&page=${pagina}`)
    ev.push(...(d?._embedded?.events ?? []))
    if (!d?._links?.next) break   // sin pausa: una página a la vez queda por debajo de 7 req/s
  }
  ev.sort((x, y) => x.created_at - y.created_at)
  const ahora = Date.now() / 1000
  const abierto: Record<number, number> = {}, visto: Record<number, number> = {}
  const turnos: { lead: number; ini: number; fin: number | null; n: number }[] = []
  const brutos: number[] = []
  for (const e of ev) {
    if (e.entity_type !== 'lead') continue
    const k = e.entity_id
    if (leadsInfo![k] === null) continue   // chats internos
    if (e.type === 'incoming_chat_message') {
      if (abierto[k] == null) abierto[k] = e.created_at
    } else if (abierto[k] != null) {
      const dif = e.created_at - abierto[k]
      brutos.push(dif)
      if (dif < BOT_SEG) continue   // respuesta automática: el turno sigue abierto
      turnos.push({ lead: k, ini: abierto[k], fin: e.created_at, n: visto[k] ? 0 : 1 }); visto[k] = 1
      delete abierto[k]
    }
  }
  for (const k of Object.keys(abierto)) turnos.push({ lead: +k, ini: abierto[+k], fin: null, n: visto[+k] ? 0 : 1 })
  const filas = turnos.map(x => {
    const info = leadsInfo![x.lead] ?? { v: 'Sin asignar', t: 'Nuevo' }
    return { f: fechaCol(x.ini), v: info.v, t: info.t, s: x.fin == null ? null : segHabiles(x.ini, x.fin), n: x.n, a: x.fin == null ? segHabiles(x.ini, ahora) : undefined }
  }).sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : 0))
  const out: any = { desde: fechaCol(desde), generado: new Date().toISOString(), eventos: ev.length, truncado, horario: 'lunes a jueves 7:30 a.m.–5:30 p.m., viernes 7:30 a.m.–4:00 p.m.', filas }
  if (diagnostico) {
    const cortes = [5, 10, 20, 30, 60, 300, 900, 3600, 4 * 3600, 24 * 3600, 1e12]
    out.dist = cortes.map((c, i) => [c, brutos.filter(g => g < c && g >= (cortes[i - 1] ?? 0)).length])
    out.filas = filas.length
    const hab = filas.filter(f => f.s != null).map(f => f.s as number).sort((a, b) => a - b)
    out.medianaHabil = hab[Math.floor(hab.length / 2)]
    out.sinResp = filas.filter(f => f.s == null).length
  }
  return out
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const cron = req.headers.get('x-cron-token')
    if (cron) {
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
      const { data: ok } = await admin.rpc('ventas_cron_token_ok', { p_token: cron })
      if (ok !== true) return responder({ error: 'No autorizado' }, 401)
      return responder(await tiempos(Deno.env.get('KOMMO_TOKEN')!, true))
    }
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: puede } = await userClient.rpc('ventas_puede_ver')
    if (puede !== true) return responder({ error: 'No tienes permiso para ver los leads de Kommo.' }, 403)

    const token = Deno.env.get('KOMMO_TOKEN')
    if (!token) return responder({ error: 'Falta guardar el token de Kommo en Supabase (secreto KOMMO_TOKEN).' }, 500)

    const { forzar, accion } = await req.json().catch(() => ({}))
    // Tiempos de respuesta: aparte porque recorre los mensajes de 90 días (tarda más); caché de 30 min
    if (accion === 'respuesta') {
      if (!forzar && cacheResp && Date.now() - cacheResp.at < 3 * CACHE_MS) return responder(cacheResp.datos)
      const datos = await tiempos(token)
      cacheResp = { at: Date.now(), datos }
      return responder(datos)
    }
    if (!forzar && cache && Date.now() - cache.at < CACHE_MS) return responder(cache.datos)
    const datos = await armar(token)
    cache = { at: Date.now(), datos }
    return responder(datos)
  } catch (e) {
    return responder({ error: e instanceof Error ? e.message : 'Error al leer Kommo.' }, 500)
  }
})

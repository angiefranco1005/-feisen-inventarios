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

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const pausa = (ms: number) => new Promise(r => setTimeout(r, ms))

async function kommo(token: string, ruta: string) {
  const res = await fetch(KOMMO + ruta, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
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
  const campos: Record<string, number> = {}
  for (const l of leads) {
    for (const c of l.custom_fields_values ?? []) { const k = String(c.field_name ?? c.field_code ?? ''); campos[k] = (campos[k] ?? 0) + 1 }
    const e = emb[l.pipeline_id] ?? String(l.pipeline_id)
    if (EXCLUIR.has(e)) continue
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
  return { corte: fechaCol(ahora), generado: new Date().toISOString(), filas, orden, campos }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: puede } = await userClient.rpc('ventas_puede_ver')
    if (puede !== true) return responder({ error: 'No tienes permiso para ver los leads de Kommo.' }, 403)

    const token = Deno.env.get('KOMMO_TOKEN')
    if (!token) return responder({ error: 'Falta guardar el token de Kommo en Supabase (secreto KOMMO_TOKEN).' }, 500)

    const { forzar } = await req.json().catch(() => ({}))
    if (!forzar && cache && Date.now() - cache.at < CACHE_MS) return responder(cache.datos)
    const datos = await armar(token)
    cache = { at: Date.now(), datos }
    return responder(datos)
  } catch (e) {
    return responder({ error: e instanceof Error ? e.message : 'Error al leer Kommo.' }, 500)
  }
})

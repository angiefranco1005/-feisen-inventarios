// Google Ads para el módulo de Marketing (2026-12-17). Solo LEE (GoogleAdsService.searchStream, API v26).
// Desde sep-2026 Google no pide developer token ni cuenta de administrador: el acceso va por el proyecto
// de Google Cloud (nivel Explorer = lectura de cuentas reales, 2.880 operaciones al día). Cada llamada
// a esta función gasta 5 operaciones (cuenta, meses, días, palabras clave, búsquedas); con caché de 30 min.
// Permiso: marketing_puede_ver() (por ahora solo Angie).
// Secretos: GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET, GOOGLE_ADS_REFRESH_TOKEN, GOOGLE_ADS_CUSTOMER_ID
// y opcional GOOGLE_ADS_LOGIN_CUSTOMER_ID (solo si se entra por una cuenta de administrador).
// Si faltan secretos responde { sinConfigurar: true, faltan } para que la pantalla muestre los pasos.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const VERSION = 'v26'
const CACHE_MS = 30 * 60 * 1000
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const cache = new Map<string, { at: number; datos: unknown }>()
let token: { valor: string; vence: number } | null = null

// Fecha 'YYYY-MM-DD' en Colombia
const hoyCol = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10)
const sumarDias = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const esFecha = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

async function accessToken(e: Record<string, string>) {
  if (token && Date.now() < token.vence) return token.valor
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: e.GOOGLE_ADS_CLIENT_ID, client_secret: e.GOOGLE_ADS_CLIENT_SECRET, refresh_token: e.GOOGLE_ADS_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (d.error === 'invalid_grant') throw new Error('Google rechazó el permiso guardado (GOOGLE_ADS_REFRESH_TOKEN): venció o se revocó. Hay que generarlo de nuevo. Si la pantalla de consentimiento está en modo «Prueba», vence cada 7 días: pásala a «En producción».')
    throw new Error(`Google no entregó el acceso (${d.error || res.status}). Revisa GOOGLE_ADS_CLIENT_ID y GOOGLE_ADS_CLIENT_SECRET.`)
  }
  token = { valor: d.access_token, vence: Date.now() + (Number(d.expires_in) - 120) * 1000 }
  return token.valor
}

// Traduce los errores comunes de Google Ads a algo que se pueda resolver
function explicar(status: number, cuerpo: any) {
  const txt = JSON.stringify(cuerpo)
  if (txt.includes('CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION')) return 'El proyecto de Google Cloud todavía no tiene acceso «Explorer» a cuentas reales. Pídelo en Google Cloud › Google Ads API › Overview › Upgrade access level (la aprobación suele ser automática).'
  if (txt.includes('SERVICE_DISABLED') || txt.includes('has not been used in project')) return 'La API de Google Ads no está activada en el proyecto de Google Cloud.'
  if (txt.includes('USER_PERMISSION_DENIED')) return 'El usuario con el que se generó el permiso no tiene acceso a esa cuenta de Google Ads (o falta GOOGLE_ADS_LOGIN_CUSTOMER_ID si se entra por una cuenta de administrador).'
  if (txt.includes('CUSTOMER_NOT_FOUND') || txt.includes('INVALID_CUSTOMER_ID')) return 'No se encontró la cuenta de Google Ads: revisa GOOGLE_ADS_CUSTOMER_ID (los 10 dígitos de arriba a la derecha en Google Ads).'
  const msg = cuerpo?.[0]?.error?.message || cuerpo?.error?.message
  return `Google Ads respondió ${status}${msg ? `: ${msg}` : ''}.`
}

async function gaql(e: Record<string, string>, query: string) {
  const cid = e.GOOGLE_ADS_CUSTOMER_ID.replace(/\D/g, '')
  const headers: Record<string, string> = { Authorization: `Bearer ${await accessToken(e)}`, 'Content-Type': 'application/json' }
  if (e.GOOGLE_ADS_LOGIN_CUSTOMER_ID) headers['login-customer-id'] = e.GOOGLE_ADS_LOGIN_CUSTOMER_ID.replace(/\D/g, '')
  const res = await fetch(`https://googleads.googleapis.com/${VERSION}/customers/${cid}/googleAds:searchStream`, { method: 'POST', headers, body: JSON.stringify({ query }) })
  const d = await res.json().catch(() => null)
  if (!res.ok) throw new Error(explicar(res.status, d))
  return (Array.isArray(d) ? d : [d]).flatMap((b: any) => b?.results ?? [])
}

const n = (x: unknown) => Number(x) || 0
const plata = (m: any) => Math.round(n(m?.costMicros) / 1e6)
const metricas = (m: any) => ({ imp: n(m?.impressions), clics: n(m?.clicks), costo: plata(m), conv: Math.round(n(m?.conversions) * 10) / 10, valor: Math.round(n(m?.conversionsValue)) })
const METRICAS = 'metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value'

async function armar(e: Record<string, string>, desde: string, hasta: string) {
  const hoy = hoyCol()
  const inicio13 = sumarDias(hoy.slice(0, 7) + '-01', -366).slice(0, 7) + '-01'
  const entre = `segments.date BETWEEN '${desde}' AND '${hasta}'`
  const [cuenta, meses, dias, palabras, busquedas] = await Promise.all([
    gaql(e, 'SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1'),
    gaql(e, `SELECT segments.month, campaign.name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${inicio13}' AND '${hoy}'`),
    gaql(e, `SELECT segments.date, campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, ${METRICAS} FROM campaign WHERE ${entre}`),
    gaql(e, `SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.name, ${METRICAS} FROM keyword_view WHERE ${entre} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 300`),
    gaql(e, `SELECT search_term_view.search_term, campaign.name, ${METRICAS} FROM search_term_view WHERE ${entre} AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 300`),
  ])
  // Meses: una fila por mes (todas las campañas), para Inversión y retorno
  const porMes: Record<string, any> = {}
  for (const r of meses) {
    const m = String(r.segments?.month ?? '').slice(0, 7)
    const f = (porMes[m] ||= { mes: m, costo: 0, clics: 0, imp: 0, conv: 0 })
    f.costo += plata(r.metrics); f.clics += n(r.metrics?.clicks); f.imp += n(r.metrics?.impressions); f.conv += n(r.metrics?.conversions)
  }
  return {
    generado: new Date().toISOString(), desde, hasta,
    cuenta: { nombre: cuenta[0]?.customer?.descriptiveName ?? '', moneda: cuenta[0]?.customer?.currencyCode ?? 'COP' },
    meses: Object.values(porMes).sort((a: any, b: any) => a.mes.localeCompare(b.mes)),
    dias: dias.map((r: any) => ({ f: r.segments?.date, id: String(r.campaign?.id), campana: r.campaign?.name, estado: r.campaign?.status, tipo: r.campaign?.advertisingChannelType, ...metricas(r.metrics) })),
    palabras: palabras.map((r: any) => ({ texto: r.adGroupCriterion?.keyword?.text, tipo: r.adGroupCriterion?.keyword?.matchType, campana: r.campaign?.name, ...metricas(r.metrics) })),
    busquedas: busquedas.map((r: any) => ({ texto: r.searchTermView?.searchTerm, campana: r.campaign?.name, ...metricas(r.metrics) })),
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } })
    const { data: puede } = await userClient.rpc('marketing_puede_ver')
    if (puede !== true) return responder({ error: 'No tienes permiso para ver Google Ads.' }, 403)

    const claves = ['GOOGLE_ADS_CLIENT_ID', 'GOOGLE_ADS_CLIENT_SECRET', 'GOOGLE_ADS_REFRESH_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_LOGIN_CUSTOMER_ID']
    const e = Object.fromEntries(claves.map(k => [k, (Deno.env.get(k) ?? '').trim()]))
    const faltan = claves.slice(0, 4).filter(k => !e[k])
    if (faltan.length) return responder({ sinConfigurar: true, faltan })

    const cuerpo = await req.json().catch(() => ({}))
    const hasta = esFecha(cuerpo.hasta) ? cuerpo.hasta : hoyCol()
    const desde = esFecha(cuerpo.desde) && cuerpo.desde <= hasta ? cuerpo.desde : sumarDias(hasta, -29)
    const clave = `${desde}|${hasta}`
    const guardado = cache.get(clave)
    if (!cuerpo.forzar && guardado && Date.now() - guardado.at < CACHE_MS) return responder(guardado.datos)
    const datos = await armar(e, desde, hasta)
    cache.set(clave, { at: Date.now(), datos })
    return responder(datos)
  } catch (err) {
    return responder({ error: err instanceof Error ? err.message : 'Error al leer Google Ads.' }, 500)
  }
})

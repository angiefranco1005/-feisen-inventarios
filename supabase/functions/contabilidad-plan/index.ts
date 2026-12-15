// Plan de cuentas de Odoo con el uso de cada cuenta (solo lectura, solo ADMIN).
//
// Nació el 15/12/2026 para la fase 1 de Contabilidad: antes de pasar el plan de cuentas de FC al ERP,
// Angie lo revisa grupo por grupo y decide qué cuentas pasan, cuáles se corrigen y cuáles no se usan.
// Para eso hace falta ver TODAS las cuentas (también las que nunca se han movido) con cuántos apuntes
// tienen, desde y hasta cuándo, cuántos van en el año y el saldo de hoy.
//
// Los totales salen de `formatted_read_group` (agrega en el servidor, sin tope de apuntes).
// Se le pasa { empresa: 'fc' | 'feisen' }. **No escribe nada en Odoo.**
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const ODOO: Record<string, { url: string; db: string; secreto: string }> = {
  feisen: { url: 'https://construequiposfranco.odoo.com', db: 'snva-proyectos-master-construequipos-main-28681200', secreto: 'ODOO_FEISEN_APIKEY' },
  fc: { url: 'https://fc-sas.odoo.com', db: 'fc-sas', secreto: 'ODOO_FC_APIKEY' },
}
const responder = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const r2 = (n: number) => Math.round(n * 100) / 100
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms))

async function odoo(cfg: { url: string; db: string }, clave: string, modelo: string, metodo: string, cuerpo: unknown) {
  let ultimo = ''
  for (let intento = 0; intento < 3; intento++) {
    if (intento) await esperar(1500 * intento)
    const res = await fetch(`${cfg.url}/json/2/${modelo}/${metodo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${clave}`, 'X-Odoo-Database': cfg.db },
      body: JSON.stringify(cuerpo ?? {}),
    })
    const txt = await res.text()
    let data: any = null
    try { data = JSON.parse(txt) } catch { /* sin json */ }
    if (res.ok) return data
    if (res.status === 401) throw new Error('Odoo rechazó la clave API (revisa que sea la correcta y no haya vencido).')
    const detalle = data?.message || (/<html|<!doctype/i.test(txt) ? 'el servidor devolvió una página de error, no datos' : txt.slice(0, 200)) || res.statusText
    ultimo = `Odoo respondió ${res.status}: ${detalle}`
    if (res.status < 500 && res.status !== 429) throw new Error(ultimo)
  }
  throw new Error(`${ultimo} (se reintentó 3 veces).`)
}

const idDe = (v: unknown) => (Array.isArray(v) ? v[0] : v) as number

async function plan(quien: string) {
  const cfg = ODOO[quien]
  const clave = Deno.env.get(cfg.secreto)
  if (!clave) throw new Error(`Falta la clave API de Odoo de ${quien}.`)
  const ano = new Date().getFullYear()

  const [cuentas, todo, delAno] = await Promise.all([
    odoo(cfg, clave, 'account.account', 'search_read', {
      domain: [], fields: ['code', 'name', 'account_type', 'reconcile'], context: { active_test: false },
    }),
    odoo(cfg, clave, 'account.move.line', 'formatted_read_group', {
      domain: [['parent_state', '=', 'posted']],
      groupby: ['account_id'], aggregates: ['__count', 'balance:sum', 'date:min', 'date:max'],
    }),
    odoo(cfg, clave, 'account.move.line', 'formatted_read_group', {
      domain: [['parent_state', '=', 'posted'], ['date', '>=', `${ano}-01-01`]],
      groupby: ['account_id'], aggregates: ['__count'],
    }),
  ])
  const uso: Record<number, any> = {}
  for (const g of todo) uso[idDe(g.account_id)] = g
  const ano_: Record<number, number> = {}
  for (const g of delAno) ano_[idDe(g.account_id)] = g.__count || 0

  return cuentas.map((c: any) => {
    const u = uso[c.id]
    return {
      codigo: String(c.code), nombre: c.name, tipo: c.account_type, conciliable: !!c.reconcile,
      apuntes: u?.__count || 0, apuntesAno: ano_[c.id] || 0,
      desde: u?.['date:min'] || null, hasta: u?.['date:max'] || null,
      saldo: r2(u?.['balance:sum'] || 0),
    }
  }).sort((a: any, b: any) => a.codigo.localeCompare(b.codigo))
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization')
    if (!auth) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: puede } = await userClient.rpc('ventas_puede_ver')
    if (puede !== true) return responder({ error: 'No tienes permiso para ver Finanzas.' }, 403)

    const { empresa } = await req.json()
    if (!ODOO[empresa]) return responder({ error: 'Empresa inválida.' }, 400)
    return responder({ empresa, cuentas: await plan(empresa) })
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo consultar Odoo.' }, 502)
  }
})

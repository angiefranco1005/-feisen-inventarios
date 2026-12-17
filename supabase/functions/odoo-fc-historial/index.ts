// Historial contable de Odoo FC para la prueba de la fase 4 de Contabilidad (solo lectura, solo nivel 'todo').
//
// Pedido de Angie el 17/12/2026: "probemos corriendo toda la info que tiene odoo". Decidió: todo el
// historial asiento por asiento, como prueba que se puede borrar de un golpe, y también las remisiones y
// compras pendientes con su número de Odoo, para que salgan en Cartera y Cuentas por pagar.
//
// Acciones ({ accion }):
//   'resumen'    conteos por diario y mes, cuentas usadas con saldo, terceros, centros (analíticas) y
//                renglones sin tercero o sin centro: para ver qué no cuadra antes de cargar nada.
//   'asientos'   { desde_id, n } una página de asientos publicados con sus renglones, en orden de id.
//   'terceros'   los contactos que aparecen en algún renglón, con documento.
//   'pendientes' facturas de cliente y de proveedor con saldo por cobrar o pagar.
// **No escribe nada en Odoo.**
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const CFG = { url: 'https://fc-sas.odoo.com', db: 'fc-sas', secreto: 'ODOO_FC_APIKEY' }
const responder = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms))
const idDe = (v: unknown) => (Array.isArray(v) ? v[0] : v) as number | false
const nombreDe = (v: unknown) => (Array.isArray(v) ? v[1] : null) as string | null

async function odoo(clave: string, modelo: string, metodo: string, cuerpo: unknown) {
  let ultimo = ''
  for (let intento = 0; intento < 3; intento++) {
    if (intento) await esperar(1500 * intento)
    const res = await fetch(`${CFG.url}/json/2/${modelo}/${metodo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${clave}`, 'X-Odoo-Database': CFG.db },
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

const PUBLICADO = ['parent_state', '=', 'posted']

async function resumen(clave: string) {
  const grupo = (groupby: string[], domain: unknown[] = [PUBLICADO], aggregates = ['__count', 'debit:sum', 'credit:sum', 'balance:sum']) =>
    odoo(clave, 'account.move.line', 'formatted_read_group', { domain, groupby, aggregates })
  const [porCuenta, porDiarioMes, sinTercero, porTercero, analiticas, movs, cuentas] = await Promise.all([
    grupo(['account_id']),
    grupo(['journal_id', 'date:month']),
    grupo(['account_id'], [PUBLICADO, ['partner_id', '=', false]]),
    grupo(['partner_id'], [PUBLICADO], ['__count']),
    odoo(clave, 'account.analytic.account', 'search_read', { domain: [], fields: ['name', 'code', 'plan_id'], context: { active_test: false } }),
    odoo(clave, 'account.move', 'formatted_read_group', { domain: [['state', '=', 'posted']], groupby: ['move_type'], aggregates: ['__count', 'date:min', 'date:max'] }),
    odoo(clave, 'account.account', 'search_read', { domain: [], fields: ['code', 'name', 'account_type'], context: { active_test: false } }),
  ])
  // Renglones de ingresos, costos y gastos (4 a 7) y cómo vienen de analítica
  const resultado = await odoo(clave, 'account.move.line', 'search_read', {
    domain: [PUBLICADO, ['account_id.code', '=like', '4%']], fields: ['analytic_distribution'], limit: 1,
  })
  const conAnalitica = await odoo(clave, 'account.move.line', 'formatted_read_group', {
    domain: [PUBLICADO, '|', '|', '|', ['account_id.code', '=like', '4%'], ['account_id.code', '=like', '5%'], ['account_id.code', '=like', '6%'], ['account_id.code', '=like', '7%']],
    groupby: ['account_id'], aggregates: ['__count'],
  })
  const sinAnalitica = await odoo(clave, 'account.move.line', 'formatted_read_group', {
    domain: [PUBLICADO, ['analytic_distribution', '=', false], '|', '|', '|', ['account_id.code', '=like', '4%'], ['account_id.code', '=like', '5%'], ['account_id.code', '=like', '6%'], ['account_id.code', '=like', '7%']],
    groupby: ['account_id'], aggregates: ['__count', 'balance:sum'],
  })
  const codigo = (id: number) => cuentas.find((c: any) => c.id === id)?.code
  const filaCuenta = (g: any) => ({ cuenta: codigo(idDe(g.account_id) as number), nombre: nombreDe(g.account_id), n: g.__count, debito: g['debit:sum'], credito: g['credit:sum'], saldo: g['balance:sum'] })
  return {
    tipos: movs,
    cuentas: porCuenta.map(filaCuenta).sort((a: any, b: any) => String(a.cuenta).localeCompare(String(b.cuenta))),
    diarios: porDiarioMes.map((g: any) => ({ diario: nombreDe(g.journal_id), mes: g['date:month'], n: g.__count, debito: g['debit:sum'] })),
    sin_tercero: sinTercero.map(filaCuenta),
    terceros: porTercero.length,
    analiticas: analiticas.map((a: any) => ({ id: a.id, nombre: a.name, codigo: a.code, plan: nombreDe(a.plan_id) })),
    muestra_analitica: resultado[0]?.analytic_distribution ?? null,
    resultado_por_cuenta: conAnalitica.map((g: any) => ({ cuenta: codigo(idDe(g.account_id) as number), n: g.__count })),
    sin_analitica: sinAnalitica.map((g: any) => ({ cuenta: codigo(idDe(g.account_id) as number), n: g.__count, saldo: g['balance:sum'] })),
  }
}

async function asientos(clave: string, desde: number, n: number) {
  const movs = await odoo(clave, 'account.move', 'search_read', {
    domain: [['state', '=', 'posted'], ['id', '>', desde]], order: 'id asc', limit: n,
    fields: ['name', 'ref', 'date', 'journal_id', 'move_type', 'partner_id', 'amount_total', 'amount_residual', 'invoice_date_due', 'payment_state', 'narration'],
  })
  if (!movs.length) return { asientos: [], siguiente: null }
  const lineas = await odoo(clave, 'account.move.line', 'search_read', {
    domain: [['move_id', 'in', movs.map((m: any) => m.id)]], order: 'move_id asc, id asc',
    fields: ['move_id', 'account_id', 'partner_id', 'name', 'debit', 'credit', 'analytic_distribution'],
  })
  const cuentas = new Map<number, string>()
  const ids = [...new Set(lineas.map((l: any) => idDe(l.account_id)))]
  for (const c of await odoo(clave, 'account.account', 'read', { ids, fields: ['code'] })) cuentas.set(c.id, c.code)
  return {
    asientos: movs.map((m: any) => ({
      id: m.id, nombre: m.name, ref: m.ref || null, fecha: m.date, diario: nombreDe(m.journal_id), tipo: m.move_type,
      tercero: idDe(m.partner_id) || null, total: m.amount_total, saldo: m.amount_residual, vence: m.invoice_date_due || null, pago: m.payment_state,
      lineas: lineas.filter((l: any) => idDe(l.move_id) === m.id).map((l: any) => ({
        cuenta: cuentas.get(idDe(l.account_id) as number), tercero: idDe(l.partner_id) || null, detalle: l.name || null,
        debito: l.debit, credito: l.credit, analitica: l.analytic_distribution || null,
      })),
    })),
    siguiente: movs.length === n ? movs[movs.length - 1].id : null,
  }
}

async function terceros(clave: string) {
  const [grupos, empresas] = await Promise.all([
    odoo(clave, 'account.move.line', 'formatted_read_group', { domain: [PUBLICADO], groupby: ['partner_id'], aggregates: ['__count'] }),
    odoo(clave, 'res.company', 'search_read', { domain: [], fields: ['partner_id'] }),
  ])
  const fc = idDe(empresas[0]?.partner_id) as number   // el contacto de FC S.A.S.: renglones sin tercero
  const ids = [...new Set([...grupos.map((g: any) => idDe(g.partner_id)).filter(Boolean), fc])]
  const filas = ids.length ? await odoo(clave, 'res.partner', 'read', { ids, fields: ['name', 'vat', 'is_company', 'email', 'phone', 'city', 'customer_rank', 'supplier_rank'] }) : []
  return { fc, terceros: filas.map((p: any) => ({ id: p.id, nombre: p.name, documento: p.vat || null, empresa: p.is_company, cliente: p.customer_rank > 0, proveedor: p.supplier_rank > 0, email: p.email || null, telefono: p.phone || null, ciudad: p.city || null })) }
}

async function pendientes(clave: string) {
  return (await odoo(clave, 'account.move', 'search_read', {
    domain: [['state', '=', 'posted'], ['move_type', 'in', ['out_invoice', 'in_invoice', 'out_refund', 'in_refund']], ['amount_residual', '!=', 0]],
    fields: ['name', 'ref', 'date', 'invoice_date_due', 'move_type', 'partner_id', 'amount_total', 'amount_residual'], order: 'date asc',
  })).map((m: any) => ({ id: m.id, nombre: m.name, ref: m.ref || null, fecha: m.date, vence: m.invoice_date_due || m.date, tipo: m.move_type, tercero: idDe(m.partner_id) || null, tercero_nombre: nombreDe(m.partner_id), total: m.amount_total, saldo: m.amount_residual }))
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization')
    if (!auth) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: puede } = await userClient.rpc('conta_nivel_minimo', { p_nivel: 'todo' })
    if (puede !== true) return responder({ error: 'Solo quien administra Contabilidad puede leer el historial de Odoo FC.' }, 403)
    const clave = Deno.env.get(CFG.secreto)
    if (!clave) return responder({ error: 'Falta la clave API de Odoo FC.' }, 500)

    const { accion, desde_id, n } = await req.json()
    if (accion === 'resumen') return responder(await resumen(clave))
    if (accion === 'asientos') return responder(await asientos(clave, Number(desde_id) || 0, Math.min(Number(n) || 200, 500)))
    if (accion === 'terceros') return responder(await terceros(clave))
    if (accion === 'pendientes') return responder({ pendientes: await pendientes(clave) })
    return responder({ error: 'Acción inválida.' }, 400)
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo consultar Odoo FC.' }, 502)
  }
})

// Plan de cuentas de Odoo con el uso de cada cuenta (solo lectura, solo ADMIN).
//
// Nació el 15/12/2026 para la fase 1 de Contabilidad: antes de pasar el plan de cuentas de FC al ERP,
// Angie lo revisa grupo por grupo y decide qué cuentas pasan, cuáles se corrigen y cuáles no se usan.
// Para eso hace falta ver TODAS las cuentas (también las que nunca se han movido) con cuántos apuntes
// tienen, desde y hasta cuándo, cuántos van en el año y el saldo de hoy.
//
// Los totales salen de `formatted_read_group` (agrega en el servidor, sin tope de apuntes).
// Se le pasa { empresa: 'fc' | 'feisen' }. **No escribe nada en Odoo.**
//
// Acción 'muestra_ventas' (15/12/2026, fase 2): las últimas cotizaciones y remisiones con sus líneas y
// conteos, para diseñar la cotización → remisión del ERP igual a como se trabaja hoy en Odoo FC.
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

const recortar = (o: any, campos: string[]) => Object.fromEntries(campos.filter(k => k in o).map(k => [k, o[k]]))

async function muestraVentas(quien: string, n: number) {
  const cfg = ODOO[quien]
  const clave = Deno.env.get(cfg.secreto)
  if (!clave) throw new Error(`Falta la clave API de Odoo de ${quien}.`)
  const q = (modelo: string, metodo: string, cuerpo: unknown) => odoo(cfg, clave, modelo, metodo, cuerpo)
  const contar = (modelo: string, domain: unknown[]) => q(modelo, 'search_count', { domain }).catch((e: Error) => `error: ${e.message}`)

  const [cotizaciones, facturas, conteos] = await Promise.all([
    q('sale.order', 'search_read', { domain: [], order: 'id desc', limit: n }),
    q('account.move', 'search_read', { domain: [['move_type', 'in', ['out_invoice', 'out_refund']]], order: 'id desc', limit: n }),
    Promise.all([
      contar('sale.order', []), contar('sale.order', [['state', '=', 'sale']]), contar('sale.order', [['state', 'in', ['draft', 'sent']]]),
      contar('account.move', [['move_type', '=', 'out_invoice'], ['state', '=', 'posted']]),
      contar('account.move', [['move_type', '=', 'out_refund'], ['state', '=', 'posted']]),
      contar('stock.picking', []), contar('product.product', []), contar('account.payment', []),
      contar('account.move', [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['invoice_date', '>=', '2026-01-01']]),
    ]),
  ])
  const idsLineasSO = cotizaciones.flatMap((c: any) => c.order_line || [])
  const idsLineasF = facturas.flatMap((f: any) => f.invoice_line_ids || [])
  const [lineasSO, lineasF] = await Promise.all([
    idsLineasSO.length ? q('sale.order.line', 'read', { ids: idsLineasSO }) : [],
    idsLineasF.length ? q('account.move.line', 'read', { ids: idsLineasF }) : [],
  ])
  const camposSO = ['id', 'name', 'state', 'date_order', 'validity_date', 'commitment_date', 'partner_id', 'user_id', 'team_id', 'amount_untaxed', 'amount_tax', 'amount_total', 'invoice_status', 'invoice_ids', 'picking_ids', 'payment_term_id', 'pricelist_id', 'client_order_ref', 'note', 'origin', 'analytic_account_id', 'tag_ids', 'delivery_status']
  const camposLSO = ['order_id', 'product_id', 'name', 'product_uom_qty', 'qty_delivered', 'qty_invoiced', 'product_uom', 'price_unit', 'discount', 'tax_id', 'tax_ids', 'price_subtotal', 'price_total', 'analytic_distribution', 'display_type']
  const camposF = ['id', 'name', 'state', 'move_type', 'invoice_date', 'invoice_date_due', 'date', 'partner_id', 'journal_id', 'invoice_origin', 'ref', 'amount_untaxed', 'amount_tax', 'amount_total', 'amount_residual', 'payment_state', 'invoice_payment_term_id', 'invoice_user_id', 'narration', 'l10n_co_edi_type', 'reversed_entry_id']
  const camposLF = ['move_id', 'product_id', 'name', 'quantity', 'price_unit', 'discount', 'account_id', 'tax_ids', 'price_subtotal', 'price_total', 'analytic_distribution', 'display_type', 'sale_line_ids']
  return {
    conteos: {
      cotizaciones: conteos[0], confirmadas: conteos[1], borrador_o_enviadas: conteos[2], remisiones_publicadas: conteos[3],
      notas_credito: conteos[4], movimientos_inventario: conteos[5], productos: conteos[6], pagos: conteos[7], remisiones_2026: conteos[8],
    },
    camposCotizacion: cotizaciones[0] ? Object.keys(cotizaciones[0]).length : 0,
    cotizaciones: cotizaciones.map((c: any) => ({ ...recortar(c, camposSO), lineas: lineasSO.filter((l: any) => l.order_id?.[0] === c.id).map((l: any) => recortar(l, camposLSO)) })),
    remisiones: facturas.map((f: any) => ({ ...recortar(f, camposF), lineas: lineasF.filter((l: any) => l.move_id?.[0] === f.id).map((l: any) => recortar(l, camposLF)) })),
  }
}

// Acción 'muestra_compras' (15/12/2026, fase 3): cómo registra FC sus compras y pagos en 2026. Solo lee.
async function muestraCompras(quien: string, n: number) {
  const cfg = ODOO[quien]
  const clave = Deno.env.get(cfg.secreto)
  if (!clave) throw new Error(`Falta la clave API de Odoo de ${quien}.`)
  const q = (modelo: string, metodo: string, cuerpo: unknown) => odoo(cfg, clave, modelo, metodo, cuerpo).catch((e: Error) => ({ error: e.message }))
  const ANO = ['date', '>=', '2026-01-01'], PUB = ['state', '=', 'posted'], FC = ['move_type', '=', 'in_invoice']
  const contar = (modelo: string, domain: unknown[]) => q(modelo, 'search_count', { domain })
  const grupo = (modelo: string, domain: unknown[], groupby: string[], aggregates: string[]) => q(modelo, 'formatted_read_group', { domain, groupby, aggregates })
  const GASTO = ['|', '|', ['account_id.code', '=like', '5%'], ['account_id.code', '=like', '6%'], ['account_id.code', '=like', '7%']]
  const nombres = ['compras', 'comprasBorrador', 'notasCredito', 'conNumeroProveedor', 'conAdjunto', 'ordenesCompra', 'porEstadoPago', 'porQuien', 'porPlazo', 'cuentasEnCompras', 'lineasConProducto', 'lineasConImpuesto', 'gastoPorTipo', 'gastoSinCompra', 'pagosPorDiario', 'porPagar', 'diarios', 'ultimas', 'ultimosPagos']
  const r = await Promise.all([
    contar('account.move', [FC, PUB, ANO]),
    contar('account.move', [FC, ['state', '=', 'draft']]),
    contar('account.move', [['move_type', '=', 'in_refund'], PUB, ANO]),
    contar('account.move', [FC, PUB, ANO, ['ref', '!=', false]]),
    contar('account.move', [FC, PUB, ANO, ['message_main_attachment_id', '!=', false]]),
    contar('purchase.order', []),
    grupo('account.move', [FC, PUB, ANO], ['payment_state'], ['__count', 'amount_total:sum', 'amount_residual:sum']),
    grupo('account.move', [FC, PUB, ANO], ['create_uid'], ['__count']),
    grupo('account.move', [FC, PUB, ANO], ['invoice_payment_term_id'], ['__count']),
    grupo('account.move.line', [['move_id.move_type', '=', 'in_invoice'], ['parent_state', '=', 'posted'], ANO, ['display_type', '=', 'product']], ['account_id'], ['__count', 'balance:sum']),
    contar('account.move.line', [['move_id.move_type', '=', 'in_invoice'], ['parent_state', '=', 'posted'], ANO, ['display_type', '=', 'product'], ['product_id', '!=', false]]),
    contar('account.move.line', [['move_id.move_type', '=', 'in_invoice'], ['parent_state', '=', 'posted'], ANO, ['display_type', '=', 'product'], ['tax_ids', '!=', false]]),
    grupo('account.move.line', [['parent_state', '=', 'posted'], ANO, ...GASTO], ['move_type'], ['__count', 'balance:sum']),
    grupo('account.move.line', [['parent_state', '=', 'posted'], ANO, ['move_type', '=', 'entry'], ...GASTO], ['account_id', 'journal_id'], ['__count', 'balance:sum']),
    grupo('account.payment', [['payment_type', '=', 'outbound'], ANO], ['journal_id', 'partner_type'], ['__count', 'amount:sum']),
    grupo('account.move', [FC, PUB, ['amount_residual', '>', 0]], ['payment_state'], ['__count', 'amount_residual:sum', 'invoice_date:min']),
    q('account.journal', 'search_read', { domain: [], fields: ['name', 'code', 'type'] }),
    q('account.move', 'search_read', { domain: [FC, PUB], order: 'id desc', limit: n, fields: ['name', 'ref', 'invoice_date', 'invoice_date_due', 'date', 'partner_id', 'journal_id', 'amount_total', 'amount_tax', 'payment_state', 'narration', 'invoice_line_ids'] }),
    q('account.payment', 'search_read', { domain: [['payment_type', '=', 'outbound']], order: 'id desc', limit: n, fields: ['name', 'date', 'partner_id', 'amount', 'journal_id', 'memo', 'state', 'reconciled_bill_ids'] }),
  ])
  const out: Record<string, any> = Object.fromEntries(nombres.map((k, i) => [k, r[i]]))
  if (Array.isArray(out.ultimas)) {
    const ids = out.ultimas.flatMap((f: any) => f.invoice_line_ids || [])
    const lineas = ids.length ? await q('account.move.line', 'read', { ids, fields: ['move_id', 'name', 'product_id', 'quantity', 'price_unit', 'account_id', 'tax_ids', 'price_subtotal'] }) : []
    out.ultimas = out.ultimas.map((f: any) => ({ ...f, invoice_line_ids: undefined, lineas: Array.isArray(lineas) ? lineas.filter((l: any) => l.move_id?.[0] === f.id) : lineas }))
  }
  return out
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization')
    if (!auth) return responder({ error: 'No autorizado' }, 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: puede } = await userClient.rpc('ventas_puede_ver')
    if (puede !== true) return responder({ error: 'No tienes permiso para ver Finanzas.' }, 403)

    const { empresa, accion, n } = await req.json()
    if (!ODOO[empresa]) return responder({ error: 'Empresa inválida.' }, 400)
    if (accion === 'muestra_ventas') return responder(await muestraVentas(empresa, Math.min(Number(n) || 8, 30)))
    if (accion === 'muestra_compras') return responder(await muestraCompras(empresa, Math.min(Number(n) || 8, 30)))
    return responder({ empresa, cuentas: await plan(empresa) })
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo consultar Odoo.' }, 502)
  }
})

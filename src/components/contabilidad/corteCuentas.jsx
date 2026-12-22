// Cartera y Cuentas por pagar «a la fecha» (Angie, 17/12/2026): por fecha exacta, al cierre de un mes o de un año.
// Responde: ¿cuánto nos debían (o debíamos) ese día y hace cuánto? Se arma con los documentos del ERP, no con las
// vistas de saldo de hoy, para poder mirar hacia atrás:
//   - entra lo hecho hasta ese día; lo anulado después del corte todavía cuenta (ese día estaba vivo);
//   - un abono cuenta desde que se aplicó: si se aplicó al hacer el recibo/pago, desde su fecha; si fue un saldo a
//     favor (o anticipo) aplicado después, desde el día en que se aplicó.
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { hoy, nombreMes, ultimoDiaMes } from './comun'

const diaBogota = ts => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const vivoAl = (estado, anuladoAt, corte) => !estado.startsWith('anulad') || (anuladoAt && diaBogota(anuladoAt) > corte)
const redondo = n => Math.round(n * 100) / 100
// Día en que cuenta un abono: el del recibo/pago si se aplicó al hacerlo (misma hora), si no el día en que se aplicó
const diaAbono = (ap, doc) => Math.abs(Date.parse(ap.created_at) - Date.parse(doc.created_at)) < 36e5 ? doc.fecha
  : [doc.fecha, diaBogota(ap.created_at)].sort()[1]

// docs: tabla de facturas (remisiones o compras); pagos: tabla de recibos o egresos con sus aplicaciones
async function saldosAl(corte, { docs, campoAnuladaDoc, pagos, aplicaciones, campoDoc, extraDoc }) {
  const [d, p, cruces] = await Promise.all([
    fetchAllPages((a, b) => supabase.from(docs).select(`id, numero, odoo_nombre, fecha, vence, tercero_id, total, estado, ${campoAnuladaDoc}${extraDoc}`)
      .lte('fecha', corte).order('id').range(a, b)),
    fetchAllPages((a, b) => supabase.from(pagos).select(`id, numero, fecha, tercero_id, valor, estado, anulado_at, created_at, ${aplicaciones}(${campoDoc}, valor, created_at)`)
      .lte('fecha', corte).order('id').range(a, b)),
    fetchAllPages((a, b) => supabase.from('conta_cruces').select('id, fecha, estado, anulado_at, conta_cruce_aplicaciones(remision_id, compra_id, valor)')
      .lte('fecha', corte).order('id').range(a, b)),
  ])
  const abonado = new Map(), favores = []
  for (const x of p.data || []) {
    if (!vivoAl(x.estado, x.anulado_at, corte)) continue
    let usado = 0
    for (const ap of x[aplicaciones]) {
      if (diaAbono(ap, x) > corte) continue
      usado += Number(ap.valor)
      abonado.set(ap[campoDoc], (abonado.get(ap[campoDoc]) || 0) + Number(ap.valor))
    }
    const disponible = redondo(Number(x.valor) - usado)
    if (disponible > 0) favores.push({ ...x, disponible })
  }
  // Un cruce de cuentas también abona, desde su fecha
  for (const c of cruces.data || []) {
    if (!vivoAl(c.estado, c.anulado_at, corte)) continue
    for (const ap of c.conta_cruce_aplicaciones) if (ap[campoDoc]) abonado.set(ap[campoDoc], (abonado.get(ap[campoDoc]) || 0) + Number(ap.valor))
  }
  const pendientes = (d.data || []).filter(x => vivoAl(x.estado, x[campoAnuladaDoc], corte))
    .map(x => ({ ...x, saldo: redondo(Number(x.total) - (abonado.get(x.id) || 0)) })).filter(x => x.saldo > 0)
  return { pendientes, favores, error: d.error || p.error || cruces.error }
}

export const carteraAl = corte => saldosAl(corte, { docs: 'ventas_remisiones', campoAnuladaDoc: 'anulada_at', extraDoc: '',
  pagos: 'ventas_recibos', aplicaciones: 'ventas_recibo_aplicaciones', campoDoc: 'remision_id' })
export const porPagarAl = corte => saldosAl(corte, { docs: 'conta_compras', campoAnuladaDoc: 'anulada_at', extraDoc: ', factura',
  pagos: 'conta_egresos', aplicaciones: 'conta_egreso_aplicaciones', campoDoc: 'compra_id' })

// Corte que se escoge arriba de la lista; queda en la dirección (?modo=mes&mes=2026-11) para compartirlo o volver
export function useCorte() {
  const [params, setParams] = useSearchParams()
  const dia = hoy(), anioHoy = dia.slice(0, 4)
  const modo = params.get('modo') || 'fecha'
  const fecha = params.get('corte') || dia, mes = params.get('mes') || dia.slice(0, 7), anio = params.get('anio') || anioHoy
  const tope = f => (f > dia ? dia : f)  // el mes o el año en curso se ven a hoy
  const corte = modo === 'mes' ? tope(ultimoDiaMes(`${mes}-01`)) : modo === 'anio' ? tope(`${anio}-12-31`) : fecha
  const fijar = cambios => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(cambios)) v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }) }
  const meses = Array.from({ length: 24 }, (_, k) => { const t = Number(anioHoy) * 12 + Number(dia.slice(5, 7)) - 1 - k; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}` })
  const anios = [0, 1, 2, 3].map(k => String(Number(anioHoy) - k))
  const suelto = 'min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none text-feisen-texto focus:outline-none focus:border-feisen-azul'
  const filtros = (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div role="group" aria-label="Ver al corte de" className="inline-flex border border-feisen-borde rounded-lg p-0.5 bg-feisen-fondo">
        {[['fecha', 'Fecha'], ['mes', 'Mes'], ['anio', 'Año']].map(([v, t]) =>
          <button key={v} type="button" aria-pressed={modo === v} onClick={() => fijar({ modo: v === 'fecha' ? null : v })}
            className={`px-3 min-h-[40px] sm:min-h-[30px] text-[12.5px] rounded-md ${modo === v ? 'bg-white text-feisen-azul shadow-sm' : 'text-feisen-texto-2 hover:text-feisen-texto'}`}>{t}</button>)}
      </div>
      {modo === 'fecha' && <input type="date" aria-label="Al" className={suelto} value={fecha} max={dia} onChange={e => e.target.value && fijar({ corte: e.target.value === dia ? null : e.target.value })} />}
      {modo === 'mes' && <select aria-label="Al cierre de" className={suelto} value={mes} onChange={e => fijar({ mes: e.target.value })}>
        {meses.map((x, k) => <option key={x} value={x}>{nombreMes(`${x}-01`).replace(' de ', ' ').replace(/^./, c => c.toUpperCase())}{k === 0 ? ' (a hoy)' : ''}</option>)}</select>}
      {modo === 'anio' && <select aria-label="Al cierre de" className={suelto} value={anio} onChange={e => fijar({ anio: e.target.value })}>
        {anios.map(x => <option key={x} value={x}>{x}{x === anioHoy ? ' (a hoy)' : ''}</option>)}</select>}
    </div>
  )
  return { corte, esHoy: corte === dia, filtros }
}

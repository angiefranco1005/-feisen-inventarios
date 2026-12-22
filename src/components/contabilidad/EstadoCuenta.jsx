import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, mensajeError, numeroComprobante, pesos } from './comun'
import { accionFina } from './DetalleFino'

// Todo lo de un tercero como cliente (1305) y como proveedor (2205), en una ventana aparte. Dos vistas:
// «Estado de cuenta» (documentos y saldo, lo que se le puede enviar) y «Apuntes contables» (débito y crédito por cuenta).
// Saldo positivo: nos debe. Negativo: le debemos.
const RUTA = { remision: 'remisiones', recibo: 'recibos', compra: 'compras', egreso: 'pagos', cruce: 'cruces' }
const NOMBRE = { remision: 'Remisión', recibo: 'Pago recibido', compra: 'Compra', egreso: 'Pago hecho', cruce: 'Cruce de cuentas' }
const redondo = n => Math.round(n * 100) / 100
const Valor = ({ v }) => <span className={v < 0 ? 'text-feisen-rojo' : ''}>{pesos(v)}</span>
const deQuien = s => s > 0 ? `nos debe ${pesos(s)}` : s < 0 ? `le debemos ${pesos(-s)}` : 'a paz y salvo'
const th = 'px-2 first:pl-6 last:pr-6 pt-4 pb-2.5 font-normal whitespace-nowrap'
const td = 'px-2 first:pl-6 last:pr-6 py-2.5'

export default function EstadoCuenta() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const apuntes = params.get('ver') === 'apuntes'
  const anio = params.get('anio') || hoy().slice(0, 4)          // 'todo' = desde el principio
  const lado = params.get('lado') || ''                          // '' · cliente · proveedor (solo en apuntes)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [bajando, setBajando] = useState(false)
  const fijar = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }) }

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [t, l, r, c] = await Promise.all([
        supabase.from('conta_terceros').select('id, nombre, tipo_documento, numero_documento, dv').eq('id', id).maybeSingle(),
        fetchAllPages((d, h) => supabase.from('conta_lineas')
          .select('id, orden, detalle, debito, credito, cuenta:conta_cuentas!inner(codigo, nombre), comp:conta_comprobantes!inner(id, tipo, numero, odoo_nombre, fecha, concepto, estado, origen, origen_id, contabilizado_at)')
          .eq('tercero_id', id).eq('comp.estado', 'contabilizado').or('codigo.like.1305%,codigo.like.2205%', { referencedTable: 'cuenta' }).order('id').range(d, h)),
        fetchAllPages((d, h) => supabase.from('ventas_cartera').select('id, vence, saldo').eq('tercero_id', id).order('id').range(d, h)),
        fetchAllPages((d, h) => supabase.from('conta_por_pagar').select('id, vence, saldo, factura').eq('tercero_id', id).order('id').range(d, h)),
      ])
      if (!vivo) return
      const e = t.error || l.error || r.error || c.error
      setError(e ? mensajeError(e) : t.data ? '' : 'Este tercero no existe o no lo puedes ver.')
      const docs = new Map([...(r.data || []), ...(c.data || [])].map(x => [x.id, x]))
      setDatos({
        tercero: t.data,
        lineas: (l.data || []).map(x => ({ ...x, valor: Number(x.debito) - Number(x.credito), lado: x.cuenta.codigo.startsWith('1') ? 'cliente' : 'proveedor', doc: docs.get(x.comp.origen_id) }))
          .sort((a, b) => a.comp.fecha.localeCompare(b.comp.fecha) || (a.comp.contabilizado_at || '').localeCompare(b.comp.contabilizado_at || '') || a.orden - b.orden),
      })
    })()
    return () => { vivo = false }
  }, [id])
  const nombre = datos?.tercero?.nombre
  useEffect(() => { // la ventana lleva el nombre del tercero
    if (!nombre) return
    const antes = document.title
    document.title = `${nombre} · Estado de cuenta`
    return () => { document.title = antes }
  }, [nombre])

  const lineas = useMemo(() => datos?.lineas || [], [datos])
  const anios = [...new Set([hoy().slice(0, 4), ...lineas.map(l => l.comp.fecha.slice(0, 4))])].sort().reverse()
  const saldo = redondo(lineas.reduce((t, l) => t + l.valor, 0))
  const ambos = lineas.some(l => l.lado === 'cliente') && lineas.some(l => l.lado === 'proveedor')

  // Los renglones de la vista, con saldo corrido desde lo anterior al año escogido
  const { anterior, filas, debitos, creditos, final } = useMemo(() => {
    let base = lineas
    if (apuntes) base = lineas.filter(l => !lado || l.lado === lado)
    else { // un renglón por comprobante; un cruce entre cliente y proveedor queda en cero y no se muestra
      const m = new Map()
      for (const l of lineas) { const x = m.get(l.comp.id); m.set(l.comp.id, x ? { ...x, valor: redondo(x.valor + l.valor) } : l) }
      base = [...m.values()].filter(l => l.valor)
    }
    const viejas = anio === 'todo' ? [] : base.filter(l => l.comp.fecha.slice(0, 4) < anio)
    const delAnio = anio === 'todo' ? base : base.filter(l => l.comp.fecha.slice(0, 4) === anio)
    const anterior = redondo(viejas.reduce((t, l) => t + l.valor, 0))
    let s = anterior
    const filas = delAnio.map(l => { s = redondo(s + l.valor); return { ...l, saldo: s } })
    return { anterior, filas, final: s, debitos: redondo(delAnio.reduce((t, l) => t + Number(l.debito), 0)), creditos: redondo(delAnio.reduce((t, l) => t + Number(l.credito), 0)) }
  }, [lineas, apuntes, lado, anio])

  const numero = l => numeroComprobante(l.comp)
  const detalle = l => NOMBRE[l.comp.origen] ? `${NOMBRE[l.comp.origen]}${l.doc?.factura ? ` · factura ${l.doc.factura}` : ''}` : l.detalle || l.comp.concepto
  const ruta = l => !apuntes && RUTA[l.comp.origen] ? `/contabilidad/${RUTA[l.comp.origen]}/${l.comp.origen_id}` : `/contabilidad/comprobantes/${l.comp.id}`
  const vencida = l => l.doc && Number(l.doc.saldo) > 0 && l.doc.vence < hoy()
  const descargar = async tipo => { // 'pdf' o 'excel': llevan lo mismo que se ve
    setBajando(true); setError('')
    try {
      const d = { tercero: datos.tercero, anio, anterior, final, filas: filas.map(l => ({ fecha: l.comp.fecha, documento: numero(l), detalle: detalle(l), vence: l.doc?.vence, vencida: vencida(l), valor: l.valor, saldo: l.saldo })) }
      if (tipo === 'excel') (await import('../../utils/estadoCuentaExcel')).excelEstadoCuenta(d)
      else (await import('../../utils/estadoCuentaPDF')).pdfEstadoCuenta(d)
    } catch (e) { setError(mensajeError(e)) }
    setBajando(false)
  }

  if (!datos) return <Cargando />
  if (!datos.tercero) return <Aviso mensaje={error} />
  const pestana = (activa, ver, texto) => <button type="button" aria-pressed={activa} onClick={() => fijar('ver', ver)} className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${activa ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>{texto}</button>
  const hayAnterior = anterior !== 0

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">Contabilidad › Estado de cuenta</p>
      <Aviso mensaje={error} />
      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div className="min-w-0"><h1 className="text-xl font-normal tracking-tight text-feisen-texto break-words">{nombre}</h1>
            <p className="text-xs text-feisen-texto-2 tabular-nums">Al {fechaCorta(hoy())} · {deQuien(saldo)}</p></div>
          <div className="flex items-center gap-5">
            <select aria-label="Año" value={anio} onChange={e => fijar('anio', e.target.value)} className="min-h-[44px] sm:min-h-0 sm:py-1.5 sm:!text-[13px] bg-transparent border-0 text-feisen-texto-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-feisen-azul-suave rounded">
              {anios.map(a => <option key={a} value={a}>{a}</option>)}<option value="todo">Todos los años</option></select>
            {!apuntes && [['pdf', 'PDF'], ['excel', 'Excel']].map(([k, t]) => <button key={k} type="button" aria-label={`Descargar ${t}`} disabled={bajando || !lineas.length} onClick={() => descargar(k)} className={`${accionFina} !text-feisen-azul`}><FileDown size={15} /> {t}</button>)}
          </div>
        </div>
        <div role="group" aria-label="Vista" className="px-4 sm:px-6 pt-2 sm:pt-4 flex gap-6 border-b border-feisen-borde-suave">{pestana(!apuntes, '', 'Estado de cuenta')}{pestana(apuntes, 'apuntes', 'Apuntes contables')}</div>
        {apuntes && ambos && <div role="group" aria-label="Cuenta" className="px-4 sm:px-6 pt-1 sm:pt-3 flex gap-5 text-[13px]">
          {[['', 'Todo'], ['cliente', 'Como cliente'], ['proveedor', 'Como proveedor']].map(([k, t]) => <button key={t} type="button" aria-pressed={lado === k} onClick={() => fijar('lado', k)} className={`min-h-[44px] sm:min-h-0 ${lado === k ? 'text-feisen-azul' : 'text-feisen-texto-2 hover:text-feisen-texto'}`}>{t}</button>)}</div>}

        {filas.length === 0 && !hayAnterior ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{lineas.length ? `Sin movimientos en ${anio}.` : 'Todavía no tiene movimientos en el ERP. Aparecen solos con sus remisiones, recibos, compras y pagos.'}</p> : <>
          <div className="hidden sm:block overflow-x-auto"><table className="w-full text-[13px] text-feisen-texto tabular-nums">
            <thead className="text-[11px] text-feisen-texto-2 text-right"><tr>
              <th className={`${th} text-left`}>Fecha</th><th className={`${th} text-left w-1/2`}>Documento</th>
              {apuntes ? <><th className={`${th} text-left`}>Cuenta</th><th className={th}>Débito</th><th className={th}>Crédito</th></> : <><th className={th}>Fecha límite</th><th className={th}>Importe</th></>}<th className={th}>Saldo</th></tr></thead>
            <tbody className="text-right whitespace-nowrap">
              {hayAnterior && <tr className="border-t border-feisen-borde-suave text-feisen-texto-2"><td className={`${td} text-left`} colSpan={apuntes ? 5 : 4}>Saldo anterior</td><td className={td}><Valor v={anterior} /></td></tr>}
              {filas.map(l => (
                <tr key={l.id} className="border-t border-feisen-borde-suave hover:bg-feisen-fondo">
                  <td className={`${td} text-left text-feisen-texto-2`}>{fechaCorta(l.comp.fecha)}</td>
                  <td className={`${td} text-left whitespace-normal`}><Link className="text-feisen-azul hover:underline underline-offset-4 whitespace-nowrap" to={ruta(l)}>{numero(l)}</Link> <span className="text-feisen-texto-2">· {detalle(l)}</span></td>
                  {apuntes ? <><td className={`${td} text-left text-feisen-texto-2`} title={l.cuenta.nombre}>{l.cuenta.codigo} {l.lado === 'cliente' ? 'Cliente' : 'Proveedor'}</td><td className={td}>{Number(l.debito) ? pesos(l.debito) : ''}</td><td className={td}>{Number(l.credito) ? pesos(l.credito) : ''}</td></>
                    : <><td className={`${td} ${vencida(l) ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{l.doc ? fechaCorta(l.doc.vence) : ''}</td><td className={td}><Valor v={l.valor} /></td></>}
                  <td className={td}><Valor v={l.saldo} /></td></tr>))}
            </tbody>
            <tfoot className="text-right text-sm whitespace-nowrap"><tr className="border-t border-feisen-borde"><td className={`${td} text-left`} colSpan={apuntes ? 3 : 4}>{apuntes ? 'Total' : 'Saldo'}</td>{apuntes && <><td className={td}>{pesos(debitos)}</td><td className={td}>{pesos(creditos)}</td></>}<td className={td}><Valor v={final} /></td></tr></tfoot>
          </table></div>
          <ul className="sm:hidden text-[13px] tabular-nums divide-y divide-feisen-borde-suave">
            {hayAnterior && <li className="px-4 py-3 flex justify-between text-feisen-texto-2"><span>Saldo anterior</span><Valor v={anterior} /></li>}
            {filas.map(l => <li key={l.id}><Link to={ruta(l)} className="block px-4 py-3">
              <span className="flex justify-between gap-3"><span className="min-w-0 truncate"><span className="text-feisen-azul">{numero(l)}</span> <span className="text-feisen-texto-2">· {detalle(l)}</span></span><span className="shrink-0">{apuntes ? `${l.valor > 0 ? 'Débito' : 'Crédito'} ${pesos(Math.abs(l.valor))}` : <Valor v={l.valor} />}</span></span>
              <span className="mt-0.5 flex justify-between gap-3 text-xs text-feisen-texto-2"><span>{fechaCorta(l.comp.fecha)}{apuntes ? ` · ${l.lado}` : vencida(l) && <span className="text-feisen-rojo"> · venció {fechaCorta(l.doc.vence)}</span>}</span><span>Saldo <Valor v={l.saldo} /></span></span></Link></li>)}
            <li className="px-4 py-3 flex justify-between text-sm"><span>Saldo</span><Valor v={final} /></li>
          </ul></>}
      </div>
    </div>
  )
}

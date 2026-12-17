import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina } from '../shared/ui'
import {
  Cargando, Error, Selector, campo, etiqueta, fechaCorta, hoy, mensajeError, numeroComprobante, pesos,
  primerDiaMes, textoCuenta, textoTercero, ultimoDiaMes, useCentros, useCuentas, useTerceros,
} from './comun'

// Libro auxiliar: los movimientos de una cuenta (con sus subcuentas) y/o de un tercero en un
// rango de fechas, con saldo inicial y saldo corrido. Responde: ¿de dónde sale este saldo?
// Solo comprobantes contabilizados. Los filtros quedan en la dirección para poder volver.
export default function Auxiliar() {
  const [params, setParams] = useSearchParams()
  const { cuentas } = useCuentas()
  const { centros, nombreCentro } = useCentros()
  const { terceros } = useTerceros()
  const cuentaId = params.get('cuenta') || null
  const terceroId = params.get('tercero') || null
  const centro = params.get('centro') || ''               // código, o 'sin' = las líneas que no tienen
  const desde = params.get('desde') || primerDiaMes(hoy())
  const hasta = params.get('hasta') || ultimoDiaMes(hoy())
  const [lineas, setLineas] = useState([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const fijar = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }) }
  const cuenta = cuentas.find(c => c.id === cuentaId)
  const cuentaPorId = useMemo(() => Object.fromEntries(cuentas.map(c => [c.id, c])), [cuentas])
  const terceroPorId = useMemo(() => Object.fromEntries(terceros.map(t => [t.id, t])), [terceros])
  const opcionesCuenta = useMemo(() => cuentas.map(c => ({ id: c.id, texto: textoCuenta(c), detalle: c.acepta_movimiento ? undefined : 'Incluye todas sus subcuentas' })), [cuentas])
  const opcionesTercero = useMemo(() => terceros.map(t => ({ id: t.id, texto: textoTercero(t) })), [terceros])

  useEffect(() => {
    if (!cuentaId && !terceroId) { setLineas([]); return }
    if (cuentaId && !cuentas.length) return
    let vigente = true
    ;(async () => {
      setCargando(true); setError('')
      const ids = cuentaId ? cuentas.filter(c => c.codigo.startsWith(cuentaPorId[cuentaId]?.codigo ?? '~')).map(c => c.id) : null
      const { data, error } = await fetchAllPages((d, h) => {
        let q = supabase.from('conta_lineas')
          .select('id, cuenta_id, tercero_id, centro_costo, detalle, debito, credito, orden, comp:conta_comprobantes!inner(id, tipo, numero, odoo_nombre, fecha, concepto, estado)')
          .eq('comp.estado', 'contabilizado').lte('comp.fecha', hasta)
        if (ids) q = q.in('cuenta_id', ids)
        if (terceroId) q = q.eq('tercero_id', terceroId)
        if (centro) q = centro === 'sin' ? q.is('centro_costo', null) : q.eq('centro_costo', centro)
        return q.order('id').range(d, h)
      })
      if (!vigente) return
      setError(error ? mensajeError(error) : '')
      setLineas((data || []).sort((a, b) => a.comp.fecha.localeCompare(b.comp.fecha) || (a.comp.numero - b.comp.numero) || a.orden - b.orden))
      setCargando(false)
    })()
    return () => { vigente = false }
  }, [cuentaId, terceroId, centro, hasta, cuentas, cuentaPorId])

  const anteriores = lineas.filter(l => l.comp.fecha < desde)
  const delPeriodo = lineas.filter(l => l.comp.fecha >= desde)
  const saldoInicial = anteriores.reduce((s, l) => s + Number(l.debito) - Number(l.credito), 0)
  let corrido = saldoInicial
  const filas = delPeriodo.map(l => { corrido += Number(l.debito) - Number(l.credito); return { ...l, saldo: corrido } })
  const debitos = delPeriodo.reduce((s, l) => s + Number(l.debito), 0)
  const creditos = delPeriodo.reduce((s, l) => s + Number(l.credito), 0)
  const variasCuentas = !cuenta || !cuenta.acepta_movimiento

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Reportes" titulo="Libro auxiliar"
        subtitulo="Los movimientos de una cuenta o de un tercero, con el saldo línea por línea." />

      <div className="bg-white border border-feisen-borde rounded-xl p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1.3fr_150px_150px_150px]">
        <div><span className={etiqueta}>Cuenta</span>
          <Selector opciones={opcionesCuenta} valor={cuentaId} onCambiar={v => fijar('cuenta', v)} placeholder="Todas las cuentas" /></div>
        <div><span className={etiqueta}>Tercero</span>
          <Selector opciones={opcionesTercero} valor={terceroId} onCambiar={v => fijar('tercero', v)} placeholder="Todos los terceros" /></div>
        <label className="block"><span className={etiqueta}>Centro de costo</span>
          <select className={campo} value={centro} onChange={e => fijar('centro', e.target.value)}><option value="">Todos</option>{centros.map(c => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}<option value="sin">Sin centro</option></select></label>
        <label className="block"><span className={etiqueta}>Desde</span>
          <input type="date" className={campo} value={desde} onChange={e => e.target.value && fijar('desde', e.target.value)} /></label>
        <label className="block"><span className={etiqueta}>Hasta</span>
          <input type="date" className={campo} value={hasta} onChange={e => e.target.value && fijar('hasta', e.target.value)} /></label>
      </div>

      <Error mensaje={error} />

      {!cuentaId && !terceroId ? (
        <p className="bg-white border border-feisen-borde rounded-xl px-5 py-12 text-center text-sm text-feisen-texto-2">
          Escoge una cuenta, un tercero o los dos para ver sus movimientos. Una cuenta resumen (como 111001 Bancos) muestra todas sus subcuentas juntas.
        </p>
      ) : cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="grid grid-cols-3 divide-x divide-feisen-borde-suave border-b border-feisen-borde-suave">
            {[['Saldo inicial', saldoInicial], ['Débitos', debitos], ['Créditos', creditos]].map(([t, v]) => (
              <div key={t} className="px-4 py-3">
                <p className="text-xs uppercase tracking-wide text-feisen-texto-2">{t}</p>
                <p className="text-lg font-semibold tabular-nums text-feisen-texto">{pesos(v)}</p>
              </div>
            ))}
          </div>
          {filas.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-feisen-texto-2">No hay movimientos contabilizados entre el {fechaCorta(desde)} y el {fechaCorta(hasta)}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-feisen-texto-2 text-left">
                    <th className="px-4 py-2 font-medium">Fecha</th><th className="px-2 py-2 font-medium">Comprobante</th>
                    {variasCuentas && <th className="px-2 py-2 font-medium">Cuenta</th>}
                    {!terceroId && <th className="px-2 py-2 font-medium">Tercero</th>}
                    <th className="px-2 py-2 font-medium">Detalle</th>
                    <th className="px-2 py-2 font-medium text-right">Débito</th><th className="px-2 py-2 font-medium text-right">Crédito</th><th className="px-4 py-2 font-medium text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-feisen-borde-suave">
                  {filas.map(l => (
                    <tr key={l.id}>
                      <td className="px-4 py-2 tabular-nums text-feisen-texto-2 whitespace-nowrap">{fechaCorta(l.comp.fecha)}</td>
                      <td className="px-2 py-2 whitespace-nowrap"><Link to={`/contabilidad/comprobantes/${l.comp.id}`} className="text-feisen-azul font-medium">{numeroComprobante(l.comp)}</Link></td>
                      {variasCuentas && <td className="px-2 py-2 text-feisen-texto-2 whitespace-nowrap">{cuentaPorId[l.cuenta_id]?.codigo}</td>}
                      {!terceroId && <td className="px-2 py-2 text-feisen-texto-2 max-w-[180px] truncate">{terceroPorId[l.tercero_id]?.nombre || ''}</td>}
                      <td className="px-2 py-2 text-feisen-texto max-w-[260px] truncate">{l.detalle || l.comp.concepto}{l.centro_costo && <span className="block text-xs text-feisen-texto-2">{nombreCentro(l.centro_costo)}</span>}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{Number(l.debito) ? pesos(l.debito) : ''}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{Number(l.credito) ? pesos(l.credito) : ''}</td>
                      <td className="px-4 py-2 text-right tabular-nums font-medium text-feisen-texto">{pesos(l.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex justify-between px-4 py-3 bg-feisen-fondo border-t border-feisen-borde-suave text-sm">
            <span className="text-feisen-texto-2">Saldo al {fechaCorta(hasta)} <span className="text-xs">(débitos − créditos)</span></span>
            <span className="font-semibold tabular-nums text-feisen-texto">{pesos(saldoInicial + debitos - creditos)}</span>
          </div>
        </div>
      )}
    </div>
  )
}

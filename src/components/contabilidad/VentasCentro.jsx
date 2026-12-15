import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { EncabezadoPagina } from '../shared/ui'
import { Cargando, Error, campo, etiqueta, fechaCorta, hoy, mensajeError, pesos, primerDiaMes, ultimoDiaMes } from './comun'

// ¿Cuánto vendió cada centro de costo? Suma las cuentas de ingreso (clase 4) de lo contabilizado:
// remisiones y notas contables. Lo anulado no cuenta. Clic en una cuenta abre su auxiliar.
export default function VentasCentro() {
  const [params, setParams] = useSearchParams()
  const desde = params.get('desde') || primerDiaMes(hoy())
  const hasta = params.get('hasta') || ultimoDiaMes(hoy())
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const fijar = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }) }

  useEffect(() => {
    let vigente = true
    setCargando(true)
    supabase.rpc('conta_ventas_por_centro', { p_desde: desde, p_hasta: hasta }).then(({ data, error }) => {
      if (!vigente) return
      setError(error ? mensajeError(error) : ''); setFilas(data || []); setCargando(false)
    })
    return () => { vigente = false }
  }, [desde, hasta])

  const total = filas.reduce((s, f) => s + Number(f.valor), 0)
  const grupos = [...new Set(filas.map(f => f.centro))].map(centro => {
    const cuentas = filas.filter(f => f.centro === centro)
    return { centro, nombre: cuentas[0].nombre, cuentas, valor: cuentas.reduce((s, f) => s + Number(f.valor), 0) }
  }).sort((a, b) => (a.centro === null ? -1 : b.centro === null ? 1 : b.valor - a.valor)) // lo que no tiene centro va primero
  const parte = v => total > 0 ? `${(v / total * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %` : ''

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Reportes" titulo="Ventas por centro de costo" subtitulo="Cuánto vendió FC en cada centro, con las remisiones y las notas contables." />
      <div className="flex flex-wrap gap-3 items-end">
        <label className="block"><span className={etiqueta}>Desde</span>
          <input type="date" className={`${campo} !w-auto`} value={desde} onChange={e => e.target.value && fijar('desde', e.target.value)} /></label>
        <label className="block"><span className={etiqueta}>Hasta</span>
          <input type="date" className={`${campo} !w-auto`} value={hasta} onChange={e => e.target.value && fijar('hasta', e.target.value)} /></label>
      </div>
      <Error mensaje={error} />
      {cargando ? <Cargando /> : !error && (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {!grupos.length ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">No hay ventas contabilizadas entre el {fechaCorta(desde)} y el {fechaCorta(hasta)}. Aparecen aquí al hacer una remisión.</p> : <>
            <ul className="divide-y divide-feisen-borde-suave">
              {grupos.map(g => (
                <li key={g.centro || 'sin'} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`text-sm font-semibold ${g.centro ? 'text-feisen-texto' : 'text-feisen-rojo'}`}>{g.nombre} <span className="font-normal text-feisen-texto-2 tabular-nums">{parte(g.valor)}</span></span>
                    <span className="text-sm font-semibold tabular-nums text-feisen-texto shrink-0">{pesos(g.valor)}</span>
                  </div>
                  {g.cuentas.map(f => (
                    <Link key={f.cuenta_id} to={`/contabilidad/auxiliar?cuenta=${f.cuenta_id}&desde=${desde}&hasta=${hasta}`} className="min-h-[44px] sm:min-h-0 sm:py-1 flex items-center justify-between gap-3 text-xs text-feisen-texto-2 hover:text-feisen-azul">
                      <span>{f.cuenta} · {f.cuenta_nombre}</span><span className="tabular-nums shrink-0">{pesos(f.valor)}</span></Link>))}
                </li>))}
            </ul>
            <div className="flex justify-between px-4 py-3 bg-feisen-fondo border-t border-feisen-borde-suave text-sm font-semibold text-feisen-texto"><span>Total</span><span className="tabular-nums">{pesos(total)}</span></div>
          </>}
        </div>
      )}
    </div>
  )
}

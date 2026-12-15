import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { EncabezadoPagina } from '../shared/ui'
import { Cargando, Chip, Error, NIVELES_CUENTA, campo, etiqueta, fechaCorta, hoy, mensajeError, pesos, primerDiaMes, ultimoDiaMes } from './comun'

// Balance de prueba de FC en un rango de fechas: saldo inicial, débitos, créditos y saldo final de
// cada cuenta. Las cuentas padre suman lo de sus subcuentas (lo calcula conta_balance_prueba en la
// base). Responde: ¿cuadra la contabilidad y cuánto tiene cada cuenta? Clic en una cuenta abre su auxiliar.
export default function BalancePrueba() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const desde = params.get('desde') || primerDiaMes(hoy())
  const hasta = params.get('hasta') || ultimoDiaMes(hoy())
  const [nivel, setNivel] = useState(4)
  const [conCeros, setConCeros] = useState(false)
  const [filas, setFilas] = useState([])
  const [cuentas, setCuentas] = useState({})
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const fijar = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }) }

  const cargar = useCallback(async () => {
    setCargando(true)
    const [b, c] = await Promise.all([
      supabase.rpc('conta_balance_prueba', { p_desde: desde, p_hasta: hasta }),
      supabase.from('conta_cuentas').select('id, codigo'),
    ])
    setError(b.error ? mensajeError(b.error) : '')
    setFilas(b.data || [])
    setCuentas(Object.fromEntries((c.data || []).map(x => [x.codigo, x.id])))
    setCargando(false)
  }, [desde, hasta])
  useEffect(() => { cargar() }, [cargar])

  const vacia = f => !Number(f.saldo_inicial) && !Number(f.debitos) && !Number(f.creditos)
  const lista = useMemo(() => filas.filter(f => f.nivel <= nivel && (conCeros || !vacia(f))), [filas, nivel, conCeros])
  const clases = filas.filter(f => f.nivel === 1)
  const total = k => clases.reduce((s, f) => s + Number(f[k]), 0)
  const descuadre = Math.round(total('saldo_final') * 100) / 100
  const hayMovimientos = filas.some(f => !vacia(f))

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Reportes" titulo="Balance de prueba"
        subtitulo="Cuánto tiene cada cuenta de FC. Saldo = débitos − créditos: lo que es negativo tiene saldo crédito." />

      <div className="flex flex-wrap gap-3 items-end">
        <label className="block"><span className={etiqueta}>Desde</span>
          <input type="date" className={`${campo} w-auto`} value={desde} onChange={e => e.target.value && fijar('desde', e.target.value)} /></label>
        <label className="block"><span className={etiqueta}>Hasta</span>
          <input type="date" className={`${campo} w-auto`} value={hasta} onChange={e => e.target.value && fijar('hasta', e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5].map(n => <Chip key={n} activo={nivel === n} onClick={() => setNivel(n)}>Hasta {NIVELES_CUENTA[n].toLowerCase()}</Chip>)}
        <Chip activo={conCeros} onClick={() => setConCeros(v => !v)}>Ver cuentas sin movimiento</Chip>
      </div>

      <Error mensaje={error} />

      {cargando ? <Cargando /> : (
        <>
          {hayMovimientos && (descuadre === 0
            ? <p className="rounded-lg bg-feisen-azul-suave text-feisen-azul text-sm px-4 py-3">La contabilidad cuadra: débitos y créditos suman lo mismo al {fechaCorta(hasta)}.</p>
            : <p className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">No cuadra por {pesos(descuadre)}. Esto no debería pasar: avísale a sistemas.</p>)}
          <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
            {lista.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">No hay movimientos contabilizados hasta el {fechaCorta(hasta)}. Cuando se contabilice el primer comprobante, sus cuentas aparecen aquí.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-feisen-texto-2 text-left border-b border-feisen-borde-suave">
                      <th className="px-4 py-2 font-medium">Cuenta</th>
                      <th className="px-2 py-2 font-medium text-right">Saldo inicial</th><th className="px-2 py-2 font-medium text-right">Débitos</th>
                      <th className="px-2 py-2 font-medium text-right">Créditos</th><th className="px-4 py-2 font-medium text-right">Saldo final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-feisen-borde-suave">
                    {lista.map(f => (
                      <tr key={f.codigo} onClick={() => cuentas[f.codigo] && navigate(`/contabilidad/auxiliar?cuenta=${cuentas[f.codigo]}&desde=${desde}&hasta=${hasta}`)}
                        className={`cursor-pointer hover:bg-feisen-fondo ${f.nivel <= 2 ? 'font-semibold' : ''}`}>
                        <td className="px-4 py-2 text-feisen-texto" style={{ paddingLeft: 16 + (f.nivel - 1) * 12 }}>
                          <span className="tabular-nums text-feisen-texto-2 mr-2">{f.codigo}</span>{f.nombre}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{pesos(f.saldo_inicial)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{pesos(f.debitos)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{pesos(f.creditos)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-feisen-texto">{pesos(f.saldo_final)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-feisen-fondo border-t border-feisen-borde font-semibold">
                      <td className="px-4 py-3 text-feisen-texto">Total (debe dar $ 0)</td>
                      <td className="px-2 py-3 text-right tabular-nums">{pesos(total('saldo_inicial'))}</td>
                      <td className="px-2 py-3 text-right tabular-nums">{pesos(total('debitos'))}</td>
                      <td className="px-2 py-3 text-right tabular-nums">{pesos(total('creditos'))}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pesos(total('saldo_final'))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

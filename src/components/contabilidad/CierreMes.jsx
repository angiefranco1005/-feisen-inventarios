import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { EncabezadoPagina, useAviso } from '../shared/ui'
import { Lock, Unlock } from '../shared/iconos'
import { Cargando, Error, botonSecundario, fechaCorta, hoy, mensajeError, nombreMes } from './comun'

// Cierre de mes (solo nivel 'todo'). Un mes cerrado ya no admite comprobantes nuevos, ni
// contabilizar, ni anular: lo impide la base. Responde: ¿qué meses ya están cerrados y cuál
// tiene borradores pendientes antes de cerrar?
const MESES_A_MOSTRAR = 12

export default function CierreMes() {
  const { perfil } = useAuth()
  const [aviso, avisar] = useAviso()
  const [periodos, setPeriodos] = useState({})
  const [conteos, setConteos] = useState({})
  const [cargando, setCargando] = useState(true)
  const [trabajando, setTrabajando] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const [p, c] = await Promise.all([
      supabase.from('conta_periodos').select('*, quien:profiles(nombre)'),
      supabase.from('conta_comprobantes').select('fecha, estado'),
    ])
    setError(p.error || c.error ? mensajeError(p.error || c.error) : '')
    setPeriodos(Object.fromEntries((p.data || []).map(x => [x.mes.slice(0, 7), x])))
    const m = {}
    for (const x of c.data || []) {
      const k = x.fecha.slice(0, 7)
      m[k] ||= { borrador: 0, contabilizado: 0, anulado: 0 }
      m[k][x.estado]++
    }
    setConteos(m)
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  // Los últimos 12 meses, más cualquier mes con comprobantes o cerrado que sea más viejo
  const meses = useMemo(() => {
    const set = new Set(Object.keys(conteos).concat(Object.keys(periodos)))
    const [y, mm] = hoy().slice(0, 7).split('-').map(Number)
    for (let i = 0; i < MESES_A_MOSTRAR; i++) {
      const d = new Date(y, mm - 1 - i, 1)
      set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    }
    return [...set].sort().reverse()
  }, [conteos, periodos])

  const cambiar = async (mes, cerrar) => {
    const n = conteos[mes]?.borrador || 0
    if (cerrar && n && !window.confirm(`${nombreMes(mes)} tiene ${n} ${n === 1 ? 'borrador' : 'borradores'} sin contabilizar. Si cierras el mes, no se podrán contabilizar hasta reabrirlo. ¿Cerrar de todos modos?`)) return
    if (!cerrar && !window.confirm(`¿Reabrir ${nombreMes(mes)}? Se podrán volver a crear, contabilizar y anular comprobantes de ese mes.`)) return
    setTrabajando(mes); setError('')
    const { error } = await supabase.from('conta_periodos').upsert({
      mes: `${mes}-01`, cerrado: cerrar, cerrado_por: cerrar ? perfil?.id : null, cerrado_at: cerrar ? new Date().toISOString() : null,
    })
    setTrabajando(null)
    if (error) { setError(mensajeError(error)); return }
    await cargar()
    avisar(cerrar ? `${nombreMes(mes)} cerrado` : `${nombreMes(mes)} reabierto`)
  }

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad" titulo="Cierre de mes"
        subtitulo="Un mes cerrado queda congelado: nadie puede crear, contabilizar ni anular comprobantes con esa fecha." />
      <Error mensaje={error} />
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <ul className="divide-y divide-feisen-borde-suave">
            {meses.map(mes => {
              const p = periodos[mes]
              const c = conteos[mes] || { borrador: 0, contabilizado: 0, anulado: 0 }
              const cerrado = !!p?.cerrado
              return (
                <li key={mes} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${cerrado ? 'bg-feisen-azul-suave text-feisen-azul' : 'bg-feisen-fondo text-feisen-texto-2'}`}>
                    {cerrado ? <Lock size={16} /> : <Unlock size={16} />}
                  </span>
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-sm font-medium text-feisen-texto first-letter:uppercase">{nombreMes(mes)}</p>
                    <p className="text-xs text-feisen-texto-2">
                      {cerrado ? `Cerrado por ${p.quien?.nombre || '—'} el ${fechaCorta(p.cerrado_at)}` : 'Abierto'}
                      {' · '}{c.contabilizado} contabilizados
                    </p>
                  </div>
                  {c.borrador > 0 && (
                    <Link to={`/contabilidad/comprobantes?mes=${mes}`} className="rounded-md px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-700">
                      {c.borrador} {c.borrador === 1 ? 'borrador' : 'borradores'}
                    </Link>
                  )}
                  {cerrado
                    ? <button type="button" className={botonSecundario} disabled={trabajando === mes} onClick={() => cambiar(mes, false)}>Reabrir</button>
                    : <button type="button" className={botonSecundario} disabled={trabajando === mes} onClick={() => cambiar(mes, true)}>Cerrar mes</button>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {aviso}
    </div>
  )
}

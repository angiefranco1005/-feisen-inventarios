import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, useAtajoBuscar } from '../shared/ui'
import { ChevronRight, Plus } from '../shared/iconos'
import {
  Buscador, Cargando, Chip, Error, EstadoComprobante, botonPrincipal, campo, fechaCorta, hoy, mensajeError,
  nombreMes, numeroComprobante, pesos, primerDiaMes, ultimoDiaMes, usePermisoConta,
} from './comun'

// Comprobantes contables de FC (fase 1: notas contables y apertura). Responde: ¿qué se registró
// este mes y qué quedó en borrador sin contabilizar? Los borradores van primero porque son lo
// pendiente. Clic en uno abre el comprobante completo.
export default function Comprobantes() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { registra } = usePermisoConta()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const mes = params.get('mes') || hoy().slice(0, 7)
  const [estado, setEstado] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [filas, setFilas] = useState([])
  const [borradoresOtrosMeses, setBorradoresOtrosMeses] = useState([]) // [{ mes, n }]
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    setCargando(true)
    const desde = primerDiaMes(`${mes}-01`), hasta = ultimoDiaMes(`${mes}-01`)
    const [r, b] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('conta_comprobantes')
        .select('id, tipo, numero, odoo_nombre, fecha, concepto, estado, total, created_at, tercero:conta_terceros(nombre), conta_lineas(debito)')
        .gte('fecha', desde).lte('fecha', hasta).order('fecha', { ascending: false }).order('numero', { ascending: false }).range(d, h)),
      supabase.from('conta_comprobantes').select('fecha').eq('estado', 'borrador').or(`fecha.lt.${desde},fecha.gt.${hasta}`),
    ])
    setError(r.error ? mensajeError(r.error) : '')
    setFilas(r.data || [])
    const porMes = {}
    for (const x of b.data || []) porMes[x.fecha.slice(0, 7)] = (porMes[x.fecha.slice(0, 7)] || 0) + 1
    setBorradoresOtrosMeses(Object.entries(porMes).sort().map(([m, n]) => ({ mes: m, n })))
    setCargando(false)
  }, [mes])
  useEffect(() => { cargar() }, [cargar])

  const conteo = useMemo(() => {
    const m = { borrador: 0, contabilizado: 0, anulado: 0 }
    for (const f of filas) m[f.estado]++
    return m
  }, [filas])

  const lista = useMemo(() => filas
    .filter(f => !estado || f.estado === estado)
    .filter(f => coincideBusqueda(`${numeroComprobante(f)} ${f.concepto} ${f.tercero?.nombre || ''}`, busqueda))
    .sort((a, b) => (a.estado === 'borrador') === (b.estado === 'borrador') ? 0 : a.estado === 'borrador' ? -1 : 1),
  [filas, estado, busqueda])

  // En borrador el total aún no está guardado: se suma de las líneas
  const totalDe = f => f.estado === 'borrador' ? (f.conta_lineas || []).reduce((s, l) => s + Number(l.debito || 0), 0) : Number(f.total)
  const totalMes = filas.filter(f => f.estado === 'contabilizado').reduce((s, f) => s + Number(f.total), 0)

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad" titulo="Comprobantes"
        subtitulo="Notas contables y demás comprobantes de FC. Un borrador no cuenta hasta contabilizarlo.">
        {registra && <button type="button" className={botonPrincipal} onClick={() => navigate('/contabilidad/comprobantes/nuevo')}><Plus size={16} /> Nueva nota contable</button>}
      </EncabezadoPagina>

      <Error mensaje={error} />
      {borradoresOtrosMeses.length > 0 && (
        <div className="rounded-lg bg-amber-50 text-amber-800 text-sm px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Hay borradores sin contabilizar en otros meses:</span>
          {borradoresOtrosMeses.map(b => (
            <button key={b.mes} type="button" onClick={() => setParams({ mes: b.mes })} className="font-semibold underline underline-offset-2">
              {nombreMes(b.mes)} · {b.n}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <input type="month" aria-label="Mes" value={mes} onChange={e => e.target.value && setParams({ mes: e.target.value })} className={`${campo} w-auto`} />
        <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por número, concepto o tercero  ( / )" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip activo={!estado} onClick={() => setEstado(null)}>Todos · {filas.length}</Chip>
        {conteo.borrador > 0 && <Chip activo={estado === 'borrador'} onClick={() => setEstado(estado === 'borrador' ? null : 'borrador')}>Borradores · {conteo.borrador}</Chip>}
        <Chip activo={estado === 'contabilizado'} onClick={() => setEstado(estado === 'contabilizado' ? null : 'contabilizado')}>Contabilizados · {conteo.contabilizado}</Chip>
        {conteo.anulado > 0 && <Chip activo={estado === 'anulado'} onClick={() => setEstado(estado === 'anulado' ? null : 'anulado')}>Anulados · {conteo.anulado}</Chip>}
      </div>

      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-feisen-texto-2 space-y-2">
              <p>{busqueda || estado ? 'Ningún comprobante coincide con el filtro.' : 'No hay comprobantes este mes.'}</p>
              {registra && !busqueda && !estado && <p>Para registrar un ajuste, usa <b>Nueva nota contable</b>.</p>}
            </div>
          ) : (
            <ul className="divide-y divide-feisen-borde-suave">
              {lista.map(f => (
                <li key={f.id}>
                  <button type="button" onClick={() => navigate(`/contabilidad/comprobantes/${f.id}`)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-feisen-fondo">
                    <div className="w-24 shrink-0">
                      <p className={`text-sm font-semibold tabular-nums ${f.estado === 'anulado' ? 'line-through text-feisen-texto-2' : 'text-feisen-texto'}`}>{numeroComprobante(f)}</p>
                      <p className="text-xs text-feisen-texto-2 tabular-nums">{fechaCorta(f.fecha)}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-feisen-texto truncate">{f.concepto}</p>
                      <p className="text-xs text-feisen-texto-2 truncate">{f.tercero?.nombre || ' '}</p>
                    </div>
                    <EstadoComprobante estado={f.estado} />
                    <span className="w-32 text-right text-sm tabular-nums text-feisen-texto">{pesos(totalDe(f))}</span>
                    <ChevronRight size={16} className="text-gray-300 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {filas.length > 0 && (
            <div className="flex justify-between px-4 py-3 bg-feisen-fondo text-sm border-t border-feisen-borde-suave">
              <span className="text-feisen-texto-2">Total contabilizado del mes</span>
              <span className="font-semibold tabular-nums text-feisen-texto">{pesos(totalMes)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

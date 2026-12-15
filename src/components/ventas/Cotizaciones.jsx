import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, useAtajoBuscar } from '../shared/ui'
import { ChevronRight, Plus } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, fechaCorta, hoy, mensajeError, pesos } from '../contabilidad/comun'
import { Etiqueta, numeroCT, usePermisoVentas } from './comun'

// ¿Qué cotizaciones esperan algo? Las aprobadas sin despachar van primero: son ventas hechas que faltan por remisionar.
const FILTROS = [['despachar', 'Por despachar'], ['abierta', 'Abiertas'], ['despachada', 'Despachadas'], ['perdida', 'Perdidas']]
const PASO = 100

export function EstadoCotizacion({ estado }) {
  const [texto, tono] = { abierta: ['Abierta', 'neutro'], despachar: ['Por despachar', 'ambar'], aprobada: ['Aprobada', 'azul'], despachada: ['Despachada', 'azul'], cerrada: ['Cerrada incompleta', 'neutro'], perdida: ['Perdida', 'rojo'] }[estado] || [estado]
  return <Etiqueta tono={tono}>{texto}</Etiqueta>
}

export default function Cotizaciones() {
  const { registra } = usePermisoVentas()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [limite, setLimite] = useState(PASO)

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_cotizaciones')
      .select('id, numero, fecha, valida_hasta, estado, total, motivo_cierre, cliente:conta_terceros(nombre), creador:profiles!ventas_cotizaciones_creado_por_fkey(nombre), ventas_remisiones(total, estado)')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(c => {
      const remisionado = (c.ventas_remisiones || []).filter(r => r.estado === 'contabilizada').reduce((s, r) => s + Number(r.total), 0)
      const falta = Number(c.total) - remisionado
      return { ...c, falta, etapa: c.estado !== 'aprobada' ? c.estado : falta > 0.01 && !c.motivo_cierre ? 'despachar' : 'despachada' }
    }))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro])

  const lista = useMemo(() => filas.filter(c => (!filtro || c.etapa === filtro) && coincideBusqueda(`${numeroCT(c.numero)} ${c.numero} ${c.cliente?.nombre || ''} ${c.creador?.nombre || ''}`, busqueda)), [filas, filtro, busqueda])

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Ventas" titulo="Cotizaciones" subtitulo="Se cotiza, se aprueba y se despacha con una remisión.">
        {registra && <Link to="/ventas/cotizaciones/nueva" className={botonPrincipal}><Plus size={16} /> Nueva cotización</Link>}
      </EncabezadoPagina>
      <Aviso mensaje={error} />
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por número, cliente o asesor  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todas · {filas.length}</Chip>
        {FILTROS.map(([k, n]) => <Chip key={k} activo={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>{n} · {filas.filter(c => c.etapa === k).length}</Chip>)}
      </div>
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0
            ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{filas.length ? 'Ninguna cotización coincide con el filtro.' : 'Todavía no hay cotizaciones. Haz la primera con «Nueva cotización»: escoges cliente, nivel de precio y productos.'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.slice(0, limite).map(c => (
              <li key={c.id}>
                <Link to={`/ventas/cotizaciones/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-feisen-texto truncate">{c.cliente?.nombre || '—'}</p>
                    <p className="text-xs text-feisen-texto-2 truncate">{numeroCT(c.numero)} · {fechaCorta(c.fecha)}{c.creador?.nombre ? ` · ${c.creador.nombre}` : ''}
                      {c.etapa === 'abierta' && c.valida_hasta && c.valida_hasta < hoy() && <span className="text-amber-700"> · venció el {fechaCorta(c.valida_hasta)}</span>}</p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-3 shrink-0">
                    <EstadoCotizacion estado={c.motivo_cierre ? 'cerrada' : c.etapa} />
                    <span className="sm:w-36 text-right text-sm font-semibold tabular-nums text-feisen-texto">{pesos(c.total)}</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300 shrink-0" />
                </Link>
              </li>))}</ul>}
          {lista.length > limite && <button type="button" className="w-full py-3 text-sm font-medium text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}
    </div>
  )
}

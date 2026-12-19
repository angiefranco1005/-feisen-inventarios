import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { coincideBusqueda } from '../../utils/busqueda'
import { useAtajoBuscar } from '../shared/ui'
import { Cargando, Error as Aviso, mensajeError } from '../contabilidad/comun'
import { fechaBreve } from '../contabilidad/ListaFina'

// ¿Cómo les fue a los clientes con su pedido? Encuesta por WhatsApp (Kapso) 7 días después de la factura de
// Odoo Feisen o la remisión del ERP; la manda y recibe la función postventa-whatsapp. Aquí solo se lee.
// Estilo de lista fina (letra fina, líneas delgadas, color solo donde avisa: Mal en rojo, Regular en ámbar).
const CALIF = { bien: '😊 Bien', regular: '😐 Regular', mal: '😞 Mal' }
const TONO = { regular: 'text-amber-700', mal: 'text-feisen-rojo' }
const ORIGEN = { odoo_factura: 'Feisen', erp_remision: 'FC', prueba: 'Prueba' }
const FILTROS = [
  ['sin', 'Sin responder', r => r.estado === 'enviado'],
  ['bien', 'Bien', r => r.calificacion === 'bien'],
  ['regular', 'Regular', r => r.calificacion === 'regular'],
  ['mal', 'Mal', r => r.calificacion === 'mal'],
  ['obs', 'Con observación', r => !!r.observacion],
  ['error', 'No enviadas', r => r.estado === 'error' || r.estado === 'sin_telefono'],
]
const GRID = 'sm:grid-cols-[minmax(0,.8fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,2.6fr)]'
const pct = (a, b) => b ? `${Math.round((a / b) * 100)} %` : '—'

export default function Postventa() {
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [verPruebas, setVerPruebas] = useState(false)

  const cargar = useCallback(async () => {
    const r = await fetchAllPages((d, h) => supabase.from('postventa_encuestas')
      .select('id, origen, documento, fecha_documento, cliente, contacto, estado, calificacion, observacion, enviado_at, calificado_at, observado_at, error, es_prueba, created_at')
      .order('created_at', { ascending: false }).range(d, h))
    setError(r.error ? mensajeError(r.error) : '')
    setFilas(r.data || [])
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const hayPruebas = filas.some(r => r.es_prueba)
  const base = useMemo(() => filas
    .filter(r => verPruebas || !r.es_prueba)
    .filter(r => coincideBusqueda(`${r.cliente || ''} ${r.contacto || ''} ${r.documento || ''} ${r.observacion || ''}`, busqueda)), [filas, verPruebas, busqueda])
  const lista = base.filter(FILTROS.find(f => f[0] === filtro)?.[2] || (() => true))

  const enviadas = base.filter(r => r.enviado_at).length
  const respondidas = base.filter(r => r.calificacion).length
  const buenas = base.filter(r => r.calificacion === 'bien').length
  const resumen = [`${enviadas} ${enviadas === 1 ? 'enviada' : 'enviadas'}`, `${pct(respondidas, enviadas)} respondió`, `${pct(buenas, respondidas)} contentos`]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 min-h-[36px]">
        <p className="text-xs text-gray-400">Ventas › Postventa</p>
        {hayPruebas && <label className="flex items-center gap-2 text-xs text-feisen-texto-2 cursor-pointer min-h-[44px] sm:min-h-0">
          <input type="checkbox" checked={verPruebas} onChange={e => setVerPruebas(e.target.checked)} className="accent-feisen-azul" />Ver pruebas</label>}
      </div>
      <Aviso mensaje={error} />
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Postventa</h1>
              <p className="text-xs text-feisen-texto-2 tabular-nums">{resumen.map((t, i) => <span key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{t}</span></span>)}</p>
            </div>
            <input ref={buscarRef} type="search" aria-label="Buscar en Postventa" placeholder="Cliente, documento u observación" value={busqueda} onChange={e => setBusqueda(e.target.value)}
              className="w-full sm:w-64 min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul" />
          </div>
          <div role="group" aria-label="Respuesta" className="px-4 sm:px-6 pt-2 sm:pt-4 flex gap-5 sm:gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-feisen-borde-suave">
            {[[null, 'Todas', () => true], ...FILTROS].map(([k, n, cumple]) => (
              <button key={n} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${filtro === k ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {n} <span className="ml-0.5 text-gray-400 tabular-nums">{base.filter(cumple).length}</span></button>))}
          </div>
          {lista.length === 0 ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{base.length
            ? 'Ninguna encuesta coincide con lo que filtraste.'
            : 'Todavía no se ha enviado ninguna encuesta. Saldrán solas 7 días después de cada factura de Feisen o remisión de FC, cuando se active el número de WhatsApp de Feisen.'}</p> : <>
            <div aria-hidden="true" className={`hidden sm:grid ${GRID} gap-4 px-6 pt-4 pb-2.5 text-[11px] text-feisen-texto-2`}>
              <span>Enviada</span><span>Cliente</span><span>Venta</span><span>Calificación</span><span>Observación</span></div>
            <ul className="divide-y divide-feisen-borde-suave sm:border-t border-feisen-borde-suave">{lista.map(r => {
              const fecha = (r.enviado_at || r.created_at).slice(0, 10)
              const noSalio = r.estado === 'error' || r.estado === 'sin_telefono'
              return (
                <li key={r.id} className={`grid grid-cols-[minmax(0,1fr)_auto] ${GRID} gap-x-2 sm:gap-x-4 gap-y-0.5 items-baseline px-4 sm:px-6 py-3 text-[13px] text-feisen-texto`}>
                  <span className="order-3 sm:order-none text-xs sm:text-[13px] text-feisen-texto-2 tabular-nums whitespace-nowrap">{fechaBreve(fecha)}</span>
                  <span className="order-1 sm:order-none min-w-0">
                    <span className="block truncate" title={r.cliente}>{r.cliente || '—'}</span>
                    {r.contacto && <span className="block text-xs text-feisen-texto-2 truncate">{r.contacto}</span>}
                  </span>
                  <span className="order-4 sm:order-none text-xs sm:text-[13px] text-feisen-texto-2 truncate">
                    {[ORIGEN[r.origen], r.documento].filter(Boolean).join(' · ')}</span>
                  <span className={`order-2 sm:order-none text-right sm:text-left whitespace-nowrap ${noSalio ? 'text-feisen-rojo' : TONO[r.calificacion] || (r.calificacion ? '' : 'text-gray-400')}`}>
                    {CALIF[r.calificacion] || (noSalio ? (r.estado === 'sin_telefono' ? 'Sin celular' : 'No salió') : 'Sin responder')}</span>
                  <span className={`order-5 col-span-2 sm:col-span-1 text-feisen-texto-2 whitespace-pre-line break-words ${r.observacion ? '' : 'hidden sm:block'}`} title={noSalio ? r.error || '' : undefined}>
                    {r.observacion || (noSalio && r.error ? <span className="text-gray-400">{r.error}</span> : <span className="text-gray-300">—</span>)}</span>
                </li>)
            })}</ul></>}
        </div>
      )}
    </div>
  )
}

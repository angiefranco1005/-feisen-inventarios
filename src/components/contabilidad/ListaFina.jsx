import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { coincideBusqueda } from '../../utils/busqueda'
import { useAtajoBuscar } from '../shared/ui'
import { Cargando, Error as Aviso, botonPrincipal, hoy, nombreMes, pesos } from './comun'

// Lista de documentos en columnas (el estilo que escogió Angie el 15/12/2026): letra fina, líneas delgadas y color
// solo donde avisa algo. La usan remisiones, recibos, compras, pagos y cotizaciones.
// Columnas: documento, fecha, persona, detalle (solo pantallas anchas), valor y una última que dice qué falta.
const PASO = 100
const CINCO = 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.3fr)]'
const SEIS = `${CINCO} lg:grid-cols-[minmax(0,1fr)_minmax(0,.9fr)_minmax(0,2.2fr)_minmax(0,1.7fr)_minmax(0,1.2fr)_minmax(0,1.3fr)]`
const TONOS = { rojo: 'text-feisen-rojo', ambar: 'text-amber-700', gris: 'text-gray-400' }
export const botonFino = `${botonPrincipal} !font-medium !text-[13px] min-h-[44px] sm:min-h-0 sm:!py-2`

// «15 dic»; el año solo si no es el actual, o si se pide (conAnio === true)
export const fechaBreve = (iso, conAnio) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...((conAnio === true || iso.slice(0, 4) !== hoy().slice(0, 4)) && { year: 'numeric' }) }).replace(/ de /g, ' ').replace('.', '')

// filtros: [[clave, nombre, cumple]] · columnas: { persona, detalle?, ultima } (títulos)
// fila: r => ({ numero, persona, detalle?, marca?, valor, ultima: { texto, movil?, tono? }, apagada? })
// resumen: filas que cuentan => [textos] · abrir: r => … o enlace: r => ruta
export default function ListaFina({ modulo, titulo, todas = 'Todas', accion, filas, cargando, error, filtros, buscarEn, placeholder, columnas, fila, resumen, abrir, enlace, vacio, sinCoincidencias }) {
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [mes, setMes] = useState('') // AAAA-MM; vacío = todas las fechas
  const [limite, setLimite] = useState(PASO)
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro, mes])

  const meses = useMemo(() => [...new Set(filas.map(r => r.fecha.slice(0, 7)))].sort().reverse(), [filas])
  // Lo que cumple la búsqueda y el mes; las pestañas cuentan sobre esto
  const base = filas.filter(r => r.fecha.startsWith(mes) && coincideBusqueda(buscarEn(r), busqueda))
  const lista = base.filter(filtros.find(f => f[0] === filtro)?.[2] || (() => true))
  const grid = columnas.detalle ? SEIS : CINCO

  return (
    <>
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">{modulo}</p>{accion}</div>
      <Aviso mensaje={error} />
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h1 className="text-xl font-normal tracking-tight text-feisen-texto">{titulo}</h1>
              <p className="text-xs text-feisen-texto-2 tabular-nums">{[`${lista.length} ${lista.length === 1 ? 'documento' : 'documentos'}`, ...resumen(lista)].map((t, i) => <span key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{t}</span></span>)}</p>
            </div>
            <div className="flex items-center gap-4 sm:gap-5 w-full sm:w-auto">
              <input ref={buscarRef} type="search" aria-label={`Buscar en ${titulo}`} placeholder={placeholder} value={busqueda} onChange={e => setBusqueda(e.target.value)}
                className="flex-1 min-w-0 sm:w-52 min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul" />
              <select aria-label="Fecha" value={mes} onChange={e => setMes(e.target.value)} className="min-h-[44px] sm:min-h-0 sm:py-1.5 sm:!text-[13px] bg-transparent border-0 text-feisen-texto-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-feisen-azul-suave rounded">
                <option value="">Todas las fechas</option>
                {meses.map(m => <option key={m} value={m}>{nombreMes(m).replace(/^./, c => c.toUpperCase()).replace(' de ', ' ')}</option>)}
              </select>
            </div>
          </div>
          <div role="group" aria-label="Estado" className="px-4 sm:px-6 pt-2 sm:pt-4 flex gap-5 sm:gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-feisen-borde-suave">
            {[[null, todas, () => true], ...filtros].map(([k, n, cumple]) => (
              <button key={n} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${filtro === k ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {n} <span className="ml-0.5 text-gray-400 tabular-nums">{base.filter(cumple).length}</span></button>))}
          </div>
          {lista.length === 0 ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{filas.length ? sinCoincidencias : vacio}</p> : <>
            <div aria-hidden="true" className={`hidden sm:grid ${grid} gap-4 px-6 pt-4 pb-2.5 text-[11px] text-feisen-texto-2`}>
              <span>Documento</span><span>Fecha</span><span>{columnas.persona}</span>{columnas.detalle && <span className="hidden lg:block">{columnas.detalle}</span>}<span className="text-right">Valor</span><span className="text-right">{columnas.ultima}</span></div>
            <ul className="divide-y divide-feisen-borde-suave sm:border-t border-feisen-borde-suave">{lista.slice(0, limite).map(r => {
              const f = fila(r), tono = f.apagada ? '' : TONOS[f.ultima.tono] || ''
              // Celular: persona y valor arriba; documento, fecha y lo que falta abajo. Computador: las columnas.
              const clase = `w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] ${grid} gap-x-2 sm:gap-x-4 gap-y-0.5 items-baseline px-4 sm:px-6 py-3 text-[13px] hover:bg-feisen-fondo ${f.apagada ? 'text-gray-400' : 'text-feisen-texto'}`
              const celdas = <>
                <span className={`order-3 sm:order-none text-xs sm:text-[13px] tabular-nums whitespace-nowrap ${f.apagada ? '' : 'text-feisen-azul'}`}>{f.numero}{f.marca}</span>
                <span className={`order-4 sm:order-none text-xs sm:text-[13px] truncate ${f.apagada ? '' : 'text-feisen-texto-2'}`}>{fechaBreve(r.fecha)}{f.detalle && <span className="sm:hidden"> · {f.detalle}</span>}</span>
                <span className="order-1 sm:order-none col-span-2 sm:col-span-1 truncate" title={f.persona}>{f.persona || '—'}</span>
                {columnas.detalle && <span className={`hidden lg:block truncate ${f.apagada ? '' : 'text-feisen-texto-2'}`} title={f.detalle}>{f.detalle}</span>}
                <span className="order-2 sm:order-none text-right tabular-nums whitespace-nowrap">{pesos(f.valor)}</span>
                <span className={`order-5 sm:order-none text-right text-xs sm:text-[13px] tabular-nums whitespace-nowrap ${tono}`}>{f.ultima.movil && <span className="sm:hidden">{f.ultima.movil} </span>}{f.ultima.texto}</span>
              </>
              return <li key={r.id}>{enlace ? <Link to={enlace(r)} className={clase}>{celdas}</Link> : <button type="button" onClick={() => abrir(r)} className={clase}>{celdas}</button>}</li>
            })}</ul></>}
          {lista.length > limite && <button type="button" className="w-full min-h-[44px] text-[13px] text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}
    </>
  )
}

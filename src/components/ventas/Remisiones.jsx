import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, botonPrincipal, botonSecundario, etiqueta, fechaCorta, hoy, mensajeError, nombreMes, pesos, useCentros } from '../contabilidad/comun'
import { Etiqueta, numeroCT, numeroRC, numeroRM, textoCantidad, usePermisoVentas } from './comun'
import Historial from '../contabilidad/Historial'
import ModalMotivo from './ModalMotivo'
import { descargarRemision } from './descargarPDF'

// ¿Qué se ha despachado y qué falta por pagar? Las remisiones se hacen desde la cotización aprobada.
const PASO = 100
const FILTROS = [
  ['pendientes', 'Por cobrar', r => r.estado === 'contabilizada' && r.saldo > 0],
  ['vencidas', 'Vencidas', r => r.estado === 'contabilizada' && r.saldo > 0 && r.vence < hoy()],
  ['pagadas', 'Pagadas', r => r.estado === 'contabilizada' && r.saldo <= 0],
  ['anuladas', 'Anuladas', r => r.estado === 'anulada'],
]
// «15 dic»; el año solo si no es el actual
const fechaBreve = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...(iso.slice(0, 4) !== hoy().slice(0, 4) && { year: 'numeric' }) }).replace(/ de /g, ' ').replace('.', '')
const COLUMNAS = 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.3fr)]'

export function EstadoPago({ estado, saldo, vence }) {
  if (estado === 'anulada') return <Etiqueta tono="rojo">Anulada</Etiqueta>
  if (Number(saldo) <= 0) return <Etiqueta tono="azul">Pagada</Etiqueta>
  return vence < hoy() ? <Etiqueta tono="rojo">Vencida</Etiqueta> : <Etiqueta tono="ambar">Por cobrar</Etiqueta>
}

export default function Remisiones() {
  const [params, setParams] = useSearchParams()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [mes, setMes] = useState('') // AAAA-MM; vacío = todas las fechas
  const [limite, setLimite] = useState(PASO)

  const cargar = useCallback(async () => {
    const [r, s] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('ventas_remisiones').select('id, numero, fecha, vence, estado, total, cliente:conta_terceros(nombre), cotizacion:ventas_cotizaciones(numero)').order('numero', { ascending: false }).range(d, h)),
      fetchAllPages((d, h) => supabase.from('ventas_cartera').select('id, saldo').order('id').range(d, h)),
    ])
    const saldos = Object.fromEntries((s.data || []).map(x => [x.id, Number(x.saldo)]))
    setError(r.error || s.error ? mensajeError(r.error || s.error) : '')
    setFilas((r.data || []).map(x => ({ ...x, saldo: saldos[x.id] ?? 0 })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro, mes])

  const meses = useMemo(() => [...new Set(filas.map(r => r.fecha.slice(0, 7)))].sort().reverse(), [filas])
  // Lo que cumple la búsqueda y el mes; las pestañas de estado cuentan sobre esto
  const base = useMemo(() => filas.filter(r => r.fecha.startsWith(mes)
    && coincideBusqueda(`${numeroRM(r.numero)} RM-${r.fecha.slice(0, 4)}-${String(r.numero).padStart(5, '0')} ${r.cliente?.nombre || ''} ${numeroCT(r.cotizacion?.numero)}`, busqueda)), [filas, mes, busqueda])
  const lista = useMemo(() => base.filter(FILTROS.find(f => f[0] === filtro)?.[2] || (() => true)), [base, filtro])
  const vivas = lista.filter(r => r.estado === 'contabilizada') // las anuladas no suman
  const suma = k => vivas.reduce((t, r) => t + Number(r[k]), 0)
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">Contabilidad › Clientes</p>
      <Aviso mensaje={error} />
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Remisiones</h1>
              <p className="text-xs text-feisen-texto-2 tabular-nums">{lista.length} {lista.length === 1 ? 'documento' : 'documentos'} · <span className="whitespace-nowrap">{pesos(suma('total'))}</span> · <span className="whitespace-nowrap">por cobrar {pesos(suma('saldo'))}</span></p>
            </div>
            <div className="flex items-center gap-4 sm:gap-5 w-full sm:w-auto">
              <input ref={buscarRef} type="search" aria-label="Buscar remisión" placeholder="Número o cliente" value={busqueda} onChange={e => setBusqueda(e.target.value)}
                className="flex-1 min-w-0 sm:w-52 min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul" />
              <select aria-label="Fecha" value={mes} onChange={e => setMes(e.target.value)} className="min-h-[44px] sm:min-h-0 sm:py-1.5 sm:!text-[13px] bg-transparent border-0 text-feisen-texto-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-feisen-azul-suave rounded">
                <option value="">Todas las fechas</option>
                {meses.map(m => <option key={m} value={m}>{nombreMes(m).replace(/^./, c => c.toUpperCase()).replace(' de ', ' ')}</option>)}
              </select>
            </div>
          </div>
          <div role="group" aria-label="Estado" className="px-4 sm:px-6 pt-2 sm:pt-4 flex gap-5 sm:gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-feisen-borde-suave">
            {[[null, 'Todas', () => true], ...FILTROS].map(([k, n, cumple]) => (
              <button key={n} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${filtro === k ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {n} <span className="ml-0.5 text-gray-400 tabular-nums">{base.filter(cumple).length}</span></button>))}
          </div>
          {lista.length === 0
            ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{filas.length ? 'Ninguna remisión coincide con lo que filtraste.' : <>Todavía no hay remisiones. Abre una <Link className="text-feisen-azul" to="/ventas/cotizaciones">cotización</Link> aprobada y usa «Hacer remisión».</>}</p>
            : <>
              <div aria-hidden="true" className={`hidden sm:grid ${COLUMNAS} gap-4 px-6 pt-4 pb-2.5 text-[11px] text-feisen-texto-2`}><span>Documento</span><span>Fecha</span><span>Cliente</span><span className="text-right">Valor</span><span className="text-right">Por cobrar</span></div>
              <ul className="divide-y divide-feisen-borde-suave sm:border-t border-feisen-borde-suave">{lista.slice(0, limite).map(r => {
                const anulada = r.estado === 'anulada', debe = !anulada && r.saldo > 0, vencida = debe && r.vence < hoy()
                // Celular: cliente y valor arriba; documento, fecha y saldo abajo. Computador: las cinco columnas.
                return (
                  <li key={r.id}><button type="button" onClick={() => abrir(r.id)}
                    className={`w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] ${COLUMNAS} gap-x-2 sm:gap-x-4 gap-y-0.5 items-baseline px-4 sm:px-6 py-3 text-[13px] hover:bg-feisen-fondo ${anulada ? 'text-gray-400' : 'text-feisen-texto'}`}>
                    <span className={`order-3 sm:order-none text-xs sm:text-[13px] tabular-nums ${anulada ? '' : 'text-feisen-azul'}`}>{numeroRM(r.numero)}</span>
                    <span className={`order-4 sm:order-none text-xs sm:text-[13px] ${anulada ? '' : 'text-feisen-texto-2'}`}>{fechaBreve(r.fecha)}</span>
                    <span className="order-1 sm:order-none col-span-2 sm:col-span-1 truncate" title={r.cliente?.nombre}>{r.cliente?.nombre || '—'}</span>
                    <span className="order-2 sm:order-none text-right tabular-nums whitespace-nowrap">{pesos(r.total)}</span>
                    <span className={`order-5 sm:order-none text-right text-xs sm:text-[13px] tabular-nums whitespace-nowrap ${vencida ? 'text-feisen-rojo' : debe ? '' : 'text-gray-400'}`}>
                      {debe ? <><span className="sm:hidden">{vencida ? 'Vencida ' : 'Debe '}</span>{pesos(r.saldo)}</> : anulada ? 'Anulada' : 'Pagada'}</span>
                  </button></li>)
              })}</ul></>}
          {lista.length > limite && <button type="button" className="w-full py-3 text-[13px] text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}
      {params.get('ver') && <DetalleRemision key={params.get('ver')} id={params.get('ver')} onCerrar={() => abrir(null)} onAnulada={async () => { await cargar(); abrir(null); avisar('Remisión anulada') }} />}
      {aviso}
    </div>
  )
}

// Panel de una remisión. Lo usan Contabilidad › Clientes (Remisiones y Cartera) y el comprobante RM.
export function DetalleRemision({ id, onCerrar, onAnulada }) {
  const { anulaRemision, registra } = usePermisoVentas()
  const { puedeRuta } = useAuth()
  const { nombreCentro } = useCentros()
  const [r, setR] = useState(null)
  const [error, setError] = useState('')
  const [anulando, setAnulando] = useState(false)
  useEffect(() => {
    let vivo = true
    supabase.from('ventas_remisiones')
      .select('*, cliente:conta_terceros(nombre, numero_documento, dv, direccion, ciudad), cotizacion:ventas_cotizaciones(id, numero), creador:profiles!ventas_remisiones_creado_por_fkey(nombre), anulador:profiles!ventas_remisiones_anulada_por_fkey(nombre), ventas_remision_lineas(*), ventas_recibo_aplicaciones(id, valor, recibo:ventas_recibos(numero, fecha, estado))')
      .eq('id', id).maybeSingle().then(({ data, error }) => { if (vivo) { setR(data); setError(error ? mensajeError(error) : data ? '' : 'Esta remisión no existe o no la puedes ver.') } })
    return () => { vivo = false }
  }, [id])

  const pagos = (r?.ventas_recibo_aplicaciones || []).filter(a => a.recibo?.estado === 'contabilizado')
  const saldo = r ? Number(r.total) - pagos.reduce((s, a) => s + Number(a.valor), 0) : 0
  return (
    <PanelLateral etiqueta="Remisión" onCerrar={onCerrar} encabezado={<>
      <h2 className="text-lg font-semibold text-feisen-texto flex items-center gap-2">{r ? numeroRM(r.numero) : 'Remisión'} {r && <EstadoPago estado={r.estado} saldo={saldo} vence={r.vence} />}</h2>
      {r && <p className="text-sm text-feisen-texto-2">{r.cliente?.nombre}{r.cliente?.numero_documento ? ` · ${r.cliente.numero_documento}` : ''}</p>}
    </>}>
      <Aviso mensaje={error} />
      {!r ? !error && <Cargando /> : <>
        {r.estado === 'anulada' && <p className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">Anulada por {r.anulador?.nombre || '—'} el {fechaCorta(r.anulada_at)}: {r.motivo_anulacion}</p>}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className={etiqueta}>Fecha</dt><dd>{fechaCorta(r.fecha)}</dd></div>
          <div><dt className={etiqueta}>Vence</dt><dd>{r.vence === r.fecha ? 'De contado' : fechaCorta(r.vence)}</dd></div>
          <div><dt className={etiqueta}>Cotización</dt><dd>{puedeRuta('/ventas/cotizaciones') ? <Link className="text-feisen-azul font-medium" to={`/ventas/cotizaciones/${r.cotizacion_id}`}>{numeroCT(r.cotizacion?.numero)}</Link> : numeroCT(r.cotizacion?.numero)}</dd></div>
          <div><dt className={etiqueta}>Hecha por</dt><dd>{r.creador?.nombre || '—'}</dd></div>
          {r.notas && <div className="col-span-2"><dt className={etiqueta}>Notas</dt><dd>{r.notas}</dd></div>}
        </dl>
        <section>
          <h3 className={etiqueta}>Productos</h3>
          <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave text-sm">
            {[...r.ventas_remision_lineas].sort((a, b) => a.orden - b.orden).map(l => (
              <li key={l.id} className="py-2 flex justify-between gap-3"><div className="min-w-0"><p className="text-feisen-texto">{l.descripcion}</p>
                <p className="text-xs text-feisen-texto-2 tabular-nums">{textoCantidad(l.cantidad)} × {pesos(l.precio_unitario)}{Number(l.descuento) ? ` − ${textoCantidad(l.descuento)} %` : ''}{l.centro_costo && ` · ${nombreCentro(l.centro_costo)}`}</p></div>
                <span className="tabular-nums shrink-0">{pesos(l.subtotal)}</span></li>))}
          </ul>
          <div className="flex justify-between py-2 text-sm font-semibold tabular-nums"><span>Total</span><span>{pesos(r.total)}</span></div>
          {pagos.map(a => <div key={a.id} className="flex justify-between py-1 text-sm text-feisen-texto-2 tabular-nums"><span>{numeroRC(a.recibo.numero)} · {fechaCorta(a.recibo.fecha)}</span><span>− {pesos(a.valor)}</span></div>)}
          {r.estado === 'contabilizada' && <div className="flex justify-between py-2 text-sm font-semibold tabular-nums border-t border-feisen-borde-suave"><span>Falta por pagar</span><span>{pesos(saldo)}</span></div>}
        </section>
        <div className="flex flex-wrap justify-end gap-2">
          {puedeRuta('/contabilidad/comprobantes') && <Link className={botonSecundario} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>}
          {anulaRemision && onAnulada && r.estado === 'contabilizada' && <button type="button" className={`${botonSecundario} text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
          <button type="button" className={botonPrincipal} onClick={() => descargarRemision(r).catch(e => setError(mensajeError(e)))}><FileDown size={16} /> Descargar PDF</button>
        </div>
        <Historial documento="remision" id={r.id} version={r} puedeNota={registra} />
      </>}
      {anulando && <ModalMotivo titulo={`Anular ${numeroRM(r.numero)}`} boton="Anular remisión" explicacion="También se anula su asiento, y lo despachado vuelve a quedar pendiente en la cotización."
        onAnular={motivo => supabase.rpc('ventas_anular_remision', { p_remision: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={onAnulada} />}
    </PanelLateral>
  )
}

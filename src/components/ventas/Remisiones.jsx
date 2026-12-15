import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, botonPrincipal, botonSecundario, etiqueta, fechaCorta, hoy, mensajeError, pesos, useCentros } from '../contabilidad/comun'
import { Etiqueta, sumar, numeroCT, numeroRC, numeroRM, textoCantidad, usePermisoVentas } from './comun'
import ListaFina from '../contabilidad/ListaFina'
import Historial from '../contabilidad/Historial'
import ModalMotivo from './ModalMotivo'
import { descargarRemision } from './descargarPDF'

// ¿Qué se ha despachado y qué falta por pagar? Las remisiones se hacen desde la cotización aprobada.
const FILTROS = [
  ['pendientes', 'Por cobrar', r => r.estado === 'contabilizada' && r.saldo > 0],
  ['vencidas', 'Vencidas', r => r.estado === 'contabilizada' && r.saldo > 0 && r.vence < hoy()],
  ['pagadas', 'Pagadas', r => r.estado === 'contabilizada' && r.saldo <= 0],
  ['anuladas', 'Anuladas', r => r.estado === 'anulada'],
]

export function EstadoPago({ estado, saldo, vence }) {
  if (estado === 'anulada') return <Etiqueta tono="rojo">Anulada</Etiqueta>
  if (Number(saldo) <= 0) return <Etiqueta tono="azul">Pagada</Etiqueta>
  return vence < hoy() ? <Etiqueta tono="rojo">Vencida</Etiqueta> : <Etiqueta tono="ambar">Por cobrar</Etiqueta>
}

export default function Remisiones() {
  const [params, setParams] = useSearchParams()
  const [aviso, avisar] = useAviso()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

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

  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Clientes" titulo="Remisiones" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número o cliente"
        buscarEn={r => `${numeroRM(r.numero)} RM-${r.fecha.slice(0, 4)}-${String(r.numero).padStart(5, '0')} ${r.cliente?.nombre || ''} ${numeroCT(r.cotizacion?.numero)}`}
        columnas={{ persona: 'Cliente', ultima: 'Por cobrar' }} abrir={r => abrir(r.id)}
        resumen={l => { const vivas = l.filter(r => r.estado === 'contabilizada'); return [pesos(sumar(vivas, 'total')), `por cobrar ${pesos(sumar(vivas, 'saldo'))}`] }}
        fila={r => {
          const anulada = r.estado === 'anulada', vencida = r.vence < hoy()
          return { numero: numeroRM(r.numero), persona: r.cliente?.nombre, valor: r.total, apagada: anulada,
            ultima: anulada ? { texto: 'Anulada' } : r.saldo > 0 ? { texto: pesos(r.saldo), movil: vencida ? 'Vencida' : 'Debe', tono: vencida && 'rojo' } : { texto: 'Pagada', tono: 'gris' } }
        }}
        sinCoincidencias="Ninguna remisión coincide con lo que filtraste."
        vacio={<>Todavía no hay remisiones. Abre una <Link className="text-feisen-azul" to="/ventas/cotizaciones">cotización</Link> aprobada y usa «Hacer remisión».</>} />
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

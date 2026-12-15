import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, mensajeError, pesos, useCentros } from '../contabilidad/comun'
import { sumar, numeroCT, numeroRC, numeroRM, textoCantidad, usePermisoVentas } from './comun'
import ListaFina from '../contabilidad/ListaFina'
import { BotonRegistro, useAlVolver } from '../contabilidad/VentanaRegistro'
import { Acciones, CabezaFina, Datos, NotaAnulado, Renglon, SeccionFina, accionFina, accionPrincipal, accionRoja, enlaceFino } from '../contabilidad/DetalleFino'
import Historial from '../contabilidad/Historial'
import ModalMotivo from './ModalMotivo'
import { descargarRemision } from './descargarPDF'

// ¿Qué se ha despachado y qué falta por pagar? Las remisiones salen de una cotización aprobada (NuevaRemision.jsx, en otra ventana).
const FILTROS = [
  ['pendientes', 'Por cobrar', r => r.estado === 'contabilizada' && r.saldo > 0],
  ['vencidas', 'Vencidas', r => r.estado === 'contabilizada' && r.saldo > 0 && r.vence < hoy()],
  ['pagadas', 'Pagadas', r => r.estado === 'contabilizada' && r.saldo <= 0],
  ['anuladas', 'Anuladas', r => r.estado === 'anulada'],
]

// En qué va el pago: [texto, tono]
const enQueVa = ({ estado, vence }, saldo) => estado === 'anulada' ? ['Anulada', 'rojo'] : saldo <= 0 ? ['Pagada'] : vence < hoy() ? ['Vencida', 'rojo'] : ['Por cobrar']

export default function Remisiones() {
  const { registra } = usePermisoVentas()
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
  useAlVolver(cargar)

  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Clientes" titulo="Remisiones" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número o cliente"
        accion={registra && <BotonRegistro a="/contabilidad/remisiones/nueva">Nueva remisión</BotonRegistro>}
        buscarEn={r => `${numeroRM(r.numero)} RM-${r.fecha.slice(0, 4)}-${String(r.numero).padStart(5, '0')} ${r.cliente?.nombre || ''} ${numeroCT(r.cotizacion?.numero)}`}
        columnas={{ persona: 'Cliente', ultima: 'Por cobrar' }} abrir={r => abrir(r.id)}
        resumen={l => { const vivas = l.filter(r => r.estado === 'contabilizada'); return [pesos(sumar(vivas, 'total')), `por cobrar ${pesos(sumar(vivas, 'saldo'))}`] }}
        fila={r => {
          const anulada = r.estado === 'anulada', vencida = r.vence < hoy()
          return { numero: numeroRM(r.numero), persona: r.cliente?.nombre, valor: r.total, apagada: anulada,
            ultima: anulada ? { texto: 'Anulada' } : r.saldo > 0 ? { texto: pesos(r.saldo), movil: vencida ? 'Vencida' : 'Debe', tono: vencida && 'rojo' } : { texto: 'Pagada', tono: 'gris' } }
        }}
        sinCoincidencias="Ninguna remisión coincide con lo que filtraste."
        vacio="Todavía no hay remisiones. Hazlas con «Nueva remisión», desde una cotización aprobada." />
      {params.get('ver') && <DetalleRemision key={params.get('ver')} id={params.get('ver')} onCerrar={() => abrir(null)} onAnulada={async () => { await cargar(); abrir(null); avisar('Remisión anulada') }} />}
      {aviso}
    </div>
  )
}

// Todo lo de una remisión, para el panel y el PDF
export const CAMPOS_REMISION = '*, cliente:conta_terceros(nombre, numero_documento, dv, direccion, ciudad), cotizacion:ventas_cotizaciones(id, numero), creador:profiles!ventas_remisiones_creado_por_fkey(nombre), anulador:profiles!ventas_remisiones_anulada_por_fkey(nombre), ventas_remision_lineas(*), ventas_recibo_aplicaciones(id, valor, recibo:ventas_recibos(numero, fecha, estado))'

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
      .select(CAMPOS_REMISION)
      .eq('id', id).maybeSingle().then(({ data, error }) => { if (vivo) { setR(data); setError(error ? mensajeError(error) : data ? '' : 'Esta remisión no existe o no la puedes ver.') } })
    return () => { vivo = false }
  }, [id])

  const pagos = (r?.ventas_recibo_aplicaciones || []).filter(a => a.recibo?.estado === 'contabilizado')
  const saldo = r ? Number(r.total) - pagos.reduce((s, a) => s + Number(a.valor), 0) : 0
  return (
    <PanelLateral etiqueta="Remisión" onCerrar={onCerrar} encabezado={r
      ? <CabezaFina tipo="Remisión" estado={enQueVa(r, saldo)[0]} tono={enQueVa(r, saldo)[1]} numero={numeroRM(r.numero)} valor={pesos(r.total)} persona={`${r.cliente?.nombre || '—'}${r.cliente?.numero_documento ? ` · ${r.cliente.numero_documento}` : ''}`} />
      : <CabezaFina tipo="Remisión" />}>
      <Aviso mensaje={error} />
      {!r ? !error && <Cargando /> : <>
        {r.estado === 'anulada' && <NotaAnulado>Anulada por {r.anulador?.nombre || '—'} el {fechaCorta(r.anulada_at)}: {r.motivo_anulacion}</NotaAnulado>}
        <Datos datos={[
          ['Fecha', fechaCorta(r.fecha)], ['Vence', r.vence === r.fecha ? 'De contado' : fechaCorta(r.vence)],
          ['Cotización', puedeRuta('/ventas/cotizaciones') ? <Link className={enlaceFino} to={`/ventas/cotizaciones/${r.cotizacion_id}`}>{numeroCT(r.cotizacion?.numero)}</Link> : numeroCT(r.cotizacion?.numero)],
          ['Hecha por', r.creador?.nombre || '—'], r.notas && ['Notas', r.notas, true],
        ]} />
        <SeccionFina titulo="Productos">
          {[...r.ventas_remision_lineas].sort((a, b) => a.orden - b.orden).map(l => (
            <Renglon key={l.id} valor={pesos(l.subtotal)} detalle={`${textoCantidad(l.cantidad)} × ${pesos(l.precio_unitario)}${Number(l.descuento) ? ` − ${textoCantidad(l.descuento)} %` : ''}${l.centro_costo ? ` · ${nombreCentro(l.centro_costo)}` : ''}`}>{l.descripcion}</Renglon>))}
          <Renglon total={r.estado === 'anulada' || !pagos.length} valor={pesos(r.total)}>Total</Renglon>
          {pagos.map(a => <Renglon key={a.id} gris valor={`− ${pesos(a.valor)}`}>{numeroRC(a.recibo.numero)} · {fechaCorta(a.recibo.fecha)}</Renglon>)}
          {r.estado === 'contabilizada' && pagos.length > 0 && <Renglon total valor={pesos(saldo)}>Falta por pagar</Renglon>}
        </SeccionFina>
        <Acciones>
          {puedeRuta('/contabilidad/comprobantes') && <Link className={`${accionFina} mr-auto`} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>}
          {anulaRemision && onAnulada && r.estado === 'contabilizada' && <button type="button" className={accionRoja} onClick={() => setAnulando(true)}>Anular</button>}
          <button type="button" className={accionPrincipal} onClick={() => descargarRemision(r).catch(e => setError(mensajeError(e)))}><FileDown size={16} /> Descargar PDF</button>
        </Acciones>
        <Historial documento="remision" id={r.id} version={r} puedeNota={registra} />
      </>}
      {anulando && <ModalMotivo titulo={`Anular ${numeroRM(r.numero)}`} boton="Anular remisión" explicacion="También se anula su asiento, y lo despachado vuelve a quedar pendiente en la cotización."
        onAnular={motivo => supabase.rpc('ventas_anular_remision', { p_remision: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={onAnulada} />}
    </PanelLateral>
  )
}

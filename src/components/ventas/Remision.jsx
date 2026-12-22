import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { useAviso } from '../shared/ui'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, mensajeError, pesos, useCentros } from '../contabilidad/comun'
import { Renglon, enlaceFino } from '../contabilidad/DetalleFino'
import FormatoDocumento, { Anulado, CAMPOS_PERSONA, Persona, RecienRegistrado, Resumen, Tarjeta, TarjetaNotas, botonAncho, botonAnchoSecundario, tarjeta, useDocumento } from '../contabilidad/FormatoDocumento'
import Historial from '../contabilidad/Historial'
import { Etiqueta, numeroCT, numeroRC, numeroRM, textoCantidad, usePermisoVentas } from './comun'
import { CAMPOS_CRUCES, crucesDe, numeroCR, sumaCruces } from '../contabilidad/comunCruces'
import ModalMotivo from './ModalMotivo'
import { descargarRemision } from './descargarPDF'

// Todo lo de una remisión, para la página y el PDF
const CAMPOS = `*, cliente:conta_terceros(${CAMPOS_PERSONA}), cotizacion:ventas_cotizaciones(id, numero), creador:profiles!ventas_remisiones_creado_por_fkey(nombre), anulador:profiles!ventas_remisiones_anulada_por_fkey(nombre), ventas_remision_lineas(*), ventas_recibo_aplicaciones(id, valor, recibo:ventas_recibos(id, numero, fecha, estado)), ${CAMPOS_CRUCES}`

export default function Remision() {
  const { id } = useParams()
  const { anulaRemision, registra } = usePermisoVentas()
  const { puedeRuta } = useAuth()
  const { nombreCentro } = useCentros()
  const [aviso, avisar] = useAviso()
  const [anulando, setAnulando] = useState(false)
  const [bajando, setBajando] = useState(false)
  const { doc: r, error, setError, recargar } = useDocumento(id, i => supabase.from('ventas_remisiones').select(CAMPOS).eq('id', i).maybeSingle())
  const formato = { volver: '/contabilidad/remisiones', lista: 'Remisiones', sobre: 'Remisión' }
  if (!r) return <FormatoDocumento {...formato} numero="Remisión">{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>

  const pagos = r.ventas_recibo_aplicaciones.filter(a => a.recibo?.estado === 'contabilizado')
  const pagado = Number(r.odoo_abonado || 0) + sumaCruces(r) + pagos.reduce((s, a) => s + Number(a.valor), 0)  // lo abonado en Odoo cuenta (traídas de Odoo)
  const cruces = crucesDe(r)
  const saldo = Math.round((Number(r.total) - pagado) * 100) / 100
  const anulada = r.estado === 'anulada', pagada = saldo <= 0, vencida = !anulada && !pagada && r.vence < hoy()
  const lineas = [...r.ventas_remision_lineas].sort((a, b) => a.orden - b.orden)
  const veContabilidad = puedeRuta('/contabilidad/comprobantes')
  const pdf = async () => {
    setBajando(true); setError('')
    try { await descargarRemision(r) } catch (e) { setError(mensajeError(e)) }
    setBajando(false)
  }

  return (
    <FormatoDocumento {...formato} numero={numeroRM(r.numero, r.odoo_nombre)} persona={r.cliente?.nombre} antes={<RecienRegistrado numero={numeroRM(r.numero, r.odoo_nombre)} />}
      estado={<Etiqueta tono={anulada || vencida ? 'rojo' : pagada ? 'azul' : 'neutro'}>{anulada ? 'Anulada' : pagada ? 'Pagada' : vencida ? 'Vencida' : 'Por cobrar'}</Etiqueta>}
      etapas={!anulada && [['Cotizada', r.cotizacion_id ? numeroCT(r.cotizacion?.numero) : 'En Odoo', true], ['Despachada', fechaCorta(r.fecha), true], ['Pagada', pagada ? 'Completa' : pagado > 0 ? 'En parte' : 'Pendiente', pagada]]}
      lateral={<>
        <Resumen valor={r.total} datos={[['Hecha por', r.creador?.nombre || '—'], ['Fecha', fechaCorta(r.fecha)], ['Vence', r.vence === r.fecha ? 'De contado' : fechaCorta(r.vence)], !anulada && pagado > 0 && ['Pagado', pesos(pagado)], !anulada && !pagada && ['Por cobrar', pesos(saldo)],
          r.cotizacion_id ? ['Cotización', puedeRuta('/ventas/cotizaciones') ? <Link className={enlaceFino} to={`/ventas/cotizaciones/${r.cotizacion_id}`}>{numeroCT(r.cotizacion?.numero)}</Link> : numeroCT(r.cotizacion?.numero)] : ['Viene de', 'Odoo FC (saldo pendiente al traerla)'],
          veContabilidad && ['Asiento', <Link className={enlaceFino} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>]]}>
          <Aviso mensaje={error} />
          <button type="button" className={botonAncho} disabled={bajando} onClick={pdf}><FileDown size={16} /> {bajando ? 'Un momento…' : 'Descargar PDF'}</button>
          {!anulada && !pagada && puedeRuta('/contabilidad/recibos/nuevo') && <Link target="_blank" className={botonAnchoSecundario} to={`/contabilidad/recibos/nuevo?cliente=${r.tercero_id}&remision=${r.id}`}>Registrar pago</Link>}
          {anulaRemision && !anulada && <button type="button" className={`${botonAnchoSecundario} !text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
        </Resumen>
        <Historial documento="remision" id={r.id} version={r} puedeNota={registra} className={`${tarjeta} p-4`} />
      </>}>
      {anulada && <Anulado por={r.anulador?.nombre} fecha={r.anulada_at} motivo={r.motivo_anulacion} />}
      <Tarjeta><Persona titulo="Cliente" nombre={r.cliente?.nombre} tercero={r.cliente} /></Tarjeta>
      <Tarjeta titulo={<>Productos<span className="font-normal text-feisen-texto-2"> · {lineas.length}</span></>} className="!py-1">
        {lineas.map(l => <Renglon key={l.id} valor={pesos(l.subtotal)} detalle={`${textoCantidad(l.cantidad)} × ${pesos(l.precio_unitario)}${Number(l.descuento) ? ` − ${textoCantidad(l.descuento)} %` : ''}${l.centro_costo ? ` · ${nombreCentro(l.centro_costo)}` : ''}`}>{l.descripcion}</Renglon>)}
      </Tarjeta>
      {!anulada && <Tarjeta titulo="Pagos" className="!py-1">
        {pagos.map(a => <Renglon key={a.id} valor={pesos(a.valor)}>{veContabilidad ? <Link className={enlaceFino} to={`/contabilidad/recibos/${a.recibo.id}`}>{numeroRC(a.recibo.numero)}</Link> : numeroRC(a.recibo.numero)} <span className="text-feisen-texto-2">· {fechaCorta(a.recibo.fecha)}</span></Renglon>)}
        {cruces.map(a => <Renglon key={a.id} valor={pesos(a.valor)}>{veContabilidad ? <Link className={enlaceFino} to={`/contabilidad/cruces/${a.cruce.id}`}>{numeroCR(a.cruce.numero)}</Link> : numeroCR(a.cruce.numero)} <span className="text-feisen-texto-2">· {fechaCorta(a.cruce.fecha)} · cruce de cuentas</span></Renglon>)}
        {pagada ? <Renglon gris>No debe nada.</Renglon> : <Renglon total={pagos.length + cruces.length > 0} valor={pesos(saldo)}>Falta por pagar</Renglon>}
      </Tarjeta>}
      <TarjetaNotas texto={r.notas} />
      {anulando && <ModalMotivo titulo={`Anular ${numeroRM(r.numero, r.odoo_nombre)}`} boton="Anular remisión" explicacion={cruces.length ? `Está en el cruce de cuentas ${numeroCR(cruces[0].cruce.numero)}. Anula primero el cruce y después anula esta remisión.` : 'También se anula su asiento, y lo despachado vuelve a quedar pendiente en la cotización.'}
        onAnular={motivo => supabase.rpc('ventas_anular_remision', { p_remision: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={async () => { await recargar(); setAnulando(false); avisar('Remisión anulada') }} />}
      {aviso}
    </FormatoDocumento>
  )
}

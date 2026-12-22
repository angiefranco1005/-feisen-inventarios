import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Paperclip } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, pesos, textoCuenta, useCentros, usePermisoConta } from './comun'
import { Renglon, accionFina, enlaceFino } from './DetalleFino'
import FormatoDocumento, { Anulado, CAMPOS_PERSONA, Persona, RecienRegistrado, Resumen, Tarjeta, TarjetaNotas, botonAncho, botonAnchoSecundario, tarjeta, useDocumento } from './FormatoDocumento'
import Historial from './Historial'
import { CAMPOS_COMPRA, conSaldo, vencida } from './Compras'
import { TIPOS_SOPORTE, enlaceSoporte, numeroCE, numeroCP, redondear, subirSoporte } from './comunCompras'
import { numeroCR } from './comunCruces'
import { Etiqueta } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'

const CAMPOS = `${CAMPOS_COMPRA}, persona:conta_terceros(${CAMPOS_PERSONA}), creador:profiles!conta_compras_creado_por_fkey(nombre), anulador:profiles!conta_compras_anulada_por_fkey(nombre)`

export default function Compra() {
  const { id } = useParams()
  const { registra } = usePermisoConta()
  const { nombreCentro } = useCentros()
  const [aviso, avisar] = useAviso()
  const [anulando, setAnulando] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const archivoRef = useRef(null)
  const { doc: c, error, setError, recargar } = useDocumento(id, i => supabase.from('conta_compras').select(CAMPOS).eq('id', i).maybeSingle(), conSaldo)
  const formato = { volver: '/contabilidad/compras', lista: 'Compras', sobre: 'Compra' }
  if (!c) return <FormatoDocumento {...formato} numero="Compra">{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>

  const ver = async () => {
    const pestana = window.open('', '_blank')      // se abre ya: después del await el navegador la bloquearía
    const { url, error } = await enlaceSoporte(c.soporte_path)
    if (error || !url) { pestana?.close(); setError(error || 'No se pudo abrir el soporte.'); return }
    if (pestana) pestana.location = url; else window.location.assign(url)
  }
  const adjuntar = async f => {
    if (!f) return
    setSubiendo(true); setError('')
    const e = await subirSoporte(id, f)
    setSubiendo(false)
    if (e) { setError(e); return }
    await recargar(); avisar('Soporte guardado')
  }
  const anulada = c.estado === 'anulada', pagada = c.saldo <= 0, tarde = vencida(c)
  const lineas = [...c.conta_compra_lineas].sort((a, b) => a.orden - b.orden)
  const pagado = redondear(Number(c.total) - c.saldo)
  // un pago que también cubre otras compras (o dejó anticipo) no se anula con esta: la base lo pide aparte
  const compartido = c.pagos.find(a => redondear(c.pagos.filter(x => x.egreso.id === a.egreso.id).reduce((t, x) => t + Number(x.valor), 0)) !== Number(a.egreso.valor))

  return (
    <FormatoDocumento {...formato} numero={numeroCP(c.numero, c.odoo_nombre)} persona={c.proveedor?.nombre} antes={<RecienRegistrado numero={numeroCP(c.numero, c.odoo_nombre)} />}
      estado={<Etiqueta tono={anulada || tarde ? 'rojo' : pagada ? 'azul' : 'neutro'}>{anulada ? 'Anulada' : tarde ? 'Vencida' : pagada ? 'Pagada' : 'Por pagar'}</Etiqueta>}
      etapas={!anulada && [['Registrada', fechaCorta(c.fecha), true], ['Soporte', c.soporte_path ? 'Adjunto' : 'Sin adjuntar', !!c.soporte_path], ['Pagada', pagada ? 'Completa' : pagado > 0 ? 'En parte' : 'Pendiente', pagada]]}
      lateral={<>
        <Resumen valor={c.total} datos={[['Registrada por', c.creador?.nombre || '—'], ['Fecha', fechaCorta(c.fecha)], ['Factura', c.factura || 'Sin número'], !anulada && !pagada && ['Se paga antes del', fechaCorta(c.vence)], !anulada && !pagada && ['Por pagar', pesos(c.saldo)],
          ['Asiento', <Link className={enlaceFino} to={`/contabilidad/comprobantes/${c.comprobante_id}`}>Ver asiento</Link>]]}>
          <Aviso mensaje={error} />
          {registra && c.saldo > 0 && <Link className={botonAncho} target="_blank" to={`/contabilidad/pagos/nuevo?compra=${c.id}`}>Pagar</Link>}
          {registra && !anulada && <button type="button" className={`${botonAnchoSecundario} !text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
        </Resumen>
        <Historial documento="compra" id={c.id} version={c} puedeNota={registra} className={`${tarjeta} p-4`} />
      </>}>
      {anulada && <Anulado por={c.anulador?.nombre} fecha={c.anulada_at} motivo={c.motivo_anulacion} />}
      <Tarjeta><Persona titulo="Proveedor" nombre={c.proveedor?.nombre} tercero={c.persona} /></Tarjeta>
      <Tarjeta titulo={<>Qué se compró<span className="font-normal text-feisen-texto-2"> · {lineas.length}</span></>} className="!py-1">
        {lineas.map(l => <Renglon key={l.id} valor={pesos(l.subtotal)} detalle={`${textoCuenta(l.cuenta)}${l.centro_costo ? ` · ${nombreCentro(l.centro_costo)}` : ''}${Number(l.cantidad) !== 1 ? ` · ${Number(l.cantidad).toLocaleString('es-CO')} × ${pesos(l.precio_unitario)}` : ''}`}>{l.descripcion}</Renglon>)}
      </Tarjeta>
      {!anulada && <Tarjeta titulo="Pagos" className="!py-1">
        {c.pagos.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/pagos/${a.egreso.id}`}>{numeroCE(a.egreso.numero)}</Link> <span className="text-feisen-texto-2">· {fechaCorta(a.egreso.fecha)}</span></Renglon>)}
        {c.cruces.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/cruces/${a.cruce.id}`}>{numeroCR(a.cruce.numero)}</Link> <span className="text-feisen-texto-2">· {fechaCorta(a.cruce.fecha)} · cruce de cuentas</span></Renglon>)}
        {pagada ? <Renglon gris>No se debe nada.</Renglon> : <Renglon total={c.pagos.length + c.cruces.length > 0} valor={pesos(c.saldo)}>Falta por pagar</Renglon>}
      </Tarjeta>}
      <Tarjeta titulo="Soporte" className="!py-2">
        <input ref={archivoRef} type="file" accept={TIPOS_SOPORTE} className="hidden" onChange={e => { const f = e.target.files[0]; e.target.value = ''; adjuntar(f) }} />
        <div className="flex items-center justify-between gap-4">
          {c.soporte_path ? <button type="button" className={`${accionFina} !text-feisen-azul`} onClick={ver}><Paperclip size={14} /> Ver soporte</button> : <p className="py-2 text-[13px] text-feisen-texto-2">No tiene foto ni PDF de la factura.</p>}
          {registra && !anulada && <button type="button" className={`${accionFina} ${c.soporte_path ? '' : '!text-feisen-azul'}`} disabled={subiendo} onClick={() => archivoRef.current.click()}>{subiendo ? 'Subiendo…' : c.soporte_path ? 'Cambiar' : 'Adjuntar'}</button>}</div>
      </Tarjeta>
      <TarjetaNotas texto={c.notas} />
      {anulando && <ModalMotivo titulo={`Anular ${numeroCP(c.numero, c.odoo_nombre)}`} boton="Anular compra"
        explicacion={c.cruces.length ? `Está en el cruce de cuentas ${numeroCR(c.cruces[0].cruce.numero)}. Anula primero el cruce y después anula esta compra.` : compartido ? `El pago ${numeroCE(compartido.egreso.numero)} también tiene dinero de otras compras o de anticipo. Anúlalo primero en Pagos a proveedores y después anula esta compra.` : c.pagos.length ? `También se anulan su asiento y ${c.pagos.length === 1 ? 'su pago' : 'sus pagos'} (${[...new Set(c.pagos.map(a => numeroCE(a.egreso.numero)))].join(', ')}): el dinero vuelve a la caja o al banco de donde salió.` : 'También se anula su asiento.'}
        onAnular={motivo => supabase.rpc('conta_anular_compra', { p_compra: id, p_motivo: motivo, p_anular_pagos: c.pagos.length > 0 })}
        onCerrar={() => setAnulando(false)} onListo={async () => { await recargar(); setAnulando(false); avisar('Compra anulada') }} />}
      {aviso}
    </FormatoDocumento>
  )
}

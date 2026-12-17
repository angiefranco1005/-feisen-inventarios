import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Cargando, Error as Aviso, fechaCorta, pesos, textoCuenta, usePermisoConta } from './comun'
import { Renglon, enlaceFino } from './DetalleFino'
import FormatoDocumento, { Anulado, CAMPOS_PERSONA, Persona, RecienRegistrado, Resumen, Tarjeta, TarjetaNotas, botonAncho, botonAnchoSecundario, tarjeta, useDocumento } from './FormatoDocumento'
import Historial from './Historial'
import { numeroCE, numeroCP, redondear } from './comunCompras'
import { Etiqueta } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'

const CAMPOS = `*, proveedor:conta_terceros(${CAMPOS_PERSONA}), cuenta:conta_cuentas(codigo, nombre), creador:profiles!conta_egresos_creado_por_fkey(nombre), anulador:profiles!conta_egresos_anulado_por_fkey(nombre), conta_egreso_aplicaciones(id, valor, compra:conta_compras(id, numero, odoo_nombre, fecha))`

export default function Pago() {
  const { id } = useParams()
  const { registra } = usePermisoConta()
  const [aviso, avisar] = useAviso()
  const [anulando, setAnulando] = useState(false)
  const { doc: r, error, recargar } = useDocumento(id, i => supabase.from('conta_egresos').select(CAMPOS).eq('id', i).maybeSingle())
  const formato = { volver: '/contabilidad/pagos', lista: 'Pagos a proveedores', sobre: 'Pago a proveedor' }
  if (!r) return <FormatoDocumento {...formato} numero="Pago a proveedor">{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>

  const aplicaciones = r.conta_egreso_aplicaciones
  const aplicado = aplicaciones.reduce((s, a) => s + Number(a.valor), 0)
  const disponible = redondear(Number(r.valor) - aplicado)
  const anulado = r.estado === 'anulado'

  return (
    <FormatoDocumento {...formato} numero={numeroCE(r.numero)} persona={r.proveedor?.nombre} antes={<RecienRegistrado numero={numeroCE(r.numero)} />}
      estado={<Etiqueta tono={anulado ? 'rojo' : disponible > 0 ? 'neutro' : 'azul'}>{anulado ? 'Anulado' : disponible > 0 ? 'Con anticipo' : 'Aplicado'}</Etiqueta>}
      etapas={!anulado && [['Pagado', fechaCorta(r.fecha), true], ['Aplicado', disponible <= 0 ? 'Completo' : aplicado > 0 ? 'En parte' : 'Pendiente', disponible <= 0]]}
      lateral={<>
        <Resumen titulo="Valor" valor={r.valor} datos={[['Hecho por', r.creador?.nombre || '—'], ['Fecha', fechaCorta(r.fecha)], ['Salió de', textoCuenta(r.cuenta)], !anulado && disponible > 0 && ['Anticipo', pesos(disponible)],
          ['Asiento', <Link className={enlaceFino} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>]]}>
          <Aviso mensaje={error} />
          {registra && !anulado && disponible > 0 && <Link className={botonAncho} target="_blank" to={`/contabilidad/pagos/nuevo?anticipo=${r.id}`}>Aplicar anticipo</Link>}
          {registra && !anulado && <button type="button" className={`${botonAnchoSecundario} !text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
        </Resumen>
        <Historial documento="egreso" id={r.id} version={r} puedeNota={registra} className={`${tarjeta} p-4`} />
      </>}>
      {anulado && <Anulado por={r.anulador?.nombre} fecha={r.anulado_at} motivo={r.motivo_anulacion} />}
      <Tarjeta><Persona titulo="Proveedor" nombre={r.proveedor?.nombre} tercero={r.proveedor} /></Tarjeta>
      <Tarjeta titulo={anulado ? 'Compras que pagaba' : 'Compras que pagó'} className="!py-1">
        {aplicaciones.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/compras/${a.compra?.id}`}>{numeroCP(a.compra?.numero, a.compra?.odoo_nombre)}</Link>{a.compra && <span className="text-feisen-texto-2"> · {fechaCorta(a.compra.fecha)}</span>}</Renglon>)}
        {anulado ? !aplicaciones.length && <Renglon gris>Nada.</Renglon> : disponible > 0 && <Renglon total={aplicaciones.length > 0} valor={pesos(disponible)}>Anticipo sin aplicar</Renglon>}
      </Tarjeta>
      <TarjetaNotas texto={r.notas} />
      {anulando && <ModalMotivo titulo={`Anular ${numeroCE(r.numero)}`} boton="Anular pago" explicacion="También se anula su asiento, y las compras que pagaba vuelven a quedar por pagar."
        onAnular={motivo => supabase.rpc('conta_anular_egreso', { p_egreso: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={async () => { await recargar(); setAnulando(false); avisar('Pago anulado') }} />}
      {aviso}
    </FormatoDocumento>
  )
}

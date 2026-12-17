import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Cargando, Error as Aviso, fechaCorta, pesos, textoCuenta, usePermisoConta } from './comun'
import { Renglon, enlaceFino } from './DetalleFino'
import FormatoDocumento, { Anulado, CAMPOS_PERSONA, Persona, RecienRegistrado, Resumen, Tarjeta, TarjetaNotas, botonAncho, botonAnchoSecundario, tarjeta, useDocumento } from './FormatoDocumento'
import Historial from './Historial'
import { redondear } from './comunCompras'
import { Etiqueta, numeroRC, numeroRM } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'

const CAMPOS = `*, cliente:conta_terceros(${CAMPOS_PERSONA}), cuenta:conta_cuentas(codigo, nombre), creador:profiles!ventas_recibos_creado_por_fkey(nombre), anulador:profiles!ventas_recibos_anulado_por_fkey(nombre), ventas_recibo_aplicaciones(id, valor, remision:ventas_remisiones(id, numero, odoo_nombre, fecha))`

export default function Recibo() {
  const { id } = useParams()
  const { registra } = usePermisoConta()
  const [aviso, avisar] = useAviso()
  const [anulando, setAnulando] = useState(false)
  const { doc: r, error, recargar } = useDocumento(id, i => supabase.from('ventas_recibos').select(CAMPOS).eq('id', i).maybeSingle())
  const formato = { volver: '/contabilidad/recibos', lista: 'Recibos de caja', sobre: 'Recibo de caja' }
  if (!r) return <FormatoDocumento {...formato} numero="Recibo de caja">{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>

  const aplicaciones = r.ventas_recibo_aplicaciones
  const aplicado = aplicaciones.reduce((s, a) => s + Number(a.valor), 0)
  const disponible = redondear(Number(r.valor) - aplicado)
  const anulado = r.estado === 'anulado'

  return (
    <FormatoDocumento {...formato} numero={numeroRC(r.numero)} persona={r.cliente?.nombre} antes={<RecienRegistrado numero={numeroRC(r.numero)} />}
      estado={<Etiqueta tono={anulado ? 'rojo' : disponible > 0 ? 'neutro' : 'azul'}>{anulado ? 'Anulado' : disponible > 0 ? 'Con saldo a favor' : 'Aplicado'}</Etiqueta>}
      etapas={!anulado && [['Recibido', fechaCorta(r.fecha), true], ['Aplicado', disponible <= 0 ? 'Completo' : aplicado > 0 ? 'En parte' : 'Pendiente', disponible <= 0]]}
      lateral={<>
        <Resumen titulo="Valor" valor={r.valor} datos={[['Hecho por', r.creador?.nombre || '—'], ['Fecha', fechaCorta(r.fecha)], ['Entró a', textoCuenta(r.cuenta)], !anulado && disponible > 0 && ['Saldo a favor', pesos(disponible)],
          ['Asiento', <Link className={enlaceFino} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>]]}>
          <Aviso mensaje={error} />
          {registra && !anulado && disponible > 0 && <Link className={botonAncho} target="_blank" to={`/contabilidad/recibos/nuevo?favor=${r.id}`}>Aplicar saldo</Link>}
          {registra && !anulado && <button type="button" className={`${botonAnchoSecundario} !text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
        </Resumen>
        <Historial documento="recibo" id={r.id} version={r} puedeNota={registra} className={`${tarjeta} p-4`} />
      </>}>
      {anulado && <Anulado por={r.anulador?.nombre} fecha={r.anulado_at} motivo={r.motivo_anulacion} />}
      <Tarjeta><Persona titulo="Cliente" nombre={r.cliente?.nombre} tercero={r.cliente} /></Tarjeta>
      <Tarjeta titulo={anulado ? 'Remisiones que pagaba' : 'Remisiones que pagó'} className="!py-1">
        {aplicaciones.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/remisiones/${a.remision?.id}`}>{numeroRM(a.remision?.numero, a.remision?.odoo_nombre)}</Link>{a.remision && <span className="text-feisen-texto-2"> · {fechaCorta(a.remision.fecha)}</span>}</Renglon>)}
        {anulado ? !aplicaciones.length && <Renglon gris>Nada.</Renglon> : disponible > 0 && <Renglon total={aplicaciones.length > 0} valor={pesos(disponible)}>Saldo a favor sin aplicar</Renglon>}
      </Tarjeta>
      <TarjetaNotas texto={r.notas} />
      {anulando && <ModalMotivo titulo={`Anular ${numeroRC(r.numero)}`} boton="Anular recibo" explicacion="También se anula su asiento, y las remisiones que pagaba vuelven a quedar por cobrar."
        onAnular={motivo => supabase.rpc('ventas_anular_recibo', { p_recibo: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={async () => { await recargar(); setAnulando(false); avisar('Recibo anulado') }} />}
      {aviso}
    </FormatoDocumento>
  )
}

import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, mensajeError, pesos, usePermisoConta } from './comun'
import { Renglon, enlaceFino } from './DetalleFino'
import FormatoDocumento, { Anulado, CAMPOS_PERSONA, Persona, RecienRegistrado, Resumen, Tarjeta, TarjetaNotas, botonAncho, botonAnchoSecundario, tarjeta, useDocumento } from './FormatoDocumento'
import Historial from './Historial'
import { numeroCP, redondear } from './comunCompras'
import { AsientoCruce, numeroCR } from './comunCruces'
import { Etiqueta, numeroRM } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'

const CAMPOS = `*, tercero:conta_terceros(${CAMPOS_PERSONA}), creador:profiles!conta_cruces_creado_por_fkey(nombre), anulador:profiles!conta_cruces_anulado_por_fkey(nombre), conta_cruce_aplicaciones(id, valor, saldo_antes, remision:ventas_remisiones(id, numero, odoo_nombre, vence), compra:conta_compras(id, numero, odoo_nombre, vence, factura))`
const porVencer = lado => (a, b) => a[lado].vence.localeCompare(b[lado].vence) || a[lado].numero - b[lado].numero

export default function Cruce() {
  const { id } = useParams()
  const { registra } = usePermisoConta()
  const [aviso, avisar] = useAviso()
  const [anulando, setAnulando] = useState(false)
  const [bajando, setBajando] = useState(false)
  const { doc: r, error, setError, recargar } = useDocumento(id, i => supabase.from('conta_cruces').select(CAMPOS).eq('id', i).maybeSingle())
  const formato = { volver: r ? `/contactos/${r.tercero_id}` : '/contactos', lista: r?.tercero?.nombre || 'Contactos', sobre: 'Cruce de cuentas' }
  if (!r) return <FormatoDocumento {...formato} numero="Cruce de cuentas">{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>

  const anulado = r.estado === 'anulado'
  const remisiones = r.conta_cruce_aplicaciones.filter(a => a.remision).sort(porVencer('remision'))
  const compras = r.conta_cruce_aplicaciones.filter(a => a.compra).sort(porVencer('compra'))
  const queda = a => { const n = redondear(Number(a.saldo_antes) - Number(a.valor)); return anulado ? 'Volvió a quedar pendiente' : n > 0 ? `Quedó debiendo ${pesos(n)}` : 'Quedó en cero' }
  const acta = async () => {
    setBajando(true); setError('')
    try {
      const { descargarActaCruce } = await import('../../utils/actaCrucePDF')
      const fila = (doc, numero) => a => ({ numero: numero(a[doc].numero, a[doc].odoo_nombre), factura: a[doc].factura, vence: a[doc].vence, saldo: Number(a.saldo_antes), valor: Number(a.valor) })
      descargarActaCruce({ numero: numeroCR(r.numero), tercero: r.tercero, fecha: r.fecha, valor: Number(r.valor), notas: r.notas, anulado, remisiones: remisiones.map(fila('remision', numeroRM)), compras: compras.map(fila('compra', numeroCP)) })
    } catch (e) { setError(mensajeError(e)) }
    setBajando(false)
  }

  return (
    <FormatoDocumento {...formato} numero={numeroCR(r.numero)} persona={r.tercero?.nombre} antes={!anulado && <RecienRegistrado numero={numeroCR(r.numero)} />}
      estado={<Etiqueta tono={anulado ? 'rojo' : 'azul'}>{anulado ? 'Anulado' : 'Contabilizado'}</Etiqueta>}
      lateral={<>
        <Resumen titulo="Valor del cruce" valor={r.valor} datos={[['Hecho por', r.creador?.nombre || '—'], ['Fecha', fechaCorta(r.fecha)]]}>
          <Aviso mensaje={error} />
          <button type="button" className={botonAncho} disabled={bajando} onClick={acta}><FileDown size={16} /> {bajando ? 'Un momento…' : 'Descargar acta'}</button>
          {registra && !anulado && <button type="button" className={`${botonAnchoSecundario} !text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular cruce</button>}
        </Resumen>
        <Historial documento="cruce" id={r.id} version={r} puedeNota={registra} className={`${tarjeta} p-4`} />
      </>}>
      {anulado && <Anulado por={r.anulador?.nombre} fecha={r.anulado_at} motivo={r.motivo_anulacion} />}
      <Tarjeta><Persona titulo="Cliente y proveedor" nombre={r.tercero?.nombre} tercero={r.tercero} /></Tarjeta>
      <Tarjeta titulo={anulado ? 'Remisiones que cruzaba' : 'Remisiones cruzadas'} className="!py-1">
        {remisiones.map(a => <Renglon key={a.id} valor={pesos(a.valor)} detalle={queda(a)}><Link className={enlaceFino} to={`/contabilidad/remisiones/${a.remision.id}`}>{numeroRM(a.remision.numero, a.remision.odoo_nombre)}</Link></Renglon>)}
      </Tarjeta>
      <Tarjeta titulo={anulado ? 'Compras que cruzaba' : 'Compras cruzadas'} className="!py-1">
        {compras.map(a => <Renglon key={a.id} valor={pesos(a.valor)} detalle={queda(a).replace('Quedó debiendo', 'Le quedamos debiendo')}><Link className={enlaceFino} to={`/contabilidad/compras/${a.compra.id}`}>{numeroCP(a.compra.numero, a.compra.odoo_nombre)}</Link>{a.compra.factura && <span className="text-feisen-texto-2"> · factura {a.compra.factura}</span>}</Renglon>)}
      </Tarjeta>
      <AsientoCruce valor={r.valor} comprobante={r.comprobante_id} />
      <TarjetaNotas texto={r.notas} />
      {anulando && <ModalMotivo titulo={`Anular ${numeroCR(r.numero)}`} boton="Anular cruce" explicacion="También se anula su asiento, y las remisiones y las compras vuelven a quedar pendientes."
        onAnular={motivo => supabase.rpc('conta_anular_cruce', { p_cruce: r.id, p_motivo: motivo })} onCerrar={() => setAnulando(false)} onListo={async () => { await recargar(); setAnulando(false); avisar('Cruce anulado') }} />}
      {aviso}
    </FormatoDocumento>
  )
}

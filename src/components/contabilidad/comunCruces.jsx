// Piezas comunes del cruce de cuentas: remisiones que un tercero nos debe contra compras que le debemos.
// Las reglas viven en la base: ver supabase/migraciones/2026-12-21_cruce_de_cuentas.sql.
import { Link } from 'react-router-dom'
import { pesos } from './comun'
import { enlaceFino } from './DetalleFino'
import { Tarjeta } from './FormatoDocumento'
import { redondear } from './comunCompras'

export const numeroCR = n => n ? `CR-${String(n).padStart(4, '0')}` : ''
// Lo cruzado vivo de una remisión o una compra
export const crucesDe = doc => (doc.conta_cruce_aplicaciones || []).filter(a => a.cruce?.estado === 'contabilizado')
export const sumaCruces = doc => redondear(crucesDe(doc).reduce((s, a) => s + Number(a.valor), 0))
export const CAMPOS_CRUCES = 'conta_cruce_aplicaciones(id, valor, cruce:conta_cruces(id, numero, fecha, estado))'

const COLUMNAS = { gridTemplateColumns: 'minmax(0,1fr) minmax(76px,auto) minmax(76px,auto)' }
export function AsientoCruce({ valor, comprobante }) {
  const fila = 'grid gap-3 py-2 text-[13px] tabular-nums border-b border-feisen-borde-suave last:border-0'
  return (
    <Tarjeta titulo={comprobante ? 'Asiento' : 'Así queda en contabilidad'} derecha={comprobante && <Link className={enlaceFino} to={`/contabilidad/comprobantes/${comprobante}`}>Ver comprobante</Link>}>
      <div className={`${fila} text-feisen-texto-2`} style={COLUMNAS}><span>Cuenta</span><span className="text-right">Débito</span><span className="text-right">Crédito</span></div>
      <div className={fila} style={COLUMNAS}><span>220500 · Proveedores</span><span className="text-right whitespace-nowrap">{pesos(valor)}</span><span /></div>
      <div className={fila} style={COLUMNAS}><span>130500 · Clientes</span><span /><span className="text-right whitespace-nowrap">{pesos(valor)}</span></div>
    </Tarjeta>
  )
}

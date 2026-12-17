import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensajeError, usePermisoConta, useTerceros } from './comun'
import { numeroCE, numeroCP } from './comunCompras'
import ListaEdades, { cargarNotas } from './ListaEdades'
import { useAlVolver } from './VentanaRegistro'
import { porPagarAl, useCorte } from './corteCuentas'

// ¿A quién le debe FC y hace cuánto, hoy o a una fecha de corte? Compras sin pagar, menos los anticipos, más las notas
// contables sobre la 220500. Solo cuenta lo hecho en el ERP: lo de Odoo entra como saldos iniciales al cierre de 2026.
export default function PorPagar() {
  const { registra } = usePermisoConta()
  const { terceros, recargar } = useTerceros()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const { corte, esHoy, filtros } = useCorte()

  const cargar = useCallback(async () => {
    setDatos(null)
    const [c, n] = await Promise.all([porPagarAl(corte), cargarNotas('2205', -1, corte), recargar()])
    const e = c.error || n.error
    setError(e ? mensajeError(e) : '')
    setDatos({ compras: c.pendientes, anticipos: c.favores, notas: n.data })
  }, [recargar, corte])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  const docs = useMemo(() => {
    if (!datos) return []
    const deben = new Set(datos.compras.map(c => c.tercero_id))
    return [
      ...datos.compras.map(c => ({ ...c, numero: numeroCP(c.numero, c.odoo_nombre), detalle: c.factura && `factura ${c.factura}`, valor: Number(c.saldo), a: `/contabilidad/compras/${c.id}` })),
      ...datos.anticipos.map(a => ({ ...a, numero: numeroCE(a.numero), detalle: 'anticipo', vence: a.fecha, valor: -Number(a.disponible), a: `/contabilidad/pagos/${a.id}`, accion: registra && esHoy && deben.has(a.tercero_id) && ['Aplicar', `/contabilidad/pagos/nuevo?anticipo=${a.id}`] })),
      ...datos.notas,
    ]
  }, [datos, registra, esHoy])

  return (
    <div className="space-y-4">
      <ListaEdades modulo="Contabilidad › Proveedores" titulo="Cuentas por pagar" persona="Proveedor" personas="proveedores" docs={docs} terceros={terceros} cargando={!datos} error={error} corte={corte} filtros={filtros}
        acciones={p => registra ? [['Registrar pago', `/contabilidad/pagos/nuevo?proveedor=${p.id}`]] : []}
        vacio={esHoy ? "No se debe nada: no hay compras por pagar hechas en el ERP. Los saldos de Odoo entran como saldos iniciales al cierre de 2026." : "No se le debía nada a nadie a esta fecha en el ERP."} />
    </div>
  )
}

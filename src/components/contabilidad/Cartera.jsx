import { useCallback, useEffect, useMemo, useState } from 'react'
import { mensajeError, usePermisoConta, useTerceros } from './comun'
import { numeroRC, numeroRM } from '../ventas/comun'
import ListaEdades, { cargarNotas } from './ListaEdades'
import { useAlVolver } from './VentanaRegistro'
import { carteraAl, useCorte } from './corteCuentas'

// ¿Quién nos debe y hace cuánto, hoy o a una fecha de corte? Remisiones sin pagar, menos los saldos a favor, más las
// notas contables sobre la 130500. Solo cuenta lo hecho en el ERP: lo de Odoo entra como saldos iniciales al cierre de 2026.
export default function Cartera() {
  const { registra } = usePermisoConta()
  const { terceros, cargando: cargandoT } = useTerceros()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const { corte, esHoy, filtros } = useCorte()

  const cargar = useCallback(async () => {
    setDatos(null)
    const [c, n] = await Promise.all([carteraAl(corte), cargarNotas('1305', 1, corte)])
    const e = c.error || n.error
    setError(e ? mensajeError(e) : '')
    setDatos({ remisiones: c.pendientes, favores: c.favores, notas: n.data })
  }, [corte])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  const docs = useMemo(() => {
    if (!datos) return []
    const deben = new Set(datos.remisiones.map(r => r.tercero_id))
    return [
      ...datos.remisiones.map(r => ({ ...r, numero: numeroRM(r.numero, r.odoo_nombre), valor: Number(r.saldo), a: `/contabilidad/remisiones/${r.id}` })),
      ...datos.favores.map(f => ({ ...f, numero: numeroRC(f.numero), detalle: 'saldo a favor', vence: f.fecha, valor: -Number(f.disponible), a: `/contabilidad/recibos/${f.id}`, accion: registra && esHoy && deben.has(f.tercero_id) && ['Aplicar', `/contabilidad/recibos/nuevo?favor=${f.id}`] })),
      ...datos.notas,
    ]
  }, [datos, registra, esHoy])

  return (
    <div className="space-y-4">
      <ListaEdades modulo="Contabilidad › Clientes" titulo="Cartera de clientes" persona="Cliente" personas="clientes" docs={docs} terceros={terceros} cargando={!datos || cargandoT} error={error} corte={corte} filtros={filtros}
        acciones={c => registra ? [['Registrar pago', `/contabilidad/recibos/nuevo?cliente=${c.id}`]] : []}
        vacio={esHoy ? "Nadie debe nada: no hay remisiones por cobrar hechas en el ERP. Los saldos de Odoo entran como saldos iniciales al cierre de 2026." : "Nadie debía nada a esta fecha en el ERP."} />
    </div>
  )
}

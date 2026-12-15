import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { useAviso } from '../shared/ui'
import { mensajeError, usePermisoConta, useTerceros } from './comun'
import { numeroCE, numeroCP } from './comunCompras'
import { DetalleCompra } from './Compras'
import FormEgreso from './FormEgreso'
import ListaEdades, { cargarNotas } from './ListaEdades'

// ¿A quién le debe FC y hace cuánto? Compras sin pagar, menos los anticipos, más las notas contables sobre la 220500.
// Solo cuenta lo que se compra en el ERP; los saldos viejos de Odoo entran en la fase 4.
export default function PorPagar() {
  const { registra } = usePermisoConta()
  const { terceros, recargar } = useTerceros()
  const [aviso, avisar] = useAviso()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [pago, setPago] = useState(null)          // { tercero } o { anticipo }
  const [compra, setCompra] = useState(null)

  const cargar = useCallback(async () => {
    const [c, a, n] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('conta_por_pagar').select('*').gt('saldo', 0).order('id').range(d, h)),
      fetchAllPages((d, h) => supabase.from('conta_anticipos').select('*').order('id').range(d, h)),
      cargarNotas('2205', -1), recargar(),
    ])
    const e = c.error || a.error || n.error
    setError(e ? mensajeError(e) : '')
    setDatos({ compras: c.data || [], anticipos: a.data || [], notas: n.data })
  }, [recargar])
  useEffect(() => { cargar() }, [cargar])

  const docs = useMemo(() => {
    if (!datos) return []
    const deben = new Set(datos.compras.map(c => c.tercero_id))
    return [
      ...datos.compras.map(c => ({ ...c, numero: numeroCP(c.numero), detalle: c.factura && `factura ${c.factura}`, valor: Number(c.saldo), abrir: () => setCompra(c.id) })),
      ...datos.anticipos.map(a => ({ ...a, numero: numeroCE(a.numero), detalle: 'anticipo', vence: a.fecha, valor: -Number(a.disponible), a: `/contabilidad/pagos?ver=${a.id}`, accion: registra && deben.has(a.tercero_id) && ['Aplicar', () => setPago({ anticipo: a })] })),
      ...datos.notas,
    ]
  }, [datos, registra])

  return (
    <div className="space-y-4">
      <ListaEdades modulo="Contabilidad › Proveedores" titulo="Cuentas por pagar" persona="Proveedor" personas="proveedores" docs={docs} terceros={terceros} cargando={!datos} error={error}
        acciones={p => registra ? [['Registrar pago', () => setPago({ tercero: p.id })]] : []}
        vacio="No se debe nada: todavía no hay compras por pagar hechas en el ERP. Los saldos que vienen de Odoo entran en la fase 4." />
      {pago && <FormEgreso terceroInicial={pago.tercero} anticipo={pago.anticipo} onCerrar={() => setPago(null)} onListo={async t => { await cargar(); setPago(null); avisar(t) }} />}
      {compra && <DetalleCompra id={compra} onCerrar={() => setCompra(null)} onCambio={async t => { avisar(t); await cargar() }} />}
      {aviso}
    </div>
  )
}

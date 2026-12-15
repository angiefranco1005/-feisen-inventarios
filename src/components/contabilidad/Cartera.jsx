import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { useAviso } from '../shared/ui'
import { mensajeError, usePermisoConta, useTerceros } from './comun'
import { numeroRC, numeroRM } from '../ventas/comun'
import { DetalleRemision } from '../ventas/Remisiones'
import ListaEdades, { cargarNotas } from './ListaEdades'
import { useAlVolver } from './VentanaRegistro'

// ¿Quién nos debe y hace cuánto? Remisiones sin pagar, menos los saldos a favor, más las notas contables sobre la 130500.
// Solo cuenta lo que se remisiona en el ERP; los saldos viejos de Odoo entran en la fase 4.
export default function Cartera() {
  const { registra } = usePermisoConta()
  const { terceros, cargando: cargandoT } = useTerceros()
  const [aviso, avisar] = useAviso()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [remision, setRemision] = useState(null)

  const cargar = useCallback(async () => {
    const [r, f, n] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('ventas_cartera').select('*').gt('saldo', 0).order('id').range(d, h)),
      fetchAllPages((d, h) => supabase.from('ventas_saldos_a_favor').select('*').order('id').range(d, h)),
      cargarNotas('1305', 1),
    ])
    const e = r.error || f.error || n.error
    setError(e ? mensajeError(e) : '')
    setDatos({ remisiones: r.data || [], favores: f.data || [], notas: n.data })
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  const docs = useMemo(() => {
    if (!datos) return []
    const deben = new Set(datos.remisiones.map(r => r.tercero_id))
    return [
      ...datos.remisiones.map(r => ({ ...r, numero: numeroRM(r.numero), valor: Number(r.saldo), abrir: () => setRemision(r.id) })),
      ...datos.favores.map(f => ({ ...f, numero: numeroRC(f.numero), detalle: 'saldo a favor', vence: f.fecha, valor: -Number(f.disponible), a: `/contabilidad/recibos?ver=${f.id}`, accion: registra && deben.has(f.tercero_id) && ['Aplicar', `/contabilidad/recibos/nuevo?favor=${f.id}`] })),
      ...datos.notas,
    ]
  }, [datos, registra])

  return (
    <div className="space-y-4">
      <ListaEdades modulo="Contabilidad › Clientes" titulo="Cartera de clientes" persona="Cliente" personas="clientes" docs={docs} terceros={terceros} cargando={!datos || cargandoT} error={error}
        acciones={c => registra ? [['Registrar pago', `/contabilidad/recibos/nuevo?cliente=${c.id}`]] : []}
        vacio="Nadie debe nada: todavía no hay remisiones por cobrar hechas en el ERP. Los saldos que vienen de Odoo entran en la fase 4." />
      {remision && <DetalleRemision id={remision} onCerrar={() => setRemision(null)} onAnulada={async () => { await cargar(); setRemision(null); avisar('Remisión anulada') }} />}
      {aviso}
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { hoy, mensajeError, pesos } from '../contabilidad/comun'
import { sumar, numeroCT, numeroRM, usePermisoVentas } from './comun'
import ListaFina from '../contabilidad/ListaFina'
import { BotonRegistro, useAlVolver } from '../contabilidad/VentanaRegistro'

// ¿Qué se ha despachado y qué falta por pagar? Las remisiones salen de una cotización aprobada (NuevaRemision.jsx, en otra ventana).
const FILTROS = [
  ['pendientes', 'Por cobrar', r => r.estado === 'contabilizada' && r.saldo > 0],
  ['vencidas', 'Vencidas', r => r.estado === 'contabilizada' && r.saldo > 0 && r.vence < hoy()],
  ['pagadas', 'Pagadas', r => r.estado === 'contabilizada' && r.saldo <= 0],
  ['anuladas', 'Anuladas', r => r.estado === 'anulada'],
]

export default function Remisiones() {
  const { registra } = usePermisoVentas()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const [r, s] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('ventas_remisiones').select('id, numero, odoo_nombre, fecha, vence, estado, total, cliente:conta_terceros(nombre), cotizacion:ventas_cotizaciones(numero)').order('numero', { ascending: false }).range(d, h)),
      fetchAllPages((d, h) => supabase.from('ventas_cartera').select('id, saldo').order('id').range(d, h)),
    ])
    const saldos = Object.fromEntries((s.data || []).map(x => [x.id, Number(x.saldo)]))
    setError(r.error || s.error ? mensajeError(r.error || s.error) : '')
    setFilas((r.data || []).map(x => ({ ...x, saldo: saldos[x.id] ?? 0 })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Clientes" titulo="Remisiones" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número o cliente"
        accion={registra && <BotonRegistro a="/contabilidad/remisiones/nueva">Nueva remisión</BotonRegistro>}
        buscarEn={r => `${numeroRM(r.numero, r.odoo_nombre)} RM-${r.fecha.slice(0, 4)}-${String(r.numero).padStart(5, '0')} ${r.cliente?.nombre || ''} ${numeroCT(r.cotizacion?.numero)}`}
        columnas={{ persona: 'Cliente', ultima: 'Por cobrar' }} enlace={r => `/contabilidad/remisiones/${r.id}`}
        resumen={l => { const vivas = l.filter(r => r.estado === 'contabilizada'); return [pesos(sumar(vivas, 'total')), `por cobrar ${pesos(sumar(vivas, 'saldo'))}`] }}
        fila={r => {
          const anulada = r.estado === 'anulada', vencida = r.vence < hoy()
          return { numero: numeroRM(r.numero, r.odoo_nombre), persona: r.cliente?.nombre, valor: r.total, apagada: anulada,
            ultima: anulada ? { texto: 'Anulada' } : r.saldo > 0 ? { texto: pesos(r.saldo), movil: vencida ? 'Vencida' : 'Debe', tono: vencida && 'rojo' } : { texto: 'Pagada', tono: 'gris' } }
        }}
        sinCoincidencias="Ninguna remisión coincide con lo que filtraste."
        vacio="Todavía no hay remisiones. Hazlas con «Nueva remisión», desde una cotización aprobada." />
    </div>
  )
}

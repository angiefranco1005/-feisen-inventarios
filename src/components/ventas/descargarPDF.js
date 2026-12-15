// Descarga los PDF de ventas. jsPDF se carga solo al pedir el primero.
import { supabase } from '../../lib/supabase'

// OF de esta cotización: se unen por el número escrito en la OF ("CT-0001", "ct 1"…). Tiene que decir CT,
// porque las OF viejas traen números de Odoo.
async function ordenesDe(numero) {
  const { data } = await supabase.from('ordenes_fabricacion').select('numero, numero_cotizacion').ilike('numero_cotizacion', `%CT%${numero}%`).eq('cancelada', false).order('numero')
  return (data || []).filter(o => new RegExp(`^\\s*CT[-\\s]*0*${numero}\\s*$`, 'i').test(o.numero_cotizacion)).map(o => o.numero)
}

// El pedido completo frente a esta remisión: por línea, cuánto se pidió y cuánto queda faltando después de ella.
// Cuenta las remisiones vivas hasta esta, así al volver a descargar una vieja dice lo mismo que el día que se hizo.
async function pedidoDe(r) {
  const { data, error } = await supabase.from('ventas_cotizaciones')
    .select('motivo_cierre, ventas_cotizacion_lineas(id, orden, descripcion, cantidad), ventas_remisiones(numero, estado, ventas_remision_lineas(cotizacion_linea_id, cantidad))').eq('id', r.cotizacion_id).single()
  if (error) throw error // mejor no imprimirla que entregar una parcial sin decirlo
  const salio = {}
  for (const x of data.ventas_remisiones) if (x.numero === r.numero || (x.numero < r.numero && x.estado === 'contabilizada')) for (const l of x.ventas_remision_lineas) salio[l.cotizacion_linea_id] = (salio[l.cotizacion_linea_id] || 0) + Number(l.cantidad)
  return {
    cerrado: !!data.motivo_cierre,
    lineas: [...data.ventas_cotizacion_lineas].sort((a, b) => a.orden - b.orden).map(l => ({ ...l, cantidad: Number(l.cantidad), falta: Math.round((Number(l.cantidad) - (salio[l.id] || 0)) * 100) / 100 })),
  }
}

const nombreArchivo = t => t.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()

export async function descargarRemision(r) {
  const { pdfRemision, numeroLargo } = await import('../../utils/documentoVentaPDF')
  const [ordenes, pedido] = await Promise.all([ordenesDe(r.cotizacion.numero), pedidoDe(r)])
  pdfRemision(r, ordenes, pedido).save(nombreArchivo(`Remision ${numeroLargo('RM', r.numero, r.fecha)} - ${r.cliente?.nombre || ''}.pdf`))
}
export async function descargarCotizacion(c, tercero) {
  const { pdfCotizacion, numeroLargo } = await import('../../utils/documentoVentaPDF')
  pdfCotizacion(c, tercero).save(nombreArchivo(`Cotizacion ${numeroLargo('CT', c.numero, c.fecha)} - ${tercero?.nombre || ''}.pdf`))
}

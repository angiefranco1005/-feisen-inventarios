// Descarga los PDF de ventas. jsPDF se carga solo al pedir el primero.
import { supabase } from '../../lib/supabase'

// OF de esta cotización: se unen por el número escrito en la OF ("CT-0001", "ct 1"…). Tiene que decir CT,
// porque las OF viejas traen números de Odoo.
async function ordenesDe(numero) {
  const { data } = await supabase.from('ordenes_fabricacion').select('numero, numero_cotizacion').ilike('numero_cotizacion', `%CT%${numero}%`).eq('cancelada', false).order('numero')
  return (data || []).filter(o => new RegExp(`^\\s*CT[-\\s]*0*${numero}\\s*$`, 'i').test(o.numero_cotizacion)).map(o => o.numero)
}

const nombreArchivo = t => t.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()

export async function descargarRemision(r) {
  const { pdfRemision, numeroLargo } = await import('../../utils/documentoVentaPDF')
  pdfRemision(r, await ordenesDe(r.cotizacion.numero)).save(nombreArchivo(`Remision ${numeroLargo('RM', r.numero, r.fecha)} - ${r.cliente?.nombre || ''}.pdf`))
}
export async function descargarCotizacion(c, tercero) {
  const { pdfCotizacion, numeroLargo } = await import('../../utils/documentoVentaPDF')
  pdfCotizacion(c, tercero).save(nombreArchivo(`Cotizacion ${numeroLargo('CT', c.numero, c.fecha)} - ${tercero?.nombre || ''}.pdf`))
}

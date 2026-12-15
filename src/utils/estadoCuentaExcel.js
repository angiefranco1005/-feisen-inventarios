// Excel del estado de cuenta de un tercero (FC), para enviárselo. Recibe lo mismo que estadoCuentaPDF.js.
// Fechas y valores van como fecha y número de verdad, para que el cliente pueda filtrar y sumar.
import XLSX from 'xlsx-js-style'

const AZUL = '064794', ROJO = 'B4271D', TINTA = '1F2937', GRIS = '5B6472', LINEA = 'E6E9EE'
const COLS = 6
const DINERO = '"$" #,##0;[Red]-"$" #,##0;"$" 0'
const CON_CENTAVOS = '"$" #,##0.00;[Red]-"$" #,##0.00;"$" 0'
const fechaTexto = iso => iso.slice(0, 10).split('-').reverse().join('/')
// Día de Excel, sin pasar por la zona horaria del computador
const diaExcel = iso => { const [a, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(a, m - 1, d) / 86400000 + 25569 }

export function libroEstadoCuenta({ tercero, anio, anterior, final, filas }) {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const corte = anio === 'todo' || anio === hoy.slice(0, 4) ? hoy : `${anio}-12-31`
  const ws = {}, altos = [], merges = []
  let r = 0
  const borde = { bottom: { style: 'thin', color: { rgb: LINEA } } }
  const texto = (v, s = {}) => ({ t: 's', v: String(v ?? ''), s })
  const fecha = (iso, s = {}) => iso ? { t: 'n', v: diaExcel(iso), z: 'dd/mm/yyyy', s } : texto('', s)
  const dinero = (v, s = {}) => ({ t: 'n', v, z: Number.isInteger(v) ? DINERO : CON_CENTAVOS, s })
  const fila = (celdas, alto = 18) => { celdas.forEach((c, i) => { if (c) ws[XLSX.utils.encode_cell({ r, c: i })] = c }); altos[r] = { hpt: alto }; r++ }
  const titulo = (v, s, alto) => { merges.push({ s: { r, c: 0 }, e: { r, c: COLS - 1 } }); fila([texto(v, s)], alto) }

  titulo('FC · Estado de cuenta', { font: { sz: 16, bold: true, color: { rgb: AZUL } }, alignment: { vertical: 'center' } }, 28)
  titulo(`Al ${fechaTexto(corte)}${anio === 'todo' ? '' : ` · movimientos de ${anio}`}`, { font: { sz: 10, color: { rgb: GRIS } } })
  fila([], 8)
  titulo(tercero.nombre, { font: { sz: 13, bold: true, color: { rgb: TINTA } } }, 20)
  if (tercero.numero_documento) titulo(`${tercero.tipo_documento || 'NIT'} ${tercero.numero_documento}${tercero.dv ? `-${tercero.dv}` : ''}`, { font: { sz: 10, color: { rgb: GRIS } } })
  fila([], 8)

  const cab = der => ({ font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType: 'solid', fgColor: { rgb: AZUL } }, alignment: { horizontal: der ? 'right' : 'left', vertical: 'center' } })
  fila([texto('Fecha', cab()), texto('Documento', cab()), texto('Detalle', cab()), texto('Fecha límite', cab(true)), texto('Importe', cab(true)), texto('Saldo', cab(true))], 22)

  const izq = { border: borde, alignment: { horizontal: 'left', vertical: 'center' } }
  const der = { border: borde, alignment: { horizontal: 'right', vertical: 'center' } }
  if (anterior) fila([texto('', izq), texto('Saldo anterior', izq), texto('', izq), texto('', der), texto('', der), dinero(anterior, der)])
  for (const f of filas) {
    fila([
      fecha(f.fecha, izq), texto(f.documento, izq), texto(f.detalle, { ...izq, alignment: { ...izq.alignment, wrapText: true } }),
      fecha(f.vence, f.vencida ? { ...der, font: { color: { rgb: ROJO } } } : der), dinero(f.valor, der), dinero(f.saldo, der),
    ], String(f.detalle || '').length > 46 ? 32 : 18)
  }
  const tot = { font: { sz: 12, bold: true, color: { rgb: TINTA } }, border: { top: { style: 'medium', color: { rgb: AZUL } } }, alignment: { vertical: 'center' } }
  const leyenda = final > 0 ? 'Saldo a cargo' : final < 0 ? 'Saldo a favor' : 'Sin saldo pendiente'
  fila([texto(leyenda, tot), texto('', tot), texto('', tot), texto('', tot), texto('', tot), dinero(final, { ...tot, alignment: { horizontal: 'right', vertical: 'center' } })], 24)
  fila([], 8)
  titulo('Saldo positivo: a cargo del tercero. Saldo negativo: a favor del tercero. Fecha límite en rojo: vencida.', { font: { sz: 9, color: { rgb: GRIS } } })

  ws['!ref'] = XLSX.utils.encode_range({ r: 0, c: 0 }, { r: r - 1, c: COLS - 1 })
  ws['!cols'] = [{ wch: 13 }, { wch: 18 }, { wch: 46 }, { wch: 14 }, { wch: 18 }, { wch: 18 }]
  ws['!rows'] = altos
  ws['!merges'] = merges
  ws['!margins'] = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Estado de cuenta')
  return wb
}

export const excelEstadoCuenta = d => XLSX.writeFile(libroEstadoCuenta(d), `Estado de cuenta - ${d.tercero.nombre.replace(/[\\/:*?"<>|]/g, ' ').trim()}.xlsx`)

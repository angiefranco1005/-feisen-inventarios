// PDF del estado de cuenta de un tercero (FC). Mismo encabezado y colores de la remisión.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { ICONO_FC, NOMBRE_FC } from './documentoVentaPDF'

const AZUL = [6, 71, 148], ROJO = [180, 39, 29], TINTA = [31, 41, 55], GRIS = [91, 100, 114], LINEA = [230, 233, 238]
const fecha = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : ''
const dinero = n => `${n < 0 ? '-' : ''}$ ${Math.abs(n).toLocaleString('es-CO', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`

export function dibujarEstadoCuenta({ tercero, anio, anterior, final, filas }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true })
  const der = 576, hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const letra = (t, c = TINTA) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(t); doc.setTextColor(...c) }
  doc.setFillColor(...AZUL); doc.rect(0, 0, 459, 5, 'F'); doc.setFillColor(...ROJO); doc.rect(459, 0, 153, 5, 'F')
  doc.addImage(ICONO_FC, 'PNG', 36, 28, 40, 44, 'icono'); doc.addImage(NOMBRE_FC, 'PNG', 86, 38, 62, 23, 'nombre')
  letra(16); doc.text('Estado de cuenta', der, 46, { align: 'right' })
  letra(9, GRIS); doc.text(`Al ${fecha(anio === 'todo' || anio === hoy.slice(0, 4) ? hoy : `${anio}-12-31`)}${anio === 'todo' ? '' : ` · movimientos de ${anio}`}`, der, 61, { align: 'right' })
  letra(13); const nombre = doc.splitTextToSize(tercero.nombre, 330); doc.text(nombre, 36, 104)
  const y = 104 + (nombre.length - 1) * 15
  letra(9, GRIS); if (tercero.numero_documento) doc.text(`${tercero.tipo_documento || 'NIT'} ${tercero.numero_documento}${tercero.dv ? `-${tercero.dv}` : ''}`, 36, y + 14)
  letra(9, GRIS); doc.text(final > 0 ? 'Saldo a cargo del tercero' : final < 0 ? 'Saldo a favor del tercero' : 'Sin saldo pendiente', der, 92, { align: 'right' })
  letra(16); doc.text(dinero(Math.abs(final)), der, 110, { align: 'right' })
  autoTable(doc, {
    startY: y + 32, margin: { left: 36, right: 36, bottom: 44 }, theme: 'plain',
    head: [['Fecha', 'Documento', 'Fecha límite', 'Importe', 'Saldo']],
    body: [...(anterior ? [['', 'Saldo anterior', '', '', dinero(anterior)]] : []), ...filas.map(f => [fecha(f.fecha), `${f.documento} · ${f.detalle}`, fecha(f.vence), dinero(f.valor), dinero(f.saldo)])],
    foot: [['', 'Saldo', '', '', dinero(final)]], showFoot: 'lastPage',
    styles: { font: 'helvetica', fontSize: 9, textColor: TINTA, cellPadding: { top: 6, bottom: 6, left: 3, right: 3 }, lineColor: LINEA, lineWidth: { bottom: 0.5 } },
    headStyles: { fontStyle: 'normal', fontSize: 8, textColor: GRIS }, footStyles: { fontStyle: 'normal', fontSize: 10.5 },
    columnStyles: { 0: { cellWidth: 62 }, 2: { cellWidth: 68, halign: 'right' }, 3: { cellWidth: 88, halign: 'right' }, 4: { cellWidth: 88, halign: 'right' } },
    didParseCell: ({ section, column, row, cell }) => {
      if (section !== 'body' && column.index > 1) cell.styles.halign = 'right'
      if (section === 'body' && column.index === 2 && filas[row.index - (anterior ? 1 : 0)]?.vencida) cell.styles.textColor = ROJO
    },
  })
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) { doc.setPage(i); letra(8, GRIS); doc.text('Saldo positivo: a cargo del tercero. Saldo negativo: a favor del tercero.', 36, 768); doc.text(`${i} de ${n}`, der, 768, { align: 'right' }) }
  return doc
}
export const pdfEstadoCuenta = d => dibujarEstadoCuenta(d).save(`Estado de cuenta - ${d.tercero.nombre.replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf`)

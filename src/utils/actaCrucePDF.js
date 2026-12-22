// Acta de cruce de cuentas, para que la firmen FC y el tercero.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { ICONO_FC, NOMBRE_FC } from './documentoVentaPDF'

const AZUL = [6, 71, 148], ROJO = [180, 39, 29], TINTA = [31, 41, 55], GRIS = [91, 100, 114], LINEA = [230, 233, 238]
const IZQ = 36, DER = 576, ANCHO = DER - IZQ, FONDO = 756
const fecha = i => i.split('-').reverse().join('/')
const dinero = n => `$ ${(Math.round(n * 100) / 100).toLocaleString('es-CO')}`

export function dibujarActaCruce({ numero, tercero: t, fecha: f, valor, remisiones, compras, notas, anulado }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true })
  const letra = (n, c = TINTA) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(n); doc.setTextColor(...c) }
  // Escribe un párrafo y devuelve dónde sigue
  const parrafo = (texto, x, y, ancho, alto) => { const l = doc.splitTextToSize(texto, ancho); doc.text(l, x, y, { lineHeightFactor: 1.4 }); return y + l.length * alto }

  doc.setFillColor(...AZUL); doc.rect(0, 0, 459, 5, 'F'); doc.setFillColor(...ROJO); doc.rect(459, 0, 153, 5, 'F')
  doc.addImage(ICONO_FC, 'PNG', IZQ, 28, 40, 44, 'icono'); doc.addImage(NOMBRE_FC, 'PNG', 86, 38, 62, 23, 'nombre')
  letra(16); doc.text('Acta de cruce de cuentas', DER, 46, { align: 'right' })
  letra(9, GRIS); doc.text(`${numero} · ${fecha(f)}`, DER, 61, { align: 'right' })
  if (anulado) { letra(12, ROJO); doc.text('ANULADA', DER, 76, { align: 'right' }) }

  letra(9, GRIS); doc.text('Valor cruzado', DER, 100, { align: 'right' }); letra(16); doc.text(dinero(valor), DER, 118, { align: 'right' })
  letra(13); let y = parrafo(t.nombre, IZQ, 104, 380, 18)
  letra(9, GRIS)
  if (t.numero_documento) doc.text(`${t.tipo_documento || 'NIT'} ${t.numero_documento}${t.dv ? `-${t.dv}` : ''}`, IZQ, y - 3)
  letra(10)
  y = parrafo(`FC y ${t.nombre} se deben dinero entre sí y acuerdan cruzar ${dinero(valor)}. Con este cruce quedan pagados, por el valor indicado, los documentos de las dos listas, incluidos los que todavía no han vencido. No hay entrega de dinero.`, IZQ, Math.max(y + 28, 150), ANCHO, 14) + 16

  for (const [titulo, l] of [[`Lo que ${t.nombre} le debe a FC`, remisiones], [`Lo que FC le debe a ${t.nombre}`, compras]]) {
    if (y > FONDO - 80) { doc.addPage(); y = 50 }
    letra(11); y = parrafo(titulo, IZQ, y, ANCHO, 14)
    autoTable(doc, {
      startY: y - 6, margin: { left: IZQ, right: IZQ, bottom: 36 }, theme: 'plain', showFoot: 'lastPage',
      head: [['Documento', 'Vence', 'Saldo antes', 'Se cruza', 'Queda']],
      body: l.map(x => [x.numero + (x.factura ? ` · factura ${x.factura}` : ''), fecha(x.vence), dinero(x.saldo), dinero(x.valor), dinero(x.saldo - x.valor)]),
      foot: [['Total', '', '', dinero(valor), '']],
      styles: { font: 'helvetica', fontSize: 9, textColor: TINTA, cellPadding: { top: 6, bottom: 6, left: 3, right: 3 }, lineColor: LINEA, lineWidth: { bottom: 0.5 } },
      headStyles: { fontStyle: 'normal', fontSize: 8, textColor: GRIS }, footStyles: { fontStyle: 'normal' },
      columnStyles: { 1: { cellWidth: 75 }, 2: { cellWidth: 90 }, 3: { cellWidth: 90 }, 4: { cellWidth: 90 } },
      didParseCell: ({ column, cell }) => { if (column.index > 1) cell.styles.halign = 'right' },
    })
    y = doc.lastAutoTable.finalY + 32
  }
  if (notas) { if (y > FONDO - 40) { doc.addPage(); y = 50 } letra(9, GRIS); y = parrafo(`Notas: ${notas}`, IZQ, y, ANCHO, 13) }

  // Las dos firmas siempre juntas en la misma hoja
  if (y + 110 > FONDO) { doc.addPage(); y = 50 }
  y += 60; doc.setDrawColor(...GRIS); doc.setLineWidth(0.5)
  for (const [x, quien] of [[IZQ, 'FC'], [326, t.nombre]]) {
    doc.line(x, y, x + 250, y)
    letra(10); const sigue = parrafo(quien, x, y + 15, 250, 14)
    letra(9, GRIS); doc.text('Nombre, documento y cargo de quien firma', x, sigue)
  }
  return doc
}
export const descargarActaCruce = d => dibujarActaCruce(d).save(`Acta de cruce ${d.numero}.pdf`)

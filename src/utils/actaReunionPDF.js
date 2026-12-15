// Acta de reunión para compartir o firmar (2026-12-15). Recibe la copia que arma la base (reunion_foto):
// la de un acta cerrada es fija, así que el PDF siempre sale como se aprobó. Las notas no se imprimen.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { FEISEN_LOGO_PNG, LOGO_ASPECT, NIT_FEISEN } from './exportOrdenCompraPDF'
import { ESTADOS_REUNION, RESPUESTAS, fechaHora, fechaLarga, renglones } from '../components/reuniones/comun'

const AZUL = [6, 71, 148], GRIS = [110, 110, 110], NEGRO = [30, 30, 30], M = 15
// La letra estándar del PDF no trae estos signos: se cambian por su equivalente
const txt = v => String(v ?? '').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/−/g, '-').replace(/[→↳]/g, '-').replace(/[  ]/g, ' ').trim()

const dma = f => (f || '').split('-').reverse().join('/')

export function crearActaPDF(a) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight(), util = ancho - 2 * M
  let y = 41
  const espacio = h => { if (y + h > alto - 18) { doc.addPage(); y = 18 } }
  const letra = (tam, color, peso = 'normal') => { doc.setFont('helvetica', peso); doc.setFontSize(tam); doc.setTextColor(...color) }
  const parrafo = (t, sangria = 0) => {
    letra(10, NEGRO)
    doc.splitTextToSize(txt(t), util - sangria).forEach((l, i) => {
      espacio(5)
      if (sangria && i === 0) doc.text('•', M + 1, y)
      doc.text(l, M + sangria, y); y += 4.8
    })
  }
  const titulo = t => { espacio(16); letra(11, AZUL, 'bold'); doc.text(t, M, y); y += 5.5 }
  // Título y tabla juntos: si no cabe al menos una fila, los dos pasan a la página siguiente
  const tabla = (t, opciones) => {
    espacio(34); titulo(t)
    autoTable(doc, { startY: y - 2.5, theme: 'grid', margin: { left: M, right: M, top: 18, bottom: 18 }, rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 9, textColor: NEGRO, lineColor: [225, 225, 225], cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: AZUL, textColor: [255, 255, 255], fontStyle: 'bold' }, ...opciones })
    y = doc.lastAutoTable.finalY + 8
  }

  try { doc.addImage(FEISEN_LOGO_PNG, 'PNG', M, 12, 48, 48 / LOGO_ASPECT, 'logo', 'FAST') } catch { /* sin logo no se bloquea */ }
  letra(14, AZUL, 'bold'); doc.text('Acta de reunión', ancho - M, 17, { align: 'right' })
  letra(9, GRIS)
  doc.text(`${a.numero} · versión ${a.version} · ${ESTADOS_REUNION[a.estado].texto}`, ancho - M, 22, { align: 'right' })
  doc.text(`Feisen S.A.S. · NIT ${NIT_FEISEN}`, ancho - M, 26.5, { align: 'right' })
  doc.setDrawColor(225, 225, 225); doc.line(M, 34, ancho - M, 34)

  letra(13, NEGRO, 'bold')
  for (const l of doc.splitTextToSize(txt(a.titulo), util)) { doc.text(l, M, y); y += 5.8 }
  letra(9.5, GRIS)
  for (const l of doc.splitTextToSize(txt([fechaLarga(a.fecha), a.hora, a.lugar, a.convoca && `Convoca: ${a.convoca}`].filter(Boolean).join(' · ')), util)) { doc.text(l, M, y); y += 4.6 }
  y += 4

  if (txt(a.resumen)) { titulo('Resumen'); txt(a.resumen).split('\n').filter(l => l.trim()).forEach(l => parrafo(l)); y += 4 }
  for (const [t, v] of [['Decisiones', a.decisiones], ['Temas abiertos', a.abiertos]]) {
    const ls = renglones(v)
    if (ls.length) { titulo(t); ls.forEach(l => { parrafo(l, 5); y += 0.8 }); y += 3.5 }
  }
  const tareas = (a.tareas || []).filter(t => t.estado !== 'cancelada')
  if (tareas.length) {
    tabla('Tareas', { head: [['Responsable', 'Tarea', 'Resultado que entrega', 'Fecha límite']], columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' }, 2: { cellWidth: 50 }, 3: { cellWidth: 26 } },
      body: tareas.map(t => [txt(t.responsable) || 'Por confirmar', txt(t.titulo), txt(t.resultado), t.vence ? dma(t.vence) : 'Por confirmar']) })
  }
  if (a.anteriores?.length) {
    tabla('Pendientes de reuniones anteriores', { head: [['Responsable', 'Tarea', 'Avance', 'Fecha límite']], columnStyles: { 0: { cellWidth: 38 }, 2: { cellWidth: 50 }, 3: { cellWidth: 26 } },
      body: a.anteriores.map(t => [txt(t.responsable), `${txt(t.titulo)} (${t.reunion})`, txt(t.avance), dma(t.vence)]) })
  }
  tabla('Asistentes y aprobación', { head: [['Nombre', 'Cargo', 'Aprobación', 'Firma']], columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 48 }, 2: { cellWidth: 46 } }, bodyStyles: { minCellHeight: 11, valign: 'middle' },
    body: (a.asistentes || []).map(p => [txt(p.nombre), txt(p.cargo),
      !p.asistio ? 'No asistió' : txt([RESPUESTAS[p.respuesta].texto + (p.respondido_at ? ` · ${fechaHora(p.respondido_at)}` : ''), p.comentario].filter(Boolean).join('\n')), '']) })

  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) { doc.setPage(i); letra(8, GRIS); doc.text(`${a.numero} · página ${i} de ${n}`, ancho - M, alto - 9, { align: 'right' }) }
  return doc
}

export const descargarActaPDF = a => crearActaPDF(a).save(`Acta ${a.numero}${a.version > 1 ? ` v${a.version}` : ''} - ${a.fecha}.pdf`)

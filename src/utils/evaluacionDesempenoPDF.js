// Evaluación de desempeño para imprimir y firmar (pedido de Angie, 2026-12-15).
// Firman siempre tres personas: el evaluado, el jefe inmediato y el representante de RRHH.
// La «Proyección» (potencial, ascenso) NO se imprime: es una opinión interna del jefe.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { FEISEN_LOGO_PNG, LOGO_ASPECT, NIT_FEISEN } from './exportOrdenCompraPDF'
import { nombreCompleto, formatoFecha } from '../components/rrhh/catalogosRRHH'
import { resultadoFinal, porcentaje, etiquetaDe, maxEscala } from '../components/rrhh/desempeno/desempenoCalculo'

const AZUL = [6, 71, 148]
const GRIS = [110, 110, 110]
const NEGRO = [30, 30, 30]
const M = 15
const ESTADO = { pendiente: 'Pendiente', en_curso: 'En curso', cumplido: 'Cumplido' }

// La letra estándar del PDF no trae estos signos: se cambian por su equivalente
const txt = (v) => String(v ?? '').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/−/g, '-').replace(/[→↳]/g, '-').trim()
const num = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: 2 }))

// Filas de la tabla: cada criterio y, si está subdividido, sus KPI's debajo
function filasItems(items) {
  const filas = []
  let grupo = null
  for (const it of items) {
    if (it.grupo && it.grupo !== grupo) {
      filas.push([{ content: txt(it.grupo), styles: { fontStyle: 'bold' } }, { content: `${num(it.peso_grupo)} %`, styles: { fontStyle: 'bold' } }, '', ''])
    }
    grupo = it.grupo || null
    const detalle = [it.meta && `Meta: ${txt(it.meta)}`, it.real && `Resultado: ${txt(it.real)}`].filter(Boolean).join(' · ')
    filas.push([
      { content: txt(it.nombre) + (detalle ? `\n${detalle}` : ''), styles: it.grupo ? { cellPadding: { top: 1.8, bottom: 1.8, right: 2, left: 7 } } : {} },
      it.peso === null || it.peso === undefined ? '—' : `${num(it.peso)} %`,
      { content: num(it.nota), styles: { fontStyle: 'bold' } },
      txt(it.comentario),
    ])
  }
  return filas
}

export function crearPDFEvaluacion({ ev, emp, ciclo }) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const util = ancho - 2 * M
  const nombre = nombreCompleto(emp)
  const escala = ciclo.escala || []

  try { doc.addImage(FEISEN_LOGO_PNG, 'PNG', M, 12, 48, 48 / LOGO_ASPECT, 'logo', 'FAST') } catch { /* sin logo no se bloquea */ }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...AZUL)
  doc.text('Evaluación de desempeño', ancho - M, 17, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GRIS)
  doc.text(`Periodo evaluado: ${formatoFecha(ciclo.fecha_inicio)} a ${formatoFecha(ciclo.fecha_fin)}`, ancho - M, 22, { align: 'right' })
  doc.text(`Feisen S.A.S. · NIT ${NIT_FEISEN}`, ancho - M, 26.5, { align: 'right' })
  doc.setDrawColor(225, 225, 225); doc.line(M, 34, ancho - M, 34)

  const dato = (etq, val, x, y, w) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text(etq, x, y)
    doc.setFontSize(10); doc.setTextColor(...NEGRO); doc.text(doc.splitTextToSize(txt(val) || '—', w)[0], x, y + 4.5)
  }
  dato('Evaluado', nombre, M, 39, 90)
  dato('Documento', `${emp?.tipo_documento || ''} ${emp?.numero_documento || ''}`, M + 95, 39, util - 95)
  dato('Cargo', [ev.cargo_nombre, ev.area].filter(Boolean).join(' · '), M, 50, 90)
  dato('Fecha de la evaluación', ev.fecha_evaluacion ? formatoFecha(ev.fecha_evaluacion) : '', M + 95, 50, util - 95)
  dato('Evaluador (jefe inmediato)', ev.evaluador, M, 61, 90)
  let y = 71

  // Pasa de página si no cabe un bloque de `h` mm
  const espacio = (h) => { if (y + h > alto - 18) { doc.addPage(); y = 18 } }
  const estilos = {
    margin: { left: M, right: M, top: 18, bottom: 18 },
    styles: { font: 'helvetica', fontSize: 9, textColor: NEGRO, lineColor: [225, 225, 225], cellPadding: 1.8, overflow: 'linebreak' },
    headStyles: { fillColor: AZUL, textColor: [255, 255, 255], fontStyle: 'bold' },
  }
  const tablaItems = (titulo, items) => {
    if (!items.length) return
    espacio(20)
    autoTable(doc, {
      ...estilos, startY: y, theme: 'grid',
      head: [[titulo, 'Peso', `Nota (1 a ${maxEscala(escala)})`, 'Comentario']],
      body: filasItems(items),
      columnStyles: { 0: { cellWidth: 72 }, 1: { cellWidth: 18, halign: 'right' }, 2: { cellWidth: 24, halign: 'center' } },
      rowPageBreak: 'avoid',
    })
    y = doc.lastAutoTable.finalY + 5
  }
  const items = ev.items || []
  tablaItems(ciclo.tipo === 'jefes' ? 'KPIs del área' : 'Criterio / KPI', items.filter(i => i.tipo === 'objetivo'))
  tablaItems('Competencia', items.filter(i => i.tipo === 'competencia'))

  // Resultado
  const final = resultadoFinal(ev)
  if (final !== null) {
    espacio(16)
    doc.setFillColor(235, 240, 248); doc.rect(M, y, util, 11, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...AZUL)
    doc.text('Resultado final', M + 3, y + 7)
    doc.text(`${num(final)} de ${maxEscala(escala)} · ${porcentaje(final, escala)} % · ${txt(etiquetaDe(final, escala))}`, ancho - M - 3, y + 7, { align: 'right' })
    y += 17
  }
  if (ev.falta_grave) {
    espacio(8)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...NEGRO)
    doc.text('Falta grave documentada en el periodo: las competencias quedan en cero.', M, y); y += 7
  }

  // Textos: solo los que se llenaron
  for (const [titulo, valor] of [
    ['Observaciones', ev.observaciones], ['Recomendaciones', ev.recomendaciones], ['Fortalezas', ev.fortalezas],
    ['Oportunidades de mejora', ev.oportunidades], ['Comentario del colaborador', ev.comentario_colaborador],
  ]) {
    if (!txt(valor)) continue
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
    const lineas = doc.splitTextToSize(txt(valor), util)
    espacio(6 + Math.min(lineas.length, 4) * 4.5)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...AZUL); doc.text(titulo, M, y); y += 5
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...NEGRO)
    for (const l of lineas) { espacio(5); doc.text(l, M, y); y += 4.5 }
    y += 3.5
  }

  const compromisos = (ev.plan_accion || []).filter(p => txt(p.accion))
  if (compromisos.length) {
    espacio(20)
    autoTable(doc, {
      ...estilos, startY: y, theme: 'grid',
      head: [['Compromiso', 'Responsable', 'Fecha', 'Estado']],
      body: compromisos.map(p => [txt(p.accion), txt(p.responsable) || '—', p.fecha ? formatoFecha(p.fecha) : '—', ESTADO[p.estado] || 'Pendiente']),
      columnStyles: { 1: { cellWidth: 42 }, 2: { cellWidth: 30 }, 3: { cellWidth: 24 } },
      rowPageBreak: 'avoid',
    })
    y = doc.lastAutoTable.finalY + 7
  }

  // Firmas: el bloque completo queda siempre en la misma hoja
  espacio(58)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...NEGRO)
  const acuerdo = doc.splitTextToSize('Los abajo firmantes estuvieron presentes en la evaluación, conocen su resultado y están de acuerdo con las observaciones, recomendaciones y compromisos aquí registrados.', util)
  doc.text(acuerdo, M, y); y += acuerdo.length * 4.5 + 22
  const sep = 8, w = (util - 2 * sep) / 3
  const firmas = [
    { rol: 'Evaluado', nombre, documento: `${emp?.tipo_documento || ''} ${emp?.numero_documento || ''}`.trim() },
    { rol: 'Jefe inmediato', nombre: ev.evaluador },
    { rol: 'Representante de Recursos Humanos' },
  ]
  firmas.forEach((f, i) => {
    const x = M + i * (w + sep)
    doc.setDrawColor(90, 90, 90); doc.line(x, y, x + w, y)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...NEGRO); doc.text(f.rol, x, y + 4.5)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    const nom = doc.splitTextToSize(`Nombre: ${txt(f.nombre) || '____________________'}`, w).slice(0, 2)
    doc.text(nom, x, y + 9)
    doc.text(f.documento ? `Documento: ${f.documento}` : 'C.C.: ______________________', x, y + 17)
    doc.text('Fecha: ______________________', x, y + 22)
  })

  const paginas = doc.getNumberOfPages()
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GRIS)
    doc.text(txt(nombre), M, alto - 9)
    doc.text(`Página ${p} de ${paginas}`, ancho - M, alto - 9, { align: 'right' })
  }
  return doc
}

export function descargarPDFEvaluacion(datos) {
  const limpio = nombreCompleto(datos.emp).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, ' ').trim()
  crearPDFEvaluacion(datos).save(`Evaluacion de desempeno - ${limpio} - ${datos.ev.fecha_evaluacion || ''}.pdf`)
}

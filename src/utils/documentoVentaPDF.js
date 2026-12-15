// PDF de la remisión y de la cotización de FC. Copia el "Formato_Remision_FC.pdf" que pasó Angie (15/12/2026):
// mismas medidas (hoja carta dividida en 952 unidades de ancho), colores, cajas y logo. Letra Helvetica.
import { jsPDF } from 'jspdf'

export const ICONO_FC = 'data:image/png;base64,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'
export const NOMBRE_FC = 'data:image/png;base64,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'

const AZUL = [6, 71, 148], ROJO = [180, 39, 29], TINTA = [31, 41, 55], GRIS = [91, 100, 114]
const FONDO = [243, 244, 248], FILA = [247, 248, 252], LINEA = [218, 223, 231]
const ANCHO = 952, ALTO = 1232, M = 56, DER = 896
const FILA_ALTO = 40, FILAS_MIN = 8

const fecha = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—'
const num = n => Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dinero = n => `$ ${num(n)}`

// Número largo del formato: RM-2026-00834 (el mismo consecutivo del ERP con el año de la fecha)
export const numeroLargo = (prefijo, numero, iso) => `${prefijo}-${iso.slice(0, 4)}-${String(numero).padStart(5, '0')}`

// 13650000 → "Trece millones seiscientos cincuenta mil pesos m/cte."
const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve']
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']
const hasta999 = n => {
  if (n === 100) return 'cien'
  const r = n % 100
  return [CENTENAS[Math.floor(n / 100)], r < 30 ? UNIDADES[r] : DECENAS[Math.floor(r / 10)] + (r % 10 ? ` y ${UNIDADES[r % 10]}` : '')].filter(Boolean).join(' ')
}
// "uno" se acorta delante de mil, millones y pesos: veintiún mil, treinta y un millones
const corto = t => t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')
const hasta999999 = n => {
  const miles = Math.floor(n / 1000)
  return [miles === 1 ? 'mil' : miles ? `${corto(hasta999(miles))} mil` : '', hasta999(n % 1000)].filter(Boolean).join(' ')
}
export function enLetras(valor) {
  const centavos = Math.round(Number(valor) * 100)
  const entero = Math.floor(centavos / 100), resto = centavos % 100
  const millones = Math.floor(entero / 1e6), bajo = entero % 1e6
  const partes = [millones === 1 ? 'un millón' : millones ? `${corto(hasta999999(millones))} millones` : '', corto(hasta999999(bajo))].filter(Boolean)
  const texto = `${partes.join(' ') || 'cero'}${millones && !bajo ? ' de' : ''} ${entero === 1 ? 'peso' : 'pesos'}${resto ? ` con ${String(resto).padStart(2, '0')}/100` : ''} m/cte.`
  return texto[0].toUpperCase() + texto.slice(1)
}

/**
 * Dibuja el documento. `d`: { titulo, numero, casillas: [[etiqueta, valor]×4], izquierda y derecha: { titulo, nombre?, campos: [[etiqueta, valor]] },
 * lineas: [{ descripcion, cantidad, precio_unitario, descuento, subtotal }], notas, total, firmas: [[nombre, detalle, rojo?]], pie, anulada }
 */
export function dibujarDocumento(d) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true })
  const k = 612 / ANCHO
  const color = (c, que = 'Text') => doc[`set${que}Color`](...c)
  const letra = (tam, peso = 'normal', c = TINTA) => { doc.setFont('helvetica', peso); doc.setFontSize(tam * k); color(c) }
  const ancho = t => doc.getTextWidth(t) / k
  // espacio: separación entre letras, para las etiquetas en mayúscula
  const texto = (t, x, y, { der = false, espacio = 0 } = {}) => {
    const s = String(t)
    const px = der ? x - ancho(s) - espacio * (s.length - 1) : x
    doc.text(s, px * k, y * k, { charSpace: espacio * k || 0.0001 })   // con 0 jsPDF deja el espaciado del texto anterior
  }
  const caja = (x, y, w, h, { relleno, borde, r = 11 } = {}) => {
    if (relleno) color(relleno, 'Fill')
    if (borde) { color(borde, 'Draw'); doc.setLineWidth(1.2 * k) }
    doc.roundedRect(x * k, y * k, w * k, h * k, r * k, r * k, relleno && borde ? 'FD' : relleno ? 'F' : 'S')
  }
  const barra = (x, y, w, h, c) => { color(c, 'Fill'); doc.rect(x * k, y * k, w * k, h * k, 'F') }
  const raya = (x1, y, x2, c = LINEA, g = 1.2) => { color(c, 'Draw'); doc.setLineWidth(g * k); doc.line(x1 * k, y * k, x2 * k, y * k) }
  const partir = (t, w) => doc.splitTextToSize(String(t), w * k)
  // Achica la letra hasta que quepa en una línea; si ni así, recorta
  const ajustar = (t, w, tam, peso, c, min = 11) => {
    let s = String(t)
    letra(tam, peso, c)
    while (ancho(s) > w && tam > min) letra(--tam, peso, c)
    if (ancho(s) > w) { while (s.length > 1 && ancho(`${s}...`) > w) s = s.slice(0, -1); s = `${s.trimEnd()}...` }
    return s
  }

  // Nombre o dirección largos: una línea, o dos más pequeñas
  const enDos = (t, x, y, w, tam, peso) => {
    const una = ajustar(t, w, tam, peso, TINTA, Math.max(12, tam - 4))
    if (!una.endsWith('...')) { texto(una, x, y); return }
    const menor = Math.max(10.5, tam - 5.5)
    letra(menor, peso)
    const partes = partir(t, w).slice(0, 2)
    partes.forEach((s, j) => texto(s, x, y - (partes.length > 1 ? 8 : 0) + j * (menor + 2)))
  }

  const encabezado = () => {
    barra(0, 0, 714, 10, AZUL); barra(714, 0, ANCHO - 714, 10, ROJO)
    barra(0, ALTO - 8, 238, 8, ROJO); barra(238, ALTO - 8, ANCHO - 238, 8, AZUL)
    doc.addImage(ICONO_FC, 'PNG', 54 * k, 46 * k, 72 * k, 80 * k, 'icono')
    doc.addImage(NOMBRE_FC, 'PNG', 144 * k, 58 * k, 104 * k, 38 * k, 'nombre')
    letra(12.5, 'normal', GRIS); texto('MANUFACTURA INDUSTRIAL · COLOMBIA', 147, 112, { espacio: 2 })
    letra(13, 'bold', ROJO); texto(d.titulo, DER, 70, { der: true, espacio: 3.5 })
    letra(35, 'bold', AZUL); texto(`N.º ${d.numero}`, DER, 109, { der: true })
  }
  const datos = () => {
    caja(M, 147, 840, 69, { relleno: FONDO })
    d.casillas.forEach(([e, v], i) => {
      const x = 77 + i * 210
      if (i) { color(LINEA, 'Draw'); doc.setLineWidth(1.2 * k); doc.line((x - 22) * k, 161 * k, (x - 22) * k, 202 * k) }
      letra(12.5, 'bold', ROJO); texto(e, x, 174, { espacio: 1 })
      texto(ajustar(v || '—', 180, 17, 'bold', TINTA), x, 199)
    })
    for (const [b, x] of [[d.izquierda, M], [d.derecha, 485]]) {
      caja(x, 240, 411, 172, { borde: LINEA })
      letra(12.5, 'bold', AZUL); texto(b.titulo, x + 22, 270, { espacio: 1.6 })
      let y = 298
      if (b.nombre) { enDos(b.nombre, x + 22, 303, 367, 19, 'bold'); y = 332 }
      for (const [e, v] of b.campos) {
        letra(14, 'normal', GRIS); texto(e, x + 22, y)
        const x0 = x + (b.nombre ? 113 : 139)
        if (v) enDos(v, x0, y, x + 389 - x0, 14, 'normal')
        else { color([170, 178, 190], 'Draw'); doc.setLineWidth(k); doc.setLineDashPattern([1.5 * k, 1.5 * k], 0); doc.line(x0 * k, (y + 4) * k, (x + 389) * k, (y + 4) * k); doc.setLineDashPattern([], 0) }
        y += 29
      }
    }
  }

  // Filas: la descripción puede ocupar varias líneas
  letra(14.5, 'bold')
  const filas = d.lineas.map((l, i) => {
    const desc = partir(l.descripcion, 290)
    const dto = Number(l.descuento) > 0 ? `Precio ${dinero(l.precio_unitario)} menos ${num(l.descuento).replace(/,?0+$/, '')} % de descuento` : ''
    return { ...l, n: String(i + 1).padStart(2, '0'), desc, dto, neto: dto ? Number(l.subtotal) / Number(l.cantidad) : l.precio_unitario, alto: FILA_ALTO + (desc.length - 1) * 17 + (dto ? 15 : 0) + (l.parcial ? 15 : 0) }
  })
  letra(14.5)
  const notas = d.notas ? d.notas.split('\n').flatMap(p => partir(p || ' ', 439)).slice(0, 30) : []   // más de 30 renglones no cabe en la hoja
  const altoNotas = Math.max(142, 62 + notas.length * 22)
  const altoCierre = 24 + altoNotas + 160            // notas y total + firmas
  const FIN = 1166                                   // raya del pie

  const cabezaTabla = y => {
    color(AZUL, 'Fill'); doc.roundedRect(M * k, y * k, 840 * k, 40 * k, 11 * k, 11 * k, 'F'); doc.rect(M * k, (y + 20) * k, 840 * k, 20 * k, 'F')
    letra(12.5, 'bold', [255, 255, 255])
    texto('ÍTEM', 71, y + 25, { espacio: 1 }); texto('DESCRIPCIÓN', 136, y + 25, { espacio: 1 }); texto('CANT.', 488, y + 25, { der: true, espacio: 1 }); texto('UND.', 516, y + 25, { espacio: 1 })
    texto('VALOR UNIT.', 722, y + 25, { der: true, espacio: 1 }); texto('VALOR TOTAL', 881, y + 25, { der: true, espacio: 1 })
  }
  const pintarFila = (f, y, alto, par, fin) => {
    if (par) barra(M + 1, y, 838, alto, FILA)
    if (!fin) raya(M, y + alto, DER)
    if (!f) return
    letra(14.5, 'normal', GRIS); texto(f.n, 82, y + 25)
    letra(14.5, 'bold'); f.desc.forEach((t, i) => texto(t, 136, y + 25 + i * 17))
    if (f.dto) { letra(11.5, 'normal', GRIS); texto(f.dto, 136, y + 25 + f.desc.length * 17 - 2) }
    if (f.parcial) { letra(11.5, 'bold', ROJO); texto(f.parcial, 136, y + 25 + f.desc.length * 17 - 2 + (f.dto ? 15 : 0)) }
    letra(14.5); texto(num(f.cantidad), 488, y + 25, { der: true }); texto('Unidad', 516, y + 25); texto(dinero(f.neto), 722, y + 25, { der: true })
    letra(14.5, 'bold'); texto(dinero(f.subtotal), 881, y + 25, { der: true })
  }

  let i = 0, y
  for (let pagina = 1; ; pagina++) {
    if (pagina > 1) doc.addPage()
    encabezado()
    let arriba = 147
    if (pagina === 1) { datos(); arriba = 436 }
    const falta = filas.slice(i).reduce((s, f) => s + f.alto, 0)
    const ultima = arriba + 40 + falta + altoCierre <= FIN || (pagina > 1 && i >= filas.length)
    const tope = ultima ? Infinity : FIN - 24
    y = arriba + 40
    let n = 0
    const renglones = []
    while (i < filas.length && y + filas[i].alto <= tope) { renglones.push([filas[i], y, filas[i].alto]); y += filas[i].alto; i++; n++ }
    // renglones vacíos hasta completar la tabla del formato, si caben
    while (ultima && pagina === 1 && n < FILAS_MIN && y + FILA_ALTO + altoCierre <= FIN) { renglones.push([null, y, FILA_ALTO]); y += FILA_ALTO; n++ }
    renglones.forEach((r, j) => pintarFila(...r, j % 2, j === renglones.length - 1))   // la última sin raya: la cierra el borde redondeado
    if (n) { cabezaTabla(arriba); caja(M, arriba, 840, y - arriba, { borde: LINEA }) } else y = arriba - 24
    if (ultima) break
  }

  y += 24
  caja(M, y, 481, altoNotas, { relleno: FONDO })
  letra(12.5, 'bold', AZUL); texto('OBSERVACIONES', 77, y + 29, { espacio: 1.6 })
  letra(14.5); notas.forEach((t, j) => texto(t, 77, y + 56 + j * 22))
  color(AZUL, 'Fill'); doc.roundedRect(555 * k, y * k, 341 * k, 62 * k, 11 * k, 11 * k, 'F'); doc.rect(555 * k, (y + 30) * k, 341 * k, 32 * k, 'F')
  caja(555, y, 341, 142, { borde: AZUL })
  letra(14, 'bold', [255, 255, 255]); texto('TOTAL', 575, y + 37, { espacio: 1.4 })
  texto(ajustar(dinero(d.total), 225, 27, 'bold', [255, 255, 255]), 876, y + 41, { der: true })
  letra(12.5, 'bold', GRIS); texto('Son:', 575, y + 85)
  letra(14); let letras = partir(enLetras(d.total), 300)
  if (letras.length > 2) { letra(11.5); letras = partir(enLetras(d.total), 300) }
  letras.forEach((t, j) => texto(t, 575, y + 104 + j * (letras.length > 2 ? 14 : 20)))

  const yf = y + altoNotas + 75
  const anchoFirma = (840 - 27 * (d.firmas.length - 1)) / d.firmas.length
  d.firmas.forEach(([nombre, detalle, rojo], j) => {
    const x = M + j * (anchoFirma + 27)
    raya(x, yf, x + anchoFirma, rojo ? ROJO : TINTA, 2)
    letra(14.5, 'bold', rojo ? ROJO : TINTA); texto(nombre, x, yf + 22)
    letra(12.5, 'normal', GRIS); texto(detalle, x, yf + 45)
  })

  const paginas = doc.getNumberOfPages()
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p)
    raya(M, FIN, DER)
    letra(12.5, 'normal', GRIS); texto(d.pie, M, 1194); texto(`Página ${p} / ${paginas}`, DER, 1194, { der: true })
    if (d.anulada) {
      doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.16 }))
      letra(170, 'bold', ROJO); doc.text('ANULADA', 476 * k, 720 * k, { align: 'center', angle: 35 })
      doc.restoreGraphicsState()
    }
  }
  return doc
}

const cliente = t => [['NIT', t?.numero_documento ? `${t.numero_documento}${t.dv ? `-${t.dv}` : ''}` : ''], ['Dirección', t?.direccion], ['Ciudad', t?.ciudad]]

// r: remisión con `cliente` (conta_terceros), `cotizacion` y `ventas_remision_lineas`; `ordenes`: números de OF de esa cotización
// pedido: { cerrado, lineas: [{ id, descripcion, cantidad, falta }] } para decir qué queda pendiente cuando la entrega es parcial
const sinCeros = n => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 })
export const pdfRemision = (r, ordenes = [], pedido = null) => {
  const faltan = pedido && !pedido.cerrado && r.estado !== 'anulada' ? pedido.lineas.filter(l => l.falta > 0) : []
  const linea = l => {
    const p = pedido?.lineas.find(x => x.id === l.cotizacion_linea_id)
    return p && p.cantidad > Number(l.cantidad) ? { ...l, parcial: `Pedido ${sinCeros(p.cantidad)} · entrega ${sinCeros(l.cantidad)}${pedido.cerrado ? '' : ` · queda pendiente ${sinCeros(p.falta)}`}` } : l
  }
  const pendiente = faltan.length ? `ENTREGA PARCIAL. Queda pendiente: ${faltan.map(l => `${sinCeros(l.falta)} x ${l.descripcion}`).join('; ')}.` : ''
  return dibujarDocumento({
  titulo: 'REMISIÓN DE ENTREGA', numero: numeroLargo('RM', r.numero, r.fecha),
  casillas: [['FECHA DE REMISIÓN', fecha(r.fecha)], ['PEDIDO', `CT-${String(r.cotizacion?.numero).padStart(4, '0')}`],
    ['ORDEN DE FAB.', ordenes.map(n => `OF-${String(n).padStart(4, '0')}`).join(', ')], ['FECHA DE ENTREGA', fecha(r.fecha)]],
  izquierda: { titulo: 'CLIENTE / DESTINATARIO', nombre: r.cliente?.nombre || '—', campos: cliente(r.cliente) },
  derecha: { titulo: 'DATOS DE DESPACHO', campos: ['Transportador', 'Conductor', 'Placa vehículo', 'Destino'].map(c => [c, '']) },
  lineas: [...r.ventas_remision_lineas].sort((a, b) => a.orden - b.orden).map(linea), notas: [pendiente, r.notas].filter(Boolean).join('\n'), total: r.total,
  firmas: [['Elaboró', 'Nombre y C.C.'], ['Despachó', 'Nombre y C.C.'], ['Recibí a satisfacción', 'Nombre, C.C., fecha y sello', true]],
  pie: 'Este documento soporta la entrega de la mercancía relacionada y no constituye factura de venta.', anulada: r.estado === 'anulada',
  })
}

// c: cotización con `creador` y `ventas_cotizacion_lineas`; el nivel de precio no se imprime
export const pdfCotizacion = (c, tercero) => dibujarDocumento({
  titulo: 'COTIZACIÓN', numero: numeroLargo('CT', c.numero, c.fecha),
  casillas: [['FECHA', fecha(c.fecha)], ['VÁLIDA HASTA', fecha(c.valida_hasta)], ['ASESOR', c.creador?.nombre], ['PRODUCTOS', String(c.ventas_cotizacion_lineas.length)]],
  izquierda: { titulo: 'CLIENTE', nombre: tercero?.nombre || '—', campos: cliente(tercero) },
  derecha: { titulo: 'CONTACTO', campos: [['Teléfono', tercero?.telefono], ['Correo', tercero?.email], ['Contacto', ''], ['Lugar de entrega', '']] },
  lineas: [...c.ventas_cotizacion_lineas].sort((a, b) => a.orden - b.orden), notas: c.notas, total: c.total,
  firmas: [['Elaboró', 'Nombre y C.C.'], ['Aceptado por el cliente', 'Nombre, C.C., fecha y sello', true]],
  pie: 'Esta cotización no constituye factura de venta.',
})

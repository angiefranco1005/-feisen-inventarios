// Descargar y subir la lista de precios en Excel. Se sube el mismo archivo que se descarga: la columna
// "ID ERP" dice qué fila es cuál; una fila sin ID es un producto nuevo. Nada se guarda sin ver antes el resumen.
import XLSX from 'xlsx-js-style'
import { NIVELES } from './comun'

const COL_ID = 'ID ERP (no cambiar)'
const colPrecio = n => `(${n}) ${NIVELES[n - 1].nombre}`
const limpio = v => String(v ?? '').replace(/\s+/g, ' ').trim()

export function descargarPrecios(precios) {
  const filas = precios.map(p => ({
    'Código': p.codigo || '', 'SKU': p.sku || '', 'Tipo': p.tipo === 'motor' ? 'Motor' : 'Producto', 'Categoría': p.categoria || '',
    'Descripción': p.descripcion, 'Producto del ERP': p.producto?.nombre || '',
    ...Object.fromEntries(NIVELES.map(({ n }) => [colPrecio(n), p[`precio_${n}`] == null ? '' : Number(p[`precio_${n}`])])),
    [COL_ID]: p.id,
  }))
  const ws = XLSX.utils.json_to_sheet(filas)
  ws['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 34 }, { wch: 62 }, { wch: 46 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 38 }]
  ws['!autofilter'] = { ref: ws['!ref'] }
  const r = XLSX.utils.decode_range(ws['!ref'])
  for (let c = 0; c <= r.e.c; c++) {
    const h = ws[XLSX.utils.encode_cell({ r: 0, c })]
    if (h) h.s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType: 'solid', fgColor: { rgb: '064794' } } }
    for (let f = 1; f <= r.e.r && c >= 6 && c <= 9; f++) {
      const celda = ws[XLSX.utils.encode_cell({ r: f, c })]
      if (celda?.t === 'n') celda.z = '#,##0.##'
    }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Lista de precios')
  XLSX.writeFile(wb, `Lista de precios FC ${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}.xlsx`)
}

// '' = vacío (null) · número válido · undefined = no se entiende (#N/A, texto…)
function leerCelda(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = typeof v === 'number' ? v : Number(limpio(v).replace(/[$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  if (!Number.isFinite(n) || n < 0) return undefined
  return n === 0 ? null : Math.round(n * 100) / 100
}

// Compara el archivo con la lista actual. No guarda nada.
export async function leerExcelPrecios(archivo, precios) {
  let filas
  try {
    const wb = XLSX.read(await archivo.arrayBuffer())
    const hoja = wb.Sheets['Lista de precios'] || wb.Sheets[wb.SheetNames[0]]
    filas = XLSX.utils.sheet_to_json(hoja, { defval: '' })
  } catch { return { error: 'No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).' } }
  if (!filas.length || !(COL_ID in filas[0]) || !('Descripción' in filas[0])) {
    return { error: 'Este Excel no es el de la lista del ERP. Descárgalo primero, cambia los precios ahí y súbelo.' }
  }
  const porId = new Map(precios.map(p => [p.id, p]))
  const nombres = new Set(precios.map(p => `${p.tipo}|${limpio(p.descripcion).toUpperCase()}`))
  const niveles = NIVELES.map(x => x.n).filter(n => colPrecio(n) in filas[0])
  const cambios = [], nuevos = [], problemas = [], vistos = new Set()

  filas.forEach((f, i) => {
    const desc = limpio(f['Descripción']), id = limpio(f[COL_ID]), fila = i + 2
    if (!desc && !id) return
    const valores = Object.fromEntries(niveles.map(n => [`precio_${n}`, leerCelda(f[colPrecio(n)])]))
    if (Object.values(valores).includes(undefined)) { problemas.push(`Fila ${fila} (${desc}): hay un precio que no es un número.`); return }
    if (id) {
      const p = porId.get(id)
      if (!p) { problemas.push(`Fila ${fila} (${desc}): ya no está en la lista del ERP.`); return }
      if (vistos.has(id)) { problemas.push(`Fila ${fila} (${desc}): está repetida en el archivo.`); return }
      vistos.add(id)
      const difs = niveles.filter(n => Number(p[`precio_${n}`] || 0) !== Number(valores[`precio_${n}`] || 0))
        .map(n => ({ nivel: n, antes: p[`precio_${n}`], despues: valores[`precio_${n}`] }))
      if (difs.length) cambios.push({ precio: p, valores, difs })
      return
    }
    const tipo = /^motor$/i.test(limpio(f['Tipo'])) ? 'motor' : 'producto'
    const clave = `${tipo}|${desc.toUpperCase()}`
    if (nombres.has(clave)) { problemas.push(`Fila ${fila} (${desc}): no trae ID y ya existe uno con ese nombre.`); return }
    nombres.add(clave)
    nuevos.push({ tipo, codigo: limpio(f['Código']) || null, sku: limpio(f['SKU']) || null, categoria: limpio(f['Categoría']) || null, descripcion: desc, ...valores })
  })
  return { cambios, nuevos, problemas }
}

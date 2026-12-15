// Convierte el Excel de ventas "L. PRECIOS 09/2026.xlsx" a las filas de ventas_precios (una sola vez, 15/12/2026).
// Uso (desde la raíz del repo): node contabilidad/importacion/lista-precios-ventas.cjs <lista.xlsx> <salida.json>
// · Máquinas: solo entra la fila "SIN MOTOR" (estructura); las combinaciones con motor se arman solas en la cotización.
// · Motores: hoja 4, con el mismo precio en los 4 niveles.
// · Vacíos, #N/A y valores menores de $100 (restos de fórmulas) quedan sin precio.
// · `erp` es el nombre del producto del ERP cuando es seguro; lo demás queda sin unir para que ventas lo revise.
const XLSX = require('xlsx'), fs = require('fs')
const wb = XLSX.readFile(process.argv[2])
const hoja = n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }).slice(1)
const t = v => String(v ?? '').replace(/\s+/g, ' ').trim()
const precio = v => { const n = Number(v); return Number.isFinite(n) && n >= 100 ? Math.round(n * 100) / 100 : null }
const filas = hoja('1. LISTAS DE PRECIOS').filter(r => t(r[3]))
const conBase = new Set(filas.filter(r => /SIN MOTOR/i.test(r[3])).map(r => t(r[2])))

const medida = s => t(s).replace('*', '').replace(',5', ' 1/2').replace(/^0 1/, '1')
const FIJOS = {
  'MEZCLADORA DEPER LÍNEA COMPACT 150': 'MEZCLADORA DEPER LINEA COMPACT 150',
  'MZ-5': 'MEZCLADORA LITE MIX - 1/2 B', 'MZ-6': 'MEZCLADORA LITE MIX - 1 B', 'MZ-1': 'MEZCLADORA - 1/2 B', 'MZ-2': 'MEZCLADORA - 1 B',
  'MZ-3': 'MEZCLADORA - 1 1/2 B', 'MZ-4': 'MEZCLADORA - 2 B', 'PG-300': 'PLUMA GRÚA - PLUMA 300 KG', 'PGCF-12': 'PLUMA GRÚA - PLUMA 120 KG LITE',
  'CL-01CF': 'CORTADORA DE LADRILLO', 'CP-01CF': 'CORTADORA DE PISO', 'RZ-2CF': 'RANA VIBROCOMPACTADORA - ZANJERA', 'R-1CF': 'RANA VIBROCOMPACTADORA - CONVENCIONAL',
  'VIBRAG3': 'BASE PARA VIBRADOR - CON MANGUERA 4MTS',
  'APISONADOR HONDA GXR100': 'APISONADOR - GASOLINA HONDA GXR100', 'APISONADOR HONDA GXR120': 'APISONADOR - GASOLINA HONDA GXR120',
  'APISONADOR HONDA GXR160': 'APISONADOR - GASOLINA HONDA GXR160', 'APISONADOR KAMA DIESEL': 'APISONADOR - DIESEL KAMA',
  'APISONADOR HUSQVARNA LT6005 GASOLINA': 'APISONADOR - GASOLINA HUSQVARNA LT6005', 'APISONADOR MASALTA HONDA GXR120 GASOLINA': 'APISONADOR - MASALTA GASOLINA HINDA GXR120',
  'ALLANADORA HELICOPTERO 24" CON MOTOR DIESEL.': 'ALLANADORA HELICÓPTERO 24" CON MOTOR DIÉSEL', 'ALLANADORA HELICOPTERO 24" CON MOTOR GASOLINA HONDA.': 'ALLANADORA HELICÓPTERO 24" CON MOTOR GASOLINA HONDA',
  'ALLANADORA HELICOPTERO 24" CON MOTOR GASOLINA GENÉRICO': 'ALLANADORA HELICÓPTERO 24" CON MOTOR GASOLINA GENÉRICO', 'ALLANADORA HELICOPTERO 36" CON MOTOR DIESEL.': 'ALLANADORA HELICÓPTERO 36" CON MOTOR DIÉSEL',
  'ALLANADORA HELICOPTERO 36" CON MOTOR GASOLINA HONDA': 'ALLANADORA HELICÓPTERO 36" CON MOTOR GASOLINA HONDA',
  'RODILLO DOBLE 600 KG DIESEL KAMA O GASOLINA HONDA': 'RODILLO VIBROCOMPACTADOR DOBLE 600 KG',
  'JUEGO DE LLANTAS PARA ANDAMIO TUBULAR (4 UND)': 'JUEGO DE LLANTAS PARA ANDAMIO TUBULAR (4 UND)', 'ESCALERA ANDAMIO TUBULAR': 'ESCALERA PARA ANDAMIO TUBULAR',
  'CANASTILLA ANDAMIO COLGANTE 1MT': 'CANASTILLA ANDAMIO COLGANTE - 1 MT', 'CANASTILLA ANDAMIO COLGANTE 2MT': 'CANASTILLA ANDAMIO COLGANTE - 2 MTS', 'CANASTILLA ANDAMIO COLGANTE 3MT': 'CANASTILLA ANDAMIO COLGANTE - 3 MTS',
  'CERCHA METALICA DE 3 MTS (24,5KG)': 'CERCHA METÁLICA 3 MTS', 'CERCHA METALICA DE 2 MTS': 'CERCHA METÁLICA 2MTS', 'CERCHA METALICA DE 1.50 MTS': 'CERCHA METÁLICA 1.5MTS', 'CERCHA 4MT': 'CERCHA METÁLICA  4 MTS',
  'PARAL METALICO ENANO 1,7 MTS (9,5KG)': 'PARAL ENANO 1X1 MTS EXT. 1.70 MT', 'PARAL METALICO CORTO 2.7 MTS': 'PARAL CORTO 1.50X1.50MT EXT. 2.70MT',
  'PARAL METALICO LARGO 3.7 MTS (15KG)': 'PARAL LARGO 2X2MTS EXT. 3.70MT', 'PARAL METALICO EXTRA LARGO 5.5 MTS (22KG)': 'PARAL EXTRALARGO 3X3 MTS EXT. 5.5MT',
  'DISCO DIAMANTADO DE CORTE HUSQVARNA 14″': 'DISCO DIAMANTADO - 14 / HUSQVARNA', 'DISCO DIAMANTADO DE CORTE NORTON 14″': 'DISCO DIAMANTADO - 14 / NORTON', 'DISCO DIAMANTADO DE CORTE NORTON 18″': 'DISCO DIAMANTADO - 18 / NORTON',
  'CHAPETAS O GRAPAS': 'CHAPETAS', 'ANGULOS 2.40 MT (2,5 KILOS X MT)': 'ANGULO FORMALETA - 2,40', 'ANGULO EXTERNO -RINCONERA 0,10*0,10*1,20': 'RINCONERA 1.20X0.10X0.10 MT',
  'CEPILLO TEXTURIZADOR DE 120 MTS': 'CEPILLO TEXTURIZADOR - 1.20 MTS', 'CEPILLO TEXTURIZADOR DE 150 MTS': 'CEPILLO TEXTURIZADOR - 1.50 MTS', 'CEPILLO TEXTURIZADOR 180 MTS': 'CEPILLO TEXTURIZADOR - 1.80 MTS',
  'FLOTA CANAL DE 1.20 MTS': 'FLOTA CANAL PARA CONCRETO - 1.20MTS', 'FLOTA CANAL DE 1.50 MTS': 'FLOTA CANAL PARA CONCRETO - 1.50MTS', 'FLOTA CANAL DE 1.80 MTS': 'FLOTA CANAL PARA CONCRETO - 1.80MTS',
  'CONO SLUMP': 'CONO SLUMP', 'CONO SLUMP CON VARILLA 5/8': 'CONO SLUMP CON VARILLA 5/8', 'VARILLA 3/8': 'VARILLA 3/8"', 'VARILLA 5/8': 'VARILLA 5/8"',
  'CILINDRO PARA PRUEBAS DE CONCRETO 3X6': 'CILINDRO PARA PRUEBA DE CONCRETO 3X6"', 'CILINDRO PARA PRUEBAS DE CONCRETO 4X8': 'CILINDRO PARA PRUEBA DE CONCRETO 4X8"', 'CILINDRO PARA PRUEBAS DE CONCRETO 6X12': 'CILINDRO PARA PRUEBA DE CONCRETO 6X12"',
  'PIN TIPO MARIPOSA PARA ANDAMIO TUBULAR,': 'PIN MARIPOSA PARA ANDAMIO TUBULAR', 'ROSCAS PARA PARAL CON OREJAS': 'TUERCA PARAL CON OREJAS',
}
const REPUESTOS = {
  'REPUESTOS CORTADORA DE LADRILLO': { 'EJE': 'EJE CORTADORA DE LADRILLO', 'PAR DE DISCOS DE AJUSTE (2 PLATOS)': 'PLATOS PARA CORTADORA DE LADRILLO', 'CARRO': 'CARRO CORTADORA DE LADRILLO', 'RESORTE': 'RESORTE CORTADORA DE LADRILLO' },
  'REPUESTO CORTADORA DE PISO': { 'PROTECTOR DE DISCO': 'PROTECTOR DE DISCO CORTADORA DE PISO' },
  'REPUESTO PLUMA 300 KG': { 'BALDE': 'BALDE - PLUMA 300 KG', 'CANASTILLA': 'CANASTILLA - PLUMA 300 KG', 'BASE PLUMA': 'BASE DE PLUMA GRÚA - PLUMA 300 KG', 'TAMBOR MAQUINADO': 'TAMBOR MAQUINADO  PLUMA 300 KG',
    'JUEGO ZAPATAS ALUMINIO (2 UND)': 'ZAPATA PARA PLUMA - ALUMINIO / PLUMA 300 KG', 'JUEGO 2 UND ZAPATAS DE HIERRO': 'ZAPATA PARA PLUMA - HIERRO / PLUMA 300 KG', 'GUAYA 5/16 MT': 'MT GUAYA NEGRA ALMA FIBRA ACERO - GUAYA 5/16"',
    'GANCHO SEGURIDAD 3,15T TIPO GRILLETE': 'GANCHO PARA PLUMA - GRILLETE DE SEGURIDAD', 'GANCHO COLA DE MARRANO': 'GANCHO PARA PLUMA - COLA DE MARRANO', 'EJE FENOLITAS': 'EJE DE FENOLITAS PARA PLUMA GRUA - 300 KG',
    'EJE EXCENTRICA': 'EJE EXCENTRICA PLUMA 300 KG', 'PASADOR DE RAQUETA': null },
  'REPUESTO PLUMA 120 KG': { 'BALDE': 'BALDE - PLUMA 120 KG LITE', 'CANASTILLA': 'CANASTILLA - PLUMA 120 KG LITE', 'BASE PLUMA': 'BASE DE PLUMA GRÚA - PLUMA 120 KG LITE', 'EJE FENOLITAS': 'EJE DE FENOLITAS PARA PLUMA GRUA - LITE 120KG', 'GUAYA metro': 'MT GUAYA NEGRA ALMA FIBRA ACERO - GUAYA 1/4"' },
  'REPUESTOS RANA': { 'UNIDAD': 'UNIDAD DE RANA CONVENCIONAL', 'RESORTE': 'RESORTE RANA', 'CAUCHOS': 'CAUCHOS RANA' },
}
const TAM = { 'REPUESTOS MZ 1/2 BULTO CONV-LITE': '1/2', 'REPUESTOS MZ 1 BULTO': '1', 'REPUESTOS MZ 1 1/2 BULTO': '1 1/2', 'REPUESTOS MZ 2 BULTO': '2' }
function nombreErp(cod, cat, desc) {
  if (FIJOS[cod] || FIJOS[desc]) return FIJOS[cod] || FIJOS[desc]
  let m
  if ((m = cat.match(/^POLEAS (ALUMINIO|HIERRO) (\d)([AB])$/))) {
    return `POLEA ${m[1]} VENTA - ${medida(desc.split('Ø')[1])} / ${m[2]} CANAL${m[2] === '1' ? '' : 'ES'} / TIPO ${m[3]}`
  }
  if ((m = desc.match(/^REGLA VIBRATORIA TIPO (ESCALERA|CERCHA) ([\d,]+)MTS SIN MOTOR/))) return `REGLA VIBRATORIA - TIPO ${m[1]} / ${m[2].replace(',', '.')}`
  if (REPUESTOS[cat]) return REPUESTOS[cat][desc] || null
  const b = TAM[cat]
  if (b) {
    if (/^OLLA/.test(desc)) return b === '1/2' ? null : `OLLA - ${b} BULTO${b === '2' ? 'S' : ''}`
    return { 'CORONA': `CORONA - ${b} B`, 'PROTECTOR CORONA': `PROTECTOR DE CORONA - ${b} B`, 'CABINA': `CABINA - COMPLETA / ${b} B`, 'CAJON CABINA': `CABINA - CAJON / ${b} B`,
      'TAPA CABINA': `CABINA - TAPA / ${b} B`, 'TAPA': `CABINA - TAPA / ${b} B`, 'PIÑON DE ATAQUE CON EJE': `PIÑON - CON EJE / ATAQUE / ${b} B`, 'PIÑON DE ATAQUE MAQUINADO CON EJE': `PIÑON - CON EJE / ATAQUE / ${b} B`,
      'PIÑON DE ATAQUE MAQUINADO': `PIÑON - MAQUINADO / ATAQUE / ${b} B`, 'PIÑON DE ATAQUE SIN MECANIZAR': `PIÑON - SIN MAQUINAR / ATAQUE / ${b} B`, 'PIÑON DE ATAQUE': `PIÑON - SIN MAQUINAR / ATAQUE / ${b} B` }[desc] || null
  }
  return null
}

const salida = [], fuera = { combinaciones: 0, basura: 0, repetidas: 0 }, vistas = new Set()
for (const r of filas) {
  const [cod, sku, cat, desc] = r.slice(0, 4).map(t)
  if (/^MOTOR /i.test(desc) && conBase.has(cat)) { fuera.combinaciones++; continue }
  const p = r.slice(4, 8).map(precio)
  if (['MOTORES', 'CELDA DE PRUEBA'].includes(cat) || (!cod && p.every(x => x === null))) { fuera.basura++; continue }
  const clave = cat + '|' + desc
  if (vistas.has(clave)) { fuera.repetidas++; continue }
  vistas.add(clave)
  // las filas que solo dicen el motor o la pieza se leen mejor con su categoría delante
  const completa = /^(REPUESTO|VIBRADORES COMB|VIBRADOR PEND|POLEAS|MANGUERA 6|KIT DE)/.test(cat) ? `${desc} · ${cat}` : desc
  salida.push({ tipo: 'producto', codigo: cod || null, sku: sku && sku !== '0' ? sku : null, categoria: cat || null, descripcion: completa,
    precio_1: p[0], precio_2: p[1], precio_3: p[2], precio_4: p[3], erp: nombreErp(cod, cat, desc) })
}
for (const r of hoja('4. PRECIOS MOTORES').filter(r => t(r[0]))) {
  const p = precio(r[1])
  salida.push({ tipo: 'motor', codigo: null, sku: null, categoria: 'MOTORES', descripcion: t(r[0]), precio_1: p, precio_2: p, precio_3: p, precio_4: p, erp: null })
}
fs.writeFileSync(process.argv[3], JSON.stringify(salida))
const pr = salida.filter(x => x.tipo === 'producto')
console.log({ productos: pr.length, motores: salida.length - pr.length, conNombreErp: pr.filter(x => x.erp).length, sinPrecio: pr.filter(x => !x.precio_1 && !x.precio_2 && !x.precio_3 && !x.precio_4).length, fuera })

// Cálculo del PyG y del balance general de FC con los asientos del ERP (solo lo contabilizado). Sin pantalla ni base.
// No confundir con Finanzas › EEFF, que junta Feisen y FC con los criterios de EEFF-CRITERIOS.md.
export const redondo = n => Math.round(n * 100) / 100
const suma = (l, f) => redondo(l.reduce((s, x) => s + f(x), 0))
export const SIN_CENTRO = 'sin'

// Cada cuenta de resultado cae en una sola sección; lo que no tenga regla propia queda en la operacional de su clase
export function seccionDe(codigo) {
  if (codigo[0] === '4') return codigo.startsWith('42') ? 'otrosIngresos' : 'ingresos'
  if (codigo[0] === '6' || codigo[0] === '7') return 'costos'
  if (codigo[0] === '5') return codigo.startsWith('53') ? 'otrosGastos' : codigo.startsWith('54') ? 'impuestos' : 'gastos'
  return null
}
const SECCIONES = [
  { id: 'ingresos', nombre: 'Ingresos operacionales', signo: 1 },
  { id: 'costos', nombre: 'Costos de ventas y producción', signo: -1, sigue: 'Utilidad bruta' },
  { id: 'gastos', nombre: 'Gastos operacionales', signo: -1, sigue: 'Utilidad operacional' },
  { id: 'otrosIngresos', nombre: 'Ingresos no operacionales', signo: 1 },
  { id: 'otrosGastos', nombre: 'Gastos no operacionales', signo: -1 },
  { id: 'impuestos', nombre: 'Impuesto de renta', signo: -1, antes: 'Utilidad antes de impuestos', opcional: true },
]

// lineas: [{ debito, credito, centro_costo, cuenta: { id, codigo, nombre }, comp: { fecha } }] · columna: línea => clave de su columna
// Devuelve [{ tipo: 'seccion' | 'cuenta' | 'utilidad', nombre, total, por: { columna: valor }, ... }]. Costos y gastos van en positivo.
export function calcularPyg(lineas, columna = () => 'total') {
  const claves = [...new Set(lineas.map(columna))]
  const repartir = (l, f) => ({ total: suma(l, f), por: Object.fromEntries(claves.map(k => [k, suma(l.filter(x => columna(x) === k), f)])) })
  const neto = l => Number(l.credito) - Number(l.debito)
  const filas = []
  let vistas = []
  for (const s of SECCIONES) {
    const suyas = lineas.filter(l => seccionDe(l.cuenta.codigo) === s.id)
    if (s.opcional && !suyas.length) continue
    if (s.antes) filas.push({ tipo: 'utilidad', nombre: s.antes, ...repartir(vistas, neto) })
    vistas = [...vistas, ...suyas]
    const valor = l => s.signo * neto(l) || 0
    filas.push({ tipo: 'seccion', id: s.id, nombre: s.nombre, ...repartir(suyas, valor) })
    const cuentas = new Map(suyas.map(l => [l.cuenta.codigo, l.cuenta]))
    for (const [codigo, c] of [...cuentas].sort((a, b) => a[0].localeCompare(b[0]))) filas.push({ tipo: 'cuenta', seccion: s.id, id: c.id, codigo, nombre: c.nombre, ...repartir(suyas.filter(l => l.cuenta.codigo === codigo), valor) })
    if (s.sigue) filas.push({ tipo: 'utilidad', nombre: s.sigue, ...repartir(vistas, neto) })
  }
  filas.push({ tipo: 'utilidad', nombre: 'Utilidad neta', final: true, ...repartir(vistas, neto) })
  return filas
}
// Costos y gastos que no dicen de qué centro son
export const costosSinCentro = lineas => suma(lineas.filter(l => l.cuenta.codigo[0] !== '4' && !l.centro_costo), l => Number(l.debito) - Number(l.credito))

// filas: conta_balance_prueba(1 de enero, corte). De ahí salen también los resultados que nadie ha cerrado.
export function calcularBalance(filas) {
  const hojas = filas.filter(f => f.acepta_movimiento)
  const grupos = filas.filter(f => Number(f.nivel) === 2)
  const lado = (clases, signo) => grupos.filter(g => clases.includes(g.codigo[0])).map(g => {
    const cuentas = hojas.filter(f => f.codigo.startsWith(g.codigo) && Number(f.saldo_final)).map(f => ({ codigo: f.codigo, nombre: f.nombre, valor: redondo(signo * Number(f.saldo_final)) }))
    return { codigo: g.codigo, nombre: g.nombre, cuentas, valor: suma(cuentas, c => c.valor) }
  }).filter(g => g.cuentas.length)
  const deResultado = hojas.filter(f => seccionDe(f.codigo))
  const ejercicio = suma(deResultado, f => Number(f.creditos) - Number(f.debitos)), anteriores = suma(deResultado, f => -Number(f.saldo_inicial))
  const activo = lado(['1'], 1), pasivo = lado(['2'], -1), patrimonio = lado(['3'], -1)
  const transitorias = lado(['8', '9'], 1)
  const t = l => suma(l, g => g.valor)
  const totalActivo = t(activo), totalPasivo = t(pasivo), totalPatrimonio = redondo(t(patrimonio) + ejercicio + anteriores), totalTransitorias = t(transitorias)
  return { activo, pasivo, patrimonio, transitorias, ejercicio, anteriores, totalActivo, totalPasivo, totalPatrimonio, totalTransitorias,
    descuadre: redondo(totalActivo + totalTransitorias - totalPasivo - totalPatrimonio) }
}

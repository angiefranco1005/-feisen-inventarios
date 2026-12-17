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

// Cortes del balance (Modelo B, escogido por Angie el 17/12/2026). modo: 'fecha' (un día), 'mes' (cierre de los 4 meses
// que terminan en el escogido, AAAA-MM) o 'anio' (cierre del año anterior y del escogido). Un corte futuro va a hoy.
// Devuelve [{ corte: AAAA-MM-DD, enero: AAAA-01-01 del corte, titulo: 'mes' | 'anio' | 'fecha' }] de lo más viejo a lo más nuevo.
export function cortesBalance(modo, valor, hoy) {
  const fin = (a, m) => { const d = new Date(a, m, 0); return `${a}-${String(m).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const tope = f => (f > hoy ? hoy : f)
  let cortes
  if (modo === 'mes') {
    const [a, m] = valor.split('-').map(Number)
    cortes = [3, 2, 1, 0].map(k => { const t = a * 12 + (m - 1) - k; return tope(fin(Math.floor(t / 12), (t % 12) + 1)) })
  } else if (modo === 'anio') cortes = [`${Number(valor) - 1}-12-31`, tope(`${valor}-12-31`)]
  else cortes = [valor]
  return cortes.map(corte => ({ corte, enero: `${corte.slice(0, 4)}-01-01` }))
}

// Une varios balances (uno por corte) en filas para la tabla. Cada fila trae valores: [uno por columna].
// columnas: [{ b: calcularBalance(...), centros: { centro: resultado } }]
export function matrizBalance(columnas) {
  const lado = clave => {
    const grupos = new Map()
    columnas.forEach(({ b }, i) => b[clave].forEach(g => {
      if (!grupos.has(g.codigo)) grupos.set(g.codigo, { codigo: g.codigo, nombre: g.nombre, valores: columnas.map(() => 0), cuentas: new Map() })
      const G = grupos.get(g.codigo)
      G.valores[i] = g.valor
      g.cuentas.forEach(c => {
        if (!G.cuentas.has(c.codigo)) G.cuentas.set(c.codigo, { codigo: c.codigo, nombre: c.nombre, valores: columnas.map(() => 0) })
        G.cuentas.get(c.codigo).valores[i] = c.valor
      })
    }))
    return [...grupos.values()].sort((a, z) => a.codigo.localeCompare(z.codigo))
      .map(g => ({ ...g, cuentas: [...g.cuentas.values()].sort((a, z) => a.codigo.localeCompare(z.codigo)) }))
  }
  const por = f => columnas.map(c => f(c.b))
  const centros = [...new Set(columnas.flatMap(c => Object.keys(c.centros)))]
  return {
    activo: lado('activo'), pasivo: lado('pasivo'), patrimonio: lado('patrimonio'), transitorias: lado('transitorias'),
    totalActivo: por(b => b.totalActivo), totalTransitorias: por(b => b.totalTransitorias), totalPasivo: por(b => b.totalPasivo), totalPatrimonio: por(b => b.totalPatrimonio),
    ejercicio: por(b => b.ejercicio), anteriores: por(b => b.anteriores), descuadre: por(b => b.descuadre),
    centros: centros.map(k => ({ centro: k, valores: columnas.map(c => c.centros[k] || 0) })),
  }
}

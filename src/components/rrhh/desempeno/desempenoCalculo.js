// Lógica de la evaluación de desempeño (sin JSX): valores por defecto, ítems
// de cada evaluación, cálculo del resultado y matriz de talento (9-box).

export const ESCALA_DEFECTO = [
  { valor: 1, etiqueta: 'No cumple' },
  { valor: 2, etiqueta: 'Cumple parcialmente' },
  { valor: 3, etiqueta: 'Cumple' },
  { valor: 4, etiqueta: 'Supera lo esperado' },
  { valor: 5, etiqueta: 'Excepcional' },
]

export const COMPETENCIAS_DEFECTO = ['Compromiso', 'Trabajo en equipo', 'Calidad del trabajo', 'Seguridad y orden en el puesto']

export const ESTADOS_EVAL = {
  pendiente: { label: 'Pendiente', punto: 'bg-gray-300' },
  en_curso:  { label: 'En curso',  punto: 'bg-amber-500' },
  completa:  { label: 'Completa',  punto: 'bg-green-500' },
}

export const POTENCIALES = [
  { value: 'bajo',  label: 'Bajo' },
  { value: 'medio', label: 'Medio' },
  { value: 'alto',  label: 'Alto' },
]

// ── Formato de evaluación del cargo (cargos.evaluacion_criterios) ──
// [{ criterio, peso, kpis: [{ nombre, peso, meta }] }]
// Los criterios suman 100 %. Un criterio se puede subdividir en KPI's: sus pesos suman
// 100 % del criterio (KPI's 50 % → Piezas 60 % y No conformes 40 % = 30 % y 20 % del total).
const num = (v) => Number(v) || 0
const conNombre = (x, k) => String(x?.[k] ?? '').trim() !== ''
export const kpisDe = (c) => (c?.kpis || []).filter(k => conNombre(k, 'nombre'))
export const sumaPesos = (filas) => Math.round((filas || []).reduce((t, f) => t + num(f?.peso), 0) * 100) / 100
// Peso de un KPI sobre el total de la evaluación
export const pesoEnTotal = (c, k) => Math.round(num(c.peso) * num(k.peso)) / 100

// Formato limpio (sin filas vacías, números como números) para guardar
export function limpiarFormato(criterios) {
  return (criterios || []).filter(c => conNombre(c, 'criterio')).map(c => {
    const kpis = kpisDe(c).map(k => ({ nombre: k.nombre.trim(), peso: num(k.peso), meta: String(k.meta ?? '').trim() }))
    return { criterio: c.criterio.trim(), peso: num(c.peso), ...(kpis.length ? { kpis } : {}) }
  })
}

// Errores del formato (vacío si está bien). Un formato vacío también es válido (el cargo aún no lo tiene).
export function erroresFormato(criterios) {
  const lista = limpiarFormato(criterios)
  const errores = []
  if (!lista.length) return errores
  const total = sumaPesos(lista)
  if (total !== 100) errores.push(`Los criterios suman ${total} %; deben sumar 100 %.`)
  if (lista.some(c => c.peso <= 0)) errores.push('Cada criterio debe tener un peso mayor que 0 %.')
  for (const c of lista) {
    if (!c.kpis) continue
    const t = sumaPesos(c.kpis)
    if (t !== 100) errores.push(`Los KPI's de «${c.criterio}» suman ${t} %; deben sumar 100 % del criterio.`)
    if (c.kpis.some(k => k.peso <= 0)) errores.push(`Cada KPI de «${c.criterio}» debe tener un peso mayor que 0 %.`)
  }
  return errores
}

// "Foto" de lo que se evalúa a una persona: el formato de su cargo (criterios, y los KPI's
// de cada criterio como ítems propios con su peso sobre el total) + competencias, solo si
// el ciclo les da peso (por defecto el formato del cargo vale el 100 %).
export function itemsParaEmpleado(cargo, ciclo) {
  const base = { tipo: 'objetivo', nota: null, nota_auto: null, comentario: '' }
  const objetivos = limpiarFormato(cargo?.evaluacion_criterios).flatMap(c => c.kpis
    ? c.kpis.map(k => ({ ...base, nombre: k.nombre, peso: pesoEnTotal(c, k), grupo: c.criterio, peso_grupo: c.peso, peso_en_grupo: k.peso, meta: k.meta || '' }))
    : [{ ...base, nombre: c.criterio, peso: c.peso }])
  if (Number(ciclo?.peso_competencias) === 0) return objetivos
  const vistas = new Set()
  const competencias = [...(ciclo.competencias_transversales || []), ...(cargo?.competencias || [])]
    .map(c => String(c || '').trim()).filter(Boolean)
    .filter(c => { const k = c.toLowerCase(); if (vistas.has(k)) return false; vistas.add(k); return true })
    .map(c => ({ tipo: 'competencia', nombre: c, peso: null, nota: null, nota_auto: null, comentario: '' }))
  return [...objetivos, ...competencias]
}

const redondear = (n) => (n === null ? null : Math.round(n * 100) / 100)

// Promedio de las notas del jefe: objetivos ponderados por su peso; competencias promedio simple
function promedio(items, ponderado) {
  const conNota = items.filter(i => i.nota !== null && i.nota !== undefined && i.nota !== '')
  if (!conNota.length) return null
  if (ponderado) {
    const pesos = conNota.reduce((t, i) => t + (Number(i.peso) || 0), 0)
    if (pesos > 0) return conNota.reduce((t, i) => t + Number(i.nota) * (Number(i.peso) || 0), 0) / pesos
  }
  return conNota.reduce((t, i) => t + Number(i.nota), 0) / conNota.length
}

// Resultado de una evaluación en la escala (1 a 5). Si una de las dos partes no
// tiene ítems, el resultado es la otra parte completa.
// Ciclos de jefes: las competencias traen peso (ponderadas). Falta grave → competencias en 0.
export function calcularResultado(items, ciclo, { faltaGrave = false } = {}) {
  const obj = promedio(items.filter(i => i.tipo === 'objetivo'), true)
  const listaComp = items.filter(i => i.tipo === 'competencia')
  const comp = faltaGrave && listaComp.length ? 0 : promedio(listaComp, listaComp.some(i => i.peso !== null && i.peso !== undefined))
  let resultado = null
  if (obj !== null && comp !== null) resultado = (obj * ciclo.peso_objetivos + comp * ciclo.peso_competencias) / 100
  else resultado = obj ?? comp
  return { resultado_objetivos: redondear(obj), resultado_competencias: redondear(comp), resultado: redondear(resultado) }
}

export const resultadoFinal = (ev) => (ev?.resultado_calibrado ?? ev?.resultado ?? null)
export const maxEscala = (escala) => Math.max(...(escala?.length ? escala : ESCALA_DEFECTO).map(e => Number(e.valor)))
export const porcentaje = (valor, escala) => (valor === null || valor === undefined ? null : Math.round((Number(valor) / maxEscala(escala)) * 100))

// Etiqueta de la escala más cercana a un resultado (p. ej. 3,6 → "Supera lo esperado")
export function etiquetaDe(valor, escala) {
  if (valor === null || valor === undefined) return null
  const lista = escala?.length ? escala : ESCALA_DEFECTO
  // En empate (p. ej. 4,5) gana la etiqueta de arriba
  return lista.reduce((mejor, e) => (Math.abs(e.valor - valor) <= Math.abs(mejor.valor - valor) ? e : mejor), lista[0]).etiqueta
}

// Nivel de desempeño para la matriz: en una escala de 1 a 5, < 3 bajo, 3 a < 4 medio, ≥ 4 alto
export function nivelDesempeno(valor, escala) {
  if (valor === null || valor === undefined) return null
  const p = Number(valor) / maxEscala(escala)
  return p < 0.6 ? 'bajo' : p < 0.8 ? 'medio' : 'alto'
}

// Proyección (reemplaza al «potencial» a ojo, pedido de Angie 2026-12-15): tres preguntas de sí/no
// que responde el jefe. 0–1 «sí» → potencial bajo, 2 → medio, 3 → alto. Sin las tres respuestas, sin potencial.
export const PREGUNTAS_PROYECCION = [
  { k: 'responsabilidades', texto: '¿Puede asumir más responsabilidades de las que tiene hoy?' },
  { k: 'ensenar',           texto: '¿Puede enseñarle a otros o cubrir otro puesto?' },
  { k: 'ascenso',           texto: '¿Lo recomendaría para un ascenso o un aumento?' },
]
export function potencialDeProyeccion(p) {
  const r = PREGUNTAS_PROYECCION.map(q => p?.[q.k])
  if (r.some(x => x !== true && x !== false)) return null
  const si = r.filter(Boolean).length
  return si <= 1 ? 'bajo' : si === 2 ? 'medio' : 'alto'
}

// Matriz de talento 9-box: [potencial][desempeño]
export const CUADRANTES = {
  alto:  { bajo: 'Diamante en bruto', medio: 'Futura estrella', alto: 'Estrella' },
  medio: { bajo: 'Inconsistente',     medio: 'Pilar del equipo', alto: 'Alto desempeño' },
  bajo:  { bajo: 'En riesgo',         medio: 'Efectivo',          alto: 'Experto confiable' },
}
export const COLOR_CUADRANTE = {
  alto:  { bajo: 'bg-amber-50',  medio: 'bg-emerald-50', alto: 'bg-emerald-100' },
  medio: { bajo: 'bg-orange-50', medio: 'bg-sky-50',     alto: 'bg-emerald-50' },
  bajo:  { bajo: 'bg-red-50',    medio: 'bg-orange-50',  alto: 'bg-sky-50' },
}

// Fecha con la que se ordena una evaluación: la suya o, si no tiene, el fin del periodo evaluado
export const fechaEvaluacion = (ev) => ev?.fecha_evaluacion || ev?.ciclo?.fecha_fin || ''
// Para quedarse con la más reciente: sin fecha cuenta como la más antigua (antes «|» quedaba por encima de cualquier fecha)
const claveOrden = (x) => `${fechaEvaluacion(x) || '0000-00-00'}|${x.completada_en || ''}`

// Matriz general: cada persona activa con su última evaluación completa (grupal o individual).
// evals: evaluaciones con su `ciclo`. Quien no tiene Proyección o evaluación completa va en listas aparte.
export function matrizGeneral(evals, empleados) {
  const ultima = new Map()
  for (const ev of evals || []) {
    if (ev.estado !== 'completa' || resultadoFinal(ev) === null) continue
    const otra = ultima.get(ev.empleado_id)
    if (!otra || claveOrden(ev) > claveOrden(otra)) ultima.set(ev.empleado_id, ev)
  }
  const ubicadas = [], sinProyeccion = [], sinEvaluar = []
  for (const emp of empleados || []) {
    if (emp.estado === 'retirado') continue
    const ev = ultima.get(emp.id)
    if (!ev) { sinEvaluar.push(emp); continue }
    const fila = { ...ev, emp, final: resultadoFinal(ev), escala: ev.ciclo?.escala, fecha: fechaEvaluacion(ev) }
    ;(ev.potencial ? ubicadas : sinProyeccion).push(fila)
  }
  return { ubicadas, sinProyeccion, sinEvaluar }
}

// ── Evaluación de jefes de área (plan anual de KPIs + competencias comunes) ──
// Trimestres: con encuesta (junio y diciembre) pesan las 4 competencias; sin encuesta
// (marzo y septiembre) solo las que tienen peso_sin_encuesta.
export const TRIMESTRES = [
  { t: 1, label: 'T1 (enero a marzo)',      desde: '01-01', hasta: '03-31', conEncuesta: false },
  { t: 2, label: 'T2 (abril a junio)',      desde: '04-01', hasta: '06-30', conEncuesta: true },
  { t: 3, label: 'T3 (julio a septiembre)', desde: '07-01', hasta: '09-30', conEncuesta: false },
  { t: 4, label: 'T4 (octubre a diciembre)', desde: '10-01', hasta: '12-31', conEncuesta: true },
]
export const ESTADOS_KPI = {
  borrador: { label: 'Borrador', clase: 'bg-gray-100 text-feisen-texto-2' },
  acordado: { label: 'Acordado', clase: 'bg-sky-50 text-sky-700' },
  firmado:  { label: 'Firmado',  clase: 'bg-green-50 text-green-700' },
}
export const HAY_DATO = {
  si:      { label: 'Sí, ya existe', corto: 'Sí',        clase: 'text-green-700' },
  parcial: { label: 'Parcial',       corto: 'Parcial',   clase: 'text-amber-700' },
  no:      { label: 'No, hay que crearlo', corto: 'No existe', clase: 'text-feisen-rojo' },
}

// Ítems de la evaluación de un jefe: KPIs de su área (objetivos) + competencias comunes
export function itemsParaJefe(kpis, competencias, conEncuesta) {
  const objetivos = (kpis || []).map(k => ({
    tipo: 'objetivo', nombre: k.nombre, peso: Number(k.peso) || 0, nota: null, nota_auto: null, comentario: '',
    formula: k.formula || '', meta: k.meta || '', minimo: k.minimo || '', linea_base: k.linea_base || '',
    frecuencia: k.frecuencia || '', real: '',
  }))
  const comps = (competencias || [])
    .map(c => ({ c, peso: Number(conEncuesta ? c.peso : (c.peso_sin_encuesta ?? 0)) || 0 }))
    .filter(x => x.peso > 0)
    .map(({ c, peso }) => ({
      tipo: 'competencia', nombre: c.nombre, peso, nota: null, nota_auto: null, comentario: '',
      quien_califica: c.quien_califica || '', meta: c.meta || '', minimo: c.minimo || '', porcentaje: null,
    }))
  return [...objetivos, ...comps]
}

// % del indicador (promedio ÷ 5 × 100) → nota de 1 a 5 (con decimales)
export const notaDePorcentaje = (pct) => (pct === null || pct === undefined || pct === '' ? null : Math.round(Math.min(100, Math.max(0, Number(pct))) / 20 * 100) / 100)

// ── Recordatorio de la próxima evaluación (calendario de RRHH, pedido de Angie 2026-12-18) ──
// Cada cargo tiene su periodicidad (cargos.evaluacion_periodicidad). La próxima evaluación de una
// persona es su última evaluación completa + la periodicidad; si sacó menos de 3,5 (en escala de 1 a 5)
// queda en periodo de prueba y se vuelve a evaluar al mes siguiente. Sin evaluaciones: ingreso + periodicidad.
export const MESES_PERIODICIDAD = { Mensual: 1, Bimestral: 2, Trimestral: 3, Semestral: 6, Anual: 12 }
export const NOTA_PERIODO_PRUEBA = 3.5

export function sumarMeses(fechaISO, meses) {
  const [a, m, d] = fechaISO.slice(0, 10).split('-').map(Number)
  const ultimo = new Date(a, m - 1 + meses + 1, 0).getDate()      // 31-ene + 1 mes → 28/29-feb
  const f = new Date(a, m - 1 + meses, Math.min(d, ultimo))
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
}

// Nota llevada a la escala de 1 a 5 (por si un ciclo usa otra escala)
export const notaSobre5 = (valor, escala) => (valor === null || valor === undefined ? null : Number(valor) / maxEscala(escala) * 5)

// empleados: { id, estado, cargo_id, fecha_ingreso } · cargos: { id, evaluacion_periodicidad }
// evals: evaluaciones con su `ciclo` (escala, fecha_fin). Devuelve una fila por persona con periodicidad.
export function proximasEvaluaciones(empleados, cargos, evals) {
  const periodo = new Map((cargos || []).map(c => [c.id, MESES_PERIODICIDAD[c.evaluacion_periodicidad] || null]))
  const ultima = new Map(), abierta = new Map()
  for (const ev of evals || []) {
    if (ev.estado === 'completa' && resultadoFinal(ev) !== null) {
      const otra = ultima.get(ev.empleado_id)
      if (!otra || claveOrden(ev) > claveOrden(otra)) ultima.set(ev.empleado_id, ev)
    } else if (ev.estado !== 'completa') abierta.set(ev.empleado_id, ev)
  }
  const filas = []
  for (const emp of empleados || []) {
    const meses = periodo.get(emp.cargo_id)
    if (emp.estado === 'retirado' || !meses) continue
    const ev = ultima.get(emp.id)
    const nota = ev ? notaSobre5(resultadoFinal(ev), ev.ciclo?.escala) : null
    const base = ev ? fechaEvaluacion(ev) : emp.fecha_ingreso
    if (!base) continue
    const prueba = nota !== null && nota < NOTA_PERIODO_PRUEBA
    const en = abierta.get(emp.id)
    filas.push({
      empleado: emp, fecha: sumarMeses(base, prueba ? 1 : meses), prueba,
      nota: nota === null ? null : Math.round(nota * 100) / 100, ultima: ev ? base : null,
      // Ya hay una evaluación abierta (pendiente o en curso) posterior a la última completa
      enCurso: en && (!ev || (en.fecha_evaluacion || en.ciclo?.fecha_inicio || '') >= base) ? en : null,
    })
  }
  return filas.sort((a, b) => a.fecha.localeCompare(b.fecha))
}

// Catálogos, cálculos y lectura del acta redactada. Módulo Reuniones (2026-12-15).
// Tablas: reuniones, reunion_asistentes, reunion_tareas (supabase/migraciones/2026-12-15_reuniones.sql).
import { hoyColombia } from '../../utils/diasHabiles'

export const ESTADOS_REUNION = {
  borrador:      { texto: 'Borrador',      clase: 'bg-gray-100 text-gray-600' },
  en_aprobacion: { texto: 'En aprobación', clase: 'bg-amber-50 text-amber-700' },
  cerrada:       { texto: 'Cerrada',       clase: 'bg-feisen-azul-suave text-feisen-azul' },
}
export const RESPUESTAS = {
  pendiente:     { texto: 'Sin responder', clase: 'bg-gray-100 text-gray-600' },
  aprobada:      { texto: 'Aprobó',        clase: 'bg-feisen-azul-suave text-feisen-azul' },
  ajuste:        { texto: 'Pidió ajuste',  clase: 'bg-feisen-rojo-suave text-feisen-rojo' },
  sin_respuesta: { texto: 'No respondió',  clase: 'bg-amber-50 text-amber-700' },
}
export const ESTADOS_TAREA = { pendiente: 'Por empezar', en_curso: 'En curso', hecha: 'Hecha', cancelada: 'Cancelada' }
export const CARGOS = {
  JEFE_FUNDICION: 'Jefe de Fundición', JEFE_MECANIZADOS: 'Jefe de Mecanizados', JEFE_ENSAMBLE: 'Jefe de Ensamble', JEFE_VENTAS: 'Gerente de Ventas',
  JEFE_MANTENIMIENTO: 'Jefe de Mantenimiento, Innovación y Diseño', LOGISTICA: 'Logística', RRHH: 'Recursos Humanos', ADMIN: 'Gerencia General',
}
export const HORAS_APROBACION = 48

export const sinTildes = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const renglones = t => (t || '').split('\n').map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim()).filter(Boolean)
export const abierta = t => t.estado === 'pendiente' || t.estado === 'en_curso'
export const fechaCorta = f => f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha'
export const fechaLarga = f => f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''
export const fechaHora = ts => new Date(ts).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const dias = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000)

// Rojo = vencida, ámbar = vence en 7 días o menos, gris = lo demás
export function plazo(t, hoy = hoyColombia()) {
  if (t.estado === 'hecha') {
    const d = t.vence && t.hecha_el ? dias(t.vence, t.hecha_el) : 0
    return { clave: 'hecha', tarde: d > 0, texto: d > 0 ? `Hecha ${d} ${d === 1 ? 'día' : 'días'} tarde` : 'Hecha', clase: 'bg-gray-100 text-gray-600' }
  }
  if (t.estado === 'cancelada') return { clave: 'cancelada', texto: 'Cancelada', clase: 'bg-gray-100 text-gray-600' }
  if (!t.vence) return { clave: 'sin_fecha', texto: 'Sin fecha', clase: 'bg-amber-50 text-amber-700' }
  const d = dias(hoy, t.vence)
  if (d < 0) return { clave: 'vencida', texto: `Vencida hace ${-d} ${d === -1 ? 'día' : 'días'}`, clase: 'bg-feisen-rojo-suave text-feisen-rojo' }
  if (d <= 7) return { clave: 'pronto', texto: d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `Vence en ${d} días`, clase: 'bg-amber-50 text-amber-700' }
  return { clave: 'a_tiempo', texto: `Vence el ${fechaCorta(t.vence)}`, clase: 'bg-gray-100 text-gray-600' }
}

// ¿Qué falta para cerrar el acta? (la base revisa lo mismo en reunion_accion)
export function paraCerrar(reunion, asistentes, ahora = Date.now()) {
  const deben = asistentes.filter(a => a.asistio)
  const ajustes = deben.filter(a => a.respuesta === 'ajuste').length
  const faltan = deben.filter(a => a.respuesta === 'pendiente').length
  const limite = reunion.enviada_at ? new Date(reunion.enviada_at).getTime() + HORAS_APROBACION * 3600000 : null
  return { total: deben.length, aprobaron: deben.filter(a => a.respuesta === 'aprobada').length, ajustes, faltan, limite,
    puede: !ajustes && (!faltan || (limite && ahora >= limite)) }
}

// ── Acta redactada por Claude ────────────────────────────────────────────────
// Formato de texto que se pide y que leerActa entiende. Un solo lugar para los dos.
export const FORMATO_ACTA = `RESUMEN
(de 3 a 6 renglones)

DECISIONES
- (una por renglón)

TEMAS ABIERTOS
- (uno por renglón)

TAREAS
- Responsable | Tarea | Resultado que entrega | AAAA-MM-DD`

export function pedidoParaClaude(reunion, asistentes) {
  return `Redacta el acta de esta reunión de jefes de Feisen.

Reunión: ${reunion.titulo}
Fecha: ${reunion.fecha}
Asistieron: ${asistentes.filter(a => a.asistio).map(a => a.nombre + (a.cargo ? ` (${a.cargo})` : '')).join(', ') || 'sin anotar'}

Reglas:
- Usa solo lo que está en las notas. No inventes responsables, fechas ni cifras.
- Cada tarea tiene un solo responsable, con nombre y apellido como aparece arriba.
- Si no es claro el responsable o la fecha, escribe POR CONFIRMAR en ese espacio.
- Responde únicamente con este formato, sin negritas ni tablas:

${FORMATO_ACTA}

Notas de la reunión:
${reunion.notas || ''}`
}

const SECCIONES = { resumen: 'resumen', decisiones: 'decisiones', 'temas abiertos': 'abiertos', tareas: 'tareas' }

function leerFecha(t) {
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t || ''), a, me, d
  if (m) [, a, me, d] = m
  else if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t || ''))) [, d, me, a] = m
  else return null
  const iso = `${a}-${me.padStart(2, '0')}-${d.padStart(2, '0')}`
  const f = new Date(`${iso}T12:00:00Z`)
  return !isNaN(f) && f.toISOString().slice(0, 10) === iso ? iso : null
}

// Busca a la persona por las palabras de su nombre. Si hay dos posibles («William»), no adivina.
export function buscarPersona(texto, personas) {
  const palabras = sinTildes(texto).replace(/\(.*?\)/g, ' ').split(/[^a-zñ]+/).filter(Boolean)
  if (!palabras.length) return null
  const hay = personas.filter(p => { const n = sinTildes(p.nombre).split(/\s+/); return palabras.every(w => n.includes(w)) })
  return hay.length === 1 ? hay[0] : null
}

// personas: [{ profile_id, nombre }]. Devuelve null si el texto no trae ninguna sección conocida.
export function leerActa(texto, personas) {
  const r = { resumen: [], decisiones: [], abiertos: [], tareas: [] }
  let seccion = null
  for (const cruda of (texto || '').replace(/\r/g, '').split('\n')) {
    const linea = cruda.replace(/\*\*|__|`/g, '').trim()
    const titulo = SECCIONES[sinTildes(linea).replace(/^#+\s*/, '').replace(/:$/, '').trim()]
    if (titulo) { seccion = titulo; continue }
    if (!seccion || !linea) continue
    r[seccion].push(linea)
  }
  if (!r.resumen.length && !r.decisiones.length && !r.abiertos.length && !r.tareas.length) return null
  const lista = ls => renglones(ls.join('\n')).filter(l => !/^(ninguno|ninguna|no hay|n\/a)\.?$/i.test(l)).join('\n')
  const tareas = renglones(r.tareas.join('\n')).flatMap(l => {
    const c = l.replace(/^\||\|$/g, '').split('|').map(x => x.trim())
    if (c.length < 2 || !c[1] || /^:?-+:?$/.test(c[0]) || sinTildes(c[0]) === 'responsable') return []
    const p = buscarPersona(c[0], personas)
    return [{ titulo: c[1], resultado: c[2] && !/^por confirmar$/i.test(c[2]) ? c[2] : null, vence: leerFecha(c[3]),
      responsable_id: p?.profile_id || null, responsable: p?.nombre || null, leido: c[0] }]
  })
  // Renglones de TAREAS que no siguieron el formato: se muestran para no perderlos
  const sueltas = renglones(r.tareas.join('\n')).filter(l => !l.includes('|') && !/^(ninguna|no hay)/i.test(l))
  return { resumen: r.resumen.join('\n'), decisiones: lista(r.decisiones), abiertos: lista(r.abiertos), tareas, sueltas }
}

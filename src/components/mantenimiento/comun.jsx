// Piezas comunes del módulo Mantenimiento (ver supabase/migraciones/2026-10-29_mantenimiento.sql).

export const IMPORTANCIA = {
  critico:    { texto: 'Crítico',    clase: 'bg-feisen-rojo-suave text-feisen-rojo' },
  importante: { texto: 'Importante', clase: 'bg-amber-50 text-amber-700' },
  secundario: { texto: 'Secundario', clase: 'bg-gray-100 text-feisen-texto-2' },
}

export const ESTADO_EQUIPO = {
  operando:      { texto: 'Operando',         clase: 'bg-emerald-50 text-emerald-700' },
  mantenimiento: { texto: 'En mantenimiento', clase: 'bg-amber-50 text-amber-700' },
  parado:        { texto: 'Parado',           clase: 'bg-feisen-rojo-suave text-feisen-rojo' },
}

export const ESTADO_ORDEN = {
  programada:    { texto: 'Programada',    clase: 'bg-feisen-azul-suave text-feisen-azul' },
  reportada:     { texto: 'Reportada',     clase: 'bg-feisen-rojo-suave text-feisen-rojo' },
  en_reparacion: { texto: 'En reparación', clase: 'bg-amber-50 text-amber-700' },
  cerrada:       { texto: 'Cerrada',       clase: 'bg-emerald-50 text-emerald-700' },
}

export function Etiqueta({ clase, children, punto = false }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${clase}`}>
      {punto && <span className="w-1.5 h-1.5 rounded-full bg-current" />}{children}
    </span>
  )
}

export const Titulo = ({ children }) => (
  <p className="text-xs font-semibold uppercase tracking-wide text-feisen-texto-2">{children}</p>
)

// Fecha de hoy en Colombia, 'YYYY-MM-DD'
export const hoyCol = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
export const sumarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
export const diasHasta = iso => Math.round((new Date(`${iso}T12:00:00`) - new Date(`${hoyCol()}T12:00:00`)) / 86400000)

// "vencido hace 6 días", "hoy", "en 3 días", "en 5 meses"
export function textoProxima(iso) {
  const d = diasHasta(iso)
  if (d === 0) return 'hoy'
  if (d < 0) return `vencido hace ${-d} ${d === -1 ? 'día' : 'días'}`
  if (d < 45) return `en ${d} ${d === 1 ? 'día' : 'días'}`
  const m = Math.round(d / 30)
  return `en ${m} ${m === 1 ? 'mes' : 'meses'}`
}

// "7 h 20 min", "2 días 3 h"
export function duracion(desde, hasta = new Date()) {
  if (!desde) return '—'
  const min = Math.max(0, Math.round((new Date(hasta) - new Date(desde)) / 60000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`
  const dd = Math.floor(h / 24)
  return `${dd} ${dd === 1 ? 'día' : 'días'}${h % 24 ? ` ${h % 24} h` : ''}`
}
export const horasEntre = (a, b) => (a && b ? Math.max(0, (new Date(b) - new Date(a)) / 3600000) : 0)

export const fechaCorta = f => f
  ? new Date(f.length === 10 ? `${f}T12:00:00` : f).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })
  : '—'

export const campo = 'w-full border border-feisen-borde rounded-lg px-3 py-2.5 bg-white text-sm focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave'
export const etiquetaCampo = 'block text-sm font-medium text-feisen-texto mb-1.5'

// Datos del formato FO-MAN-001 «Registro de equipo» (ver 2026-11-26_mant_equipos_registro.sql)
export const FUENTES_ENERGIA = ['Eléctrica', 'Gas natural', 'Gas propano (GLP)', 'ACPM / diésel', 'Aire comprimido', 'Manual']
export const SERVICIOS = ['Aire comprimido', 'Agua de enfriamiento', 'Refrigerante / aceite soluble', 'Gas inerte (argón, CO2)']
export const VOLTAJES = ['110 V', '220 V', '440 V']
export const ESTADO_LLEGADA = { nuevo: 'Nuevo', usado: 'Usado', reconstruido: 'Reconstruido' }
export const FASES = { monofasico: 'Monofásico', trifasico: 'Trifásico' }

// kW para Costeo a partir de la potencia de placa
const A_KW = { kW: 1, HP: 0.746, CV: 0.7355 }
export const kwDe = (potencia, unidad) => {
  const p = Number(potencia)
  return p > 0 && A_KW[unidad] ? Math.round(p * A_KW[unidad] * 100) / 100 : null
}

// Código sugerido por el tipo de equipo (primeras palabras del nombre) + consecutivo: TAL-001, CNC-002…
// El orden importa: lo más específico primero (una «cortadora CNC plasma» es PLA, no CNC).
const TIPOS_CODIGO = [
  [/PLASMA/, 'PLA'], [/\bCNC\b|CENTRO DE MECANIZADO/, 'CNC'], [/^TORNO/, 'TOR'], [/^TALADR/, 'TAL'],
  [/^FRESADORA/, 'FRE'], [/^CEPILL/, 'CEP'], [/^ESMERIL/, 'ESM'], [/^PULIDORA/, 'PUL'],
  [/^(SIERRA|SEGUETA|TRONZADORA)/, 'SIE'], [/^(SOLDADOR|EQUIPO DE SOLDA)/, 'SOL'], [/^HORNO/, 'HOR'],
  [/^COMPRESOR/, 'COM'], [/PUENTE GRUA|POLIPASTO|DIFERENCIAL/, 'GRU'], [/^MONTACARGA/, 'MON'],
  [/^PRENSA/, 'PRE'], [/^(DOBLADORA|PLEGADORA)/, 'DOB'], [/^(ROLADORA|CILINDRADORA)/, 'ROL'],
  [/^(CIZALLA|GUILLOTINA)/, 'CIZ'], [/^MEZCLADORA/, 'MEZ'], [/^(ARENADORA|GRANALLADORA)/, 'ARE'],
  [/^(COMPUTADOR|PC\b|PORTATIL)/, 'PC'], [/^IMPRESORA/, 'IMP'], [/^(PLANTA ELECTRICA|GENERADOR)/, 'GEN'],
  [/^BOMBA/, 'BOM'], [/^(VEHICULO|CAMION|CAMIONETA|MOTO)/, 'VEH'],
]
const sinTildes = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()
export function prefijoCodigo(nombre) {
  const n = sinTildes(nombre || '')
  if (!n) return ''
  const tipo = TIPOS_CODIGO.find(([re]) => re.test(n))
  return tipo ? tipo[1] : n.replace(/[^A-Z]/g, '').slice(0, 3)
}
// codigos: todos los códigos ya usados (incluye dados de baja); actual: el del equipo que se edita
export function sugerirCodigo(nombre, codigos, actual = '') {
  const pre = prefijoCodigo(nombre)
  if (!pre) return ''
  const patron = new RegExp(`^${pre}-(\\d+)$`)
  if (patron.test(actual)) return actual
  let max = 0
  for (const c of codigos) { const m = patron.exec(c); if (m) max = Math.max(max, Number(m[1])) }
  return `${pre}-${String(max + 1).padStart(3, '0')}`
}

// Piezas comunes del módulo Contabilidad (FC dentro del ERP, fase 1 del 15/12/2026).
// Los datos viven en Supabase (tablas conta_*). Las reglas contables las pone la base
// (partida doble, tercero obligatorio, mes cerrado, cuenta resumen): la pantalla solo avisa
// antes, para que el usuario no se entere al final. Ver supabase/migraciones/2026-12-15_contabilidad_base.sql.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { ChevronDown, Search, X } from '../shared/iconos'

export const campo = 'w-full border border-feisen-borde rounded-lg px-3 py-2.5 bg-white text-sm focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave'
export const etiqueta = 'block text-xs font-medium uppercase tracking-wide text-feisen-texto-2 mb-1'
export const botonPrincipal = 'inline-flex items-center gap-2 bg-feisen-azul text-white font-semibold text-sm rounded-lg px-4 py-2.5 hover:opacity-90 disabled:opacity-50'
export const botonSecundario = 'inline-flex items-center gap-2 border border-feisen-borde bg-white text-feisen-texto font-medium text-sm rounded-lg px-4 py-2.5 hover:bg-feisen-fondo disabled:opacity-50'

// Pesos con separador de miles; los centavos solo si los hay ("$ 1.250.000" · "$ 1.250.000,50")
export function pesos(n) {
  const v = Number(n || 0)
  const entero = Math.abs(v - Math.round(v)) < 0.005
  return `${v < 0 ? '−' : ''}$ ${Math.abs(v).toLocaleString('es-CO', { minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: 2 })}`
}
// Lo que el usuario escribe ("1.250.000", "1250000,5") → número
export function leerPesos(texto) {
  const crudo = String(texto ?? '').replace(/[^\d,.-]/g, '')
  // "1500.5" (punto con 1 o 2 decimales y sin coma) es decimal; en lo demás el punto es de miles
  const limpio = /^-?\d+\.\d{1,2}$/.test(crudo) ? crudo : crudo.replace(/\./g, '').replace(',', '.')
  const n = parseFloat(limpio)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}
// Número → texto para un campo de valor, en el mismo formato que leerPesos entiende ("1.250.000,5")
export const formatoEntrada = n => Number(n) ? Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 }) : ''
export const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
export const fechaCorta = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—'
export const primerDiaMes = iso => `${iso.slice(0, 7)}-01`
export const ultimoDiaMes = iso => {
  const [y, m] = iso.slice(0, 7).split('-').map(Number)
  return `${iso.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}
export const nombreMes = iso => new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
// Los traídos de Odoo (tipo OD) se muestran con su nombre de Odoo, p. ej. CF/2026/00832
export const numeroComprobante = c => c?.odoo_nombre || (c?.numero ? `${c.tipo}-${String(c.numero).padStart(4, '0')}` : 'Borrador')

// Clase del PUC → nombre corto, para agrupar
export const CLASES = { 1: 'Activo', 2: 'Pasivo', 3: 'Patrimonio', 4: 'Ingresos', 5: 'Gastos', 6: 'Costos de ventas', 7: 'Costos de producción', 8: 'Cuentas de orden deudoras', 9: 'Transitorias' }
export const NIVELES_CUENTA = { 1: 'Clase', 2: 'Grupo', 3: 'Cuenta', 4: 'Subcuenta', 5: 'Auxiliar' }

// Mensajes de la base en español sencillo (las reglas ya traen su texto; esto cubre los genéricos)
export function mensajeError(e) {
  const m = e?.message || String(e || '')
  if (/row-level security|permission denied/i.test(m)) return 'Tu usuario no tiene permiso para hacer esto.'
  if (/duplicate key.*conta_cuentas_codigo/i.test(m)) return 'Ya existe una cuenta con ese código.'
  if (/duplicate key.*conta_terceros_documento/i.test(m)) return 'Ya existe un tercero con ese documento. Si no lo ves en la lista, pídele a Contabilidad que lo marque como cliente.'
  if (/violates foreign key.*conta_lineas/i.test(m)) return 'La cuenta tiene movimientos: no se puede borrar. Archívala.'
  if (/violates foreign key.*padre/i.test(m)) return 'La cuenta tiene subcuentas: no se puede borrar.'
  return m
}

// Qué puede hacer el usuario en Contabilidad según su nivel en Configuración › Permisos
export function usePermisoConta() {
  const { nivel } = useAuth()
  const n = nivel('contabilidad')
  return { registra: n === 'registra' || n === 'todo', todo: n === 'todo' }
}

// Plan de cuentas completo (son pocas: decenas, no miles)
export function useCuentas() {
  const [cuentas, setCuentas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('conta_cuentas').select('*').order('codigo')
    setError(error ? mensajeError(error) : '')
    setCuentas(data || [])
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  return { cuentas, cargando, error, recargar: cargar }
}

export function useTerceros() {
  const [terceros, setTerceros] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_terceros').select('*').order('nombre').range(d, h))
    setError(error ? mensajeError(error) : '')
    setTerceros(data || [])
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  return { terceros, cargando, error, recargar: cargar }
}

// Centros de costo de FC (los cinco de Odoo). No es el centro de la OF, que es el área que fabrica.
export function useCentros() {
  const [centros, setCentros] = useState([])
  useEffect(() => { supabase.from('conta_centros_costo').select('*').order('orden').then(({ data }) => setCentros(data || [])) }, [])
  const nombreCentro = useCallback(codigo => centros.find(c => c.codigo === codigo)?.nombre || codigo || '', [centros])
  return { centros, nombreCentro }
}

export function SelectorCentro({ centros, valor, onCambiar, className = '' }) {
  return (
    <select aria-label="Centro de costo" className={`${campo} ${valor ? '' : '!border-amber-500'} ${className}`} value={valor || ''} onChange={e => onCambiar(e.target.value)}>
      <option value="" disabled>Escoger centro…</option>
      {centros.filter(c => c.activo || c.codigo === valor).map(c => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
    </select>
  )
}

export const textoCuenta = c => c ? `${c.codigo} · ${c.nombre}` : ''
export const textoTercero = t => t ? `${t.nombre}${t.numero_documento ? ` · ${t.numero_documento}` : ''}` : ''

// Buscador con lista desplegable (cuenta o tercero). Se escribe parte del código, del nombre
// o del documento, en cualquier orden y sin tildes. `opciones`: [{ id, texto, detalle? }].
export function Selector({ opciones, valor, onCambiar, placeholder, vacio = 'Sin resultados', ancho = 'w-full', autoFocus = false, invalido = false }) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [marcado, setMarcado] = useState(0)
  const caja = useRef(null)
  const elegido = opciones.find(o => o.id === valor)
  const lista = useMemo(() => opciones.filter(o => coincideBusqueda(`${o.texto} ${o.detalle || ''}`, texto)).slice(0, 60), [opciones, texto])

  useEffect(() => {
    if (!abierto) return
    const fuera = e => { if (!caja.current?.contains(e.target)) { setAbierto(false); setTexto('') } }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const elegir = o => { onCambiar(o?.id ?? null); setAbierto(false); setTexto('') }
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); setMarcado(m => Math.min(m + 1, lista.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado(m => Math.max(m - 1, 0)) }
    else if (e.key === 'Enter' && abierto && lista[marcado]) { e.preventDefault(); elegir(lista[marcado]) }
    else if (e.key === 'Escape' && abierto) { e.stopPropagation(); setAbierto(false); setTexto('') }
  }

  return (
    <div ref={caja} className={`relative ${ancho}`}>
      <div className={`flex items-center border rounded-lg bg-white ${invalido ? 'border-feisen-rojo' : 'border-feisen-borde'} focus-within:border-feisen-azul focus-within:ring-2 focus-within:ring-feisen-azul-suave`}>
        <input value={abierto ? texto : (elegido?.texto || '')} placeholder={elegido ? elegido.texto : placeholder} autoFocus={autoFocus}
          onFocus={() => { setAbierto(true); setMarcado(0) }} onChange={e => { setTexto(e.target.value); setAbierto(true); setMarcado(0) }} onKeyDown={onKey}
          className="flex-1 min-w-0 px-3 py-2 bg-transparent text-sm focus:outline-none truncate" />
        {elegido
          ? <button type="button" aria-label="Quitar" onClick={() => elegir(null)} className="px-2 text-gray-400 hover:text-gray-600"><X size={14} /></button>
          : <ChevronDown size={14} className="mx-2 text-gray-400 shrink-0" />}
      </div>
      {abierto && (
        <ul role="listbox" className="absolute z-30 mt-1 w-full min-w-[280px] max-h-72 overflow-y-auto bg-white border border-feisen-borde rounded-lg shadow-sm py-1">
          {lista.length === 0 && <li className="px-3 py-2 text-sm text-feisen-texto-2">{vacio}</li>}
          {lista.map((o, i) => (
            <li key={o.id} role="option" aria-selected={o.id === valor} onMouseDown={e => { e.preventDefault(); elegir(o) }} onMouseEnter={() => setMarcado(i)}
              className={`px-3 py-2 text-sm cursor-pointer ${i === marcado ? 'bg-feisen-azul-suave' : ''}`}>
              <div className="text-feisen-texto truncate">{o.texto}</div>
              {o.detalle && <div className="text-xs text-feisen-texto-2 truncate">{o.detalle}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Buscador({ valor, onCambiar, placeholder, refInput }) {
  return (
    <label className="relative block flex-1 min-w-[220px]">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input ref={refInput} value={valor} onChange={e => onCambiar(e.target.value)} placeholder={placeholder}
        className={`${campo} pl-9`} />
    </label>
  )
}

export function Chip({ activo, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={`rounded-lg px-3 py-2 text-sm font-medium border transition-colors ${activo ? 'bg-feisen-azul-suave text-feisen-azul border-feisen-azul-suave' : 'bg-white text-feisen-texto-2 border-feisen-borde hover:bg-feisen-fondo'}`}>
      {children}
    </button>
  )
}

export function EstadoComprobante({ estado }) {
  const estilos = {
    borrador: 'bg-amber-50 text-amber-700',
    contabilizado: 'bg-feisen-azul-suave text-feisen-azul',
    anulado: 'bg-feisen-rojo-suave text-feisen-rojo',
  }
  const textos = { borrador: 'Borrador', contabilizado: 'Contabilizado', anulado: 'Anulado' }
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${estilos[estado] || ''}`}>{textos[estado] || estado}</span>
}

export function Cargando({ texto = 'Cargando…' }) {
  return <div className="py-16 text-center text-sm text-feisen-texto-2">{texto}</div>
}
export function Error({ mensaje }) {
  if (!mensaje) return null
  return <div role="alert" className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">{mensaje}</div>
}

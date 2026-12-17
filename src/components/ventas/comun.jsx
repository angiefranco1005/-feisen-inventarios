// Piezas comunes de Ventas › Cotizaciones, Remisiones y Lista de precios (Contabilidad de FC, fase 2).
// Las reglas viven en la base: ver supabase/migraciones/2026-12-15_ventas_cotizacion_remision.sql.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { leerPesos, mensajeError } from '../contabilidad/comun'

export const NIVELES = [
  { n: 1, nombre: 'Mínimo' }, { n: 2, nombre: 'Mayorista' }, { n: 3, nombre: 'Intermedio' }, { n: 4, nombre: 'Final' },
]
export const nombreNivel = n => `${n} · ${NIVELES.find(x => x.n === Number(n))?.nombre || ''}`
const numero = (prefijo, n) => n ? `${prefijo}-${String(n).padStart(4, '0')}` : ''
export const numeroCT = n => numero('CT', n)
export const numeroRM = (n, odoo) => odoo || numero('RM', n)  // las traídas de Odoo, con su nombre de Odoo
export const numeroRC = n => numero('RC', n)

// Cantidades y descuentos: "2", "1,5" o "1.5" → número (aquí el punto es decimal, no de miles)
export const leerCantidad = t => {
  const n = parseFloat(String(t ?? '').trim().replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}
export const textoCantidad = n => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 2, useGrouping: false })
export const subtotalLinea = (cantidad, precio, descuento) => Math.round(cantidad * precio * (1 - descuento / 100) * 100) / 100
// Campo de precio → número o null (vacío o 0 = sin precio)
export const leerPrecio = t => leerPesos(t) || null

export const sumar = (filas, campo) => filas.reduce((t, f) => t + Number(f[campo] || 0), 0)

export function sumarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export function usePermisoVentas() {
  const { nivel } = useAuth()
  const n = nivel('cotizaciones'), c = nivel('contabilidad')
  const registra = n === 'registra' || n === 'todo'
  return { registra, todo: n === 'todo', anulaRemision: n === 'todo' || c === 'registra' || c === 'todo' }
}

export function usePrecios() {
  const [precios, setPrecios] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_precios')
      .select('*, producto:of_productos(id, nombre)').order('descripcion').order('id').range(d, h))
    setError(error ? mensajeError(error) : '')
    setPrecios(data || [])
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  return { precios, cargando, error, recargar: cargar }
}

export function useProductosErp() {
  const [productos, setProductos] = useState([])
  const cargar = useCallback(async () => {
    const { data } = await fetchAllPages((d, h) => supabase.from('of_productos').select('id, nombre').eq('activo', true).order('nombre').order('id').range(d, h))
    setProductos(data || [])
  }, [])
  useEffect(() => { cargar() }, [cargar])
  return { productos, recargarProductos: cargar }
}

// Precio de una línea según la lista: producto, o producto + motor. null = falta alguno de los dos.
export function precioDeLista(precioProducto, precioMotor, conMotor, nivel) {
  const base = precioProducto?.[`precio_${nivel}`]
  if (!base) return null
  if (!conMotor) return Number(base)
  const motor = precioMotor?.[`precio_${nivel}`]
  return motor ? Number(base) + Number(motor) : null
}

export function useMapa(filas, clave = 'id') {
  return useMemo(() => Object.fromEntries(filas.filter(f => f[clave]).map(f => [f[clave], f])), [filas, clave])
}

export function Etiqueta({ tono = 'neutro', children }) {
  const tonos = {
    neutro: 'bg-feisen-fondo text-feisen-texto-2', azul: 'bg-feisen-azul-suave text-feisen-azul',
    ambar: 'bg-amber-50 text-amber-700', rojo: 'bg-feisen-rojo-suave text-feisen-rojo',
  }
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${tonos[tono]}`}>{children}</span>
}

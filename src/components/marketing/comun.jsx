// Piezas comunes del módulo de Marketing (2026-12-17). Por ahora solo lo ve Angie:
// marketing_puede_ver() en la base y soloUsuario en src/permisos/modulos.js.
// Los leads salen de Kommo (función kommo-leads); inversión, campañas y contenido de las tablas mkt_*.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

export const CANALES = ['Meta', 'Google', 'TikTok', 'LinkedIn', 'YouTube', 'WhatsApp', 'Web', 'Ferias', 'Referidos', 'Radio', 'Impresos', 'Otro']
export const REDES = ['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'YouTube', 'WhatsApp', 'Web']
export const FORMATOS = ['Post', 'Carrusel', 'Reel', 'Historia', 'Video', 'Blog']
export const ESTADOS_CAMPANA = { planeada: 'Planeada', activa: 'Activa', terminada: 'Terminada', cancelada: 'Cancelada' }
export const ESTADOS_CONTENIDO = { idea: 'Idea', en_diseno: 'En diseño', programada: 'Programada', publicada: 'Publicada', cancelada: 'Cancelada' }

// Kommo guarda la fuente como texto libre (campo "Fuente", "Origen", utm_source…): se lleva a un canal.
const REGLAS = [
  [/facebook|instagram|\bmeta\b|\bfb\b|\big\b/i, 'Meta'],
  [/google|adwords|gclid|\bads\b/i, 'Google'],
  [/tik ?tok/i, 'TikTok'],
  [/linkedin/i, 'LinkedIn'],
  [/youtube/i, 'YouTube'],
  [/whats/i, 'WhatsApp'],
  [/feria|expo/i, 'Ferias'],
  [/refer|recomend|voz a voz/i, 'Referidos'],
  [/radio/i, 'Radio'],
  [/volante|impres|valla|revista/i, 'Impresos'],
  [/web|p[aá]gina|sitio|org[aá]nic|seo/i, 'Web'],
]
export function canalDeFuente(o) {
  if (!o) return 'Sin fuente'
  return REGLAS.find(([re]) => re.test(o))?.[1] || 'Otro'
}

// El canal de un gasto o campaña se escribe a mano: «Instagram» o «meta» cuentan como Meta
export const normalizarCanal = c => CANALES.includes(c) ? c : canalDeFuente(c) === 'Sin fuente' ? 'Otro' : canalDeFuente(c)

// Leads de Kommo, una sola vez por sesión de la pestaña (la función ya tiene caché de 10 min)
let memo = null
export function useKommo() {
  const [estado, setEstado] = useState({ datos: memo, cargando: !memo, error: '' })
  const cargar = useCallback(async (forzar = false) => {
    setEstado(s => ({ ...s, cargando: true, error: '' }))
    const { data, error } = await supabase.functions.invoke('kommo-leads', { body: { forzar } })
    const msg = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error
    if (msg) { setEstado(s => ({ ...s, cargando: false, error: msg })); return }
    memo = data
    setEstado({ datos: data, cargando: false, error: '' })
  }, [])
  useEffect(() => { if (!memo) cargar() }, [cargar])
  return { ...estado, recargar: () => cargar(true) }
}

// Google Ads (función google-ads). Guarda por rango en la sesión de la pestaña; la función tiene caché de 30 min.
// Respuesta: { cuenta, meses[], dias[], palabras[], busquedas[] } o { sinConfigurar, faltan[] }
const memoGoogle = new Map()
export function useGoogleAds(desde, hasta) {
  const clave = `${desde || ''}|${hasta || ''}`
  const [estado, setEstado] = useState({ datos: memoGoogle.get(clave) || null, cargando: !memoGoogle.has(clave), error: '' })
  const cargar = useCallback(async (forzar = false) => {
    setEstado(s => ({ ...s, cargando: true, error: '' }))
    const { data, error } = await supabase.functions.invoke('google-ads', { body: { desde, hasta, forzar } })
    const msg = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error
    if (msg) { setEstado(s => ({ ...s, cargando: false, error: msg })); return }
    memoGoogle.set(clave, data)
    setEstado({ datos: data, cargando: false, error: '' })
  }, [clave, desde, hasta])
  useEffect(() => {
    if (memoGoogle.has(clave)) setEstado({ datos: memoGoogle.get(clave), cargando: false, error: '' })
    else cargar()
  }, [cargar, clave])
  return { ...estado, recargar: () => cargar(true) }
}

// Tabla de marketing completa (son pocas filas)
export function useTabla(tabla, orden) {
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from(tabla).select('*').order(orden, { ascending: false })
    if (e) setError(`No se pudo cargar: ${e.message}`)
    else { setFilas(data || []); setError('') }
    setCargando(false)
  }, [tabla, orden])
  useEffect(() => { cargar() }, [cargar])
  return { filas, cargando, error, recargar: cargar }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesLargo = ym => `${MESES[Number(ym.slice(5, 7)) - 1].replace(/^./, c => c.toUpperCase())} ${ym.slice(0, 4)}`
export const mesCorto = ym => `${MESES[Number(ym.slice(5, 7)) - 1].slice(0, 3)} ${ym.slice(2, 4)}`
export function moverMes(ym, n) { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7) }

// Pesos sin decimales y en millones cuando es grande, para las tablas
export const millones = v => !v ? '—' : Math.abs(v) >= 1e6 ? `$ ${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : `$ ${Math.round(v).toLocaleString('es-CO')}`

// Encabezado fino de cada pantalla, con el mismo aire que ListaFina
export function Cabecera({ titulo, detalle, children }) {
  return (
    <div className="px-4 sm:px-6 pt-5 pb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-feisen-borde-suave">
      <div className="min-w-0">
        <h1 className="text-xl font-normal tracking-tight text-feisen-texto">{titulo}</h1>
        {detalle && <p className="text-xs text-feisen-texto-2 tabular-nums mt-0.5">{detalle}</p>}
      </div>
      {children && <div className="flex items-center gap-4">{children}</div>}
    </div>
  )
}

export const pestana = activa => `shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${activa ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`
export const enlaceFino = 'text-[13px] text-feisen-azul hover:underline underline-offset-2 disabled:opacity-50'

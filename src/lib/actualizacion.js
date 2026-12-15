// ── CUÁNDO SE ACTUALIZA LA APP ───────────────────────────────────────────────
// Antes (registerType 'autoUpdate') la página se recargaba sola apenas bajaba una versión nueva, y
// quien llenaba una orden o una salida perdía lo digitado. El freno que había solo miraba si el
// cursor estaba en un campo, al momento de BUSCAR la versión: no servía al tocar los botones − / +,
// ni con la app en segundo plano, ni si alguien empezaba a escribir mientras bajaba (15/12/2026).
//
// Ahora la versión nueva se descarga y ESPERA. Se aplica sola únicamente si no hay nada a medias y
// además la pantalla está oculta, recién abierta o recién cambiada; si no, sale el aviso con botón.
// Qué cuenta como "a medias":
//   · un formulario con borrador automático que tiene datos (useBorrador lo registra aquí);
//   · cualquier campo tocado en la pantalla actual, aunque ese formulario no tenga borrador;
//   · una ventana o panel abierto, o un guardado que todavía va en camino.
// ─────────────────────────────────────────────────────────────────────────────

const CADA_REVISION = 10 * 60 * 1000
const MARGEN_PANTALLA = 5000 // ms tras abrir la app o cambiar de pantalla en que recargar no se nota
const MARGEN_GUARDADO = 2500 // ms de calma después del último guardado

let registro = null
let hayVersion = false
let aplicando = false
let tocado = false            // se escribió algo en la pantalla actual
let pantallaDesde = Date.now()
let guardando = 0
let ultimoGuardado = 0
const pendientes = new Map()  // formulario → { cubierto }
const oyentes = new Set()

export const suscribir = fn => { oyentes.add(fn); return () => oyentes.delete(fn) }
export const hayVersionNueva = () => hayVersion

export function avisarVersionNueva() {
  if (hayVersion) return
  hayVersion = true
  oyentes.forEach(fn => fn())
  aplicarSiSePuede()
  setInterval(aplicarSiSePuede, 2000)
}

// ── Qué hay a medias ────────────────────────────────────────────────────────
export function marcarPendiente(id, cubierto) { pendientes.set(id, { cubierto }) }
export function quitarPendiente(id) { pendientes.delete(id) }
export function nadaTocado() { tocado = false }
export function pantallaNueva() { tocado = false; pantallaDesde = Date.now() }

const ventanaAbierta = () => !!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], .fixed.inset-0')

// 'nada' | 'borrador' (recargar no pierde nada: vuelve como borrador) | 'riesgo' (sí se perdería)
export function queHayAMedias() {
  if (guardando > 0) return 'riesgo'
  if (pendientes.size) return [...pendientes.values()].every(p => p.cubierto) ? 'borrador' : 'riesgo'
  return tocado ? 'riesgo' : 'nada'
}

// fetch para Supabase que lleva la cuenta de los guardados en camino
export async function fetchContado(url, opciones) {
  const metodo = (opciones?.method || 'GET').toUpperCase()
  if (metodo === 'GET' || metodo === 'HEAD') return fetch(url, opciones)
  guardando++
  try { return await fetch(url, opciones) } finally { guardando--; ultimoGuardado = Date.now() }
}

function aplicarSiSePuede() {
  if (!hayVersion || aplicando || !navigator.onLine || queHayAMedias() !== 'nada' || ventanaAbierta()) return
  if (Date.now() - ultimoGuardado < MARGEN_GUARDADO) return
  if (document.visibilityState === 'hidden' || Date.now() - pantallaDesde < MARGEN_PANTALLA) aplicarVersion()
}

// ── Aplicar la versión nueva ────────────────────────────────────────────────
export async function aplicarVersion() {
  if (aplicando) return
  aplicando = true
  // Camino normal: la versión ya está descargada y esperando; toma el control y se recarga
  if (registro?.waiting) {
    registro.waiting.postMessage({ type: 'SKIP_WAITING' }) // recarga en 'controllerchange'
    await new Promise(r => setTimeout(r, 3000))
  }
  // Si no estaba lista (o no respondió): se borra la copia guardada y se trae lo último publicado.
  // La sesión y los borradores no se pierden: viven en localStorage, no en esa copia.
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map(r => r.unregister()))
    }
    if (window.caches) {
      const claves = await caches.keys()
      await Promise.all(claves.map(k => caches.delete(k)))
    }
  } catch { /* si algo falla, igual recarga */ }
  window.location.reload()
}

// ── Registro del service worker ─────────────────────────────────────────────
export function iniciarActualizaciones() {
  // Abrir el selector de fotos manda la app a segundo plano: también cuenta como algo a medias
  const marcar = e => { if (e.target?.type !== 'search') tocado = true }
  document.addEventListener('input', marcar, true)
  document.addEventListener('change', marcar, true)
  document.addEventListener('click', e => { if (e.target?.type === 'file') tocado = true }, true)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') aplicarSiSePuede()
    else buscarVersion()
  })

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  // Si la activó otra pestaña, esta no se recarga encima de lo que se esté llenando
  const teniaControl = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!teniaControl) return
    if (aplicando) window.location.reload()
    else avisarVersionNueva()
  })

  const registrar = async () => {
    try {
      registro = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      const vigilar = sw => sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) avisarVersionNueva()
      })
      if (registro.waiting && navigator.serviceWorker.controller) avisarVersionNueva()
      vigilar(registro.installing)
      registro.addEventListener('updatefound', () => vigilar(registro.installing))
      setInterval(buscarVersion, CADA_REVISION)
    } catch { /* sin service worker la app funciona igual; el aviso sale por useUpdateAvailable */ }
  }
  if (document.readyState === 'complete') registrar()
  else window.addEventListener('load', registrar, { once: true })
}

export function buscarVersion() {
  if (registro && navigator.onLine) registro.update().catch(() => {})
}

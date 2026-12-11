import { useEffect, useState, useRef } from 'react'

/**
 * Detecta si Netlify publicó un nuevo deploy comparando el hash
 * del bundle JS en index.html. Polling cada 3 minutos.
 */
export function useUpdateAvailable() {
  const [hayActualizacion, setHayActualizacion] = useState(false)
  const versionRef = useRef(null)

  useEffect(() => {
    async function verificar() {
      try {
        // Con "?v=" el service worker no contesta con su copia guardada del index (antes
        // contestaba él y nunca se veía la versión nueva)
        const res = await fetch(`/?v=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        })
        if (!res.ok) return
        const html = await res.text()
        // Vite pone hashes en los assets: /assets/index-XXXXXXXX.js
        const match = html.match(/src="\/assets\/index-[^"]+\.js"/)
        const version = match?.[0] ?? null
        if (!version) return
        if (versionRef.current === null) {
          versionRef.current = version   // guarda versión inicial
        } else if (versionRef.current !== version) {
          setHayActualizacion(true)      // ¡nueva versión detectada!
        }
      } catch {
        // falla silenciosa (sin conexión, etc.)
      }
    }

    verificar()
    const timer = setInterval(verificar, 3 * 60 * 1000) // cada 3 min
    return () => clearInterval(timer)
  }, [])

  // Antes solo recargaba, y el service worker volvía a servir la versión guardada (pasó con
  // el aviso de datos faltantes, 11/12/2026). Ahora borra el service worker y la copia
  // guardada de la app y recarga: lo que llega es lo último publicado en Netlify.
  async function actualizar() {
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

  return { hayActualizacion, actualizar }
}

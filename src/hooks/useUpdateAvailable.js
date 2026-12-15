import { useEffect, useSyncExternalStore } from 'react'
import { avisarVersionNueva, hayVersionNueva, suscribir, aplicarVersion, buscarVersion } from '../lib/actualizacion'

let versionInicial = null

/**
 * ¿Hay versión nueva? La avisa el service worker (lib/actualizacion.js) y, por si él no se entera,
 * cada 3 minutos se compara el hash del bundle JS del index.html publicado en Netlify.
 */
export function useUpdateAvailable() {
  const hayActualizacion = useSyncExternalStore(suscribir, hayVersionNueva)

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
        const version = html.match(/src="\/assets\/index-[^"]+\.js"/)?.[0] ?? null
        if (!version) return
        // La versión inicial se guarda fuera del componente: el menú se monta de nuevo en cada pantalla
        if (versionInicial === null) versionInicial = version
        else if (versionInicial !== version) { buscarVersion(); avisarVersionNueva() }
      } catch {
        // falla silenciosa (sin conexión, etc.)
      }
    }

    verificar()
    const timer = setInterval(verificar, 3 * 60 * 1000) // cada 3 min
    return () => clearInterval(timer)
  }, [])

  return { hayActualizacion, actualizar: aplicarVersion }
}

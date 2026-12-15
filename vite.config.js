import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt': la versión nueva se descarga y espera. Cuándo se aplica lo decide
      // src/lib/actualizacion.js, que también registra el service worker (injectRegister: false)
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Feisen ERP',
        short_name: 'Feisen ERP',
        description: 'ERP Construequipos Franco S.A.S.',
        theme_color: '#064794',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // El bundle ya pasó los 2 MB (el límite por defecto de precache), así que el build
        // fallaba silenciosamente al desplegar. Se sube el límite a 5 MB para darle espacio.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // 2026-11-26: el bundle llegó a 5,25 MB; pendiente partirlo con carga diferida (lazy) por módulo
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: 'NetworkFirst',
            options: { cacheName: 'supabase-cache', expiration: { maxEntries: 50, maxAgeSeconds: 300 } }
          }
        ]
      }
    })
  ]
})

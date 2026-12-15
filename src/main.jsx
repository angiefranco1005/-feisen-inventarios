import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { iniciarActualizaciones } from './lib/actualizacion'
import { limpiarBorradoresViejos } from './hooks/useBorrador'

// Cómo y cuándo se aplica una versión nueva sin borrar lo que alguien está llenando: lib/actualizacion.js
iniciarActualizaciones()
limpiarBorradoresViejos()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

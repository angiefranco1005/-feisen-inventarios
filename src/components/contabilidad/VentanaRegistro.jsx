// Registrar un documento en página completa, que se abre en otra ventana (Angie, 15/12/2026: nada de tarjeta al lado).
// El formato de la página está en FormatoDocumento.jsx.
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from '../shared/iconos'
import { botonFino } from './ListaFina'
import { etiqueta } from './comun'

// Botón de la lista que abre el registro en otra ventana
export const BotonRegistro = ({ a, children }) => <Link to={a} target="_blank" className={botonFino}><Plus size={16} /> {children}</Link>

// Al volver a la ventana donde está la lista, se trae lo que se haya registrado en la otra
export function useAlVolver(fn) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const ver = () => { if (document.visibilityState === 'visible') ref.current?.() }
    document.addEventListener('visibilitychange', ver)
    return () => document.removeEventListener('visibilitychange', ver)
  }, [])
}

export function Campo({ titulo, ayuda, className = '', children }) {
  return <label className={`block min-w-0 ${className}`}><span className={etiqueta}>{titulo}</span>{children}{ayuda && <span className="block mt-1 text-xs text-feisen-texto-2">{ayuda}</span>}</label>
}

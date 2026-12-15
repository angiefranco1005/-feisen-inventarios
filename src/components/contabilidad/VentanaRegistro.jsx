// Registro de un documento en página completa, que se abre en otra ventana (Angie, 15/12/2026: nada de tarjeta al lado).
// La usan Nueva remisión y Nueva compra.
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from '../shared/iconos'
import { botonFino } from './ListaFina'
import { rotulo } from './DetalleFino'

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

// La letra de los campos baja a 13 px en computador; en celular sigue en 16 (con menos, el iPhone hace zoom)
export default function VentanaRegistro({ volver, lista, titulo, detalle, children }) {
  useEffect(() => {
    const antes = document.title
    document.title = titulo
    return () => { document.title = antes }
  }, [titulo])
  return (
    <div className="space-y-4 pb-4">
      <p className="text-xs text-gray-400">Contabilidad › <Link to={volver} className="inline-block py-3 -my-3 hover:text-feisen-texto">{lista}</Link></p>
      <div className="bg-white border border-feisen-borde rounded-xl px-4 sm:px-6 py-5 space-y-6 sm:[&_input]:!text-[13px] sm:[&_textarea]:!text-[13px]">
        <div><h1 className="text-xl font-normal tracking-tight text-feisen-texto">{titulo}</h1>{detalle && <p className="text-xs text-feisen-texto-2">{detalle}</p>}</div>
        {children}
      </div>
    </div>
  )
}

export function Campo({ titulo, ayuda, className = '', children }) {
  return <label className={`block min-w-0 ${className}`}><span className={`${rotulo} mb-1`}>{titulo}</span>{children}{ayuda && <span className={`${rotulo} mt-1`}>{ayuda}</span>}</label>
}

// Lo que se ve cuando ya quedó: qué se hizo y qué sigue
export function Registrado({ titulo, detalle, children }) {
  return (
    <div role="status" className="py-8 text-center space-y-5">
      <div><p className="text-xl font-normal tracking-tight text-feisen-texto tabular-nums">{titulo}</p>{detalle && <p className="mt-1 text-[13px] text-feisen-texto-2">{detalle}</p>}</div>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">{children}</div>
    </div>
  )
}

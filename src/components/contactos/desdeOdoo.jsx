// Clientes que vienen de Odoo Feisen (23-dic-2026): allá se crean y se corrigen; acá se actualizan cada 15 minutos
// o con este botón. Base: supabase/migraciones/2026-12-23_clientes_desde_odoo_feisen.sql.
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { supabase } from '../../lib/supabase'

export function ActualizarDesdeOdoo({ onListo, className = '' }) {
  const [estado, setEstado] = useState('')      // '' | 'trayendo'
  const [mensaje, setMensaje] = useState(null)  // { texto, malo }
  const traer = async () => {
    setEstado('trayendo'); setMensaje(null)
    const { data, error } = await supabase.functions.invoke('clientes-odoo-feisen', { body: {} })
    if (error || data?.error) setMensaje({ malo: true, texto: 'No se pudo leer Odoo Feisen. Inténtalo otra vez en un momento.' })
    else {
      const partes = [data.nuevos && `${data.nuevos} ${data.nuevos === 1 ? 'nuevo' : 'nuevos'}`, data.actualizados && `${data.actualizados} ${data.actualizados === 1 ? 'actualizado' : 'actualizados'}`].filter(Boolean)
      setMensaje({ texto: partes.length ? `Listo: ${partes.join(' y ')}.` : 'Ya estaba al día.' })
      await onListo?.()
    }
    setEstado('')
  }
  return <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] ${className}`}>
    <button type="button" onClick={traer} disabled={!!estado} className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 text-feisen-azul hover:underline underline-offset-4 disabled:opacity-60">
      <RefreshCw size={13} className={estado ? 'animate-spin' : ''} /> {estado ? 'Trayendo clientes…' : 'Actualizar desde Odoo'}</button>
    {mensaje && <span role="status" className={mensaje.malo ? 'text-feisen-rojo' : 'text-feisen-texto-2'}>{mensaje.texto}</span>}
  </span>
}

// ¿Sus datos vienen de Odoo? Entonces no se editan acá: la próxima actualización los volvería a poner como allá.
export function useVieneDeOdoo(contacto) {
  const [viene, setViene] = useState(false)
  const id = contacto?.es_empleado ? null : contacto?.id   // los de un empleado los maneja RRHH
  useEffect(() => {
    let vivo = true
    setViene(false)
    if (id) supabase.from('contacto_odoo_feisen').select('odoo_id').eq('contacto_id', id).maybeSingle().then(({ data }) => { if (vivo) setViene(!!data) })
    return () => { vivo = false }
  }, [id])
  return viene
}
export const NotaOdoo = () => <p className="text-[13px] text-feisen-texto-2">Los datos de este cliente vienen de Odoo Feisen. Corrígelos allá y acá se actualizan solos.</p>

import { supabase } from '../../lib/supabase'
import { CARGOS } from './comun'

// Usuarios activos que pueden ir a la reunión: jefes, Logística y RRHH (quien convoca no se lista)
export async function cargarPersonas(miId) {
  const { data, error } = await supabase.from('profiles').select('id, nombre, rol, activo').order('nombre')
  if (error) throw error
  return (data || []).filter(p => p.activo !== false && p.id !== miId)
    .map(p => ({ profile_id: p.id, nombre: p.nombre.trim().replace(/\s+/g, ' '), cargo: CARGOS[p.rol] || null, esJefe: p.rol in CARGOS }))
}

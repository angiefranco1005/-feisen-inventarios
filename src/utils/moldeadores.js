// Moldeadores de Fundición: un solo nombre por persona (11/12/2026, pedido de Fundición).
// En la ORD-MOL-0012 se escribieron a mano "JAVIER BOLAÑOS", "DANIEL VILLAREAL"… y en la 0014 (plantilla)
// los nombres completos de RRHH; la analítica los contaba como personas distintas. Desde ahora el
// moldeador se elige de la lista de RRHH (función moldeadores_fundicion()); "EXTERNO" se admite para
// trabajo que no hace la planta.
import { supabase } from '../lib/supabase'
import { sinTildes } from './busqueda'

export const MOLDEADOR_EXTERNO = 'EXTERNO'
const clave = v => sinTildes(v).replace(/\s+/g, ' ').trim()

// Lista de RRHH (nombres completos) + EXTERNO. Si la función falla (rol sin permiso) devuelve [] y
// no se valida: así no se bloquea a nadie por un problema de permisos.
export async function cargarMoldeadores() {
  const { data, error } = await supabase.rpc('moldeadores_fundicion')
  if (error) return []
  const nombres = (data || []).map(m => `${m.nombres || ''} ${m.apellidos || ''}`.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return nombres.length ? [...nombres, MOLDEADOR_EXTERNO] : []
}

// El nombre como está en la lista (mismo texto sin importar tildes, mayúsculas o espacios); si no
// está, el texto tal cual.
export function nombreCanonico(lista, v) {
  const t = String(v ?? '').trim()
  if (!t || !lista.length) return t
  return lista.find(n => clave(n) === clave(t)) || t
}

// Nombres escritos que no están en la lista (vacíos no cuentan). Con lista vacía no se valida.
export function fueraDeLista(lista, nombres) {
  if (!lista.length) return []
  return [...new Set(nombres.map(n => String(n ?? '').trim()).filter(n => n && !lista.some(l => clave(l) === clave(n))))]
}

// Sugerencias: los de la lista que contienen todas las palabras escritas
export function sugerirMoldeadores(lista, v) {
  const palabras = clave(v).split(' ').filter(Boolean)
  return lista.filter(n => palabras.every(p => clave(n).includes(p)))
}

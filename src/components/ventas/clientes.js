// Clientes para cotizar y recibir pagos: los de la contabilidad (conta_terceros) más los que el ERP ya tenía
// en Órdenes de fabricación (of_clientes, solo nombre). Uno de estos lleva el id "of:<id>" mientras se escoge;
// al guardar se crea su tercero ligado por of_cliente_id, y desde ahí sale una sola vez en la lista.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { sinTildes } from '../../utils/busqueda'
import { mensajeError, textoTercero } from '../contabilidad/comun'

export const esDelErp = valor => !!valor?.startsWith('of:')
const llave = nombre => sinTildes(nombre).replace(/[^a-z0-9]/g, '') // "ACME S.A.S" y "Acme SAS" son el mismo

export function useClientes(terceros, valor) {
  const [delErp, setDelErp] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    fetchAllPages((d, h) => supabase.from('of_clientes').select('id, nombre').order('nombre').order('id').range(d, h)).then(({ data, error }) => {
      if (!vivo) return
      setDelErp(data || []); setError(error ? mensajeError(error) : ''); setCargando(false)
    })
    return () => { vivo = false }
  }, [])

  const opciones = useMemo(() => {
    const clientes = terceros.filter(t => t.es_cliente)
    const ligados = new Set(clientes.map(t => t.of_cliente_id).filter(Boolean))
    const nombres = new Set(clientes.map(t => llave(t.nombre)))
    const lista = clientes.filter(t => t.activo || t.id === valor).map(t => ({ id: t.id, texto: textoTercero(t) }))
    for (const c of delErp) {
      const id = `of:${c.id}`
      if (id !== valor && (ligados.has(c.id) || nombres.has(llave(c.nombre)))) continue
      nombres.add(llave(c.nombre))
      lista.push({ id, texto: c.nombre.trim() })
    }
    return lista.sort((a, b) => a.texto.localeCompare(b.texto, 'es'))
  }, [terceros, delErp, valor])

  // Devuelve el tercero contable del cliente escogido; si es del ERP y no lo tiene, lo crea
  const asegurar = useCallback(async v => {
    if (!esDelErp(v)) return terceros.find(t => t.id === v) || { id: v }
    const ofId = v.slice(3)
    // Desde Contactos (19-dic-2026) cada cliente de OF ya tiene su contacto: se usa ese
    const oc = await supabase.from('of_clientes').select('contacto_id').eq('id', ofId).maybeSingle()
    if (oc.data?.contacto_id) {
      const t = await supabase.from('conta_terceros').select('*').eq('id', oc.data.contacto_id).maybeSingle()
      if (t.data) {
        if (t.data.es_cliente) return t.data
        const u = await supabase.from('conta_terceros').update({ es_cliente: true }).eq('id', t.data.id).select().single()
        if (u.error) throw u.error
        return u.data
      }
    }
    const ya = await supabase.from('conta_terceros').select('*').eq('of_cliente_id', ofId).eq('es_cliente', true).order('created_at').limit(1)
    if (ya.error) throw ya.error
    if (ya.data.length) return ya.data[0]
    const cliente = delErp.find(c => c.id === ofId)
    if (!cliente) throw { message: 'Ese cliente ya no está en la lista: búscalo de nuevo.' }
    const mismo = terceros.find(t => llave(t.nombre) === llave(cliente.nombre)) // p. ej. ya estaba como proveedor
    const r = mismo
      ? await supabase.from('conta_terceros').update({ es_cliente: true, of_cliente_id: ofId }).eq('id', mismo.id).select().single()
      : await supabase.from('conta_terceros').insert({ nombre: cliente.nombre.trim().toUpperCase(), es_cliente: true, of_cliente_id: ofId }).select().single()
    if (r.error) throw r.error
    return r.data
  }, [terceros, delErp])

  return { opciones, asegurar, cargando, error }
}

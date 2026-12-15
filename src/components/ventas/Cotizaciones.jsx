import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { Plus } from '../shared/iconos'
import { hoy, mensajeError, pesos } from '../contabilidad/comun'
import ListaFina, { botonFino, fechaBreve } from '../contabilidad/ListaFina'
import { sumar, Etiqueta, numeroCT, usePermisoVentas } from './comun'

// ¿Qué cotizaciones esperan algo? Las aprobadas sin despachar van primero: son ventas hechas que faltan por remisionar.
const FILTROS = [['despachar', 'Por despachar'], ['abierta', 'Abiertas'], ['despachada', 'Despachadas'], ['perdida', 'Perdidas']].map(([k, n]) => [k, n, c => c.etapa === k])

export function EstadoCotizacion({ estado }) {
  const [texto, tono] = { abierta: ['Abierta', 'neutro'], despachar: ['Por despachar', 'ambar'], aprobada: ['Aprobada', 'azul'], despachada: ['Despachada', 'azul'], cerrada: ['Cerrada incompleta', 'neutro'], perdida: ['Perdida', 'rojo'] }[estado] || [estado]
  return <Etiqueta tono={tono}>{texto}</Etiqueta>
}

// Lo que dice la última columna. Solo lleva color lo que espera algo.
const enQueVa = c => {
  if (c.motivo_cierre) return { texto: 'Cerrada incompleta', tono: 'gris' }
  if (c.etapa === 'abierta') return c.valida_hasta && c.valida_hasta < hoy() ? { texto: `Venció ${fechaBreve(c.valida_hasta)}`, tono: 'ambar' } : { texto: 'Abierta' }
  return { despachar: { texto: 'Por despachar', tono: 'ambar' }, despachada: { texto: 'Despachada', tono: 'gris' }, perdida: { texto: 'Perdida' } }[c.etapa] || { texto: c.etapa }
}

export default function Cotizaciones() {
  const { registra } = usePermisoVentas()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_cotizaciones')
      .select('id, numero, fecha, valida_hasta, estado, total, motivo_cierre, cliente:conta_terceros(nombre), creador:profiles!ventas_cotizaciones_creado_por_fkey(nombre), ventas_remisiones(total, estado)')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(c => {
      const remisionado = (c.ventas_remisiones || []).filter(r => r.estado === 'contabilizada').reduce((s, r) => s + Number(r.total), 0)
      const falta = Number(c.total) - remisionado
      return { ...c, falta, etapa: c.estado !== 'aprobada' ? c.estado : falta > 0.01 && !c.motivo_cierre ? 'despachar' : 'despachada' }
    }))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  return (
    <div className="space-y-4">
      <ListaFina modulo="Ventas" titulo="Cotizaciones" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número, cliente o asesor"
        accion={registra && <Link to="/ventas/cotizaciones/nueva" className={botonFino}><Plus size={16} /> Nueva cotización</Link>}
        buscarEn={c => `${numeroCT(c.numero)} ${c.numero} ${c.cliente?.nombre || ''} ${c.creador?.nombre || ''}`}
        columnas={{ persona: 'Cliente', detalle: 'Asesor', ultima: 'Estado' }} enlace={c => `/ventas/cotizaciones/${c.id}`}
        resumen={l => { const falta = sumar(l.filter(c => c.etapa === 'despachar'), 'falta'); return [pesos(sumar(l.filter(c => c.etapa !== 'perdida'), 'total')), ...(falta > 0 ? [`por despachar ${pesos(falta)}`] : [])] }}
        fila={c => ({ numero: numeroCT(c.numero), persona: c.cliente?.nombre, detalle: c.creador?.nombre, valor: c.total, apagada: c.etapa === 'perdida', ultima: enQueVa(c) })}
        sinCoincidencias="Ninguna cotización coincide con lo que filtraste."
        vacio="Todavía no hay cotizaciones. Haz la primera con «Nueva cotización»: escoges cliente, nivel de precio y productos." />
    </div>
  )
}

import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { ChevronLeft, Plus, Trash2, Pencil, Check, X, Search } from '../shared/iconos'
import { BODEGA_MECANIZADOS_ID, BODEGA_ALMACEN_ID, BODEGA_FUNDICION_ID, CAT_PRODUCTO_MECANIZADO_ID, CAT_FUNDIDO_HIERRO_ID } from '../../utils/bodegasCatalogo'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { coincideBusqueda } from '../../utils/busqueda'

// Bodegas que arman paquetes. Mecanizados solo usa piezas de "Producto Mecanizado";
// Almacén puede usar cualquier producto activo de su catálogo.
const BODEGAS_PAQUETES = [
  { id: BODEGA_MECANIZADOS_ID, nombre: 'Mecanizados', categoriaId: CAT_PRODUCTO_MECANIZADO_ID,
    ayuda: 'Solo piezas de categoría "Producto Mecanizado" en la bodega de Mecanizados.' },
  { id: BODEGA_ALMACEN_ID,     nombre: 'Almacén',     categoriaId: null,
    ayuda: 'Cualquier producto activo de la bodega de Almacén.' },
  // Fundición (09/12/2026): aquí vive el BOM de moldeo. Cada paquete es una máquina con las piezas
  // fundidas que lleva; Moldeo › Nueva orden y la plantilla de Excel lo leen para calcular las piezas.
  { id: BODEGA_FUNDICION_ID,   nombre: 'Fundición',   categoriaId: CAT_FUNDIDO_HIERRO_ID, clave: 'fundicion',
    ayuda: 'Piezas de categoría "Material fundido hierro" de Fundición. Cada paquete es una máquina: Moldeo lo usa para calcular qué piezas moldear.' },
]

// ── Input editable inline ─────────────────────────────────────────────────────
function InlineEdit({ valor, onGuardar, placeholder = '', className = '' }) {
  const [editando, setEditando] = useState(false)
  const [draft,    setDraft]    = useState(valor)
  const ref = useRef()

  function activar() { setDraft(valor); setEditando(true); setTimeout(() => ref.current?.focus(), 50) }
  function cancelar() { setDraft(valor); setEditando(false) }
  function guardar() {
    const v = draft.trim()
    if (v !== (valor || '')) onGuardar(v)
    setEditando(false)
  }

  if (!editando) return (
    <button type="button" onClick={activar}
      className={`flex items-center gap-2 group text-left ${className}`}>
      <span className={!valor ? 'text-feisen-texto-2/70' : ''}>{valor || placeholder}</span>
      <Pencil size={12} className="text-transparent group-hover:text-feisen-texto-2 group-focus-visible:text-feisen-texto-2 transition-colors shrink-0" />
    </button>
  )

  return (
    <div className="flex items-center gap-2">
      <input ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') cancelar() }}
        placeholder={placeholder}
        className={`border-b border-feisen-azul bg-transparent text-feisen-texto focus:outline-none px-0.5 py-0.5 min-w-0 w-full max-w-md ${className}`}
      />
      <button type="button" onClick={guardar} aria-label="Guardar" className="p-1.5 text-feisen-azul"><Check size={15} /></button>
      <button type="button" onClick={cancelar} aria-label="Cancelar" className="p-1.5 text-feisen-texto-2"><X size={15} /></button>
    </div>
  )
}

// ── Selector de ítem del catálogo de Mecanizados ──────────────────────────────
function SelectorItem({ items, excluir = [], onSeleccionar, ayuda }) {
  const [busqueda, setBusqueda] = useState('')
  const [abierto,  setAbierto]  = useState(false)

  const filtrados = (busqueda.trim()
    ? items.filter(i => coincideBusqueda(i.nombre, busqueda))
    : items
  ).filter(i => !excluir.includes(i.id))

  function elegir(item) { onSeleccionar(item); setBusqueda(''); setAbierto(false) }

  return (
    <div className="relative w-full">
      <input value={busqueda}
        onChange={e => { setBusqueda(e.target.value); setAbierto(true) }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        placeholder="Buscar producto por nombre…"
        className="w-full border border-feisen-borde rounded-lg px-3 py-2.5 text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-feisen-azul-suave focus:border-feisen-azul"
      />
      {abierto && filtrados.length > 0 && (
        <div className="absolute z-50 w-full bg-white border border-feisen-borde rounded-lg shadow-lg mt-1 max-h-72 overflow-y-auto">
          {filtrados.slice(0, 200).map(i => (
            <button key={i.id} type="button" onMouseDown={() => elegir(i)}
              className="w-full text-left px-3 py-2.5 text-[13px] hover:bg-feisen-fondo border-b border-feisen-borde-suave last:border-0 text-feisen-texto">
              {i.nombre}
            </button>
          ))}
        </div>
      )}
      {abierto && busqueda.trim() && filtrados.length === 0 && (
        <div className="absolute z-50 w-full bg-white border border-feisen-borde rounded-lg mt-1 px-3 py-2.5 text-[13px] text-feisen-texto-2">
          Sin resultados. {ayuda}
        </div>
      )}
    </div>
  )
}

// ── Componente principal ──────────────────────────────────────────────────────
export default function GestionPaquetes() {
  // ADMIN arma paquetes de todas; los demás (ej. Almacén) solo los de sus bodegas.
  // La base de datos lo exige igual (RLS por bodega, ver 2026-11-03_paquetes_por_bodega.sql).
  const { bodegasOperacion, esAdmin } = useAuth()
  const bodegasVisibles = BODEGAS_PAQUETES.filter(b => !bodegasOperacion || bodegasOperacion.includes(b.id))
  // ?bodega=fundicion abre directo esa pestaña (enlace "BOM" del menú de Fundición)
  const [params] = useSearchParams()
  const pedida = bodegasVisibles.find(b => b.clave && b.clave === params.get('bodega'))
  const [bodegaId,     setBodegaId]     = useState(pedida?.id || bodegasVisibles[0]?.id || BODEGA_MECANIZADOS_ID)
  const bodegaCfg = BODEGAS_PAQUETES.find(b => b.id === bodegaId)
  const [paquetes,     setPaquetes]     = useState([])
  const [items,        setItems]        = useState([])  // catálogo de la bodega elegida
  const [selId,        setSelId]        = useState(null)  // paquete abierto en el detalle (en celular, null = la lista)
  const [stock,        setStock]        = useState({})    // item_id → existencia en esta bodega
  const [filtro,       setFiltro]       = useState('')
  const [cargando,     setCargando]     = useState(true)

  // Nuevo paquete
  const [nuevoNombre,  setNuevoNombre]  = useState('')
  const [agregandoPaq, setAgregandoPaq] = useState(false)

  // Nueva pieza por paquete: { paquete_id: { item: {id,nombre}, cantidad: '' } }
  const [nuevaPieza,   setNuevaPieza]   = useState({})

  // Confirmación de eliminación de paquete completo
  const [confirmElim,  setConfirmElim]  = useState(null) // paquete a eliminar

  const [error, setError] = useState('')

  useEffect(() => { cargar() }, [bodegaId])

  async function cargar() {
    setCargando(true)
    setSelId(null)
    setError('')
    const [{ data: paqs }, { data: its }, { data: sts }] = await Promise.all([
      supabase.from('paquetes')
        .select('id, nombre, descripcion, activo, paquete_items(id, item_id, cantidad, items(nombre, unidad_medida, precio_costo))')
        .eq('bodega_id', bodegaId)
        .order('nombre'),
      fetchAllPages((d, h) => {
        let q = supabase.from('items')
          .select('id, nombre, unidad_medida, precio_costo')
          .eq('bodega_id', bodegaId)
          .eq('activo', true)
        if (bodegaCfg.categoriaId) q = q.eq('categoria_id', bodegaCfg.categoriaId)
        return q.order('nombre').order('id').range(d, h)
      }),
      fetchAllPages((d, h) => supabase.from('stock').select('item_id, cantidad_actual').eq('bodega_id', bodegaId).order('item_id').range(d, h)),
    ])
    setStock(Object.fromEntries((sts || []).map(x => [x.item_id, Number(x.cantidad_actual) || 0])))
    setPaquetes((paqs || []).map(p => ({
      ...p,
      paquete_items: (p.paquete_items || []).slice().sort((a, b) =>
        (a.items?.nombre || '').localeCompare(b.items?.nombre || '', 'es')),
    })))
    setItems(its || [])
    setCargando(false)
  }

  // ── Paquetes ──────────────────────────────────────────────────────────────
  async function renombrar(paqId, nuevoNombre) {
    if (!nuevoNombre.trim()) return
    await supabase.from('paquetes').update({ nombre: nuevoNombre.trim() }).eq('id', paqId)
    setPaquetes(prev => prev.map(p => p.id === paqId ? { ...p, nombre: nuevoNombre.trim() } : p))
  }

  async function cambiarDescripcion(paqId, nuevaDesc) {
    await supabase.from('paquetes').update({ descripcion: nuevaDesc || null }).eq('id', paqId)
    setPaquetes(prev => prev.map(p => p.id === paqId ? { ...p, descripcion: nuevaDesc || null } : p))
  }

  async function toggleActivo(paqId, actual) {
    await supabase.from('paquetes').update({ activo: !actual }).eq('id', paqId)
    setPaquetes(prev => prev.map(p => p.id === paqId ? { ...p, activo: !actual } : p))
  }

  async function crearPaquete() {
    if (!nuevoNombre.trim()) return
    const { data, error: err } = await supabase.from('paquetes')
      .insert({ nombre: nuevoNombre.trim(), activo: true, bodega_id: bodegaId }).select().single()
    if (err) { setError('Error al crear paquete: ' + err.message); return }
    setPaquetes(prev => [...prev, { ...data, paquete_items: [] }].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
    setNuevoNombre('')
    setAgregandoPaq(false)
    setSelId(data.id)
  }

  async function eliminarPaquete(paq) {
    const { error: err } = await supabase.from('paquetes').delete().eq('id', paq.id)
    if (err) {
      // Las máquinas de Fundición quedan amarradas a las órdenes de moldeo que las usaron
      const usado = /foreign key|ordenes_moldeo/i.test(err.message)
      setError(usado ? `"${paq.nombre}" ya se usó en órdenes de moldeo y no se puede eliminar. Desactívalo para que no salga más.` : 'Error al eliminar: ' + err.message)
      setConfirmElim(null); return
    }
    setPaquetes(prev => prev.filter(p => p.id !== paq.id))
    setSelId(null)
    setConfirmElim(null)
  }

  // ── Piezas del paquete ────────────────────────────────────────────────────
  // Cambiar la cantidad de una pieza ya agregada (lo permitía el BOM de Fundición)
  const [editCant, setEditCant] = useState({}) // { fila_id: borrador }
  async function guardarCantidad(filaId, paqId) {
    const n = Number(String(editCant[filaId] ?? '').replace(',', '.'))
    if (!(n > 0)) { setError('La cantidad debe ser mayor que cero.'); return }
    const { error: err } = await supabase.from('paquete_items').update({ cantidad: n }).eq('id', filaId)
    if (err) { setError('Error al cambiar la cantidad: ' + err.message); return }
    setError('')
    setPaquetes(prev => prev.map(p => p.id === paqId
      ? { ...p, paquete_items: p.paquete_items.map(r => r.id === filaId ? { ...r, cantidad: n } : r) } : p))
    setEditCant(prev => { const c = { ...prev }; delete c[filaId]; return c })
  }

  async function eliminarFila(filaId, paqId) {
    await supabase.from('paquete_items').delete().eq('id', filaId)
    setPaquetes(prev => prev.map(p => p.id === paqId
      ? { ...p, paquete_items: p.paquete_items.filter(r => r.id !== filaId) }
      : p))
  }

  async function agregarPieza(paqId) {
    const np = nuevaPieza[paqId]
    if (!np?.item?.id || !np.cantidad || Number(np.cantidad) <= 0) {
      setError('Selecciona una pieza y una cantidad válida.'); return
    }
    setError('')
    const { data, error: err } = await supabase.from('paquete_items')
      .insert({ paquete_id: paqId, item_id: np.item.id, cantidad: Number(np.cantidad) })
      .select('id').single()
    if (err) { setError('Error: ' + err.message); return }
    setPaquetes(prev => prev.map(p => p.id === paqId
      ? {
          ...p,
          paquete_items: [...p.paquete_items, { id: data.id, item_id: np.item.id, cantidad: Number(np.cantidad), items: { nombre: np.item.nombre, unidad_medida: np.item.unidad_medida, precio_costo: np.item.precio_costo } }]
            .sort((a, b) => (a.items?.nombre || '').localeCompare(b.items?.nombre || '', 'es')),
        }
      : p))
    setNuevaPieza(prev => ({ ...prev, [paqId]: { item: null, cantidad: '' } }))
  }

  function setNP(paqId, campo, val) {
    setNuevaPieza(prev => ({ ...prev, [paqId]: { ...(prev[paqId] || {}), [campo]: val } }))
  }

  // Resumen de un paquete: costo, piezas sin precio y para cuántas máquinas alcanza lo que hay en la bodega
  const resumen = paq => {
    const filas = paq.paquete_items.filter(r => Number(r.cantidad) > 0)
    const costo = filas.reduce((t, r) => t + Number(r.cantidad) * (Number(r.items?.precio_costo) || 0), 0)
    const faltan = filas.filter(r => (stock[r.item_id] || 0) < Number(r.cantidad))
    const alcanza = filas.length ? Math.floor(Math.min(...filas.map(r => (stock[r.item_id] || 0) / Number(r.cantidad)))) : null
    return { costo, faltan, alcanza, sinPrecio: filas.filter(r => !Number(r.items?.precio_costo)).length }
  }
  const cop = n => `$ ${Math.round(n).toLocaleString('es-CO')}`
  const visibles = paquetes.filter(p => !filtro.trim() || coincideBusqueda(p.nombre, filtro))
  // En escritorio siempre hay uno abierto (el escogido o el primero); en celular, null muestra la lista
  const paq = paquetes.find(p => p.id === selId) || visibles[0] || null
  const enDetalle = !!paquetes.find(p => p.id === selId)
  const th = 'px-2 first:pl-5 sm:first:pl-6 last:pr-5 sm:last:pr-6 pt-3 pb-2 font-normal'
  const td = 'px-2 first:pl-5 sm:first:pl-6 last:pr-5 sm:last:pr-6 py-2.5'

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 pb-24 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Paquetes</h1>
          <p className="text-xs text-feisen-texto-2 mt-0.5">
            {bodegaCfg?.clave === 'fundicion'
              ? 'BOM de Fundición: cada paquete es una máquina con sus piezas. Moldeo › Nueva orden lo usa para calcular qué moldear.'
              : 'Kits de productos por máquina, para sacarlos completos en la salida.'}
          </p>
        </div>
        <button type="button" onClick={() => setAgregandoPaq(v => !v)}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-[13px] text-feisen-azul hover:underline underline-offset-4">
          <Plus size={15} /> Nuevo paquete
        </button>
      </div>

      {error && <p role="alert" className="text-[13px] text-feisen-rojo">{error}</p>}

      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        {/* Bodega dueña de los paquetes */}
        {bodegasVisibles.length > 1 && (
          <div role="group" aria-label="Bodega" className="px-4 sm:px-6 pt-3 sm:pt-4 flex gap-6 border-b border-feisen-borde-suave">
            {bodegasVisibles.map(b => (
              <button key={b.id} type="button" aria-pressed={bodegaId === b.id} onClick={() => setBodegaId(b.id)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${bodegaId === b.id ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {b.nombre}
              </button>
            ))}
          </div>
        )}

        {agregandoPaq && (
          <div className="px-4 sm:px-6 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center gap-3">
            <input value={nuevoNombre} onChange={e => setNuevoNombre(e.target.value)} autoFocus
              onKeyDown={e => { if (e.key === 'Enter') crearPaquete(); if (e.key === 'Escape') { setAgregandoPaq(false); setNuevoNombre('') } }}
              placeholder="Mezcladora 1 bulto - armador" aria-label="Nombre del paquete nuevo"
              className="flex-1 min-w-[200px] border border-feisen-borde rounded-lg px-3 py-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-feisen-azul-suave focus:border-feisen-azul" />
            <button type="button" onClick={crearPaquete} className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg bg-feisen-azul text-white text-[13px] hover:opacity-90">Crear</button>
            <button type="button" onClick={() => { setAgregandoPaq(false); setNuevoNombre('') }} className="min-h-[44px] sm:min-h-0 text-[13px] text-feisen-texto-2 hover:text-feisen-texto">Cancelar</button>
          </div>
        )}

        {cargando ? <p className="py-20 text-center text-[13px] text-feisen-texto-2">Cargando…</p>
          : paquetes.length === 0 ? <p className="py-14 text-center text-[13px] text-feisen-texto-2">No hay paquetes de {bodegaCfg.nombre} todavía. Crea el primero con «Nuevo paquete».</p>
          : (
          <div className="sm:grid sm:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
            {/* Lista */}
            <div className={`sm:border-r border-feisen-borde-suave ${enDetalle ? 'hidden sm:block' : ''}`}>
              <div className="px-4 sm:px-5 pt-3 pb-2 flex items-center gap-2 text-feisen-texto-2">
                <Search size={14} className="shrink-0" />
                <input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder={`Buscar en ${paquetes.length} paquetes`} aria-label="Buscar paquete"
                  className="flex-1 min-w-0 py-1.5 bg-transparent text-[13px] text-feisen-texto placeholder:text-feisen-texto-2 focus:outline-none" />
              </div>
              <ul className="sm:max-h-[70vh] sm:overflow-y-auto">
                {visibles.map(p => {
                  const r = resumen(p)
                  const activo = paq?.id === p.id
                  return (
                    <li key={p.id} className="border-t border-feisen-borde-suave">
                      <button type="button" onClick={() => setSelId(p.id)} aria-current={activo ? 'true' : undefined}
                        className={`w-full text-left px-4 sm:px-5 py-2.5 ${activo ? 'sm:bg-feisen-fondo' : 'hover:bg-feisen-fondo'} ${p.activo ? '' : 'opacity-60'}`}>
                        <span className={`block text-[13px] truncate ${activo ? 'sm:text-feisen-azul' : 'text-feisen-texto'}`}>{p.nombre}</span>
                        <span className="block text-xs text-feisen-texto-2">
                          {p.paquete_items.length} pieza{p.paquete_items.length !== 1 ? 's' : ''}
                          {!p.activo ? ' · inactivo' : r.alcanza === 0 ? <span className="text-feisen-rojo"> · falta en bodega</span> : r.alcanza != null ? ` · alcanza para ${r.alcanza}` : ''}
                        </span>
                      </button>
                    </li>
                  )
                })}
                {visibles.length === 0 && <li className="px-5 py-6 text-[13px] text-feisen-texto-2 border-t border-feisen-borde-suave">Ningún paquete se llama así.</li>}
              </ul>
            </div>

            {/* Detalle */}
            {paq && (() => {
              const r = resumen(paq)
              const filas = paq.paquete_items
              const np = nuevaPieza[paq.id] || {}
              return (
                <div className={`min-w-0 ${enDetalle ? '' : 'hidden sm:block'}`}>
                  <button type="button" onClick={() => setSelId(null)}
                    className="sm:hidden inline-flex items-center gap-1 min-h-[44px] px-4 text-[13px] text-feisen-azul">
                    <ChevronLeft size={15} /> Paquetes
                  </button>
                  <div className="px-5 sm:px-6 pt-1 sm:pt-5 pb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <div className="min-w-0 flex-1">
                      <InlineEdit key={paq.id + 'n'} valor={paq.nombre} onGuardar={v => renombrar(paq.id, v)} className="text-lg tracking-tight text-feisen-texto" />
                      <InlineEdit key={paq.id + 'd'} valor={paq.descripcion} placeholder="Agregar descripción" onGuardar={v => cambiarDescripcion(paq.id, v)} className="text-[13px] text-feisen-texto-2 mt-0.5" />
                      <p className="text-xs text-feisen-texto-2 mt-1.5">
                        {filas.length} pieza{filas.length !== 1 ? 's' : ''}
                        {r.alcanza > 0 && ` · alcanza para ${r.alcanza} ${r.alcanza === 1 ? 'máquina' : 'máquinas'}`}
                        {r.alcanza === 0 && <span className="text-feisen-rojo"> · {r.faltan.length === 1 ? 'una pieza no alcanza' : `${r.faltan.length} piezas no alcanzan`} en bodega</span>}
                        {esAdmin && r.sinPrecio > 0 && ` · ${r.sinPrecio} sin precio`}
                        {!paq.activo && ' · inactivo'}
                      </p>
                    </div>
                    {esAdmin && filas.length > 0 && (
                      <div className="text-right">
                        <p className="text-2xl font-normal tracking-tight tabular-nums text-feisen-texto">{cop(r.costo)}</p>
                        <p className="text-xs text-feisen-texto-2">costo del paquete</p>
                      </div>
                    )}
                  </div>

                  {filas.length === 0
                    ? <p className="px-5 sm:px-6 py-6 border-t border-feisen-borde-suave text-[13px] text-feisen-texto-2">Sin piezas todavía. Agrega la primera abajo.</p>
                    : (
                    <table className="w-full text-[13px] text-feisen-texto tabular-nums">
                      <thead className="text-[11px] text-feisen-texto-2 text-right"><tr className="border-t border-feisen-borde-suave">
                        <th className={`${th} text-left`}>Pieza</th><th className={th}>Cantidad</th>
                        {esAdmin && <th className={`${th} hidden md:table-cell`}>Costo</th>}
                        <th className={`${th} hidden sm:table-cell`}>En bodega</th><th className={`${th} w-8`}><span className="sr-only">Quitar</span></th>
                      </tr></thead>
                      <tbody className="text-right">
                        {filas.map(row => {
                          const hay = stock[row.item_id] || 0, falta = hay < Number(row.cantidad)
                          const precio = Number(row.items?.precio_costo) || 0
                          return (
                            <tr key={row.id} className="border-t border-feisen-borde-suave group hover:bg-feisen-fondo">
                              <td className={`${td} text-left`}>
                                {row.items?.nombre || '(pieza eliminada)'}
                                <span className={`sm:hidden block text-xs ${falta ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta ? `en bodega ${hay.toLocaleString('es-CO')}` : `${hay.toLocaleString('es-CO')} en bodega`}</span>
                              </td>
                              <td className={`${td} whitespace-nowrap`}>
                                {editCant[row.id] != null ? (
                                  <span className="inline-flex items-center gap-1">
                                    <input type="number" min="0.001" step="0.001" autoFocus onFocus={e => e.target.select()} value={editCant[row.id]}
                                      aria-label={`Cantidad de ${row.items?.nombre || 'la pieza'}`}
                                      onChange={e => setEditCant(prev => ({ ...prev, [row.id]: e.target.value }))}
                                      onKeyDown={e => { if (e.key === 'Enter') guardarCantidad(row.id, paq.id); if (e.key === 'Escape') setEditCant(prev => { const c = { ...prev }; delete c[row.id]; return c }) }}
                                      className="w-16 border border-feisen-azul rounded px-1.5 py-1 text-right focus:outline-none" />
                                    <button type="button" onClick={() => guardarCantidad(row.id, paq.id)} aria-label="Guardar cantidad" className="p-1 text-feisen-azul"><Check size={15} /></button>
                                  </span>
                                ) : (
                                  <button type="button" title="Cambiar cantidad" onClick={() => setEditCant(prev => ({ ...prev, [row.id]: String(row.cantidad) }))}
                                    className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 hover:text-feisen-azul">
                                    {Number(row.cantidad).toLocaleString('es-CO')} <span className="text-feisen-texto-2">{row.items?.unidad_medida?.toLowerCase() || ''}</span>
                                  </button>
                                )}
                              </td>
                              {esAdmin && <td className={`${td} hidden md:table-cell whitespace-nowrap ${precio ? '' : 'text-feisen-rojo'}`}>{precio ? cop(precio * Number(row.cantidad)) : 'sin precio'}</td>}
                              <td className={`${td} hidden sm:table-cell ${falta ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{hay.toLocaleString('es-CO')}</td>
                              <td className={`${td} w-8`}>
                                <button type="button" onClick={() => eliminarFila(row.id, paq.id)} aria-label={`Quitar ${row.items?.nombre || 'la pieza'}`}
                                  className="p-1 text-feisen-texto-2 hover:text-feisen-rojo sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}

                  {/* Agregar pieza */}
                  <div className="px-5 sm:px-6 py-4 border-t border-feisen-borde-suave space-y-2">
                    <p className="text-xs text-feisen-texto-2">Agregar pieza · {bodegaCfg.ayuda}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[220px]">
                        {np.item
                          ? <p className="flex items-center gap-2 text-[13px] py-2.5"><span className="truncate">{np.item.nombre}</span>
                              <button type="button" onClick={() => setNP(paq.id, 'item', null)} aria-label="Cambiar pieza" className="p-1 text-feisen-texto-2 hover:text-feisen-texto"><X size={14} /></button></p>
                          : <SelectorItem key={paq.id} items={items} excluir={filas.map(x => x.item_id)} ayuda={bodegaCfg.ayuda} onSeleccionar={item => setNP(paq.id, 'item', item)} />}
                      </div>
                      <input type="number" min="0.001" step="0.001" value={np.cantidad || ''} aria-label="Cantidad de la pieza nueva"
                        onChange={e => setNP(paq.id, 'cantidad', e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && agregarPieza(paq.id)}
                        placeholder="Cantidad"
                        className="w-28 border border-feisen-borde rounded-lg px-3 py-2.5 text-[13px] text-right focus:outline-none focus:ring-2 focus:ring-feisen-azul-suave focus:border-feisen-azul" />
                      <button type="button" onClick={() => agregarPieza(paq.id)}
                        className="min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-lg border border-feisen-borde text-[13px] text-feisen-azul hover:bg-feisen-fondo">
                        Agregar
                      </button>
                    </div>
                  </div>

                  <div className="px-5 sm:px-6 py-3 border-t border-feisen-borde-suave flex gap-6 text-[13px]">
                    <button type="button" onClick={() => toggleActivo(paq.id, paq.activo)} className="min-h-[44px] sm:min-h-0 text-feisen-texto-2 hover:text-feisen-texto">
                      {paq.activo ? 'Desactivar' : 'Activar'}
                    </button>
                    <button type="button" onClick={() => setConfirmElim(paq)} className="min-h-[44px] sm:min-h-0 text-feisen-texto-2 hover:text-feisen-rojo">Eliminar paquete</button>
                  </div>
                </div>
              )
            })()}
          </div>
        )}
      </div>

      {/* Confirmar eliminación de paquete */}
      {confirmElim && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 px-0 sm:px-4">
          <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-xl p-6 space-y-4">
            <p className="text-feisen-texto">¿Eliminar el paquete "{confirmElim.nombre}"?</p>
            <p className="text-sm text-gray-500">Se eliminarán también sus {confirmElim.paquete_items.length} pieza(s). Esta acción no se puede deshacer.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmElim(null)}
                className="flex-1 border border-feisen-borde rounded-xl py-2.5 text-sm font-medium text-gray-600">Cancelar</button>
              <button onClick={() => eliminarPaquete(confirmElim)}
                className="flex-1 bg-feisen-rojo text-white rounded-xl py-2.5 text-sm font-semibold">Sí, eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

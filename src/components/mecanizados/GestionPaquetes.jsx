import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { ChevronDown, ChevronUp, Plus, Trash2, Pencil, Check, X, Boxes } from '../shared/iconos'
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
      <span className={!valor ? 'text-gray-300 italic' : ''}>{valor || placeholder}</span>
      <Pencil size={13} className="text-gray-300 group-hover:text-feisen-azul transition-colors shrink-0" />
    </button>
  )

  return (
    <div className="flex items-center gap-2">
      <input ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') cancelar() }}
        placeholder={placeholder}
        className="border-b-2 border-feisen-azul bg-transparent text-sm font-semibold text-gray-800 focus:outline-none px-1 py-0.5 min-w-0 w-52"
      />
      <button onClick={guardar}  className="text-green-500 hover:text-green-600"><Check size={15} /></button>
      <button onClick={cancelar} className="text-gray-400 hover:text-gray-600"><X size={15} /></button>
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
        className="w-full border-2 border-feisen-borde rounded-xl px-5 py-4 text-lg focus:outline-none focus:ring-2 focus:ring-feisen-azul focus:border-feisen-azul"
      />
      {abierto && filtrados.length > 0 && (
        <div className="absolute z-50 w-full bg-white border border-gray-200 rounded-xl shadow-lg mt-1.5 max-h-80 overflow-y-auto">
          {filtrados.slice(0, 200).map(i => (
            <button key={i.id} type="button" onMouseDown={() => elegir(i)}
              className="w-full text-left px-5 py-4 text-base hover:bg-blue-50 border-b border-gray-50 last:border-0 font-medium text-gray-800">
              {i.nombre}
            </button>
          ))}
        </div>
      )}
      {abierto && busqueda.trim() && filtrados.length === 0 && (
        <div className="absolute z-50 w-full bg-white border border-feisen-borde rounded-xl mt-1 px-4 py-3 text-sm text-gray-400">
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
  const { bodegasOperacion } = useAuth()
  const bodegasVisibles = BODEGAS_PAQUETES.filter(b => !bodegasOperacion || bodegasOperacion.includes(b.id))
  // ?bodega=fundicion abre directo esa pestaña (enlace "BOM" del menú de Fundición)
  const [params] = useSearchParams()
  const pedida = bodegasVisibles.find(b => b.clave && b.clave === params.get('bodega'))
  const [bodegaId,     setBodegaId]     = useState(pedida?.id || bodegasVisibles[0]?.id || BODEGA_MECANIZADOS_ID)
  const bodegaCfg = BODEGAS_PAQUETES.find(b => b.id === bodegaId)
  const [paquetes,     setPaquetes]     = useState([])
  const [items,        setItems]        = useState([])  // catálogo de la bodega elegida
  const [expandido,    setExpandido]    = useState(null)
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
    setExpandido(null)
    setError('')
    const [{ data: paqs }, { data: its }] = await Promise.all([
      supabase.from('paquetes')
        .select('id, nombre, descripcion, activo, paquete_items(id, item_id, cantidad, items(nombre, unidad_medida))')
        .eq('bodega_id', bodegaId)
        .order('nombre'),
      fetchAllPages((d, h) => {
        let q = supabase.from('items')
          .select('id, nombre, unidad_medida')
          .eq('bodega_id', bodegaId)
          .eq('activo', true)
        if (bodegaCfg.categoriaId) q = q.eq('categoria_id', bodegaCfg.categoriaId)
        return q.order('nombre').order('id').range(d, h)
      }),
    ])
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
    setExpandido(data.id)
  }

  async function eliminarPaquete(paq) {
    const { error: err } = await supabase.from('paquetes').delete().eq('id', paq.id)
    if (err) {
      // Las máquinas de Fundición quedan amarradas a las órdenes de moldeo que las usaron
      const usado = /foreign key|ordenes_moldeo/i.test(err.message)
      setError(usado ? `"${paq.nombre}" ya se usó en órdenes de moldeo y no se puede eliminar. Desactívalo con el punto verde para que no salga más.` : 'Error al eliminar: ' + err.message)
      setConfirmElim(null); return
    }
    setPaquetes(prev => prev.filter(p => p.id !== paq.id))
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
          paquete_items: [...p.paquete_items, { id: data.id, item_id: np.item.id, cantidad: Number(np.cantidad), items: { nombre: np.item.nombre, unidad_medida: np.item.unidad_medida } }]
            .sort((a, b) => (a.items?.nombre || '').localeCompare(b.items?.nombre || '', 'es')),
        }
      : p))
    setNuevaPieza(prev => ({ ...prev, [paqId]: { item: null, cantidad: '' } }))
  }

  function setNP(paqId, campo, val) {
    setNuevaPieza(prev => ({ ...prev, [paqId]: { ...(prev[paqId] || {}), [campo]: val } }))
  }

  return (
    <div className="max-w-5xl mx-auto p-5 md:p-8 pb-24">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4">
          <div className="bg-blue-100 p-3.5 rounded-xl">
            <Boxes size={28} className="text-feisen-azul" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Paquetes</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {bodegaCfg?.clave === 'fundicion'
                ? 'BOM de Fundición: cada paquete es una máquina con sus piezas. Moldeo › Nueva orden lo usa para calcular qué moldear.'
                : 'Kits de productos por máquina, para sacarlos completos en la salida'}
            </p>
          </div>
        </div>
        <button onClick={() => setAgregandoPaq(v => !v)}
          className="flex items-center gap-2 bg-feisen-rojo text-white rounded-xl px-5 py-3 text-base font-semibold hover:opacity-90 transition-opacity">
          <Plus size={18} /> Nuevo paquete
        </button>
      </div>

      {/* Bodega dueña de los paquetes */}
      {bodegasVisibles.length > 1 && <div className="flex gap-2 bg-gray-100 p-1 rounded-xl mb-6 max-w-md">
        {bodegasVisibles.map(b => (
          <button key={b.id} type="button" onClick={() => setBodegaId(b.id)}
            className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors
              ${bodegaId === b.id ? 'bg-white shadow text-feisen-azul' : 'text-gray-500 hover:text-gray-700'}`}>
            {b.nombre}
          </button>
        ))}
      </div>}

      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Formulario nuevo paquete */}
      {agregandoPaq && (
        <div className="mb-5 bg-white border border-feisen-azul/30 rounded-xl p-5 flex flex-col sm:flex-row gap-3 sm:items-center">
          <input value={nuevoNombre} onChange={e => setNuevoNombre(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && crearPaquete()}
            placeholder="Nombre del paquete (ej: Mezcladora 1 Bulto)"
            className="flex-1 border-2 border-feisen-borde rounded-xl px-4 py-3.5 text-base focus:outline-none focus:ring-2 focus:ring-feisen-azul"
            autoFocus
          />
          <div className="flex gap-2 shrink-0">
            <button onClick={crearPaquete}
              className="flex-1 sm:flex-none bg-feisen-azul text-white rounded-xl px-5 py-3.5 text-base font-semibold hover:opacity-90 transition-opacity">
              Crear
            </button>
            <button onClick={() => { setAgregandoPaq(false); setNuevoNombre('') }}
              className="text-gray-400 hover:text-gray-600 p-3">
              <X size={20} />
            </button>
          </div>
        </div>
      )}

      {cargando && <p className="text-center text-gray-400 py-20">Cargando…</p>}

      {!cargando && paquetes.length === 0 && !agregandoPaq && (
        <p className="text-center text-gray-400 py-10 text-sm">No hay paquetes de {bodegaCfg.nombre} creados aún.</p>
      )}

      {/* Lista de paquetes */}
      <div className="space-y-4">
        {!cargando && paquetes.map(paq => {
          const filas      = paq.paquete_items
          const abierto    = expandido === paq.id
          const idsUsados  = filas.map(r => r.item_id)
          const np         = nuevaPieza[paq.id] || {}

          return (
            <div key={paq.id} className={`bg-white rounded-2xl border transition-all
              ${abierto ? 'border-feisen-azul/40 shadow-md' : 'border-gray-200'} ${!paq.activo ? 'opacity-60' : ''}`}>

              {/* Cabecera de paquete */}
              <div className="flex items-center gap-4 px-6 py-5 rounded-t-2xl">
                <button onClick={() => toggleActivo(paq.id, paq.activo)}
                  title={paq.activo ? 'Activo — clic para desactivar' : 'Inactivo — clic para activar'}
                  className={`w-3.5 h-3.5 rounded-full shrink-0 transition-colors ${paq.activo ? 'bg-green-400' : 'bg-gray-300'}`}
                />

                <div className="flex-1 min-w-0">
                  <InlineEdit valor={paq.nombre}
                    onGuardar={nuevoNombre => renombrar(paq.id, nuevoNombre)}
                    className="text-base font-bold text-gray-800"
                  />
                  <InlineEdit valor={paq.descripcion} placeholder="Agregar descripción…"
                    onGuardar={desc => cambiarDescripcion(paq.id, desc)}
                    className="text-sm text-gray-400 mt-1"
                  />
                  <p className="text-sm text-gray-400 mt-1">{filas.length} pieza{filas.length !== 1 ? 's' : ''}</p>
                </div>

                <button onClick={() => setConfirmElim(paq)}
                  className="p-2.5 text-gray-300 hover:text-feisen-rojo hover:bg-red-50 rounded-lg transition-colors">
                  <Trash2 size={18} />
                </button>

                <button onClick={() => setExpandido(abierto ? null : paq.id)}
                  className="p-2.5 text-gray-400 hover:text-feisen-azul transition-colors rounded-lg hover:bg-blue-50">
                  {abierto ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </button>
              </div>

              {abierto && (
                <div className="border-t border-gray-100">
                  {filas.length > 0 && (
                    <table className="w-full text-base">
                      <thead>
                        <tr className="bg-gray-50 text-xs text-gray-500 font-bold uppercase border-b border-gray-100">
                          <th className="text-left px-6 py-4">Pieza</th>
                          <th className="text-center px-4 py-4 w-40">Cantidad</th>
                          <th className="w-12 px-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filas.map(row => (
                          <tr key={row.id} className="hover:bg-gray-50/50 transition-colors group">
                            <td className="px-6 py-4 font-medium text-gray-800">{row.items?.nombre || '(pieza eliminada)'}</td>
                            <td className="px-4 py-4 text-center font-bold text-feisen-azul">
                              {editCant[row.id] != null ? (
                                <span className="inline-flex items-center gap-1">
                                  <input type="number" min="0.001" step="0.001" autoFocus onFocus={e => e.target.select()} value={editCant[row.id]}
                                    aria-label={`Cantidad de ${row.items?.nombre || 'la pieza'}`}
                                    onChange={e => setEditCant(prev => ({ ...prev, [row.id]: e.target.value }))}
                                    onKeyDown={e => { if (e.key === 'Enter') guardarCantidad(row.id, paq.id); if (e.key === 'Escape') setEditCant(prev => { const c = { ...prev }; delete c[row.id]; return c }) }}
                                    className="w-20 border-2 border-feisen-azul rounded-lg px-2 py-1.5 text-center focus:outline-none" />
                                  <button type="button" onClick={() => guardarCantidad(row.id, paq.id)} aria-label="Guardar cantidad"
                                    className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Check size={18} /></button>
                                </span>
                              ) : (
                                <button type="button" title="Cambiar cantidad" onClick={() => setEditCant(prev => ({ ...prev, [row.id]: String(row.cantidad) }))}
                                  className="inline-flex items-center gap-1.5 group/cant min-h-[40px] px-2 rounded-lg hover:bg-blue-50">
                                  {row.cantidad} <span className="font-normal text-gray-400">{row.items?.unidad_medida || ''}</span>
                                  <Pencil size={13} className="text-gray-300 group-hover/cant:text-feisen-azul" />
                                </button>
                              )}
                            </td>
                            <td className="px-3 py-4">
                              <button onClick={() => eliminarFila(row.id, paq.id)}
                                className="text-gray-200 hover:text-red-400 transition-colors p-1.5 opacity-0 group-hover:opacity-100">
                                <Trash2 size={17} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {filas.length === 0 && (
                    <p className="text-center text-gray-400 py-6 text-sm">Sin piezas aún. Agrega la primera abajo.</p>
                  )}

                  <div className="px-6 py-6 bg-gray-50 border-t border-gray-100 rounded-b-2xl">
                    <p className="text-sm font-bold text-gray-400 uppercase mb-1">Agregar pieza</p>
                    <p className="text-sm text-gray-400 mb-4">{bodegaCfg.ayuda}</p>
                    <div className="space-y-4">
                      <SelectorItem
                        items={items}
                        excluir={idsUsados}
                        ayuda={bodegaCfg.ayuda}
                        onSeleccionar={item => setNP(paq.id, 'item', item)}
                      />
                      {np.item && (
                        <span className="text-sm bg-blue-100 text-feisen-azul font-semibold px-3 py-2 rounded-lg inline-block max-w-full truncate">
                          Seleccionada: {np.item.nombre}
                        </span>
                      )}
                      <div className="flex items-center gap-3">
                        <input type="number" min="0.001" step="0.001"
                          value={np.cantidad || ''}
                          onChange={e => setNP(paq.id, 'cantidad', e.target.value)}
                          placeholder="Cantidad"
                          className="flex-1 sm:flex-none sm:w-40 border-2 border-feisen-borde rounded-xl px-4 py-4 text-lg text-center focus:outline-none focus:ring-2 focus:ring-feisen-azul"
                        />
                        <button onClick={() => agregarPieza(paq.id)}
                          disabled={!np.item || !np.cantidad}
                          className="bg-feisen-azul text-white rounded-xl px-6 py-4 hover:opacity-80 disabled:opacity-40 transition-opacity flex items-center gap-2 font-semibold text-base shrink-0">
                          <Plus size={20} /> Agregar
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Confirmar eliminación de paquete */}
      {confirmElim && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 px-0 sm:px-4">
          <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-xl p-6 space-y-4">
            <p className="font-semibold text-gray-800">¿Eliminar el paquete "{confirmElim.nombre}"?</p>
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

// Editar una transferencia Fundición → Mecanizados mientras siga PENDIENTE (pedido de Angie,
// 04/12/2026). Fundición (y ADMIN) puede cambiar cantidades, quitar o agregar productos, la fecha
// y las notas. No mueve stock: el stock se mueve solo cuando Mecanizados la aprueba.
// Si Mecanizados la aprueba o rechaza mientras se edita, el guardado no hace nada y lo avisa
// (el update filtra por estado = 'pendiente').
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { CAT_MATERIA_PRIMA_FUNDICION_ID } from '../../utils/bodegasCatalogo'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { coincideBusqueda } from '../../utils/busqueda'
import { useBorradorForm } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { Contador } from '../shared/ui'
import Modal from '../shared/Modal'
import { Plus, Search, X } from '../shared/iconos'

const cant = n => Number(n ?? 0).toLocaleString('es-CO', { maximumFractionDigits: 3 })
const claseInput = 'w-full border border-feisen-borde rounded-lg px-3 py-2.5 bg-white text-feisen-texto focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave'

export default function EditarTransferencia({ trf, onCerrar, onGuardada }) {
  const [lineas, setLineas] = useState(() => (trf.items || []).map(i => ({ ...i, cantidad: String(i.cantidad ?? '') })))
  const [fecha, setFecha] = useState(trf.fecha_movimiento || '')
  const [notas, setNotas] = useState(trf.notas || '')
  const [catalogo, setCatalogo] = useState([])
  const [stock, setStock] = useState({})
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const buscarRef = useRef(null)
  const borrador = useBorradorForm({
    clave: `transferencia-editar:${trf.id}`, editando: true, form: { lineas, fecha, notas },
    setForm: d => { setLineas(d.lineas); setFecha(d.fecha); setNotas(d.notas) },
  })

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [{ data: its }, { data: st }] = await Promise.all([
        fetchAllPages((d, h) => supabase.from('items')
          .select('id, nombre, unidad_medida, precio_costo, categoria_id')
          .eq('bodega_id', trf.origen_bodega_id).eq('activo', true).order('nombre').order('id').range(d, h)),
        fetchAllPages((d, h) => supabase.from('stock')
          .select('item_id, cantidad_actual').eq('bodega_id', trf.origen_bodega_id).range(d, h)),
      ])
      if (!vivo) return
      // La materia prima no se transfiere (se descuenta sola en la fundida)
      setCatalogo((its || []).filter(i => i.categoria_id !== CAT_MATERIA_PRIMA_FUNDICION_ID))
      const s = {}
      ;(st || []).forEach(r => { s[r.item_id] = Number(r.cantidad_actual) || 0 })
      setStock(s)
    })()
    return () => { vivo = false }
  }, [trf.origen_bodega_id])

  const resultados = texto.trim() ? catalogo.filter(i => coincideBusqueda(i.nombre, texto)).slice(0, 100) : []

  function agregar(item) {
    setLineas(prev => {
      const previa = prev.find(l => l.item_id === item.id)
      const linea = previa
        ? { ...previa, cantidad: String((parseFloat(previa.cantidad) || 0) + 1) }
        : { item_id: item.id, item_nombre: item.nombre, unidad: item.unidad_medida, cantidad: '1', precio_costo: item.precio_costo || 0 }
      return [linea, ...prev.filter(l => l.item_id !== item.id)]
    })
    setTexto('')
    buscarRef.current?.focus()
  }
  const cambiar = (id, v) => setLineas(prev => prev.map(l => l.item_id === id ? { ...l, cantidad: v.replace(',', '.') } : l))
  const quitar = id => setLineas(prev => prev.filter(l => l.item_id !== id))

  async function guardar() {
    setError('')
    if (lineas.length === 0) { setError('Deja al menos un producto. Si ya no se va a enviar nada, pide a Mecanizados que la rechace.'); return }
    const malas = lineas.filter(l => !(parseFloat(l.cantidad) > 0))
    if (malas.length) { setError(`Pon una cantidad mayor que cero en: ${malas.map(l => l.item_nombre).join(', ')}.`); return }
    if (!fecha) { setError('Pon la fecha de la transferencia.'); return }

    setGuardando(true)
    try {
      const items = lineas.map(l => ({
        item_id: l.item_id, item_nombre: l.item_nombre, cantidad: parseFloat(l.cantidad),
        unidad: l.unidad, precio_costo: l.precio_costo || 0,
      }))
      const { data, error: err } = await supabase.from('transferencias_pendientes')
        .update({ items, fecha_movimiento: fecha, notas: notas.trim() || null, updated_at: new Date().toISOString() })
        .eq('id', trf.id).eq('estado', 'pendiente')
        .select('id')
      if (err) { setError('No se pudo guardar: ' + err.message); return }
      if (!data?.length) { setError('Mecanizados ya la aprobó o la rechazó, así que no se puede cambiar. Cierra y revisa su estado.'); return }
      borrador.borrar()
      onGuardada()
    } catch (e) {
      setError('Error inesperado: ' + e.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Editar ${trf.numero}`} onCerrar={onCerrar}>
      <div className="space-y-4">
        <AvisoBorrador borrador={borrador} />
        <p className="text-sm text-feisen-texto-2">
          Se puede cambiar mientras Mecanizados no la haya aprobado. El stock no se mueve hasta que la aprueben.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="block text-xs font-semibold text-feisen-texto-2 mb-1">Fecha</span>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={claseInput} />
          </label>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-feisen-texto-2">Productos</span>
          <div className="relative">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input ref={buscarRef} type="search" value={texto} autoComplete="off"
              onChange={e => setTexto(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); if (resultados[0]) agregar(resultados[0]) }
                if (e.key === 'Escape') setTexto('')
              }}
              placeholder="Agregar otro producto de Fundición…" aria-label="Buscar producto para agregar"
              className={`${claseInput} pl-10`} />
          </div>
          {texto.trim() && (
            <div className="border border-feisen-borde rounded-lg overflow-y-auto overscroll-contain max-h-[min(22rem,45vh)] divide-y divide-feisen-borde-suave shadow-lg">
              {resultados.length === 0 && (
                <p className="px-3 py-3 text-sm text-feisen-texto-2">Ningún producto de Fundición tiene “{texto.trim()}” en el nombre.</p>
              )}
              {resultados.map(i => {
                const ya = lineas.some(l => l.item_id === i.id)
                const hay = stock[i.id] ?? 0
                return (
                  <button key={i.id} type="button" onClick={() => agregar(i)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[52px] text-left bg-white hover:bg-feisen-fondo">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-feisen-texto break-words">{i.nombre}</span>
                      <span className={`block text-xs tabular-nums ${hay <= 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>
                        {hay > 0 ? `Disponible ${cant(hay)} ${i.unidad_medida}` : 'Sin stock'}
                      </span>
                    </span>
                    <span className={`w-8 h-8 rounded-lg grid place-items-center shrink-0 text-sm font-semibold ${ya ? 'bg-feisen-fondo text-feisen-texto-2' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
                      {ya ? '+1' : <Plus size={16} />}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {lineas.length === 0 ? (
            <p className="border border-dashed border-feisen-borde rounded-lg px-4 py-5 text-center text-sm text-feisen-texto-2">
              No quedan productos. Agrega uno arriba.
            </p>
          ) : (
            <ul className="border border-feisen-borde rounded-lg overflow-hidden divide-y divide-feisen-borde-suave">
              {lineas.map(l => {
                const hay = stock[l.item_id]
                const n = parseFloat(l.cantidad) || 0
                const falta = hay != null && n > hay
                return (
                  <li key={l.item_id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 pl-3 pr-1.5 py-2.5 ${falta ? 'bg-feisen-rojo-suave' : 'bg-white'}`}>
                    <div className="flex-1 min-w-[10rem]">
                      <p className="text-sm font-medium text-feisen-texto break-words">{l.item_nombre}</p>
                      {hay != null && (
                        <p className={`text-xs tabular-nums ${falta ? 'text-feisen-rojo font-medium' : 'text-feisen-texto-2'}`}>
                          {falta ? `Hoy solo hay ${cant(hay)} ${l.unidad} en Fundición: no la podrán aprobar así` : `Hay ${cant(hay)} ${l.unidad} en Fundición`}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Contador valor={l.cantidad} onCambiar={v => cambiar(l.item_id, v)} etiqueta={`Cantidad de ${l.item_nombre}`} />
                      <span className="text-xs text-feisen-texto-2 w-9">{l.unidad}</span>
                      <button type="button" onClick={() => quitar(l.item_id)} aria-label={`Quitar ${l.item_nombre}`}
                        className="p-2.5 rounded-lg text-gray-400 hover:text-feisen-rojo hover:bg-white">
                        <X size={17} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <label className="block text-sm">
          <span className="block text-xs font-semibold text-feisen-texto-2 mb-1">Notas (opcional)</span>
          <textarea rows={2} value={notas} onChange={e => setNotas(e.target.value)} className={claseInput} />
        </label>

        {error && <p className="text-sm text-feisen-rojo bg-feisen-rojo-suave rounded-lg px-3 py-2">{error}</p>}

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onCerrar}
            className="flex-1 py-2.5 border border-feisen-borde rounded-xl text-sm font-semibold text-feisen-texto-2 hover:bg-feisen-fondo">
            Cancelar
          </button>
          <button type="button" disabled={guardando} onClick={guardar}
            className="flex-1 py-2.5 bg-feisen-azul text-white rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50">
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

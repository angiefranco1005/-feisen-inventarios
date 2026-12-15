import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../shared/Modal'
import Alerta from '../shared/Alerta'
import { exportarOrdenCompraPDF, calcularTotalesOC, IVA_TARIFA } from '../../utils/exportOrdenCompraPDF'
import { FileDown, Loader2 } from '../shared/iconos'
import { siguienteNumero } from '../../utils/siguienteNumero'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import FechaLlegada from './FechaLlegada'
import SelectorProveedorOC, { useProveedorOC, faltaProveedor, resolverProveedor } from './SelectorProveedorOC'

const fmtCOP = n => '$' + Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function ModalGenerarOC({ pedido, coberturaPorItem, onCerrar, onGuardado }) {
  const { perfil } = useAuth()

  const [proveedores,   setProveedores]   = useState([])
  const prov = useProveedorOC()

  const [observaciones, setObservaciones] = useState('')
  // Al generar la OC el pedido pasa solo a "En camino" con esta fecha estimada de llegada
  const [fechaLlegada,  setFechaLlegada]  = useState(pedido.fecha_estimada_llegada || '')

  const [precios,     setPrecios]     = useState({})   // item_id -> precio_costo
  const [seleccion,   setSeleccion]   = useState({})   // pedido_item_id -> { incluir, cantidad, precio }
  const [pedidoItems, setPedidoItems] = useState([])   // pedido_items frescos (ver nota abajo)
  const [cargando,    setCargando]    = useState(true)
  const [selIni, setSelIni] = useState(null) // como venía al abrir
  const [guardando,   setGuardando]   = useState(false)
  const [msg,         setMsg]         = useState(null)

  useEffect(() => {
    async function cargar() {
      // Se recarga pedido_items directo de la base en vez de confiar en
      // `pedido.pedido_items` (el prop que llega de la lista en memoria): si el
      // pedido se editó (lo que borra y re-crea sus pedido_items con ids
      // nuevos) mientras la lista no se había refrescado, el prop trae ids
      // viejos que ya no existen — y el INSERT de orden_compra_items truena
      // con "violates foreign key constraint ...pedido_item_id_fkey".
      const { data: itemsFrescos } = await supabase
        .from('pedido_items').select('*').eq('pedido_id', pedido.id)
      const itemsPedido = itemsFrescos || []
      setPedidoItems(itemsPedido)

      const itemIds = itemsPedido.map(it => it.item_id).filter(Boolean)
      const [{ data: provs }, { data: itemsData }] = await Promise.all([
        supabase.from('proveedores').select('id, nombre, nit, contacto, telefono, direccion').eq('activo', true).order('nombre'),
        itemIds.length
          ? supabase.from('items').select('id, precio_costo').in('id', itemIds)
          : Promise.resolve({ data: [] }),
      ])
      setProveedores(provs || [])
      const pMap = {}
      ;(itemsData || []).forEach(i => { pMap[i.id] = i.precio_costo || 0 })
      setPrecios(pMap)

      const sel = {}
      itemsPedido.forEach(it => {
        // Lo cubierto por otras OC o por compra directa ya no se vuelve a pedir
        const cubierto  = (coberturaPorItem[it.id] || 0) + (it.cantidad_compra_directa || 0)
        const pendiente = Math.max(0, it.cantidad - cubierto)
        sel[it.id] = {
          incluir:  cubierto > 0 && pendiente > 0, // "otra OC": ya vienen marcadas las líneas que faltan
          cantidad: pendiente > 0 ? pendiente : it.cantidad,
          precio:   pMap[it.item_id] || 0,
        }
      })
      setSeleccion(sel); setSelIni(sel)
      setCargando(false)
    }
    cargar()
  }, [pedido])

  function actualizarLinea(itemId, campo, valor) {
    setSeleccion(prev => ({ ...prev, [itemId]: { ...prev[itemId], [campo]: valor } }))
  }

  // «Seleccionar todo»: marca las líneas que aún tienen algo por comprar (si ninguna tiene, todas)
  const marcables = useMemo(() => {
    const conPendiente = pedidoItems.filter(it =>
      it.cantidad - (coberturaPorItem[it.id] || 0) - (it.cantidad_compra_directa || 0) > 0)
    return conPendiente.length ? conPendiente : pedidoItems
  }, [pedidoItems, coberturaPorItem])
  const todasMarcadas = marcables.length > 0 && marcables.every(it => seleccion[it.id]?.incluir)
  function marcarTodas(incluir) {
    setSeleccion(prev => {
      const sig = { ...prev }
      for (const it of (incluir ? marcables : pedidoItems)) sig[it.id] = { ...sig[it.id], incluir }
      return sig
    })
  }

  const lineasIncluidas = useMemo(
    () => pedidoItems.filter(it => seleccion[it.id]?.incluir),
    [pedidoItems, seleccion]
  )

  const total = useMemo(
    () => lineasIncluidas.reduce((s, it) => s + (parseFloat(seleccion[it.id]?.cantidad) || 0) * (parseFloat(seleccion[it.id]?.precio) || 0), 0),
    [lineasIncluidas, seleccion]
  )

  // Borrador automático (hooks/useBorrador.js). Lo que falta por comprar se calcula de nuevo al abrir y al guardar.
  const borrador = useBorrador({
    clave: `oc:${pedido.id}`, listo: !cargando,
    datos: { prov: { proveedorId: prov.proveedorId, texto: prov.texto, nuevo: prov.nuevo, np: prov.np }, observaciones, fechaLlegada, seleccion },
    hayDatos: !!selIni && (JSON.stringify(seleccion) !== JSON.stringify(selIni) || !!observaciones.trim() || !!prov.texto.trim() || prov.nuevo || fechaLlegada !== (pedido.fecha_estimada_llegada || '')),
    alRecuperar: d => {
      ponerProveedor(d.prov); setObservaciones(d.observaciones); setFechaLlegada(d.fechaLlegada)
      // Solo las líneas que todavía existen (si el pedido se editó, tienen otro id)
      setSeleccion(p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, d.seleccion[k] || v])))
      return Object.entries(d.seleccion).some(([k, v]) => v.incluir && !seleccion[k]) ? ['Un pedido cambió desde tu borrador: revisa los productos marcados.'] : []
    },
    alDescartar: () => {
      ponerProveedor({ proveedorId: '', texto: '', nuevo: false, np: { nombre: '', nit: '', contacto: '', telefono: '' } })
      setObservaciones(''); setFechaLlegada(pedido.fecha_estimada_llegada || ''); setSeleccion(selIni)
    },
    // Completa = ya tiene sus productos
    yaGuardado: async id => {
      const { data, error } = await supabase.from('orden_compra_items').select('id').eq('orden_compra_id', id).limit(1)
      if (error) throw error
      return data.length > 0
    },
  })
  function ponerProveedor(p) { prov.setProveedorId(p.proveedorId); prov.setTexto(p.texto); prov.setNuevo(p.nuevo); prov.setNp(p.np) }

  const totales = useMemo(() => calcularTotalesOC(total), [total])

  async function guardar() {
    setMsg(null)
    if (lineasIncluidas.length === 0) { setMsg({ tipo: 'error', texto: 'Selecciona al menos un producto para la orden.' }); return }
    const errProv = faltaProveedor(prov)
    if (errProv) { setMsg({ tipo: 'error', texto: errProv }); return }
    for (const it of lineasIncluidas) {
      const cant = parseFloat(seleccion[it.id]?.cantidad)
      if (!cant || cant <= 0) { setMsg({ tipo: 'error', texto: `Cantidad inválida para "${it.descripcion}".` }); return }
      const cubierto  = (coberturaPorItem[it.id] || 0) + (it.cantidad_compra_directa || 0)
      const pendiente = it.cantidad - cubierto
      if (cant > pendiente + 0.001) {
        setMsg({ tipo: 'error', texto: `"${it.descripcion}": solo quedan ${pendiente} ${it.unidad} sin cubrir por otra orden o compra directa.` })
        return
      }
    }

    setGuardando(true)
    try {
      const provInfo = await resolverProveedor(prov, proveedores)
      if (prov.nuevo && provInfo) { // ya quedó creado: si algo falla después, al reintentar no se repite
        setProveedores(p => [...p, provInfo])
        prov.setNuevo(false); prov.setProveedorId(provInfo.id); prov.setTexto(provInfo.nombre)
      }
      const id = borrador.idParaGuardar()
      // ¿Un intento anterior alcanzó a crear la orden? Se termina esa, no se crea otra
      const { data: previa, error: ePrevia } = await supabase.from('ordenes_compra').select('*').eq('id', id).maybeSingle()
      if (ePrevia) throw ePrevia
      const { data: yaItems, error: eYa } = previa ? await supabase.from('orden_compra_items').select('*').eq('orden_compra_id', id) : { data: [] }
      if (eYa) throw eYa
      const provId = provInfo?.id

      const numero = previa?.numero || await siguienteNumero('ordenes_compra', 'OC')

      const { data: orden, error: eOrden } = previa ? { data: previa } : await supabase.from('ordenes_compra').insert({
        id, numero, pedido_id: pedido.id, proveedor_id: provId,
        fecha: new Date().toISOString().slice(0, 10),
        razon_social: 'Feisen S.A.S.', ciudad: 'Soacha', observaciones: observaciones.trim() || null,
        usuario_id: perfil.id,
      }).select().single()
      if (eOrden) throw eOrden

      const itemsPayload = yaItems.length ? yaItems : lineasIncluidas.map(it => ({
        orden_compra_id: orden.id,
        pedido_item_id:  it.id,
        descripcion:     it.descripcion,
        unidad:          it.unidad,
        cantidad:        parseFloat(seleccion[it.id].cantidad),
        precio_unitario: parseFloat(seleccion[it.id].precio) || 0,
      }))
      const { error: eItems } = yaItems.length ? {} : await supabase.from('orden_compra_items').insert(itemsPayload)
      if (eItems) throw eItems

      exportarOrdenCompraPDF(
        orden,
        provInfo,
        itemsPayload,
        { numero: pedido.numero },
        perfil?.nombre || ''
      )

      // El pedido pasa solo a "En camino" (antes había que marcarlo a mano y volver a
      // escribir el número de OC). Si ya iba en camino o llegó una parte, solo se suma la
      // OC nueva y se actualiza la fecha estimada si se escribió una.
      const ocsPrevias = (pedido.numero_oc || '').trim()
      const cambios = {
        numero_oc: ocsPrevias && !ocsPrevias.includes(numero) ? `${ocsPrevias}, ${numero}` : (ocsPrevias || numero),
        ...(fechaLlegada ? { fecha_estimada_llegada: fechaLlegada } : {}),
        ...(pedido.estado === 'pendiente' ? { estado: 'en_transito' } : {}),
      }
      const { error: ePed } = await supabase.from('pedidos').update(cambios).eq('id', pedido.id)
      if (!ePed) {
        await supabase.from('pedido_historial').insert({
          pedido_id: pedido.id, usuario_id: perfil.id,
          accion: pedido.estado === 'pendiente' ? 'en_transito' : 'oc_generada',
          detalle: `${numero} generada${fechaLlegada ? ` · llega ~${fechaLlegada}` : ''}`,
        })
      }
      borrador.borrar()
      onGuardado(ePed
        ? { tipo: 'alerta', texto: `${numero} generada, pero ${pedido.numero} no pasó a "En camino": ${ePed.message}. Márcalo a mano.` }
        : { tipo: 'exito', texto: pedido.estado === 'pendiente' ? `${numero} generada · ${pedido.numero} va en camino` : `${numero} generada para ${pedido.numero}` })
    } catch (e) {
      setMsg({ tipo: 'error', texto: 'Error al generar la orden: ' + e.message })
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Generar orden de compra — ${pedido.numero}`} onCerrar={onCerrar}>
      {cargando ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin text-feisen-azul" size={28} /></div>
      ) : (
        <div className="space-y-5">
          <AvisoBorrador borrador={borrador} />
          {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}

          {/* Productos */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-sm font-semibold text-gray-700">
                Productos a incluir en esta orden
                <span className="font-normal text-feisen-texto-2"> · {lineasIncluidas.length} de {pedidoItems.length}</span>
              </p>
              {pedidoItems.length > 1 && (
                <button type="button" onClick={() => marcarTodas(!todasMarcadas)}
                  className="shrink-0 text-sm font-medium text-feisen-azul hover:underline min-h-[36px] px-1">
                  {todasMarcadas ? 'Quitar todo' : 'Seleccionar todo'}
                </button>
              )}
            </div>
            <div className="space-y-2.5">
              {pedidoItems.map(it => {
                const cubierto  = coberturaPorItem[it.id] || 0
                const directa   = it.cantidad_compra_directa || 0
                const pendiente = Math.max(0, it.cantidad - cubierto - directa)
                const sel = seleccion[it.id] || {}
                return (
                  <div key={it.id} className={`border rounded-xl p-3 ${sel.incluir ? 'border-feisen-azul bg-blue-50/40' : 'border-gray-200'}`}>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input type="checkbox" className="mt-1 w-4 h-4 accent-feisen-azul"
                        checked={!!sel.incluir}
                        onChange={e => actualizarLinea(it.id, 'incluir', e.target.checked)} />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-gray-800">{it.descripcion}</p>
                        <p className="text-xs text-gray-400">
                          Pedido: {it.cantidad} {it.unidad}
                          {cubierto > 0 && ` · Ya en otra OC: ${cubierto} ${it.unidad}`}
                          {directa > 0 && ` · Compra directa: ${directa} ${it.unidad}`}
                          {' · '}Pendiente: {pendiente} {it.unidad}
                        </p>
                      </div>
                    </label>
                    {sel.incluir && (
                      <div className="flex gap-2 mt-2 pl-6">
                        <div className="flex-1">
                          <label className="text-xs text-gray-500 block mb-0.5">Cantidad en esta orden</label>
                          <input type="number" step="0.001" min="0" value={sel.cantidad}
                            onChange={e => actualizarLinea(it.id, 'cantidad', e.target.value)}
                            className="w-full border border-feisen-borde rounded-lg px-2.5 py-1.5 text-sm" />
                        </div>
                        <div className="flex-1">
                          <label className="text-xs text-gray-500 block mb-0.5">Precio unitario</label>
                          <input type="number" step="0.01" min="0" value={sel.precio}
                            onChange={e => actualizarLinea(it.id, 'precio', e.target.value)}
                            className="w-full border border-feisen-borde rounded-lg px-2.5 py-1.5 text-sm" />
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <SelectorProveedorOC estado={prov} proveedores={proveedores} />

          <div>
            <FechaLlegada valor={fechaLlegada} onCambiar={setFechaLlegada} />
            <p className="text-xs text-feisen-azul bg-feisen-azul-suave rounded-lg px-3 py-2 mt-2">
              {pedido.estado === 'pendiente'
                ? <>Al generar la orden, <b>{pedido.numero}</b> pasa solo a <b>En camino</b> y quien lo pidió lo ve en el seguimiento.</>
                : <>La orden queda ligada a <b>{pedido.numero}</b>; si cambias la fecha, se actualiza la llegada estimada.</>}
            </p>
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-0.5">Observaciones (opcional)</label>
            <textarea value={observaciones} onChange={e => setObservaciones(e.target.value)} rows={2}
              className="w-full border border-feisen-borde rounded-xl px-3 py-2.5 text-sm" />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            <div className="text-sm text-gray-500 space-y-0.5">
              <p>{lineasIncluidas.length} producto{lineasIncluidas.length !== 1 ? 's' : ''}</p>
              <p>Subtotal: <span className="text-gray-700">{fmtCOP(totales.subtotal)}</span></p>
              <p>IVA ({Math.round(IVA_TARIFA * 100)}%): <span className="text-gray-700">{fmtCOP(totales.iva)}</span></p>
              <p>Total a pagar: <strong className="text-feisen-azul text-base">{fmtCOP(totales.total)}</strong></p>
            </div>
            <button type="button" onClick={guardar} disabled={guardando}
              className="flex items-center gap-2 bg-feisen-azul text-white px-5 py-2.5 rounded-xl font-semibold text-sm disabled:opacity-60">
              {guardando ? <Loader2 className="animate-spin" size={16} /> : <FileDown size={16} />}
              {guardando ? 'Generando...' : 'Generar y descargar PDF'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

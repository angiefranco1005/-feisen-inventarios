import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../shared/Modal'
import { useBorradorForm, useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { useAviso } from '../shared/ui'
import { ArrowLeft, FileDown, Plus, Trash2, UserPlus, X } from '../shared/iconos'
import {
  Cargando, Error as Aviso, Selector, botonPrincipal, botonSecundario, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError,
  pesos, textoTercero, useTerceros,
} from '../contabilidad/comun'
import { FormTercero } from '../contabilidad/Terceros'
import {
  Etiqueta, NIVELES, leerCantidad, nombreNivel, numeroCT, numeroRM, precioDeLista, subtotalLinea, sumarDias, textoCantidad, useMapa,
  usePermisoVentas, usePrecios, useProductosErp,
} from './comun'
import { EstadoCotizacion } from './Cotizaciones'
import { descargarCotizacion } from './descargarPDF'
import { useClientes } from './clientes'

// Una cotización. Abierta se edita; aprobada queda congelada y se despacha con una o varias remisiones.
// Una máquina se cotiza como producto + motor: el precio es estructura + motor, igual que en la OF.
const lineaVacia = () => ({ clave: crypto.randomUUID(), of_producto_id: null, motor_id: null, conMotor: false, cantidad: '1', precio_lista: null, precio: '', descuento: '', no_operacional: false })

// Número que le tocaría a la próxima cotización. Es probable, no reservado: el definitivo lo pone la base al guardar
// (si dos asesores cotizan a la vez, el primero que guarda se lo lleva).
async function proximoNumero() {
  const { data, error } = await supabase.from('ventas_cotizaciones').select('numero').order('numero', { ascending: false }).limit(1)
  return error ? null : (data[0]?.numero || 0) + 1
}

export default function Cotizacion() {
  const { id } = useParams()
  // `key`: al pasar de "nueva" a la guardada (o a otra) la pantalla arranca limpia
  return <EditorCotizacion key={id} id={id} />
}

function EditorCotizacion({ id }) {
  const nueva = id === 'nueva'
  const navigate = useNavigate()
  const location = useLocation()
  const { perfil } = useAuth()
  const [aviso, avisar] = useAviso()
  const { registra } = usePermisoVentas()
  const { terceros, cargando: cargandoTerceros, recargar: recargarTerceros } = useTerceros()
  const { precios, cargando: cargandoPrecios, error: errorPrecios } = usePrecios()
  const { productos } = useProductosErp()
  const [cot, setCot] = useState(null)
  const [cab, setCab] = useState({ fecha: hoy(), valida_hasta: sumarDias(hoy(), 15), tercero_id: null, nivel_precio: '', notas: '' })
  const [lineas, setLineas] = useState([lineaVacia()])
  const [cargando, setCargando] = useState(!nueva)
  const [cambiada, setCambiada] = useState(nueva)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [creandoCliente, setCreandoCliente] = useState(false)
  const [probable, setProbable] = useState(null)
  const [completando, setCompletando] = useState(null) // cliente al que se le completan los datos
  const [remisionando, setRemisionando] = useState(false)

  const cargar = useCallback(async () => {
    if (nueva) return
    const { data, error } = await supabase.from('ventas_cotizaciones')
      .select('*, creador:profiles!ventas_cotizaciones_creado_por_fkey(nombre), aprobador:profiles!ventas_cotizaciones_aprobada_por_fkey(nombre), ventas_cotizacion_lineas(*), ventas_remisiones(id, numero, fecha, total, estado, ventas_remision_lineas(cotizacion_linea_id, cantidad))')
      .eq('id', id).maybeSingle()
    if (error || !data) { setError(error ? mensajeError(error) : 'Esta cotización no existe o no la puedes ver.'); setCargando(false); return }
    setCot(data)
    setCab({ fecha: data.fecha, valida_hasta: data.valida_hasta || '', tercero_id: data.tercero_id, nivel_precio: data.nivel_precio, notas: data.notas || '' })
    setLineas([...data.ventas_cotizacion_lineas].sort((a, b) => a.orden - b.orden).map(l => ({
      clave: l.id, id: l.id, of_producto_id: l.of_producto_id, motor_id: l.motor_id, conMotor: !!l.motor_id, descripcion: l.descripcion, cantidad: textoCantidad(l.cantidad),
      precio_lista: l.precio_lista == null ? null : Number(l.precio_lista), precio: formatoEntrada(l.precio_unitario), descuento: Number(l.descuento) ? textoCantidad(l.descuento) : '', no_operacional: l.no_operacional,
    })))
    setCambiada(false); setCargando(false)
  }, [id, nueva])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    if (!nueva) return
    const ver = () => { if (document.visibilityState === 'visible') proximoNumero().then(n => n && setProbable(n)) }
    ver()
    document.addEventListener('visibilitychange', ver) // al volver a la pantalla puede haber otras guardadas
    return () => document.removeEventListener('visibilitychange', ver)
  }, [nueva])
  // Recién guardada: se dice con qué número quedó
  const recien = location.state?.recien
  useEffect(() => {
    if (!recien || !cot) return
    avisar(recien.probable && recien.probable !== cot.numero ? `Guardada como ${numeroCT(cot.numero)}: el ${numeroCT(recien.probable)} ya estaba usado` : `Guardada como ${numeroCT(cot.numero)}`)
    navigate('.', { replace: true, state: null })
  }, [recien, cot]) // eslint-disable-line react-hooks/exhaustive-deps

  const editable = registra && (nueva || cot?.estado === 'abierta')
  const nivel = Number(cab.nivel_precio) || null
  const precioPorProducto = useMapa(precios, 'of_producto_id')
  const precioPorId = useMapa(precios)
  const productoPorId = useMapa(productos)
  const { opciones: opcionesCliente, asegurar: asegurarCliente, cargando: cargandoClientes, error: errorClientes } = useClientes(terceros, cab.tercero_id)
  const opcionesProducto = useMemo(() => productos.map(p => {
    const pr = precioPorProducto[p.id]
    const valor = nivel && pr?.activo ? pr[`precio_${nivel}`] : null
    return { id: p.id, conPrecio: !!valor, texto: p.nombre, detalle: [valor ? pesos(valor) : 'Sin precio en la lista', pr?.codigo].filter(Boolean).join(' · ') }
  }).sort((a, b) => b.conPrecio - a.conPrecio), [productos, precioPorProducto, nivel]) // los que tienen precio salen primero
  const opcionesMotor = useMemo(() => precios.filter(p => p.tipo === 'motor' && p.activo)
    .map(p => ({ id: p.id, texto: p.descripcion, detalle: nivel && p[`precio_${nivel}`] ? pesos(p[`precio_${nivel}`]) : 'Sin precio en este nivel' })), [precios, nivel])

  const enLista = (l, n) => {
    const pr = precioPorProducto[l.of_producto_id]
    return n && pr?.activo ? precioDeLista(pr, precioPorId[l.motor_id], l.conMotor, n) : null
  }
  const editar = fn => { setCambiada(true); fn() }
  const cambiarLinea = (clave, cambio) => editar(() => setLineas(ls => ls.map(l => l.clave === clave ? { ...l, ...cambio } : l)))
  // Otro producto u otro motor: la línea toma el precio de la lista
  const cambiarProducto = (l, cambio) => {
    const n = { ...l, ...cambio }
    if (!n.conMotor) n.motor_id = null
    const p = enLista(n, nivel)
    cambiarLinea(l.clave, { ...n, precio_lista: p, precio: formatoEntrada(p), no_operacional: !!precioPorProducto[n.of_producto_id]?.no_operacional })
  }
  // Otro nivel: se recalculan las líneas que tenían el precio de la lista; las escritas a mano se respetan
  const cambiarNivel = v => editar(() => {
    setCab(c => ({ ...c, nivel_precio: v }))
    setLineas(ls => ls.map(l => {
      if (!l.of_producto_id) return l
      const p = enLista(l, Number(v))
      const aMano = leerPesos(l.precio) > 0 && leerPesos(l.precio) !== l.precio_lista
      return { ...l, precio_lista: p, precio: aMano ? l.precio : formatoEntrada(p) }
    }))
  })

  // Borrador automático (hooks/useBorrador.js): uno para la nueva y otro por cada cotización que se edita
  const borrador = useBorrador({
    clave: !editable ? null : nueva ? 'cotizacion-nueva' : `cotizacion-editar:${id}`,
    listo: !cargando && !cargandoPrecios, base: cot?.updated_at || null,
    datos: { cab, lineas },
    hayDatos: cambiada && (!nueva || !!cab.tercero_id || !!cab.notas.trim() || !!cab.nivel_precio || lineas.some(l => l.of_producto_id)),
    alRecuperar: d => {
      setCab(d.cab); setLineas(d.lineas); setCambiada(true)
      const otroPrecio = d.lineas.some(l => l.of_producto_id && l.precio_lista !== enLista(l, Number(d.cab.nivel_precio) || null))
      return otroPrecio ? ['La lista de precios cambió desde tu borrador: revisa los precios antes de guardar.'] : []
    },
    alDescartar: () => {
      if (!nueva) { cargar(); return }
      setCab({ fecha: hoy(), valida_hasta: sumarDias(hoy(), 15), tercero_id: null, nivel_precio: '', notas: '' }); setLineas([lineaVacia()])
    },
  })

  const subtotal = l => subtotalLinea(leerCantidad(l.cantidad), leerPesos(l.precio), leerCantidad(l.descuento))
  const usadas = lineas.filter(l => l.of_producto_id)
  const total = usadas.reduce((s, l) => s + subtotal(l), 0)
  const problemas = []
  if (!cab.tercero_id) problemas.push('Escoge el cliente.')
  if (!nivel) problemas.push('Escoge el nivel de precio.')
  if (!cab.fecha) problemas.push('Escribe la fecha.')
  if (!usadas.length) problemas.push('Agrega al menos un producto.')
  usadas.forEach((l, i) => {
    if (leerCantidad(l.cantidad) <= 0) problemas.push(`Producto ${i + 1}: falta la cantidad.`)
    if (l.conMotor && !l.motor_id) problemas.push(`Producto ${i + 1}: escoge el motor o quítalo.`)
    if (leerPesos(l.precio) <= 0) problemas.push(`Producto ${i + 1}: falta el precio.`)
    const d = leerCantidad(l.descuento)
    if (d < 0 || d >= 100) problemas.push(`Producto ${i + 1}: el descuento va de 0 a 99.`)
  })

  const textoLinea = l => [productoPorId[l.of_producto_id]?.nombre || l.descripcion, l.conMotor && precioPorId[l.motor_id] ? `CON ${precioPorId[l.motor_id].descripcion}` : ''].filter(Boolean).join(' ')
  // El cliente que viene de la lista del ERP se vuelve tercero contable aquí
  const fijarCliente = async () => {
    const t = await asegurarCliente(cab.tercero_id)
    if (t.id !== cab.tercero_id) { await recargarTerceros(); setCab(c => ({ ...c, tercero_id: t.id })) }
    return t
  }
  const guardar = async () => {
    const { id: tercero_id } = await fijarCliente()
    const { data, error } = await supabase.rpc('ventas_guardar_cotizacion', {
      p_id: cot?.id || null, p_datos: { ...cab, tercero_id },
      p_lineas: usadas.map(l => ({
        of_producto_id: l.of_producto_id, motor_id: l.motor_id, descripcion: textoLinea(l), cantidad: leerCantidad(l.cantidad), precio_lista: l.precio_lista,
        precio_unitario: leerPesos(l.precio), descuento: leerCantidad(l.descuento), no_operacional: l.no_operacional,
      })),
    })
    if (error) throw error
    return data
  }
  const accion = async fn => {
    setTrabajando(true); setError('')
    try { await fn() } catch (e) { setError(mensajeError(e)) } finally { setTrabajando(false) }
  }
  const alGuardar = () => accion(async () => {
    borrador.idParaGuardar() // si la app se cierra mientras guarda, al volver se avisa que revise la lista
    const nuevoId = await guardar()
    borrador.borrar()
    if (nueva) navigate(`/ventas/cotizaciones/${nuevoId}`, { replace: true, state: { recien: { probable } } })
    else { await cargar(); avisar('Cotización guardada') }
  })
  const cambiarEstado = (estado, texto) => accion(async () => {
    const { data, error } = await supabase.from('ventas_cotizaciones').update({ estado }).eq('id', cot.id).select('id')
    if (error) throw error
    if (!data.length) throw { message: 'No tienes permiso para cambiar esta cotización.' }
    await cargar(); avisar(texto)
  })

  if (cargando) return <Cargando />
  if (!nueva && !cot) return <Aviso mensaje={error} />

  const remisiones = [...(cot?.ventas_remisiones || [])].sort((a, b) => a.numero - b.numero)
  const despachado = {}
  for (const r of remisiones) if (r.estado === 'contabilizada') for (const rl of r.ventas_remision_lineas) despachado[rl.cotizacion_linea_id] = (despachado[rl.cotizacion_linea_id] || 0) + Number(rl.cantidad)
  const aprobada = cot?.estado === 'aprobada'
  const falta = l => Math.round((leerCantidad(l.cantidad) - (despachado[l.id] || 0)) * 100) / 100
  const porDespachar = aprobada && lineas.some(l => falta(l) > 0)
  const conRemision = remisiones.some(r => r.estado === 'contabilizada')
  const cliente = terceros.find(t => t.id === cab.tercero_id)

  return (
    <div className="space-y-4 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/ventas/cotizaciones" className="text-xs text-gray-400 inline-flex items-center gap-1 hover:text-feisen-texto"><ArrowLeft size={12} /> Cotizaciones</Link>
          <h1 className="text-xl font-semibold text-feisen-texto flex items-center gap-2">{nueva ? `Nueva cotización${probable ? ` · ${numeroCT(probable)}` : ''}` : numeroCT(cot.numero)} {cot && <EstadoCotizacion estado={aprobada ? (porDespachar ? 'despachar' : 'despachada') : cot.estado} />}</h1>
          {nueva && <p className="text-sm text-feisen-texto-2 mt-0.5">Asesor: {perfil?.nombre || '—'}{probable && ' · número probable, queda fijo al guardar'}</p>}
          {cot && <p className="text-sm text-feisen-texto-2 mt-0.5">Asesor: {cot.creador?.nombre || '—'} · creada el {fechaCorta(new Date(cot.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }))}{cot.aprobada_at && ` · aprobada por ${cot.aprobador?.nombre || '—'} el ${fechaCorta(cot.aprobada_at)}`}</p>}
        </div>
        {cot && (
          <div className="flex flex-wrap gap-2">
            {!cambiada && <button type="button" className={botonSecundario} disabled={!cliente} onClick={() => accion(() => descargarCotizacion(cot, cliente))}><FileDown size={16} /> Descargar PDF</button>}
            {registra && cot.estado === 'abierta' && !cambiada && <button type="button" className={botonSecundario} disabled={trabajando} onClick={() => cambiarEstado('perdida', 'Marcada como perdida')}>Se perdió</button>}
            {registra && ((aprobada && !conRemision) || cot.estado === 'perdida') && <button type="button" className={botonSecundario} disabled={trabajando} onClick={() => cambiarEstado('abierta', 'Cotización abierta de nuevo')}>Volver a abrir</button>}
            {registra && porDespachar && <button type="button" className={botonPrincipal} onClick={() => setRemisionando(true)}>Hacer remisión</button>}
          </div>
        )}
      </div>

      <AvisoBorrador borrador={borrador} />

      <div className="bg-white border border-feisen-borde rounded-xl p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_160px_160px]">
        <div className="sm:col-span-2 lg:col-span-1">
          <span className={etiqueta}>Cliente</span>
          {editable ? (
            <div className="flex gap-2">
              <Selector opciones={opcionesCliente} valor={cab.tercero_id} onCambiar={v => editar(() => setCab(c => ({ ...c, tercero_id: v })))} placeholder="Buscar cliente…" vacio={cargandoClientes || cargandoTerceros ? 'Cargando clientes…' : 'No existe: créalo con el botón de al lado'} />
              <button type="button" title="Crear cliente" aria-label="Crear cliente" className={botonSecundario} onClick={() => setCreandoCliente(true)}><UserPlus size={16} /></button>
            </div>
          ) : <p className="text-sm text-feisen-texto py-2">{textoTercero(cliente) || '—'}</p>}
          {registra && cab.tercero_id && !cargandoTerceros && !cliente?.numero_documento && (
            <p className="text-xs text-amber-700">No tiene NIT ni cédula. <button type="button" className="py-2 font-medium text-feisen-azul" disabled={trabajando} onClick={() => accion(async () => setCompletando(await fijarCliente()))}>Completar datos</button></p>)}
        </div>
        <label className="block"><span className={etiqueta}>Nivel de precio</span>
          {editable
            ? <select className={campo} value={cab.nivel_precio} onChange={e => cambiarNivel(e.target.value)}><option value="" disabled>Escoger…</option>{NIVELES.map(({ n }) => <option key={n} value={n}>{nombreNivel(n)}</option>)}</select>
            : <p className="text-sm text-feisen-texto py-2">{nombreNivel(cab.nivel_precio)}</p>}</label>
        <label className="block"><span className={etiqueta}>Fecha</span>
          <input type="date" className={campo} value={cab.fecha} disabled={!editable} onChange={e => editar(() => setCab(c => ({ ...c, fecha: e.target.value })))} /></label>
        <label className="block"><span className={etiqueta}>Válida hasta</span>
          <input type="date" className={campo} value={cab.valida_hasta} disabled={!editable} onChange={e => editar(() => setCab(c => ({ ...c, valida_hasta: e.target.value })))} /></label>
      </div>
      <Aviso mensaje={errorPrecios || errorClientes} />

      <div className="bg-white border border-feisen-borde rounded-xl">
        <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_90px_140px_80px_140px_36px] gap-2 px-4 py-2 text-xs font-medium uppercase tracking-wide text-feisen-texto-2 border-b border-feisen-borde-suave">
          <span>Producto</span><span className="text-right">Cantidad</span><span className="text-right">Precio</span><span className="text-right">Dto. %</span><span className="text-right">Subtotal</span><span />
        </div>
        <ul className="divide-y divide-feisen-borde-suave">
          {lineas.map((l, i) => {
            const minimo = enLista(l, 1)
            const neto = leerPesos(l.precio) * (1 - leerCantidad(l.descuento) / 100)
            return (
              <li key={l.clave} className="px-4 py-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_90px_140px_80px_140px_36px] lg:items-start">
                {editable ? <>
                  <div className="space-y-2 min-w-0">
                    <Selector opciones={opcionesProducto} valor={l.of_producto_id} onCambiar={v => cambiarProducto(l, { of_producto_id: v })} placeholder="Buscar producto…" vacio="No existe en el ERP" />
                    {l.conMotor ? (
                      <div className="flex items-center gap-1 pl-4">
                        <Selector opciones={opcionesMotor} valor={l.motor_id} onCambiar={v => cambiarProducto(l, { motor_id: v })} placeholder="Escoger motor…" vacio="No está en la lista de precios" invalido={!l.motor_id} />
                        <button type="button" aria-label="Quitar motor" className="p-2 text-gray-400 hover:text-feisen-rojo" onClick={() => cambiarProducto(l, { conMotor: false, motor_id: null })}><X size={16} /></button>
                      </div>
                    ) : l.of_producto_id && <button type="button" className="text-sm font-medium text-feisen-azul inline-flex items-center gap-1 py-1" onClick={() => cambiarProducto(l, { conMotor: true })}><Plus size={14} /> Con motor</button>}
                    {l.of_producto_id && nivel && !(l.conMotor && !l.motor_id) && (
                      l.precio_lista == null ? <p className="text-xs text-amber-700">No tiene precio en el nivel {nombreNivel(nivel)}: escríbelo.</p>
                        : minimo && neto > 0 && neto < minimo - 0.5 ? <p className="text-xs text-amber-700">Queda por debajo del precio mínimo ({pesos(minimo)}).</p>
                          : leerPesos(l.precio) !== l.precio_lista && <p className="text-xs text-feisen-texto-2">En la lista: {pesos(l.precio_lista)}</p>)}
                  </div>
                  <div className="grid grid-cols-[80px_minmax(0,1fr)_72px] gap-2 lg:contents">
                    <label><span className={`${etiqueta} lg:hidden`}>Cant.</span><input aria-label="Cantidad" className={`${campo} py-2 text-right tabular-nums`} inputMode="decimal" value={l.cantidad} onFocus={e => e.target.select()} onChange={e => cambiarLinea(l.clave, { cantidad: e.target.value })} /></label>
                    <label><span className={`${etiqueta} lg:hidden`}>Precio</span><input aria-label="Precio" className={`${campo} py-2 text-right tabular-nums`} inputMode="decimal" value={l.precio} onChange={e => cambiarLinea(l.clave, { precio: e.target.value })}
                      onBlur={e => e.target.value && cambiarLinea(l.clave, { precio: formatoEntrada(leerPesos(e.target.value)) })} /></label>
                    <label><span className={`${etiqueta} lg:hidden`}>Dto. %</span><input aria-label="Descuento en porcentaje" className={`${campo} py-2 text-right tabular-nums`} inputMode="decimal" placeholder="0" value={l.descuento} onChange={e => cambiarLinea(l.clave, { descuento: e.target.value })} /></label>
                  </div>
                  <div className="flex items-center justify-between lg:contents">
                    <span className="text-sm text-right tabular-nums font-medium text-feisen-texto lg:py-2">{pesos(subtotal(l))}</span>
                    <button type="button" aria-label={`Quitar producto ${i + 1}`} className="p-2 text-gray-400 hover:text-feisen-rojo" onClick={() => editar(() => setLineas(ls => ls.length > 1 ? ls.filter(x => x.clave !== l.clave) : [lineaVacia()]))}><Trash2 size={16} /></button>
                  </div>
                </> : <>
                  <div className="min-w-0"><p className="text-sm text-feisen-texto">{l.descripcion}</p>
                    {aprobada && <p className={`text-xs ${falta(l) > 0 ? 'text-amber-700' : 'text-feisen-texto-2'}`}>{falta(l) > 0 ? `Faltan por despachar ${textoCantidad(falta(l))} de ${l.cantidad}` : 'Despachado completo'}</p>}</div>
                  <div className="flex justify-between gap-3 text-sm tabular-nums text-feisen-texto lg:contents">
                    <span className="lg:text-right">{l.cantidad}<span className="lg:hidden"> ×</span></span><span className="lg:text-right">{pesos(leerPesos(l.precio))}</span>
                    <span className="lg:text-right text-feisen-texto-2">{l.descuento ? `${l.descuento} %` : ''}</span><span className="text-right font-medium">{pesos(subtotal(l))}</span>
                  </div></>}
              </li>
            )
          })}
        </ul>
        {editable && <div className="px-4 py-2 border-t border-feisen-borde-suave"><button type="button" className="text-sm font-medium text-feisen-azul inline-flex items-center gap-1 py-1" onClick={() => editar(() => setLineas(ls => [...ls, lineaVacia()]))}><Plus size={14} /> Agregar producto</button></div>}
        <div className="flex justify-between items-baseline px-4 py-3 bg-feisen-fondo border-t border-feisen-borde-suave rounded-b-xl">
          <span className="text-sm text-feisen-texto-2">Total</span><span className="text-xl font-semibold tabular-nums text-feisen-texto">{pesos(total)}</span>
        </div>
      </div>

      {(editable || cab.notas) && <label className="block bg-white border border-feisen-borde rounded-xl p-4"><span className={etiqueta}>Notas</span>
        {editable ? <textarea className={campo} rows={2} value={cab.notas} placeholder="Tiempo de entrega, forma de pago… (salen en el PDF)" onChange={e => editar(() => setCab(c => ({ ...c, notas: e.target.value })))} /> : <p className="text-sm text-feisen-texto whitespace-pre-wrap">{cab.notas}</p>}</label>}

      {remisiones.length > 0 && (
        <section className="bg-white border border-feisen-borde rounded-xl">
          <h2 className="px-4 py-3 text-sm font-semibold text-feisen-texto border-b border-feisen-borde-suave">Remisiones</h2>
          <ul className="divide-y divide-feisen-borde-suave">{remisiones.map(r => (
            <li key={r.id}><Link to={`/ventas/remisiones?ver=${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-feisen-fondo">
              <span className="text-feisen-texto">{numeroRM(r.numero)} <span className="text-feisen-texto-2">· {fechaCorta(r.fecha)}</span></span>
              <span className="flex items-center gap-3">{r.estado === 'anulada' && <Etiqueta tono="rojo">Anulada</Etiqueta>}<span className="tabular-nums font-medium">{pesos(r.total)}</span></span></Link></li>))}</ul>
        </section>
      )}

      <Aviso mensaje={error} />
      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {cambiada && problemas.length > 0 && usadas.length > 0 && <p className="mr-auto text-xs text-amber-700">{problemas[0]}{problemas.length > 1 ? ` (y ${problemas.length - 1} más)` : ''}</p>}
          {cambiada
            ? <button type="button" className={botonPrincipal} disabled={trabajando || problemas.length > 0} onClick={alGuardar}>{trabajando ? 'Guardando…' : 'Guardar cotización'}</button>
            : <button type="button" className={botonPrincipal} disabled={trabajando} onClick={() => cambiarEstado('aprobada', 'Cotización aprobada: ya se puede remisionar')}>{trabajando ? 'Un momento…' : 'Aprobar'}</button>}
        </div>
      )}

      {creandoCliente && <Modal titulo="Nuevo cliente" onCerrar={() => setCreandoCliente(false)}>
        <FormTercero inicial={{ es_cliente: true }} onGuardado={async t => { await recargarTerceros(); editar(() => setCab(c => ({ ...c, tercero_id: t.id }))); setCreandoCliente(false); avisar(`Cliente ${t.nombre} creado`) }} /></Modal>}
      {completando && <Modal titulo="Datos del cliente" onCerrar={() => setCompletando(null)}>
        <FormTercero tercero={completando} onGuardado={async t => { await recargarTerceros(); setCompletando(null); avisar(`Datos de ${t.nombre} guardados`) }} /></Modal>}
      {remisionando && <ModalRemision cotizacion={cot} lineas={lineas.map(l => ({ ...l, falta: falta(l) })).filter(l => l.falta > 0)} onCerrar={() => setRemisionando(false)}
        onListo={async () => { setRemisionando(false); await cargar(); avisar('Remisión hecha y contabilizada') }} />}
      {aviso}
    </div>
  )
}

function ModalRemision({ cotizacion, lineas, onCerrar, onListo }) {
  const [fecha, setFecha] = useState(hoy())
  const [plazo, setPlazo] = useState('0')
  const [notas, setNotas] = useState('')
  const [cant, setCant] = useState(() => Object.fromEntries(lineas.map(l => [l.id, textoCantidad(l.falta)])))
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const borrador = useBorradorForm({
    clave: `remision:${cotizacion.id}`, form: { fecha, plazo, notas, cant }, base: JSON.stringify(lineas.map(l => [l.id, l.falta])),
    setForm: d => { setFecha(d.fecha); setPlazo(d.plazo); setNotas(d.notas); setCant(c => Object.fromEntries(Object.keys(c).map(k => [k, d.cant[k] ?? c[k]]))) },
  })
  const total = lineas.reduce((s, l) => s + subtotalLinea(leerCantidad(cant[l.id]), leerPesos(l.precio), leerCantidad(l.descuento)), 0)
  const pasada = lineas.find(l => leerCantidad(cant[l.id]) > l.falta)
  const dias = Math.max(0, parseInt(plazo, 10) || 0)
  const vence = fecha ? sumarDias(fecha, dias) : ''

  const hacer = async () => {
    setTrabajando(true); setError('')
    borrador.idParaGuardar() // si se cierra la app aquí, al volver se pide revisar que no haya quedado
    const { error } = await supabase.rpc('ventas_remisionar', {
      p_cotizacion: cotizacion.id, p_fecha: fecha, p_vence: vence, p_notas: notas,
      p_lineas: lineas.map(l => ({ linea_id: l.id, cantidad: leerCantidad(cant[l.id]) })).filter(l => l.cantidad > 0),
    })
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    borrador.borrar()
    onListo()
  }
  return (
    <Modal titulo={`Remisión de ${numeroCT(cotizacion.numero)}`} onCerrar={onCerrar}>
      <div className="space-y-4">
        <AvisoBorrador borrador={borrador} />
        <p className="text-sm text-feisen-texto-2">Queda contabilizada de una vez: le suma la deuda al cliente y registra la venta. Para corregirla después hay que anularla.</p>
        <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
          {lineas.map(l => (
            <li key={l.id} className="py-2 flex items-center gap-3">
              <div className="flex-1 min-w-0"><p className="text-sm text-feisen-texto">{l.descripcion}</p><p className={`text-xs ${leerCantidad(cant[l.id]) > l.falta ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>Faltan {textoCantidad(l.falta)}</p></div>
              <input aria-label={`Cantidad que se despacha de ${l.descripcion}`} className={`${campo} !w-20 text-right tabular-nums`} inputMode="decimal" value={cant[l.id]} onFocus={e => e.target.select()} onChange={e => setCant(c => ({ ...c, [l.id]: e.target.value }))} />
            </li>))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Fecha</span><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></label>
          <label className="block"><span className={etiqueta}>Plazo (días)</span><input className={campo} inputMode="numeric" value={plazo} onFocus={e => e.target.select()} onChange={e => setPlazo(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <span className="text-xs text-feisen-texto-2">{dias ? `Vence el ${fechaCorta(vence)}` : 'De contado'}</span></label>
        </div>
        <label className="block"><span className={etiqueta}>Notas</span><textarea rows={2} className={campo} value={notas} placeholder="Referencias, color, orden de compra… (salen en el PDF)" onChange={e => setNotas(e.target.value)} /></label>
        <Aviso mensaje={error} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg font-semibold tabular-nums text-feisen-texto">{pesos(total)}</span>
          <button type="button" className={botonPrincipal} disabled={trabajando || total <= 0 || !!pasada || !fecha} onClick={hacer}>{trabajando ? 'Contabilizando…' : 'Hacer remisión'}</button>
        </div>
      </div>
    </Modal>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../shared/Modal'
import { useBorradorForm, useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { useAviso } from '../shared/ui'
import { ArrowLeft, Check, FileDown, Mail, MapPin, Package, Phone, Plus, Trash2, Truck, User, UserPlus, X } from '../shared/iconos'
import {
  Cargando, Error as Aviso, Selector, botonPrincipal, botonSecundario, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError,
  SelectorCentro, pesos, useCentros, useTerceros,
} from '../contabilidad/comun'
import { FormTercero } from '../contabilidad/Terceros'
import {
  Etiqueta, NIVELES, leerCantidad, nombreNivel, numeroCT, numeroRM, precioDeLista, subtotalLinea, sumarDias, textoCantidad, useMapa,
  usePermisoVentas, usePrecios, useProductosErp,
} from './comun'
import { EstadoCotizacion } from './Cotizaciones'
import { descargarCotizacion } from './descargarPDF'
import { useClientes } from './clientes'
import Historial, { iniciales } from '../contabilidad/Historial'
import AprobarConOF, { diferenciasConOF, entregasSinCuadrar, esFlete, listoPorLinea } from './AprobarConOF'
import ModalMotivo from './ModalMotivo'
import { estadoOF, formatoOF } from '../of/shared/formatters'

// Una cotización. Abierta se edita; aprobada queda congelada y se despacha con una o varias remisiones.
// Una máquina se cotiza como producto + motor: el precio es estructura + motor, igual que en la OF.
const lineaVacia = () => ({ clave: crypto.randomUUID(), of_producto_id: null, motor_id: null, conMotor: false, cantidad: '1', precio_lista: null, precio: '', descuento: '', no_operacional: false, centro_costo: '' })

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

// En qué va la venta: cotizada → aprobada → remisionada → pagada
function Etapas({ etapas }) {
  return (
    <ol className="grid grid-cols-4 gap-1.5 mt-4">
      {etapas.map(([nombre, detalle, hecha]) => (
        <li key={nombre} className={`border-t-[3px] pt-1.5 text-[11px] sm:text-xs leading-tight ${hecha ? 'border-white text-white' : 'border-white/30 text-white/75'}`}>
          <span className="font-medium flex items-center gap-1">{hecha && <Check size={12} className="shrink-0 hidden sm:block" />}{nombre}</span><span>{detalle}</span>
        </li>))}
    </ol>
  )
}
const diaDe = iso => fechaCorta(new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }))
const ESTADO_OF = { pendiente: 'Por fabricar', produccion: 'En producción', listo: 'Lista para despacho', despachada: 'Despachada' }
const tarjeta = 'bg-white border border-feisen-borde rounded-xl'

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
  const { centros, nombreCentro } = useCentros()
  const [centroSugerido, setCentroSugerido] = useState({}) // producto → centro que se propone
  useEffect(() => { supabase.rpc('ventas_centros_sugeridos').then(({ data }) => setCentroSugerido(data || {})) }, [])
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
  const [orden, setOrden] = useState(null) // OF viva que salió de esta cotización
  const [aprobando, setAprobando] = useState(false)
  const [cerrando, setCerrando] = useState(false)

  const cargar = useCallback(async () => {
    if (nueva) return
    const { data, error } = await supabase.from('ventas_cotizaciones')
      .select('*, creador:profiles!ventas_cotizaciones_creado_por_fkey(nombre), aprobador:profiles!ventas_cotizaciones_aprobada_por_fkey(nombre), ventas_cotizacion_lineas(*), ventas_remisiones(id, numero, fecha, total, estado, ventas_remision_lineas(cotizacion_linea_id, cantidad), ventas_recibo_aplicaciones(valor, recibo:ventas_recibos(estado)))')
      .eq('id', id).maybeSingle()
    if (error || !data) { setError(error ? mensajeError(error) : 'Esta cotización no existe o no la puedes ver.'); setCargando(false); return }
    const { data: of, error: errorOF } = await supabase.from('ordenes_fabricacion').select('*, items_of(*)').eq('cotizacion_id', id).eq('cancelada', false).maybeSingle()
    if (errorOF) { setError(mensajeError(errorOF)); setCargando(false); return }
    setOrden(of)
    setCot(data)
    setCab({ fecha: data.fecha, valida_hasta: data.valida_hasta || '', tercero_id: data.tercero_id, nivel_precio: data.nivel_precio, notas: data.notas || '' })
    setLineas([...data.ventas_cotizacion_lineas].sort((a, b) => a.orden - b.orden).map(l => ({
      clave: l.id, id: l.id, of_producto_id: l.of_producto_id, motor_id: l.motor_id, conMotor: !!l.motor_id, descripcion: l.descripcion, cantidad: textoCantidad(l.cantidad),
      precio_lista: l.precio_lista == null ? null : Number(l.precio_lista), precio: formatoEntrada(l.precio_unitario), descuento: Number(l.descuento) ? textoCantidad(l.descuento) : '', no_operacional: l.no_operacional, centro_costo: l.centro_costo || '',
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
    if (n.of_producto_id !== l.of_producto_id) n.centro_costo = '' // otro producto: vuelve al centro propuesto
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

  const centroDe = l => l.centro_costo || centroSugerido[l.of_producto_id] || ''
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
    if (!centroDe(l)) problemas.push(`Producto ${i + 1}: escoge el centro de costo.`)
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
        precio_unitario: leerPesos(l.precio), descuento: leerCantidad(l.descuento), no_operacional: l.no_operacional, centro_costo: centroDe(l),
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

  const cambiarCierre = async motivo_cierre => {
    const { data, error } = await supabase.from('ventas_cotizaciones').update({ motivo_cierre }).eq('id', cot.id).select('id')
    return { error: error || (data.length ? null : { message: 'No tienes permiso para cambiar esta cotización.' }) }
  }

  // Lo que necesita la OF de cada línea guardada: el producto como se llama en el ERP y el motor cotizado
  const lineasOF = lineas.map(l => ({ ...l, producto: productoPorId[l.of_producto_id]?.nombre, motor: precioPorId[l.motor_id]?.descripcion }))
  const distintas = productos.length > 0 && !cambiada ? diferenciasConOF(lineasOF, orden) : []
  const alAprobar = async () => {
    if (!productos.length || cargandoPrecios || cargandoTerceros) { setError('Espera un momento: todavía se están cargando los productos.'); return }
    const sinCentro = lineas.filter(l => !l.centro_costo)
    if (sinCentro.length) { setError(`Falta el centro de costo de: ${sinCentro.map(l => l.descripcion).join(', ')}. Escógelo y guarda antes de aprobar.`); return }
    // Se mira otra vez la OF: la planta pudo registrar algo desde que se abrió la pantalla
    await accion(async () => {
      await cargar()
      if (lineasOF.every(l => esFlete(l.producto))) {
        const { data, error } = await supabase.from('ventas_cotizaciones').update({ estado: 'aprobada' }).eq('id', cot.id).select('id')
        if (error) throw error
        if (!data.length) throw { message: 'No tienes permiso para cambiar esta cotización.' }
        await cargar(); avisar('Cotización aprobada: ya se puede remisionar')
      } else setAprobando(true)
    })
  }

  if (cargando) return <Cargando />
  if (!nueva && !cot) return <Aviso mensaje={error} />

  const remisiones = [...(cot?.ventas_remisiones || [])].sort((a, b) => a.numero - b.numero)
  const despachado = {}
  for (const r of remisiones) if (r.estado === 'contabilizada') for (const rl of r.ventas_remision_lineas) despachado[rl.cotizacion_linea_id] = (despachado[rl.cotizacion_linea_id] || 0) + Number(rl.cantidad)
  const aprobada = cot?.estado === 'aprobada'
  const falta = l => Math.round((leerCantidad(l.cantidad) - (despachado[l.id] || 0)) * 100) / 100
  const cerrada = !!cot?.motivo_cierre // el cliente no quiere lo que faltaba
  const incompleta = aprobada && lineas.some(l => falta(l) > 0)
  const porDespachar = incompleta && !cerrada
  const lineasRemision = lineasOF.map(l => ({ ...l, despachado: despachado[l.id] || 0, falta: falta(l) }))
  const sinCuadrar = aprobada && productos.length > 0 ? entregasSinCuadrar(lineasRemision, orden, cerrada) : []
  const conRemision = remisiones.some(r => r.estado === 'contabilizada')
  const cliente = terceros.find(t => t.id === cab.tercero_id)
  const nombreCliente = cliente?.nombre || opcionesCliente.find(o => o.id === cab.tercero_id)?.texto
  const vivas = remisiones.filter(r => r.estado === 'contabilizada')
  const facturado = vivas.reduce((s, r) => s + Number(r.total), 0)
  const pagado = vivas.reduce((s, r) => s + (r.ventas_recibo_aplicaciones || []).filter(a => a.recibo?.estado === 'contabilizado').reduce((t, a) => t + Number(a.valor), 0), 0)
  const despachada = conRemision && !porDespachar
  const pagada = despachada && pagado >= facturado - 0.5
  const etapas = [
    ['Cotizada', nueva ? 'Al guardar' : diaDe(cot.created_at), !nueva],
    ['Aprobada', aprobada ? diaDe(cot.aprobada_at) : 'Pendiente', aprobada],
    [cerrada ? 'Remisión parcial' : 'Remisionada', despachada ? fechaCorta(vivas[vivas.length - 1].fecha) : conRemision ? 'En parte' : 'Pendiente', despachada],
    ['Pagada', pagada ? 'Completa' : pagado > 0 ? 'En parte' : 'Pendiente', pagada],
  ]
  const ancho = `w-full justify-center min-h-[44px]`
  const dato = (titulo, valor) => <div className="flex justify-between gap-3 py-1.5"><dt className="text-feisen-texto-2 shrink-0">{titulo}</dt><dd className="text-feisen-texto text-right">{valor}</dd></div>

  return (
    <div className="space-y-4 pb-4">
      <Link to="/ventas/cotizaciones" className="text-xs text-gray-400 inline-flex items-center gap-1 hover:text-feisen-texto"><ArrowLeft size={12} /> Cotizaciones</Link>

      {/* Tira azul y roja del membrete de FC + franja con el número, el cliente y en qué va */}
      <header className="rounded-xl overflow-hidden bg-white border border-feisen-borde">
        <div aria-hidden="true" className="flex h-1.5 mb-1"><span className="flex-[3] bg-feisen-azul" /><span className="flex-1 bg-feisen-rojo" /></div>
        <div className="bg-feisen-azul text-white px-4 sm:px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-white/75">{nueva ? (probable ? 'Cotización nueva · número probable, queda fijo al guardar' : 'Cotización nueva') : 'Cotización'}</p>
            {cot && <EstadoCotizacion estado={aprobada ? (porDespachar ? 'despachar' : cerrada ? 'cerrada' : 'despachada') : cot.estado} />}
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold mt-0.5 break-words">{nueva ? (probable ? numeroCT(probable) : 'Nueva cotización') : numeroCT(cot.numero)}{nombreCliente && <span className="font-medium"> · {nombreCliente}</span>}</h1>
          {cot?.estado !== 'perdida' && <Etapas etapas={etapas} />}
        </div>
      </header>

      <AvisoBorrador borrador={borrador} />
      <Aviso mensaje={errorPrecios || errorClientes} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div className="space-y-4 min-w-0">
          <section className={`${tarjeta} p-4`}>
            <div className="flex gap-3">
              <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full bg-feisen-azul-suave text-feisen-azul font-semibold text-sm hidden sm:grid place-items-center">{nombreCliente ? iniciales(nombreCliente) : <User size={20} />}</span>
              <div className="flex-1 min-w-0">
                <span className={etiqueta}>Cliente</span>
                {editable ? (
                  <div className="flex gap-2">
                    <Selector opciones={opcionesCliente} valor={cab.tercero_id} onCambiar={v => editar(() => setCab(c => ({ ...c, tercero_id: v })))} placeholder="Buscar cliente…" vacio={cargandoClientes || cargandoTerceros ? 'Cargando clientes…' : 'No existe: créalo con el botón de al lado'} />
                    <button type="button" title="Crear cliente" aria-label="Crear cliente" className={botonSecundario} onClick={() => setCreandoCliente(true)}><UserPlus size={16} /></button>
                  </div>
                ) : <p className="font-semibold text-feisen-texto">{nombreCliente || '—'}</p>}
                {cliente && <p className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-feisen-texto-2">
                  {cliente.numero_documento && <span>{cliente.tipo_documento || 'NIT'} {cliente.numero_documento}{cliente.dv ? `-${cliente.dv}` : ''}</span>}
                  {(cliente.ciudad || cliente.direccion) && <span className="inline-flex items-center gap-1 min-w-0"><MapPin size={13} className="shrink-0" />{[cliente.direccion, cliente.ciudad].filter(Boolean).join(', ')}</span>}
                  {cliente.telefono && <span className="inline-flex items-center gap-1"><Phone size={13} className="shrink-0" />{cliente.telefono}</span>}
                  {cliente.email && <span className="inline-flex items-center gap-1 min-w-0 break-all"><Mail size={13} className="shrink-0" />{cliente.email}</span>}
                </p>}
                {registra && cab.tercero_id && !cargandoTerceros && !cliente?.numero_documento && (
                  <p className="text-xs text-amber-700">No tiene NIT ni cédula. <button type="button" className="py-2 font-medium text-feisen-azul" disabled={trabajando} onClick={() => accion(async () => setCompletando(await fijarCliente()))}>Completar datos</button></p>)}
              </div>
            </div>
            {editable && (
              <div className="grid gap-3 sm:grid-cols-3 mt-4 pt-4 border-t border-feisen-borde-suave">
                <label className="block"><span className={etiqueta}>Nivel de precio</span>
                  <select className={campo} value={cab.nivel_precio} onChange={e => cambiarNivel(e.target.value)}><option value="" disabled>Escoger…</option>{NIVELES.map(({ n }) => <option key={n} value={n}>{nombreNivel(n)}</option>)}</select></label>
                <label className="block"><span className={etiqueta}>Fecha</span>
                  <input type="date" className={campo} value={cab.fecha} onChange={e => editar(() => setCab(c => ({ ...c, fecha: e.target.value })))} /></label>
                <label className="block"><span className={etiqueta}>Válida hasta</span>
                  <input type="date" className={campo} value={cab.valida_hasta} onChange={e => editar(() => setCab(c => ({ ...c, valida_hasta: e.target.value })))} /></label>
              </div>)}
          </section>

          <section className={tarjeta}>
            <h2 className="px-4 py-3 text-sm font-semibold text-feisen-texto border-b border-feisen-borde-suave">Productos{usadas.length > 0 && <span className="font-normal text-feisen-texto-2"> · {usadas.length}</span>}</h2>
            <ul className="divide-y divide-feisen-borde-suave">
              {lineas.map((l, i) => {
                const minimo = enLista(l, 1)
                const neto = leerPesos(l.precio) * (1 - leerCantidad(l.descuento) / 100)
                return (
                  <li key={l.clave} className="px-4 py-4 flex gap-3">
                    <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-lg bg-feisen-azul-suave text-feisen-azul hidden sm:grid place-items-center"><Package size={20} /></span>
                    {editable ? (
                      <div className="flex-1 min-w-0 space-y-2">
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
                        <div className="grid grid-cols-[72px_minmax(0,1fr)_64px] sm:grid-cols-[80px_minmax(0,150px)_80px_minmax(0,1fr)_32px] gap-2 items-end">
                          <label><span className={etiqueta}>Cant.</span><input aria-label="Cantidad" className={`${campo} text-right tabular-nums`} inputMode="decimal" value={l.cantidad} onFocus={e => e.target.select()} onChange={e => cambiarLinea(l.clave, { cantidad: e.target.value })} /></label>
                          <label><span className={etiqueta}>Precio</span><input aria-label="Precio" className={`${campo} text-right tabular-nums`} inputMode="decimal" value={l.precio} onChange={e => cambiarLinea(l.clave, { precio: e.target.value })}
                            onBlur={e => e.target.value && cambiarLinea(l.clave, { precio: formatoEntrada(leerPesos(e.target.value)) })} /></label>
                          <label><span className={etiqueta}>Dto. %</span><input aria-label="Descuento en porcentaje" className={`${campo} text-right tabular-nums`} inputMode="decimal" placeholder="0" value={l.descuento} onChange={e => cambiarLinea(l.clave, { descuento: e.target.value })} /></label>
                          <div className="col-span-3 flex items-center justify-between sm:contents">
                            <span className="text-base sm:text-right tabular-nums font-semibold text-feisen-texto sm:py-2">{pesos(subtotal(l))}</span>
                            <button type="button" aria-label={`Quitar producto ${i + 1}`} className="p-3 sm:px-2 -mr-3 sm:mr-0 text-gray-400 hover:text-feisen-rojo" onClick={() => editar(() => setLineas(ls => ls.length > 1 ? ls.filter(x => x.clave !== l.clave) : [lineaVacia()]))}><Trash2 size={16} /></button>
                          </div>
                        </div>
                        {l.of_producto_id && <label className="block sm:max-w-[240px]"><span className={etiqueta}>Centro de costo</span>
                          <SelectorCentro centros={centros} valor={centroDe(l)} onCambiar={v => cambiarLinea(l.clave, { centro_costo: v })} /></label>}
                      </div>
                    ) : (
                      <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap justify-between gap-x-4 gap-y-1">
                        <div className="min-w-0"><p className="text-sm font-medium text-feisen-texto">{l.descripcion}</p>
                          <p className="text-xs text-feisen-texto-2 tabular-nums">{l.cantidad} × {pesos(leerPesos(l.precio))}{l.descuento ? ` − ${l.descuento} %` : ''}{l.centro_costo && ` · ${nombreCentro(l.centro_costo)}`}</p>
                          {aprobada && <p className={`text-xs ${falta(l) > 0 && !cerrada ? 'text-amber-700' : 'text-feisen-texto-2'}`}>{falta(l) <= 0 ? 'Despachado completo' : cerrada ? `Salieron ${textoCantidad(despachado[l.id] || 0)} de ${l.cantidad}; lo demás se cerró` : `Faltan por despachar ${textoCantidad(falta(l))} de ${l.cantidad}`}</p>}</div>
                        <span className="ml-auto shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-feisen-texto">{pesos(subtotal(l))}</span>
                      </div>)}
                  </li>
                )
              })}
            </ul>
            {editable && <div className="px-4 py-2 border-t border-feisen-borde-suave"><button type="button" className="text-sm font-medium text-feisen-azul inline-flex items-center gap-1 py-2" onClick={() => editar(() => setLineas(ls => [...ls, lineaVacia()]))}><Plus size={14} /> Agregar producto</button></div>}
          </section>

          {(editable || cab.notas) && <label className={`block ${tarjeta} p-4`}><span className={etiqueta}>Notas</span>
            {editable ? <textarea className={campo} rows={2} value={cab.notas} placeholder="Tiempo de entrega, forma de pago… (salen en el PDF)" onChange={e => editar(() => setCab(c => ({ ...c, notas: e.target.value })))} /> : <p className="text-sm text-feisen-texto whitespace-pre-wrap">{cab.notas}</p>}</label>}

          {orden && (
            <section className={tarjeta}>
              <h2 className="px-4 py-3 text-sm font-semibold text-feisen-texto border-b border-feisen-borde-suave">Orden de fabricación</h2>
              <Link to={`/of/ordenes?of=${orden.numero}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-feisen-fondo">
                <span className="text-feisen-texto inline-flex items-center gap-2"><Package size={18} className="text-feisen-azul" />{formatoOF(orden.numero)} <span className="text-feisen-texto-2">· promesa {fechaCorta(orden.fecha_promesa)}</span></span>
                <span className="font-medium text-feisen-texto">{ESTADO_OF[estadoOF(orden.items_of)]}</span></Link>
              {(distintas.length > 0 || sinCuadrar.length > 0 || !aprobada) && <div className="px-4 pb-3 text-xs text-amber-700 space-y-0.5">
                {!aprobada && <p>{cot.estado === 'perdida' ? 'La cotización se perdió y la OF sigue activa: cancélala en Órdenes si ya no va.' : 'La OF sigue activa en la planta mientras la cotización está abierta.'}</p>}
                {aprobada && distintas.map(d => <p key={d}>{d}. Corrige la OF en Órdenes.</p>)}
                {sinCuadrar.map(d => <p key={d}>{d}</p>)}
              </div>}
            </section>
          )}

          {remisiones.length > 0 && (
            <section className={tarjeta}>
              <h2 className="px-4 py-3 text-sm font-semibold text-feisen-texto border-b border-feisen-borde-suave">Remisiones</h2>
              <ul className="divide-y divide-feisen-borde-suave">{remisiones.map(r => (
                <li key={r.id}><Link to={`/contabilidad/remisiones?ver=${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-feisen-fondo">
                  <span className="text-feisen-texto inline-flex items-center gap-2"><Truck size={18} className="text-feisen-azul" />{numeroRM(r.numero)} <span className="text-feisen-texto-2">· {fechaCorta(r.fecha)}</span></span>
                  <span className="flex items-center gap-3">{r.estado === 'anulada' && <Etiqueta tono="rojo">Anulada</Etiqueta>}<span className="tabular-nums font-medium">{pesos(r.total)}</span></span></Link></li>))}</ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 min-w-0">
          <section className={`${tarjeta} p-4`}>
            <p className={etiqueta}>Total</p>
            <p className="text-[28px] leading-tight font-semibold tabular-nums text-feisen-azul break-words">{pesos(total)}</p>
            <div className="space-y-2 mt-4">
              <Aviso mensaje={error} />
              {editable && cambiada && problemas.length > 0 && usadas.length > 0 && <p className="text-xs text-amber-700">{problemas[0]}{problemas.length > 1 ? ` (y ${problemas.length - 1} más)` : ''}</p>}
              {editable && (cambiada
                ? <button type="button" className={`${botonPrincipal} ${ancho}`} disabled={trabajando || problemas.length > 0} onClick={alGuardar}>{trabajando ? 'Guardando…' : 'Guardar cotización'}</button>
                : <button type="button" className={`${botonPrincipal} ${ancho}`} disabled={trabajando} onClick={alAprobar}>{trabajando ? 'Un momento…' : 'Aprobar'}</button>)}
              {registra && porDespachar && <button type="button" className={`${botonPrincipal} ${ancho}`} onClick={() => setRemisionando(true)}><Truck size={16} /> Hacer remisión</button>}
              {registra && porDespachar && conRemision && <button type="button" className={`${botonSecundario} ${ancho}`} disabled={trabajando} onClick={() => setCerrando(true)}>Cerrar lo pendiente</button>}
              {cerrada && <p className="text-sm text-feisen-texto-2">Lo que faltaba se cerró: {cot.motivo_cierre}</p>}
              {registra && cerrada && incompleta && <button type="button" className={`${botonSecundario} ${ancho}`} disabled={trabajando} onClick={() => accion(async () => {
                const { error } = await cambiarCierre(null)
                if (error) throw error
                await cargar(); avisar('Lo que faltaba volvió a quedar por despachar')
              })}>Volver a dejarlo pendiente</button>}
              {cot && !cambiada && <button type="button" className={`${botonSecundario} ${ancho}`} disabled={!cliente} onClick={() => accion(() => descargarCotizacion(cot, cliente))}><FileDown size={16} /> Descargar PDF</button>}
              {registra && cot?.estado === 'abierta' && !cambiada && <button type="button" className={`${botonSecundario} ${ancho}`} disabled={trabajando} onClick={() => cambiarEstado('perdida', 'Marcada como perdida')}>Se perdió</button>}
              {registra && cot && ((aprobada && !conRemision) || cot.estado === 'perdida') && <button type="button" className={`${botonSecundario} ${ancho}`} disabled={trabajando} onClick={() => cambiarEstado('abierta', 'Cotización abierta de nuevo')}>Volver a abrir</button>}
            </div>
            <dl className="mt-4 pt-3 border-t border-feisen-borde-suave text-sm">
              {dato('Asesor', (nueva ? perfil?.nombre : cot.creador?.nombre) || '—')}
              {!editable && <>{dato('Nivel', nombreNivel(cab.nivel_precio))}{dato('Fecha', fechaCorta(cab.fecha))}</>}
              {!editable && cab.valida_hasta && dato('Válida hasta', fechaCorta(cab.valida_hasta))}
              {cot?.aprobada_at && dato('Aprobó', cot.aprobador?.nombre || '—')}
              {conRemision && !pagada && dato('Por cobrar', pesos(facturado - pagado))}
            </dl>
          </section>
          {cot && <Historial documento="cotizacion" id={cot.id} version={cot} puedeNota={registra} className={`${tarjeta} p-4`} />}
        </aside>
      </div>

      {creandoCliente && <Modal titulo="Nuevo cliente" onCerrar={() => setCreandoCliente(false)}>
        <FormTercero inicial={{ es_cliente: true }} onGuardado={async t => { await recargarTerceros(); editar(() => setCab(c => ({ ...c, tercero_id: t.id }))); setCreandoCliente(false); avisar(`Cliente ${t.nombre} creado`) }} /></Modal>}
      {completando && <Modal titulo="Datos del cliente" onCerrar={() => setCompletando(null)}>
        <FormTercero tercero={completando} onGuardado={async t => { await recargarTerceros(); setCompletando(null); avisar(`Datos de ${t.nombre} guardados`) }} /></Modal>}
      {aprobando && <AprobarConOF cotizacion={cot} cliente={cliente} lineas={lineasOF} orden={orden} onCerrar={() => setAprobando(false)}
        onListo={async r => { setAprobando(false); await cargar(); avisar(`Aprobada: ${formatoOF(r.numero)} ${{ creada: 'creada', actualizada: 'actualizada' }[r.accion] || 'queda como estaba'}`) }} />}
      {remisionando && <ModalRemision cotizacion={cot} lineas={lineasRemision.filter(l => l.falta > 0)} listo={listoPorLinea(lineasRemision, orden)} orden={orden} onCerrar={() => setRemisionando(false)}
        onListo={async () => { setRemisionando(false); await cargar(); avisar('Remisión hecha y contabilizada') }} />}
      {cerrando && <ModalMotivo titulo={`Cerrar lo pendiente de ${numeroCT(cot.numero)}`} boton="Cerrar lo pendiente" onCerrar={() => setCerrando(false)} onAnular={cambiarCierre}
        explicacion={`No se va a despachar: ${lineasRemision.filter(l => l.falta > 0).map(l => `${textoCantidad(l.falta)} × ${l.descripcion}`).join(', ')}. Lo que ya salió sigue igual.`}
        onListo={async () => { setCerrando(false); await cargar(); avisar('Lo pendiente quedó cerrado') }} />}
      {aviso}
    </div>
  )
}

// listo: { linea.id: unidades hechas en la OF que no han salido }, o null si no hay OF
function ModalRemision({ cotizacion, lineas, listo, orden, onCerrar, onListo }) {
  const [fecha, setFecha] = useState(hoy())
  const [plazo, setPlazo] = useState('0')
  const [notas, setNotas] = useState('')
  const [cant, setCant] = useState(() => Object.fromEntries(lineas.map(l => [l.id, listo?.[l.id] ? textoCantidad(listo[l.id]) : ''])))
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const borrador = useBorradorForm({
    clave: `remision:${cotizacion.id}`, form: { fecha, plazo, notas, cant }, base: JSON.stringify(lineas.map(l => [l.id, l.falta, listo?.[l.id]])),
    setForm: d => { setFecha(d.fecha); setPlazo(d.plazo); setNotas(d.notas); setCant(c => Object.fromEntries(Object.keys(c).map(k => [k, d.cant[k] ?? c[k]]))) },
  })
  const total = lineas.reduce((s, l) => s + subtotalLinea(leerCantidad(cant[l.id]), leerPesos(l.precio), leerCantidad(l.descuento)), 0)
  const pasada = lineas.find(l => leerCantidad(cant[l.id]) > l.falta)
  // Más de lo que la planta tiene hecho: se avisa, no se bloquea (pudo faltar registrar la fabricación)
  const sinHacer = l => !!listo && !esFlete(l.producto) && leerCantidad(cant[l.id]) > listo[l.id] && leerCantidad(cant[l.id]) <= l.falta
  const quedan = lineas.filter(l => l.falta > leerCantidad(cant[l.id]))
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
        <div className="flex items-center justify-between gap-3 -mb-2"><span className={etiqueta}>¿Cuánto sale hoy?</span>
          <button type="button" className="text-sm font-medium text-feisen-azul min-h-[44px] shrink-0" onClick={() => setCant(Object.fromEntries(lineas.map(l => [l.id, textoCantidad(l.falta)])))}>Sale todo</button></div>
        <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
          {lineas.map(l => (
            <li key={l.id} className="py-2 flex items-center gap-3">
              <div className="flex-1 min-w-0"><p className="text-sm text-feisen-texto">{l.descripcion}</p><p className={`text-xs ${leerCantidad(cant[l.id]) > l.falta ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>Faltan {textoCantidad(l.falta)}{listo && !esFlete(l.producto) ? ` · ya hechas sin salir: ${textoCantidad(listo[l.id])}` : ''}</p>
                {sinHacer(l) && <p className="text-xs text-amber-700">La {formatoOF(orden.numero)} no tiene tantas hechas. Revisa antes de cobrarlas.</p>}</div>
              <input aria-label={`Cantidad que se despacha de ${l.descripcion}`} className={`${campo} !w-20 text-right tabular-nums`} inputMode="decimal" placeholder="0" value={cant[l.id]} onFocus={e => e.target.select()} onChange={e => setCant(c => ({ ...c, [l.id]: e.target.value }))} />
            </li>))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Fecha</span><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></label>
          <label className="block"><span className={etiqueta}>Plazo (días)</span><input className={campo} inputMode="numeric" value={plazo} onFocus={e => e.target.select()} onChange={e => setPlazo(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <span className="text-xs text-feisen-texto-2">{dias ? `Vence el ${fechaCorta(vence)}` : 'De contado'}</span></label>
        </div>
        <label className="block"><span className={etiqueta}>Notas</span><textarea rows={2} className={campo} value={notas} placeholder="Referencias, color, orden de compra… (salen en el PDF)" onChange={e => setNotas(e.target.value)} /></label>
        <Aviso mensaje={error} />
        {total > 0 && !pasada && <p className="text-sm text-feisen-texto-2">{quedan.length ? `Entrega parcial. Queda pendiente: ${quedan.map(l => `${textoCantidad(l.falta - leerCantidad(cant[l.id]))} × ${l.producto || l.descripcion}`).join(', ')}.` : 'Con esta remisión el pedido queda completo.'}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg font-semibold tabular-nums text-feisen-texto">{pesos(total)}</span>
          <button type="button" className={botonPrincipal} disabled={trabajando || total <= 0 || !!pasada || !fecha} onClick={hacer}>{trabajando ? 'Contabilizando…' : 'Hacer remisión'}</button>
        </div>
      </div>
    </Modal>
  )
}

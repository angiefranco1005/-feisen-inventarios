import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { BODEGA_FUNDICION_ID, CAT_MATERIA_PRIMA_FUNDICION_ID, nombreBodega } from '../../utils/bodegasCatalogo'
import { coincideBusqueda, sinTildes } from '../../utils/busqueda'
import {
  ClipboardList, ChevronRight, Search, Plus, AlertTriangle, TrendingUp, Calendar,
  Pencil, XCircle, X, Check, Clock, Trash2, RotateCcw,
} from '../shared/iconos'
import Modal from '../shared/Modal'
import { useBorrador, useBorradorForm, nuevoId } from '../../hooks/useBorrador'
import AvisoBorrador, { RetomarBorrador } from '../shared/AvisoBorrador'
import { EncabezadoPagina, Segmentado, Contador, PanelLateral, useAviso, useAtajoBuscar } from '../shared/ui'
import { SelectorPieza } from './CrearOrdenMoldeo'
import { crearPiezaFundicion, normalizarNombrePieza } from '../../utils/piezasFundicion'
import { cargarMoldeadores, nombreCanonico, fueraDeLista } from '../../utils/moldeadores'

function numOrden(n) { return `ORD-MOL-${String(n).padStart(4, '0')}` }
function fmtFecha(f) {
  if (!f) return '—'
  const [y, m, d] = f.split('-')
  return `${d}/${m}/${y}`
}
function hoyCol() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}
const kg = n => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 })
const decimal = v => parseFloat(String(v ?? '').replace(',', '.')) || 0

// Número consecutivo de salida del usuario (SAL-iniciales-0001), igual que en Registrar fundida
async function generarNumSalida(perfil) {
  const iniciales = (perfil?.nombre || 'USR').trim().split(/\s+/).map(n => n.charAt(0).toUpperCase()).join('')
  const pre = `SAL-${iniciales}-`
  const { data: last } = await supabase
    .from('movimientos').select('numero').like('numero', `${pre}%`)
    .order('numero', { ascending: false }).limit(1).maybeSingle()
  const n = last?.numero ? parseInt(last.numero.replace(pre, ''), 10) || 0 : 0
  return `${pre}${String(n + 1).padStart(4, '0')}`
}

// Arenas de moldeo = materia prima de la bodega Fundición cuyo nombre dice ARENA (decisión de Angie, 11/11/2026).
// Desde el 11/12/2026 (pedido de Fundición) también los demás materiales de la mezcla de moldeo:
// CARBÓN MOLIDO, BENTONITA y CAOLÍN. El carbón coke NO: ese se gasta en el horno (fundida).
// Su consumo se anota en el avance del día y sale del stock como consumo (sin bodega destino),
// con referencia ORD-MOL-xxxx y la fecha del avance.
const MOTIVO_ARENA = 'Consumo arena moldeo'
// Corregir un avance ya guardado: la arena no se revierte (solo ADMIN puede), se ajusta la diferencia con
// otro movimiento de la misma referencia y fecha: salida si se gastó más, entrada (devolución) si menos.
const MOTIVO_ARENA_CORR = 'Corrección consumo arena moldeo'
const num = n => Number(n || 0).toLocaleString('es-CO')

// Días que lleva abierta una orden (desde su fecha hasta hoy en Colombia)
function diasDesde(fecha) {
  if (!fecha) return 0
  const ms = new Date(`${hoyCol()}T00:00:00`) - new Date(`${fecha}T00:00:00`)
  return Math.max(0, Math.round(ms / 86400000))
}
// Una orden en curso con más de estos días se resalta arriba
const DIAS_ALERTA = 7

const claseInput = 'w-full border border-feisen-borde rounded-lg px-3 min-h-[44px] text-sm bg-white focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave'
const claseSecundario = 'inline-flex items-center justify-center gap-1.5 border border-feisen-borde rounded-lg px-3 min-h-[40px] text-sm font-medium text-feisen-texto bg-white hover:bg-feisen-fondo transition-colors'
const claseEtiqueta = 'text-[11px] font-semibold uppercase tracking-wide text-gray-400'

// Barra de progreso fina (un solo color: azul = avance)
function BarraProgreso({ pct }) {
  return (
    <div className="w-full bg-feisen-borde-suave rounded-full h-1.5 overflow-hidden">
      <div className="h-full rounded-full bg-feisen-azul transition-all motion-reduce:transition-none" style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  )
}

function BadgeEstado({ estado }) {
  const [clase, texto] =
    estado === 'cancelado'  ? ['bg-gray-100 text-gray-500', 'Cancelada']
    : estado === 'completado' ? ['bg-feisen-borde-suave text-feisen-texto-2', 'Completada']
    : ['bg-feisen-azul-suave text-feisen-azul', 'En curso']
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${clase}`}>{texto}</span>
}

function BadgeAtencion({ children, icono: Icono = AlertTriangle }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap bg-amber-50 text-amber-700">
      <Icono size={12} /> {children}
    </span>
  )
}

function Avatar({ nombre, chico = false }) {
  const sin = nombre === 'Sin asignar'
  return (
    <span className={`rounded-full grid place-items-center shrink-0 font-semibold
      ${chico ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm'}
      ${sin ? 'bg-gray-100 text-gray-400' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
      {sin ? '?' : nombre.charAt(0).toUpperCase()}
    </span>
  )
}

function Cifra({ etiqueta, valor, detalle }) {
  return (
    <div className="min-w-0">
      <p className={claseEtiqueta}>{etiqueta}</p>
      <p className="text-xl font-semibold text-feisen-texto tabular-nums mt-0.5 truncate">{valor}</p>
      {detalle && <p className="text-xs text-feisen-texto-2 tabular-nums truncate">{detalle}</p>}
    </div>
  )
}

// Cálculos de una orden a partir de sus piezas y los avances cargados (mismas fórmulas de siempre)
function resumenOrden(orden, avOrden, stOrden) {
  const completada = orden.estado === 'completado'
  const piezas     = orden.ordenes_moldeo_piezas || []

  const totalPlaneado  = piezas.reduce((s, p) => s + Number(p.cantidad_planeada || 0), 0)
  const totalMoldeado  = piezas.reduce((s, p) => s + (avOrden[p.id]?.total || 0), 0)
  const pctAvance      = totalPlaneado > 0 ? Math.round((totalMoldeado / totalPlaneado) * 100) : 0
  const hayStockAlerta = !completada && piezas.some(p => {
    const stock     = stOrden[p.item_id] ?? null
    const pendiente = Number(p.cantidad_planeada || 0) - (avOrden[p.id]?.total || 0)
    return stock !== null && stock < pendiente && pendiente > 0
  })

  // Datos por moldeador
  const porMoldeador = {}
  piezas.forEach(p => {
    const k    = p.asignado_a?.trim() || 'Sin asignar'
    const peso = Number(p.items?.peso_unitario || 0)
    if (!porMoldeador[k]) porMoldeador[k] = { piezas: [], plan: 0, moldeado: 0, kg: 0 }
    const av = avOrden[p.id]?.total || 0
    porMoldeador[k].piezas.push({ ...p, avance: av, peso })
    porMoldeador[k].plan     += Number(p.cantidad_planeada || 0)
    porMoldeador[k].moldeado += av
    porMoldeador[k].kg       += av * peso
  })

  // Historial diario global (todas las piezas, agrupado por fecha)
  const historialPorFecha = {}
  piezas.forEach(p => {
    const nombre = p.items?.nombre || '—'
    const mol    = p.asignado_a?.trim() || 'Sin asignar'
    const peso   = Number(p.items?.peso_unitario || 0)
    ;(avOrden[p.id]?.dias || []).forEach(d => {
      if (!historialPorFecha[d.fecha]) historialPorFecha[d.fecha] = []
      historialPorFecha[d.fecha].push({ pieza: nombre, moldeador: mol, cantidad: d.cantidad, kg: d.cantidad * peso })
    })
  })
  const fechasDesc = Object.keys(historialPorFecha).sort((a, b) => b.localeCompare(a))
  const kgMoldeados = Object.values(porMoldeador).reduce((s, d) => s + d.kg, 0)

  return { totalPlaneado, totalMoldeado, pctAvance, hayStockAlerta, porMoldeador, historialPorFecha, fechasDesc, kgMoldeados }
}

export default function ListaOrdenesMoldeo() {
  const navigate  = useNavigate()
  const { perfil } = useAuth()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [aviso, avisar] = useAviso()

  const [ordenes,      setOrdenes]      = useState([])
  const [cargando,     setCargando]     = useState(true)
  const [expandido,    setExpandido]    = useState(null)
  const [busqueda,     setBusqueda]     = useState('')
  const [fundBodegaId, setFundBodegaId] = useState(null)

  // { [ordenId]: { [piezaId]: { total, dias:[{fecha,cant}] } } }
  const [avancesData,  setAvancesData]  = useState({})
  // { [ordenId]: { [itemId]: stock } }
  const [stockData,    setStockData]    = useState({})

  // Panel avance diario
  const [panelAvance,  setPanelAvance]  = useState({})
  // Corregir el avance de un día ya guardado: { ordenId, fecha, piezas:{id:str}, arenas:{id:str}, basePiezas, baseArenas }
  const [corr,         setCorr]         = useState(null)
  const [guardandoCorr, setGuardandoCorr] = useState(false)
  const [errorCorr,    setErrorCorr]    = useState('')
  const [filtroMold,   setFiltroMold]   = useState({})  // { [ordenId]: clave del moldeador | '' (todos) } en el avance del día
  const [buscaAv,      setBuscaAv]      = useState({})  // { [ordenId]: texto } buscador de piezas en el avance del día
  const [avanceHoy,    setAvanceHoy]    = useState({})  // { [ordenId]: { [piezaId]: string } }
  const [fechaAvance,  setFechaAvance]  = useState({})
  const [guardandoAv,  setGuardandoAv]  = useState(null)
  const [errorAv,      setErrorAv]      = useState({})
  // Arenas: catálogo, kg digitados en el avance y consumo ya registrado por orden
  const [arenas,       setArenas]       = useState([])  // [{ id, nombre, unidad_medida, precio_costo, stock }]
  const [arenaHoy,     setArenaHoy]     = useState({})  // { [ordenId]: { [itemId]: string } }
  const [arenaData,    setArenaData]    = useState({})  // { [ordenId]: [{ item_id, fecha, cantidad }] }
  // Orden cuyo descuento de arenas ya se guardó pero falló el avance de piezas: al reintentar no se repite
  const [arenaYaGuardada, setArenaYaGuardada] = useState({})

  // Vista dentro de la orden abierta: 'pieza' | 'moldeador' | 'historial'
  const [vistaAbierta, setVistaAbierta] = useState({})
  // Vista de orden completada: 'pieza' | 'moldeador'
  const [vistaOrden,   setVistaOrden]   = useState({})

  // Cancelar
  const [confirmCancelar,   setConfirmCancelar]   = useState(null)
  const [cancelando,        setCancelando]        = useState(false)
  // Editar
  const [editModal,         setEditModal]         = useState(null)
  const [editForm,          setEditForm]          = useState({ fecha: '', piezas: [] })
  const [editGuardando,     setEditGuardando]     = useState(false)
  const [msgEdit,           setMsgEdit]           = useState('')
  const [editItems,         setEditItems]         = useState([])    // catálogo de piezas de Fundición para agregar
  const [editNuevaItem,     setEditNuevaItem]     = useState(null)
  const [editNuevaCant,     setEditNuevaCant]     = useState('')
  // Moldeador de la pieza que se agrega (11/12/2026, pedido de Fundición: no se agrega sin moldeador)
  const [editNuevaMold,     setEditNuevaMold]     = useState('')
  const [moldeadoresLista,  setMoldeadoresLista]  = useState([])
  const [editAddErr,        setEditAddErr]        = useState('')   // error del recuadro Agregar pieza
  const [editCrear,         setEditCrear]         = useState(null)  // { nombre, peso } pieza nueva que no existe
  const [editCreando,       setEditCreando]       = useState(false)
  const [editSelKey,        setEditSelKey]        = useState(0)     // reinicia el buscador al agregar
  const [repartir,          setRepartir]          = useState(null)  // { clave, cantidad, moldeador } línea que se reparte
  // Filtro por estado (chips): 'todas' (sin canceladas, como antes) | 'pendiente' | 'completado' | 'cancelado'
  const [filtroEstado,      setFiltroEstado]      = useState('todas')

  useEffect(() => { cargar() }, [])

  // Borrador automático del avance del día (hooks/useBorrador.js): uno por orden, el de la que está abierta
  const abiertaId = ordenes.find(o => o.id === expandido && o.estado === 'pendiente')?.id
  const conAlgo = t => Object.values(t || {}).some(v => String(v ?? '').trim())
  const borradorAv = useBorrador({
    clave: abiertaId ? `moldeo-avance:${abiertaId}` : null,
    datos: { fecha: fechaAvance[abiertaId] || hoyCol(), piezas: avanceHoy[abiertaId] || {}, arenas: arenaHoy[abiertaId] || {}, arenaGuardada: !!arenaYaGuardada[abiertaId] },
    hayDatos: conAlgo(avanceHoy[abiertaId]) || conAlgo(arenaHoy[abiertaId]),
    alRecuperar: d => {
      setFechaAvance(p => ({ ...p, [abiertaId]: d.fecha })); setAvanceHoy(p => ({ ...p, [abiertaId]: d.piezas })); setArenaHoy(p => ({ ...p, [abiertaId]: d.arenas }))
      setArenaYaGuardada(p => ({ ...p, [abiertaId]: d.arenaGuardada })); setPanelAvance(p => ({ ...p, [abiertaId]: true }))
      return d.arenaGuardada ? ['La arena ya quedó descontada: al guardar solo faltan las piezas.'] : []
    },
    alDescartar: () => limpiarAvance(abiertaId),
    yaGuardado: async id => {
      const { data, error } = await supabase.from('ordenes_moldeo_avances').select('id').eq('id', id).limit(1)
      if (error) throw error
      return data.length > 0
    },
  })
  function limpiarAvance(id) {
    setAvanceHoy(p => ({ ...p, [id]: {} })); setArenaHoy(p => ({ ...p, [id]: {} }))
    setArenaYaGuardada(p => ({ ...p, [id]: false })); setFechaAvance(p => ({ ...p, [id]: undefined }))
  }

  // Borrador de la edición de la orden. Lo moldeado no se guarda: se consulta de nuevo. Si se cerró a mitad
  // del guardado, las líneas que ya quedaron (o ya se quitaron) se reconocen por su id.
  const enOrden = new Set((editModal?.ordenes_moldeo_piezas || []).map(p => p.id))
  const borradorEd = useBorradorForm({
    clave: editModal ? `moldeo-editar:${editModal.id}` : null, editando: true,
    form: { fecha: editForm.fecha, piezas: editForm.piezas.map(({ moldeado: _, ...p }) => p) },
    setForm: d => setEditForm(prev => ({
      fecha: d.fecha,
      piezas: d.piezas.map(p => ({ ...p, id: p.id || (enOrden.has(p.clave) ? p.clave : null) })).filter(p => !p.id || enOrden.has(p.id))
        .map(p => ({ ...p, moldeado: prev.piezas.find(x => x.id && x.id === p.id)?.moldeado || 0 })),
    })),
  })
  // Corrección de un día: solo lo escrito; lo que había antes se toma siempre de lo guardado
  const borradorCorr = useBorradorForm({
    clave: corr ? `moldeo-corregir:${corr.ordenId}:${corr.fecha}` : null, editando: true,
    form: corr && { piezas: corr.piezas, arenas: corr.arenas }, setForm: d => setCorr(c => c && ({ ...c, ...d })),
  })

  async function cargar() {
    setCargando(true)
    const [{ data: bods }, { data: ords }] = await Promise.all([
      supabase.from('bodegas').select('id').eq('id', BODEGA_FUNDICION_ID).maybeSingle(),
      supabase.from('ordenes_moldeo')
        .select(`
          id, numero, fecha, tipo, estado, created_at,
          ordenes_moldeo_piezas(
            id, item_id, cantidad_planeada, asignado_a,
            cantidad_conforme, cantidad_nc, motivo_nc,
            items(id, nombre, precio_costo, peso_unitario)
          ),
          ordenes_moldeo_maquinas(
            cantidad_maquinas,
            paquetes(nombre)
          )
        `)
        .order('created_at', { ascending: false })
    ])
    setFundBodegaId(bods?.id || null)
    setOrdenes(ords || [])
    setCargando(false)
    cargarArenas()
  }

  async function cargarArenas() {
    const { data: its } = await supabase.from('items')
      .select('id, nombre, unidad_medida, precio_costo, categoria_id')
      .eq('bodega_id', BODEGA_FUNDICION_ID).eq('activo', true)
      .or('nombre.ilike.%arena%,nombre.ilike.carb%molido%,nombre.ilike.%bentonit%,nombre.ilike.%caol%')
      .order('nombre')
    const lista = (its || []).filter(i => i.categoria_id === CAT_MATERIA_PRIMA_FUNDICION_ID)
    if (lista.length === 0) { setArenas([]); return }
    const { data: st } = await supabase.from('stock')
      .select('item_id, cantidad_actual').in('item_id', lista.map(i => i.id)).eq('bodega_id', BODEGA_FUNDICION_ID)
    const stMap = Object.fromEntries((st || []).map(s => [s.item_id, Number(s.cantidad_actual ?? 0)]))
    setArenas(lista.map(i => ({ ...i, stock: stMap[i.id] ?? 0 })))
  }

  async function cargarAvancesYStock(orden, bodegaId) {
    const piezas   = orden.ordenes_moldeo_piezas || []
    const piezaIds = piezas.map(p => p.id)
    const itemIds  = piezas.map(p => p.item_id)

    const arenaIds = arenas.map(a => a.id)
    const [{ data: avData }, { data: stData }, { data: arData }] = await Promise.all([
      piezaIds.length > 0
        ? supabase.from('ordenes_moldeo_avances')
            .select('orden_pieza_id, fecha, cantidad_moldeada')
            .in('orden_pieza_id', piezaIds)
            .order('fecha')
        : { data: [] },
      itemIds.length > 0 && bodegaId
        ? supabase.from('stock')
            .select('item_id, cantidad_actual')
            .in('item_id', itemIds)
            .eq('bodega_id', bodegaId)
        : { data: [] },
      arenaIds.length > 0
        ? supabase.from('movimientos')
            .select('item_id, cantidad, fecha_movimiento, tipo')
            .eq('referencia', numOrden(orden.numero)).in('tipo', ['salida', 'entrada']).eq('revertido', false)
            .in('item_id', arenaIds)
        : { data: [] },
    ])

    const avMap = {}
    for (const a of (avData || [])) {
      if (!avMap[a.orden_pieza_id]) avMap[a.orden_pieza_id] = { total: 0, dias: [] }
      avMap[a.orden_pieza_id].total += a.cantidad_moldeada
      avMap[a.orden_pieza_id].dias.push({ fecha: a.fecha, cantidad: a.cantidad_moldeada })
    }
    const stMap = {}
    for (const s of (stData || [])) stMap[s.item_id] = s.cantidad_actual ?? 0

    setAvancesData(prev => ({ ...prev, [orden.id]: avMap }))
    setStockData(prev => ({ ...prev, [orden.id]: stMap }))
    setArenaData(prev => ({ ...prev, [orden.id]: (arData || []).map(m => ({ item_id: m.item_id, fecha: m.fecha_movimiento, cantidad: (m.tipo === 'entrada' ? -1 : 1) * Number(m.cantidad || 0) })) }))
  }

  async function toggle(orden) {
    const id = orden.id
    setCorr(null)
    if (expandido === id) { setExpandido(null); return }
    setExpandido(id)
    if (!avancesData[id]) await cargarAvancesYStock(orden, fundBodegaId)
  }

  // ── Inputs avance diario ───────────────────────────────────────────────────
  function setAv(ordenId, piezaId, val) {
    setAvanceHoy(prev => ({
      ...prev, [ordenId]: { ...(prev[ordenId] || {}), [piezaId]: val }
    }))
  }
  function getAv(ordenId, piezaId) { return avanceHoy[ordenId]?.[piezaId] ?? '' }

  function setArena(ordenId, itemId, val) {
    setArenaHoy(prev => ({ ...prev, [ordenId]: { ...(prev[ordenId] || {}), [itemId]: val } }))
  }
  function getArena(ordenId, itemId) { return arenaHoy[ordenId]?.[itemId] ?? '' }

  async function guardarAvance(orden) {
    setErrorAv(prev => ({ ...prev, [orden.id]: '' }))
    const fecha  = fechaAvance[orden.id] || hoyCol()
    const piezas = orden.ordenes_moldeo_piezas || []
    const rows   = piezas
      .map(p => ({ pieza: p, cant: Number(getAv(orden.id, p.id) || 0) }))
      .filter(r => r.cant > 0)
    const filasArena = arenaYaGuardada[orden.id] ? [] : arenas
      .map(a => ({ arena: a, cant: decimal(getArena(orden.id, a.id)) }))
      .filter(r => r.cant > 0)

    if (rows.length === 0 && filasArena.length === 0) {
      setErrorAv(prev => ({ ...prev, [orden.id]: 'Ingresa al menos una cantidad de piezas o los kg de arena usados.' }))
      return
    }
    // La arena ya no es obligatoria (11/12/2026, pedido de Fundición): no siempre se usan todas, o ninguna
    if (arenas.some(a => decimal(getArena(orden.id, a.id)) < 0)) {
      setErrorAv(prev => ({ ...prev, [orden.id]: 'Los kg de arena no pueden ser negativos.' }))
      return
    }
    setGuardandoAv(orden.id)
    let arenaOk = false
    const id = borradorAv.idParaGuardar()
    const conId = filas => filas.map((f, i) => ({ ...f, id: i ? crypto.randomUUID() : id }))
    try {
      // ¿El intento anterior sí quedó y solo se perdió la respuesta? Entonces no se repite
      const [{ data: avPrevio, error: e1 }, { data: arPrevia, error: e2 }] = await Promise.all([
        supabase.from('ordenes_moldeo_avances').select('id').eq('id', id).limit(1),
        supabase.from('movimientos').select('id').eq('id', id).limit(1),
      ])
      if (e1 || e2) throw e1 || e2
      const faltaArena = filasArena.length > 0 && !arPrevia.length
      const faltanPiezas = rows.length > 0 && !avPrevio.length
      // 1. Arenas: revisar stock y descontar (una sola inserción: se guardan todas o ninguna)
      if (faltaArena) {
        const { data: st, error: errSt } = await supabase.from('stock')
          .select('item_id, cantidad_actual').in('item_id', filasArena.map(r => r.arena.id)).eq('bodega_id', BODEGA_FUNDICION_ID)
        if (errSt) throw errSt
        const faltan = filasArena.filter(r => Number(st?.find(x => x.item_id === r.arena.id)?.cantidad_actual ?? 0) < r.cant)
        if (faltan.length > 0) {
          setErrorAv(prev => ({ ...prev, [orden.id]: 'No hay suficiente arena en la bodega Fundición: ' + faltan.map(r =>
            `${r.arena.nombre} (necesitas ${kg(r.cant)} kg, hay ${kg(st?.find(x => x.item_id === r.arena.id)?.cantidad_actual)} kg)`).join('; ') + '.' }))
          return
        }
        const numSal = await generarNumSalida(perfil)
        const cc     = await nombreBodega(BODEGA_FUNDICION_ID, 'FUNDICIÓN') // nombre actual de la bodega
        const { error: errAr } = await supabase.from('movimientos').insert(
          conId(filasArena.map(r => ({
            numero:                numSal,
            tipo:                  'salida',
            item_id:               r.arena.id,
            bodega_origen_id:      BODEGA_FUNDICION_ID,
            bodega_destino_id:     null,
            cantidad:              r.cant,
            precio_costo_snapshot: r.arena.precio_costo || 0,
            centro_costo:          cc,
            usuario_id:            perfil.id,
            referencia:            numOrden(orden.numero),
            fecha_movimiento:      fecha,
            motivo:                MOTIVO_ARENA,
            foto_remision_url: null, destino: null,
            numero_of: null, serial_motor: null, cliente: null, proveedor: null,
          })))
        )
        if (errAr) throw errAr
        arenaOk = true
        setArenaYaGuardada(prev => ({ ...prev, [orden.id]: true }))
      }

      // 2. Avance de piezas
      if (faltanPiezas) {
        const { error } = await supabase.from('ordenes_moldeo_avances').insert(
          conId(rows.map(r => ({
            orden_pieza_id:    r.pieza.id,
            fecha,
            cantidad_moldeada: r.cant,
            registrado_por_id: perfil?.id || null,
          })))
        )
        if (error) throw error
      }
      borradorAv.borrar()
      limpiarAvance(orden.id)
      setPanelAvance(prev => ({ ...prev, [orden.id]: false }))
      await Promise.all([cargarAvancesYStock(orden, fundBodegaId), cargarArenas()])
      avisar(`Avance registrado en ${numOrden(orden.numero)}`)
    } catch (e) {
      setErrorAv(prev => ({ ...prev, [orden.id]: 'Error: ' + e.message +
        (arenaOk ? '. La arena ya quedó descontada: al reintentar solo se guardan las piezas.' : '') }))
    } finally {
      setGuardandoAv(null)
    }
  }

  // ── Corregir el avance de un día ─────────────────────────────────────────────
  function abrirCorreccion(orden, fecha) {
    const avOrden = avancesData[orden.id] || {}
    const basePiezas = {}
    for (const p of (orden.ordenes_moldeo_piezas || [])) {
      basePiezas[p.id] = (avOrden[p.id]?.dias || []).filter(d => d.fecha === fecha).reduce((s, d) => s + Number(d.cantidad || 0), 0)
    }
    const baseArenas = {}
    for (const m of (arenaData[orden.id] || [])) if (m.fecha === fecha) baseArenas[m.item_id] = (baseArenas[m.item_id] || 0) + m.cantidad
    const txt = n => (n > 0 ? String(Math.round(n * 1000) / 1000) : '')
    setErrorCorr('')
    setCorr({
      ordenId: orden.id, fecha, basePiezas, baseArenas,
      piezas: Object.fromEntries(Object.entries(basePiezas).map(([k, v]) => [k, txt(v)])),
      arenas: Object.fromEntries(arenas.map(a => [a.id, txt(baseArenas[a.id] || 0)])),
    })
  }

  async function guardarCorreccion(orden) {
    if (!corr) return
    setErrorCorr('')
    const fecha = corr.fecha
    const nuevasP = Object.fromEntries(Object.keys(corr.basePiezas).map(id => [id, Number(corr.piezas[id] || 0)]))
    const nuevasA = Object.fromEntries(arenas.map(a => [a.id, decimal(corr.arenas[a.id])]))
    if (Object.values(nuevasP).some(v => v < 0 || !Number.isFinite(v)) || Object.values(nuevasA).some(v => v < 0)) {
      setErrorCorr('Las cantidades no pueden ser negativas.'); return
    }
    const deltasA = arenas
      .map(a => ({ arena: a, delta: Math.round((nuevasA[a.id] - (corr.baseArenas[a.id] || 0)) * 1000) / 1000 }))
      .filter(d => d.delta !== 0)
    const cambiosP = Object.keys(nuevasP).filter(id => nuevasP[id] !== (corr.basePiezas[id] || 0))
    if (!deltasA.length && !cambiosP.length) { setCorr(null); return }

    setGuardandoCorr(true)
    try {
      // 1. Arena: solo la diferencia. Si sube, revisar que alcance el stock.
      if (deltasA.length) {
        const suben = deltasA.filter(d => d.delta > 0)
        if (suben.length) {
          const { data: st, error: errSt } = await supabase.from('stock')
            .select('item_id, cantidad_actual').in('item_id', suben.map(d => d.arena.id)).eq('bodega_id', BODEGA_FUNDICION_ID)
          if (errSt) throw errSt
          const faltan = suben.filter(d => Number(st?.find(x => x.item_id === d.arena.id)?.cantidad_actual ?? 0) < d.delta)
          if (faltan.length) {
            setErrorCorr('No hay suficiente arena en la bodega Fundición para el aumento: ' + faltan.map(d =>
              `${d.arena.nombre} (faltan ${kg(d.delta)} kg más, hay ${kg(st?.find(x => x.item_id === d.arena.id)?.cantidad_actual)} kg)`).join('; ') + '.')
            return
          }
        }
        const numSal = await generarNumSalida(perfil)
        const cc     = await nombreBodega(BODEGA_FUNDICION_ID, 'FUNDICIÓN')
        const { error: errAr } = await supabase.from('movimientos').insert(deltasA.map(d => ({
          numero:                numSal,
          tipo:                  d.delta > 0 ? 'salida' : 'entrada',
          item_id:               d.arena.id,
          bodega_origen_id:      d.delta > 0 ? BODEGA_FUNDICION_ID : null,
          bodega_destino_id:     d.delta > 0 ? null : BODEGA_FUNDICION_ID,
          cantidad:              Math.abs(d.delta),
          precio_costo_snapshot: d.arena.precio_costo || 0,
          centro_costo:          cc,
          usuario_id:            perfil.id,
          referencia:            numOrden(orden.numero),
          fecha_movimiento:      fecha,
          motivo:                `${MOTIVO_ARENA_CORR} del ${fmtFecha(fecha)}`,
          foto_remision_url: null, destino: null,
          numero_of: null, serial_motor: null, cliente: null, proveedor: null,
        })))
        if (errAr) throw errAr
        // Ya quedó: si algo falla después y se reintenta, no se vuelve a mover la arena
        setCorr(c => c && ({ ...c, baseArenas: { ...c.baseArenas, ...Object.fromEntries(deltasA.map(d => [d.arena.id, nuevasA[d.arena.id]])) } }))
      }
      // 2. Piezas: el avance de ese día para cada pieza cambiada se reemplaza por el nuevo valor
      for (const id of cambiosP) {
        const { error: eDel } = await supabase.from('ordenes_moldeo_avances').delete().eq('orden_pieza_id', id).eq('fecha', fecha)
        if (eDel) throw eDel
        if (nuevasP[id] > 0) {
          const { error: eIns } = await supabase.from('ordenes_moldeo_avances').insert({
            orden_pieza_id: id, fecha, cantidad_moldeada: nuevasP[id], registrado_por_id: perfil?.id || null,
          })
          if (eIns) throw eIns
        }
        setCorr(c => c && ({ ...c, basePiezas: { ...c.basePiezas, [id]: nuevasP[id] } }))
      }
      borradorCorr.borrar()
      setCorr(null)
      await Promise.all([cargarAvancesYStock(orden, fundBodegaId), cargarArenas()])
      avisar(`Avance del ${fmtFecha(fecha)} corregido en ${numOrden(orden.numero)}`)
    } catch (e) {
      setErrorCorr('No se guardó todo: ' + (e.message || String(e)) + '. Lo que ya quedó no se repite al reintentar.')
    } finally {
      setGuardandoCorr(false)
    }
  }

  // ── Cancelar orden ────────────────────────────────────────────────────────────
  async function cancelarOrden(orden) {
    setCancelando(true)
    await supabase.from('ordenes_moldeo').update({ estado: 'cancelado' }).eq('id', orden.id)
    setOrdenes(prev => prev.map(o => o.id === orden.id ? { ...o, estado: 'cancelado' } : o))
    setCancelando(false)
    setConfirmCancelar(null)
    setExpandido(null)
    avisar(`${numOrden(orden.numero)} quedó cancelada`)
  }

  // ── Editar orden ──────────────────────────────────────────────────────────────
  // Se puede cambiar la fecha, la cantidad y el moldeador de cada pieza, agregar piezas (o crear una
  // nueva) y quitar piezas. Una pieza que ya tiene avance diario NO se puede quitar ni bajar de lo
  // moldeado: al borrar la línea la base borra su avance (y con él los kg del moldeador en la nómina).
  async function abrirEdicion(orden) {
    const piezasOrden = orden.ordenes_moldeo_piezas || []
    setEditForm({
      fecha: orden.fecha || '',
      piezas: piezasOrden.map(p => ({
        clave: p.id, id: p.id, item_id: p.item_id,
        nombre: p.items?.nombre || '',
        cantidad_planeada: String(p.cantidad_planeada || ''),
        planOriginal: Number(p.cantidad_planeada) || 0,
        asignado_a: p.asignado_a || '',
        asignadoOriginal: p.asignado_a || '',
        moldeado: avancesData[orden.id]?.[p.id]?.total || 0,
        quitar: false,
      })),
    })
    setMsgEdit(''); setEditNuevaItem(null); setEditNuevaCant(''); setEditNuevaMold(''); setEditAddErr(''); setEditCrear(null); setRepartir(null)
    setEditModal(orden)
    cargarMoldeadores().then(setMoldeadoresLista)
    // Lo moldeado se consulta de nuevo (puede no estar cargado o haber cambiado)
    const ids = piezasOrden.map(p => p.id)
    const [{ data: av }, { data: its }] = await Promise.all([
      ids.length ? supabase.from('ordenes_moldeo_avances').select('orden_pieza_id, cantidad_moldeada').in('orden_pieza_id', ids) : { data: [] },
      supabase.from('items').select('id, nombre, peso_unitario').eq('bodega_id', BODEGA_FUNDICION_ID).eq('activo', true).order('nombre'),
    ])
    const mold = {}
    for (const a of (av || [])) mold[a.orden_pieza_id] = (mold[a.orden_pieza_id] || 0) + Number(a.cantidad_moldeada || 0)
    setEditForm(prev => ({ ...prev, piezas: prev.piezas.map(p => p.id ? { ...p, moldeado: mold[p.id] || 0 } : p) }))
    setEditItems(its || [])
  }

  // Mínimo de una línea: no se puede bajar de lo ya moldeado. Si ya se moldeó MÁS de lo planeado (pasa),
  // el mínimo es lo planeado que tenía (se puede dejar igual o subir, no bajar).
  const minimoDe = p => p.id ? Math.min(p.moldeado || 0, p.planOriginal ?? (p.moldeado || 0)) : 0
  const pendienteDe = p => Math.max(0, (Number(p.cantidad_planeada) || 0) - (p.moldeado || 0))

  function agregarEnEdicion(item, cant, moldeador) {
    const n = Number(cant) || 0
    const mold = String(moldeador ?? '').trim()
    if (!item || !(n > 0)) { setEditAddErr('Elige la pieza y escribe una cantidad mayor que cero.'); return }
    if (!mold) { setEditAddErr(`Escribe el moldeador que hará ${item.nombre}.`); return }
    if (fueraDeLista(moldeadoresLista, [mold]).length) { setEditAddErr(`"${mold}" no está en la lista de moldeadores de RRHH: elígelo de la lista (o escribe EXTERNO).`); return }
    setEditForm(prev => ({
      ...prev,
      piezas: [...prev.piezas, {
        clave: nuevoId(), id: null, item_id: item.id, nombre: item.nombre,
        cantidad_planeada: String(n), asignado_a: nombreCanonico(moldeadoresLista, mold), moldeado: 0, quitar: false,
      }],
    }))
    setEditNuevaItem(null); setEditNuevaCant(''); setEditNuevaMold(''); setMsgEdit(''); setEditAddErr(''); setEditSelKey(k => k + 1)
  }

  async function crearEnEdicion() {
    setEditCreando(true); setMsgEdit('')
    try {
      const it = await crearPiezaFundicion({ nombre: editCrear?.nombre, peso: editCrear?.peso, bodegaId: BODEGA_FUNDICION_ID, conocidos: editItems })
      setEditItems(prev => prev.some(i => i.id === it.id) ? prev : [...prev, it].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
      if (Number(editNuevaCant) > 0 && editNuevaMold.trim()) agregarEnEdicion(it, editNuevaCant, editNuevaMold)
      else setEditNuevaItem(it)
      setEditCrear(null)
    } catch (e) {
      setMsgEdit(e.message || String(e))
    } finally {
      setEditCreando(false)
    }
  }

  async function guardarEdicion() {
    setMsgEdit('')
    const quedan  = editForm.piezas.filter(p => !p.quitar)
    const quitar  = editForm.piezas.filter(p => p.quitar && p.id)
    if (!editForm.fecha) { setMsgEdit('Elige la fecha de la orden.'); return }
    if (quedan.length === 0) { setMsgEdit('La orden debe quedar con al menos una pieza. Si ya no va, usa "Cancelar orden".'); return }
    for (const p of quedan) {
      const n = Number(p.cantidad_planeada) || 0
      if (!(n > 0)) { setMsgEdit(`"${p.nombre}": la cantidad debe ser mayor que cero (o quita la pieza).`); return }
      if (n < minimoDe(p)) { setMsgEdit(`"${p.nombre}": ya tiene ${p.moldeado} moldeadas; la cantidad no puede quedar en menos de ${minimoDe(p)}.`); return }
      if (!p.id && !String(p.asignado_a || '').trim()) { setMsgEdit(`"${p.nombre}" es nueva en la orden: asígnale el moldeador antes de guardar.`); return }
    }
    // Un solo nombre por moldeador (lista de RRHH o EXTERNO): se revisan las líneas nuevas o con el moldeador cambiado
    const fuera = fueraDeLista(moldeadoresLista, quedan.filter(p => !p.id || p.asignado_a !== p.asignadoOriginal).map(p => p.asignado_a))
    if (fuera.length) { setMsgEdit(`No está en la lista de moldeadores de RRHH: ${fuera.join(', ')}. Elígelo de la lista (o escribe EXTERNO).`); return }
    setEditGuardando(true)
    try {
      // Revisar en la base que las piezas a quitar sigan sin avance (alguien pudo registrarlo mientras tanto)
      if (quitar.length) {
        const { data: av, error: eAv } = await supabase.from('ordenes_moldeo_avances')
          .select('orden_pieza_id').in('orden_pieza_id', quitar.map(p => p.id)).limit(1)
        if (eAv) throw eAv
        if ((av || []).length) {
          const p = quitar.find(x => x.id === av[0].orden_pieza_id)
          throw new Error(`"${p?.nombre}" ya tiene avance registrado; no se puede quitar. Recarga la orden.`)
        }
      }
      const { error: e1 } = await supabase.from('ordenes_moldeo').update({ fecha: editForm.fecha }).eq('id', editModal.id)
      if (e1) throw e1
      for (const p of quedan.filter(x => x.id)) {
        const { error: e2 } = await supabase.from('ordenes_moldeo_piezas').update({
          cantidad_planeada: Number(p.cantidad_planeada) || 0,
          asignado_a: nombreCanonico(moldeadoresLista, p.asignado_a) || null,
        }).eq('id', p.id)
        if (e2) throw e2
      }
      if (quitar.length) {
        const { error: e3 } = await supabase.from('ordenes_moldeo_piezas').delete().in('id', quitar.map(p => p.id))
        if (e3) throw e3
      }
      const nuevas = quedan.filter(x => !x.id)
      if (nuevas.length) {
        const { data: ins, error: e4 } = await supabase.from('ordenes_moldeo_piezas').insert(nuevas.map(p => ({
          id: p.clave, orden_id: editModal.id, item_id: p.item_id,
          cantidad_planeada: Number(p.cantidad_planeada) || 0, asignado_a: nombreCanonico(moldeadoresLista, p.asignado_a) || null,
        }))).select('id')
        if (e4) throw e4
        // Si algo falla después y se reintenta, estas líneas ya no se vuelven a insertar
        const idsNuevos = (ins || []).map(r => r.id)
        setEditForm(prev => ({ ...prev, piezas: prev.piezas.map(p => idsNuevos.includes(p.clave) ? { ...p, id: p.clave } : p) }))
      }
      const cambios = [quitar.length && `${quitar.length} quitada${quitar.length > 1 ? 's' : ''}`, nuevas.length && `${nuevas.length} agregada${nuevas.length > 1 ? 's' : ''}`].filter(Boolean).join(', ')
      avisar(`Cambios guardados en ${numOrden(editModal.numero)}${cambios ? ` (${cambios})` : ''}`)
      borradorEd.borrar()
      setEditModal(null)
      setAvancesData(prev => { const c = { ...prev }; delete c[editModal.id]; return c })
      await cargar()
      if (expandido) {
        const { data: o } = await supabase.from('ordenes_moldeo').select('id, ordenes_moldeo_piezas(id, item_id)').eq('id', editModal.id).maybeSingle()
        if (o) cargarAvancesYStock({ ...editModal, ordenes_moldeo_piezas: o.ordenes_moldeo_piezas || [] }, fundBodegaId)
      }
    } catch (e) {
      setMsgEdit('No se guardó: ' + (e.message || String(e)))
    } finally {
      setEditGuardando(false)
    }
  }

  function setPieza(clave, campo, val) {
    setEditForm(prev => ({
      ...prev,
      piezas: prev.piezas.map(p => p.clave === clave ? { ...p, [campo]: val } : p),
    }))
  }
  // Repartir: parte de la cantidad de una línea pasa a otro moldeador (línea nueva de la misma pieza).
  // También es la forma de cambiar de moldeador una pieza que ya tiene moldeadas: lo moldeado se queda
  // a nombre de quien lo hizo y lo que falta pasa al nuevo.
  function aplicarRepartir() {
    const orig = editForm.piezas.find(p => p.clave === repartir?.clave)
    if (!orig) { setRepartir(null); return }
    const total = Number(orig.cantidad_planeada) || 0
    const pendiente = pendienteDe(orig)
    const n = Number(repartir.cantidad) || 0
    const quien = nombreCanonico(moldeadoresLista, repartir.moldeador)
    if (!(n > 0)) { setMsgEdit(`"${orig.nombre}": escribe cuántas piezas hará el otro moldeador.`); return }
    if (!quien) { setMsgEdit('Escribe a qué moldeador pasan las piezas.'); return }
    if (fueraDeLista(moldeadoresLista, [quien]).length) { setMsgEdit(`"${quien}" no está en la lista de moldeadores de RRHH: elígelo de la lista (o escribe EXTERNO).`); return }
    setEditForm(prev => {
      const piezas = []
      for (const p of prev.piezas) {
        if (p.clave !== orig.clave) { piezas.push(p); continue }
        // Línea sin moldeadas que pasa completa: basta con cambiar el moldeador
        if (!p.moldeado && n >= total) { piezas.push({ ...p, asignado_a: quien, cantidad_planeada: String(n) }); continue }
        // Lo que falta por moldear se descuenta de la original; si pide más, se suma a la orden
        piezas.push({ ...p, cantidad_planeada: String(total - Math.min(n, pendiente)) })
        piezas.push({
          clave: nuevoId(), id: null, item_id: p.item_id, nombre: p.nombre,
          cantidad_planeada: String(n), asignado_a: quien, moldeado: 0, quitar: false, repartida: true,
        })
      }
      return { ...prev, piezas }
    })
    setRepartir(null); setMsgEdit('')
  }

  function quitarEnEdicion(p) {
    if (!p.id) { setEditForm(prev => ({ ...prev, piezas: prev.piezas.filter(x => x.clave !== p.clave) })); return }
    setPieza(p.clave, 'quitar', !p.quitar)
  }

  // ── Búsqueda y filtros ────────────────────────────────────────────────────────
  // Palabras sueltas, sin importar tildes ni orden: N°, fecha, pieza, máquina o moldeador
  const coincide = o => {
    if (!busqueda.trim()) return true
    const texto = [
      numOrden(o.numero), String(o.numero), fmtFecha(o.fecha),
      ...(o.ordenes_moldeo_piezas || []).map(p => `${p.items?.nombre || ''} ${p.asignado_a || ''}`),
      ...(o.ordenes_moldeo_maquinas || []).map(m => m.paquetes?.nombre || ''),
    ].join(' ')
    return coincideBusqueda(texto, busqueda)
  }
  const buscadas = ordenes.filter(coincide)
  const conteos = {
    todas:      buscadas.filter(o => o.estado !== 'cancelado').length,
    pendiente:  buscadas.filter(o => o.estado === 'pendiente').length,
    completado: buscadas.filter(o => o.estado === 'completado').length,
    cancelado:  buscadas.filter(o => o.estado === 'cancelado').length,
  }
  const filtradas = buscadas.filter(o =>
    filtroEstado === 'todas' ? o.estado !== 'cancelado' : o.estado === filtroEstado)

  // Excepciones arriba: órdenes en curso que llevan muchos días abiertas (las más viejas primero)
  const esVieja   = o => o.estado === 'pendiente' && diasDesde(o.fecha) > DIAS_ALERTA
  const atencion  = filtradas.filter(esVieja).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))
  const enCurso   = filtradas.filter(o => o.estado !== 'completado' && o.estado !== 'cancelado' && !esVieja(o))
  const completas = filtradas.filter(o => o.estado === 'completado')
  const canceladas = filtradas.filter(o => o.estado === 'cancelado')
  const secciones = [
    { clave: 'atencion', titulo: 'Requieren atención', nota: `en curso hace más de ${DIAS_ALERTA} días`, lista: atencion },
    { clave: 'curso', titulo: 'En curso', lista: enCurso },
    { clave: 'completas', titulo: 'Completadas', lista: completas },
    { clave: 'canceladas', titulo: 'Canceladas', lista: canceladas },
  ].filter(s => s.lista.length > 0)

  const abierta = expandido ? ordenes.find(o => o.id === expandido) : null
  const totalPendientes = ordenes.filter(o => o.estado === 'pendiente').length

  const chips = [
    ['todas', 'Todas'], ['pendiente', 'En curso'], ['completado', 'Completadas'], ['cancelado', 'Canceladas'],
  ]

  // ── Fila de la lista (tarjeta en celular) ─────────────────────────────────────
  function filaOrden(orden) {
    const cancelada  = orden.estado === 'cancelado'
    const piezas     = orden.ordenes_moldeo_piezas || []
    const maquinas   = orden.ordenes_moldeo_maquinas || []
    const cargada    = !!avancesData[orden.id]
    const r          = resumenOrden(orden, avancesData[orden.id] || {}, stockData[orden.id] || {})
    const dias       = diasDesde(orden.fecha)
    const textoMaq   = maquinas.length > 0
      ? maquinas.map(m => `${m.cantidad_maquinas} × ${m.paquetes?.nombre || '—'}`).join(', ')
      : 'Piezas sueltas'
    const activa = expandido === orden.id
    return (
      <li key={orden.id}>
        <button type="button" onClick={() => toggle(orden)} aria-current={activa ? 'true' : undefined}
          className={`w-full text-left flex items-center gap-3 px-4 py-3 min-h-[64px] transition-colors
            ${activa ? 'bg-feisen-azul-suave/60' : 'hover:bg-feisen-fondo'}`}>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-mono text-sm font-semibold ${cancelada ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>
                {numOrden(orden.numero)}
              </span>
              <BadgeEstado estado={orden.estado} />
              {esVieja(orden) && <BadgeAtencion icono={Clock}>Abierta hace {dias} días</BadgeAtencion>}
              {r.hayStockAlerta && !cancelada && <BadgeAtencion>Stock bajo</BadgeAtencion>}
            </div>
            <p className="text-xs text-feisen-texto-2 mt-1 truncate">
              {fmtFecha(orden.fecha)} · {piezas.length} {piezas.length === 1 ? 'pieza' : 'piezas'} · {textoMaq}
            </p>
            {orden.estado === 'pendiente' && cargada && r.totalMoldeado > 0 && (
              <div className="flex items-center gap-2 mt-2 max-w-[260px]">
                <BarraProgreso pct={r.pctAvance} />
                <span className="text-xs text-feisen-texto-2 tabular-nums w-9 text-right shrink-0">{r.pctAvance}%</span>
              </div>
            )}
          </div>
          <div className="text-right shrink-0">
            <p className={`text-sm font-semibold tabular-nums ${cancelada ? 'text-gray-400' : 'text-feisen-texto'}`}>{num(r.totalPlaneado)}</p>
            <p className="text-[11px] text-gray-400">planeadas</p>
          </div>
          <ChevronRight size={16} className="text-gray-400 shrink-0" />
        </button>
      </li>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {aviso}
      <EncabezadoPagina modulo="Fundición" titulo="Órdenes de moldeo"
        subtitulo={totalPendientes > 0
          ? `${totalPendientes} en curso · registra aquí el avance diario de cada moldeador.`
          : 'Lo que se va a moldear, quién lo moldea y cuánto lleva.'}>
        <button type="button" onClick={() => navigate('/moldeo/nueva')}
          className="inline-flex items-center gap-1.5 bg-feisen-azul text-white rounded-lg px-4 min-h-[44px] text-sm font-semibold hover:opacity-90 active:scale-[.98] transition">
          <Plus size={16} /> Nueva orden
        </button>
      </EncabezadoPagina>

      {!cargando && (
        <RetomarBorrador prefijo="moldeo-avance:" abierto={!!expandido}
          texto={c => { const o = ordenes.find(x => `moldeo-avance:${x.id}` === c && x.estado === 'pendiente'); return o ? `Avance de ${numOrden(o.numero)} a medias` : null }}
          onAbrir={c => toggle(ordenes.find(x => `moldeo-avance:${x.id}` === c))} />
      )}
      {!cargando && (
        <RetomarBorrador prefijo="moldeo-editar:" abierto={!!editModal}
          texto={c => { const o = ordenes.find(x => `moldeo-editar:${x.id}` === c && x.estado === 'pendiente'); return o ? `Cambios a ${numOrden(o.numero)} sin guardar` : null }}
          onAbrir={c => abrirEdicion(ordenes.find(x => `moldeo-editar:${x.id}` === c))} />
      )}

      {/* Búsqueda y filtros */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input ref={buscarRef} type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar por N°, fecha, pieza, máquina o moldeador…" aria-label="Buscar órdenes"
            className="w-full border border-feisen-borde rounded-lg pl-10 pr-10 min-h-[44px] text-sm bg-white focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave" />
          {busqueda
            ? <button type="button" onClick={() => setBusqueda('')} aria-label="Borrar búsqueda"
                className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-gray-400 hover:text-feisen-texto"><X size={16} /></button>
            : <kbd className="hidden lg:block absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-gray-400 border border-feisen-borde rounded px-1.5">/</kbd>}
        </div>
        <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-0.5 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:mx-0 sm:px-0">
          {chips.map(([k, t]) => {
            const activo = filtroEstado === k
            if (k === 'cancelado' && conteos.cancelado === 0 && !activo) return null
            return (
              <button key={k} type="button" aria-pressed={activo} onClick={() => setFiltroEstado(k)}
                className={`shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full text-sm font-medium border transition-colors
                  ${activo ? 'bg-feisen-texto text-white border-feisen-texto' : 'bg-white text-feisen-texto-2 border-feisen-borde hover:bg-feisen-fondo'}`}>
                {t} <span className={`tabular-nums ${activo ? 'text-white/70' : 'text-gray-400'}`}>{conteos[k]}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Lista */}
      {cargando && ordenes.length === 0 ? (
        <div className="bg-white border border-feisen-borde rounded-xl divide-y divide-feisen-borde-suave" aria-busy="true">
          {[0, 1, 2].map(i => (
            <div key={i} className="px-4 py-4 space-y-2 animate-pulse motion-reduce:animate-none">
              <div className="h-3.5 w-40 bg-feisen-borde-suave rounded" />
              <div className="h-3 w-64 max-w-full bg-feisen-borde-suave rounded" />
            </div>
          ))}
        </div>
      ) : secciones.length === 0 ? (
        <div className="bg-white border border-feisen-borde rounded-xl text-center px-6 py-14">
          <ClipboardList size={32} className="mx-auto mb-3 text-gray-300" />
          {busqueda.trim() ? (
            <>
              <p className="font-medium text-feisen-texto">Nada coincide con “{busqueda.trim()}”</p>
              <p className="text-sm text-feisen-texto-2 mt-1">Busca por número (ORD-MOL-0012), una palabra de la pieza, la máquina o el moldeador.</p>
            </>
          ) : ordenes.length === 0 ? (
            <>
              <p className="font-medium text-feisen-texto">Aún no hay órdenes de moldeo</p>
              <p className="text-sm text-feisen-texto-2 mt-1 max-w-sm mx-auto">
                Crea la primera con “Nueva orden”: eliges las máquinas a producir y el sistema calcula las piezas a moldear.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-feisen-texto">No hay órdenes {filtroEstado === 'pendiente' ? 'en curso' : filtroEstado === 'completado' ? 'completadas' : filtroEstado === 'cancelado' ? 'canceladas' : 'con este filtro'}</p>
              <p className="text-sm text-feisen-texto-2 mt-1">Prueba con “Todas”.</p>
            </>
          )}
        </div>
      ) : secciones.map(sec => (
        <section key={sec.clave} className="space-y-1.5">
          <h2 className={`text-xs font-semibold px-0.5 ${sec.clave === 'atencion' ? 'text-amber-700' : 'text-feisen-texto-2'}`}>
            {sec.titulo} <span className="font-normal text-gray-400">· {sec.lista.length}{sec.nota ? ` · ${sec.nota}` : ''}</span>
          </h2>
          <ul className={`bg-white border rounded-xl overflow-hidden divide-y divide-feisen-borde-suave
            ${sec.clave === 'atencion' ? 'border-amber-200' : 'border-feisen-borde'} ${sec.clave === 'canceladas' ? 'opacity-75' : ''}`}>
            {sec.lista.map(filaOrden)}
          </ul>
        </section>
      ))}

      {!cargando && filtradas.length > 0 && (
        <p className="text-xs text-gray-400 text-right tabular-nums">
          Mostrando {filtradas.length} de {ordenes.length} {ordenes.length === 1 ? 'orden' : 'órdenes'}
        </p>
      )}

      {/* ── Panel de detalle ─────────────────────────────────────────────────── */}
      {abierta && detalleOrden(abierta)}

      {/* ── Modal confirmar cancelación ──────────────────────────────────────── */}
      {confirmCancelar && (
        <Modal titulo="Cancelar orden" onCerrar={() => setConfirmCancelar(null)}>
          <div className="space-y-4">
            <p className="text-sm text-feisen-texto">
              ¿Cancelar <span className="font-mono font-semibold">{numOrden(confirmCancelar.numero)}</span>?
              La orden quedará como <b>cancelada</b>: no se borra del historial y deja de aparecer en curso.
            </p>
            <div className="flex gap-3">
              <button type="button" onClick={() => setConfirmCancelar(null)}
                className="flex-1 border border-feisen-borde rounded-lg min-h-[44px] text-sm font-medium text-feisen-texto-2 hover:bg-feisen-fondo">
                No, volver
              </button>
              <button type="button" onClick={() => cancelarOrden(confirmCancelar)} disabled={cancelando}
                className="flex-1 bg-feisen-rojo text-white rounded-lg min-h-[44px] text-sm font-semibold disabled:opacity-60 active:scale-[.98] transition">
                {cancelando ? 'Cancelando…' : 'Sí, cancelar orden'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal editar orden ───────────────────────────────────────────────── */}
      {editModal && (
        <Modal titulo={`Editar ${numOrden(editModal.numero)}`} onCerrar={() => setEditModal(null)}>
          <div className="space-y-4">
            <AvisoBorrador borrador={borradorEd} />

            <label className="block">
              <span className="text-xs font-medium text-feisen-texto-2 block mb-1">Fecha de la orden</span>
              <input type="date" value={editForm.fecha}
                onChange={e => setEditForm(prev => ({ ...prev, fecha: e.target.value }))}
                className={claseInput} />
            </label>

            {/* Agregar pieza (arriba, para que la lista de opciones caiga sobre las piezas) */}
            <div className="rounded-lg border border-feisen-borde-suave bg-feisen-fondo p-3 space-y-2">
              <p className="text-xs font-medium text-feisen-texto-2">Agregar pieza</p>
              <SelectorPieza key={editSelKey} value={editNuevaItem?.nombre || ''} onChange={setEditNuevaItem} items={editItems}
                placeholder="Buscar pieza…" onCrear={nombre => { setMsgEdit(''); setEditCrear({ nombre: normalizarNombrePieza(nombre), peso: '' }) }} />
              {editCrear && (
                <div className="rounded-lg border border-feisen-azul/40 bg-white p-3 space-y-2">
                  <p className="text-sm font-medium text-feisen-texto">Crear pieza nueva</p>
                  <input type="text" value={editCrear.nombre} aria-label="Nombre de la pieza nueva"
                    onChange={e => setEditCrear(c => ({ ...c, nombre: e.target.value.toUpperCase() }))} className={claseInput} />
                  <input type="text" inputMode="decimal" value={editCrear.peso} placeholder="Peso de una pieza en kg (opcional)"
                    aria-label="Peso de una pieza en kg" onChange={e => setEditCrear(c => ({ ...c, peso: e.target.value }))}
                    className={`${claseInput} tabular-nums`} />
                  <p className="text-xs text-feisen-texto-2">Queda en Fundición › Material fundido hierro. Si no sabes el peso, se pide en la Recogida.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setEditCrear(null)} disabled={editCreando}
                      className="flex-1 border border-feisen-borde rounded-lg min-h-[44px] text-sm font-medium text-feisen-texto-2 hover:bg-feisen-fondo">Cancelar</button>
                    <button type="button" onClick={crearEnEdicion} disabled={editCreando}
                      className="flex-1 bg-feisen-azul text-white rounded-lg min-h-[44px] text-sm font-semibold disabled:opacity-60">
                      {editCreando ? 'Creando…' : 'Crear pieza'}
                    </button>
                  </div>
                </div>
              )}
              <input type="text" value={editNuevaMold} placeholder="Moldeador *" list="moldeadores-edicion"
                aria-label="Moldeador de la pieza a agregar" onChange={e => setEditNuevaMold(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && agregarEnEdicion(editNuevaItem, editNuevaCant, editNuevaMold)}
                className={claseInput} />
              <datalist id="moldeadores-edicion">{moldeadoresLista.map(n => <option key={n} value={n} />)}</datalist>
              <div className="flex gap-2">
                <input type="number" inputMode="numeric" min="1" value={editNuevaCant} placeholder="Cantidad"
                  aria-label="Cantidad de la pieza a agregar" onChange={e => setEditNuevaCant(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && agregarEnEdicion(editNuevaItem, editNuevaCant, editNuevaMold)}
                  className={`${claseInput} tabular-nums`} />
                <button type="button" onClick={() => agregarEnEdicion(editNuevaItem, editNuevaCant, editNuevaMold)}
                  className="shrink-0 inline-flex items-center gap-1.5 border border-feisen-azul text-feisen-azul bg-white rounded-lg px-4 min-h-[44px] text-sm font-semibold hover:bg-feisen-azul-suave">
                  <Plus size={16} /> Agregar
                </button>
              </div>
              {editAddErr && <p role="alert" className="text-xs text-feisen-rojo">{editAddErr}</p>}
            </div>

            {editForm.piezas.length > 0 && (
              <div>
                <p className="text-xs font-medium text-feisen-texto-2 mb-1">
                  Piezas · {editForm.piezas.filter(p => !p.quitar).length}
                  {editForm.piezas.some(p => p.quitar) && <span className="text-feisen-rojo"> · {editForm.piezas.filter(p => p.quitar).length} por quitar</span>}
                </p>
                <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
                  {editForm.piezas.map(p => (
                    <li key={p.clave} className={`py-3 space-y-2 ${p.quitar ? 'opacity-60' : ''}`}>
                      <div className="flex items-start gap-2">
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium break-words ${p.quitar ? 'line-through text-feisen-texto-2' : 'text-feisen-texto'}`}>{p.nombre}</p>
                          <p className="text-xs mt-0.5">
                            {!p.id && <span className="text-feisen-azul font-medium">{p.repartida ? 'Repartida a otro moldeador' : 'Nueva en esta orden'}</span>}
                            {p.id && p.moldeado > 0 && <span className="text-feisen-texto-2">{p.moldeado} ya moldeadas · no se puede quitar</span>}
                            {p.quitar && <span className="text-feisen-rojo font-medium">Se quitará al guardar</span>}
                          </p>
                        </div>
                        {p.moldeado > 0 ? null : (
                          <button type="button" onClick={() => quitarEnEdicion(p)}
                            aria-label={p.quitar ? `No quitar ${p.nombre}` : `Quitar ${p.nombre}`}
                            className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 min-h-[40px] text-sm font-medium ${p.quitar ? 'text-feisen-azul hover:bg-feisen-azul-suave' : 'text-feisen-rojo hover:bg-feisen-rojo-suave'}`}>
                            {p.quitar ? <><RotateCcw size={15} /> Deshacer</> : <><Trash2 size={15} /> Quitar</>}
                          </button>
                        )}
                      </div>
                      {!p.quitar && (
                        <div className="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-2 sm:items-end">
                          <div>
                            <span className="text-[11px] text-feisen-texto-2 block mb-0.5">Cantidad planeada{minimoDe(p) > 0 ? ` (mín. ${minimoDe(p)})` : ''}</span>
                            <Contador valor={p.cantidad_planeada} min={minimoDe(p)} onCambiar={v => setPieza(p.clave, 'cantidad_planeada', v)}
                              etiqueta={`Cantidad planeada de ${p.nombre}`} />
                          </div>
                          <label className="block">
                            <span className="text-[11px] text-feisen-texto-2 block mb-0.5">Moldeador asignado</span>
                            <input type="text" value={p.asignado_a} list="moldeadores-edicion"
                              onChange={e => setPieza(p.clave, 'asignado_a', e.target.value)}
                              readOnly={p.moldeado > 0 && perfil?.rol !== 'ADMIN'}
                              placeholder="Nombre del moldeador" className={`${claseInput} read-only:bg-feisen-fondo read-only:text-feisen-texto-2`} />
                          </label>
                        </div>
                      )}
                      {!p.quitar && p.moldeado > 0 && (
                        <p className="text-xs text-feisen-texto-2">
                          Las {p.moldeado} moldeadas quedan a nombre de {p.asignado_a || 'quien las hizo'}. Para que otro moldeador siga con el resto, usa “Repartir”.
                        </p>
                      )}
                      {!p.quitar && (Number(p.cantidad_planeada) || 0) > 0 && (
                        repartir?.clave === p.clave ? (
                          <div className="rounded-lg border border-feisen-azul/40 bg-feisen-azul-suave/40 p-3 space-y-2">
                            <p className="text-sm font-medium text-feisen-texto">Pasar piezas a otro moldeador</p>
                            <div className="flex gap-2">
                              <input type="number" inputMode="numeric" min="1" value={repartir.cantidad}
                                onChange={e => setRepartir(r => ({ ...r, cantidad: e.target.value }))}
                                aria-label={`Cuántas piezas de ${p.nombre} pasan a otro moldeador`}
                                className={`${claseInput} w-24 shrink-0 tabular-nums`} />
                              <input type="text" value={repartir.moldeador} placeholder="Otro moldeador" list="moldeadores-edicion"
                                onChange={e => setRepartir(r => ({ ...r, moldeador: e.target.value }))}
                                aria-label="Moldeador que hará esas piezas" className={claseInput} />
                            </div>
                            <p className="text-xs text-feisen-texto-2">
                              {pendienteDe(p) > 0
                                ? `Faltan ${pendienteDe(p)} por moldear en esta línea: se descuentan de aquí. Si pones más, se suman a la orden.`
                                : `Esta línea ya está completa (${p.moldeado} moldeadas): las piezas se suman a la orden para el otro moldeador.`}
                              {' '}Cada moldeador queda en su línea, con su avance.
                            </p>
                            <div className="flex gap-2">
                              <button type="button" onClick={() => setRepartir(null)}
                                className="flex-1 border border-feisen-borde bg-white rounded-lg min-h-[40px] text-sm font-medium text-feisen-texto-2">Cancelar</button>
                              <button type="button" onClick={aplicarRepartir}
                                className="flex-1 bg-feisen-azul text-white rounded-lg min-h-[40px] text-sm font-semibold">Repartir</button>
                            </div>
                          </div>
                        ) : (
                          <button type="button"
                            onClick={() => { setMsgEdit(''); setRepartir({ clave: p.clave, cantidad: pendienteDe(p) > 0 ? String(Math.ceil(pendienteDe(p) / 2)) : '', moldeador: '' }) }}
                            className="text-sm font-medium text-feisen-azul hover:underline min-h-[36px]">
                            Repartir con otro moldeador
                          </button>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {msgEdit && (
              <div role="alert" className="flex items-start gap-2 bg-feisen-rojo-suave text-feisen-rojo rounded-lg px-3 py-2.5 text-sm">
                <AlertTriangle size={16} className="shrink-0 mt-px" /> {msgEdit}
              </div>
            )}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setEditModal(null)}
                className="flex-1 border border-feisen-borde rounded-lg min-h-[44px] text-sm font-medium text-feisen-texto-2 hover:bg-feisen-fondo">
                Cancelar
              </button>
              <button type="button" onClick={guardarEdicion} disabled={editGuardando}
                className="flex-1 bg-feisen-azul text-white rounded-lg min-h-[44px] text-sm font-semibold disabled:opacity-60 active:scale-[.98] transition">
                {editGuardando ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )

  // ── Detalle de la orden en el panel lateral ────────────────────────────────────
  function detalleOrden(orden) {
    const completada = orden.estado === 'completado'
    const cancelada  = orden.estado === 'cancelado'
    const piezas     = orden.ordenes_moldeo_piezas || []
    const maquinas   = orden.ordenes_moldeo_maquinas || []
    const cargada    = !!avancesData[orden.id]
    const avOrden    = avancesData[orden.id] || {}
    const stOrden    = stockData[orden.id]   || {}
    const r          = resumenOrden(orden, avOrden, stOrden)
    const registrando = !completada && !cancelada && !!panelAvance[orden.id]
    // Arena consumida en la orden: total, por arena y por fecha
    const consArena  = arenaData[orden.id] || []
    const nombreArena = id => arenas.find(a => a.id === id)?.nombre || 'Arena'
    const totalArena = consArena.reduce((s, m) => s + m.cantidad, 0)
    const arenaPorItem = {}
    const arenaPorFecha = {}
    consArena.forEach(m => {
      arenaPorItem[m.item_id] = (arenaPorItem[m.item_id] || 0) + m.cantidad
      const dia = (arenaPorFecha[m.fecha] ||= [])
      const ya = dia.find(x => x.item_id === m.item_id)   // neto del día por arena (consumo − correcciones)
      if (ya) ya.cantidad += m.cantidad; else dia.push({ ...m })
    })
    for (const f of Object.keys(arenaPorFecha)) {
      arenaPorFecha[f] = arenaPorFecha[f].filter(x => Math.abs(x.cantidad) > 0.0001)
      if (!arenaPorFecha[f].length) delete arenaPorFecha[f]
    }
    const fechasHistorial = [...new Set([...r.fechasDesc, ...Object.keys(arenaPorFecha)])].sort((a, b) => b.localeCompare(a))
    const resumenArena = totalArena > 0 && (
      <p className="text-xs text-feisen-texto-2 tabular-nums">
        <span className="font-medium text-feisen-texto">Arena usada: {kg(totalArena)} kg</span>
        {' · '}{Object.entries(arenaPorItem).map(([id, c]) => `${nombreArena(id)} ${kg(c)}`).join(' · ')}
      </p>
    )

    const encabezado = (
      <div className="space-y-1.5">
        <h3 className={`font-mono text-base font-semibold ${cancelada ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>{numOrden(orden.numero)}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <BadgeEstado estado={orden.estado} />
          <span className="inline-flex items-center gap-1 text-xs text-feisen-texto-2"><Calendar size={13} /> {fmtFecha(orden.fecha)}</span>
          {esVieja(orden) && <BadgeAtencion icono={Clock}>Abierta hace {diasDesde(orden.fecha)} días</BadgeAtencion>}
        </div>
        {!completada && !cancelada && (
          <div className="flex flex-wrap gap-2 pt-1.5">
            <button type="button" onClick={() => abrirEdicion(orden)} className={claseSecundario}>
              <Pencil size={14} /> Editar
            </button>
            <button type="button" onClick={() => setConfirmCancelar(orden)}
              className={`${claseSecundario} text-feisen-rojo hover:bg-feisen-rojo-suave`}>
              <XCircle size={14} /> Cancelar orden
            </button>
          </div>
        )}
      </div>
    )

    return (
      <PanelLateral etiqueta={`Detalle de ${numOrden(orden.numero)}`} onCerrar={() => { setExpandido(null); setCorr(null) }} encabezado={encabezado}>
        {maquinas.length > 0 && (
          <section>
            <h4 className={`${claseEtiqueta} mb-1.5`}>Máquinas</h4>
            <div className="flex flex-wrap gap-1.5">
              {maquinas.map((m, i) => (
                <span key={i} className="bg-feisen-azul-suave text-feisen-azul text-xs font-medium px-2 py-0.5 rounded-md tabular-nums">
                  {m.cantidad_maquinas} × {m.paquetes?.nombre}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* ══ ORDEN EN CURSO (o cancelada sin completar) ══ */}
        {!completada && !cargada && (
          <p className="text-sm text-feisen-texto-2 py-6 text-center" aria-busy="true">Cargando avance…</p>
        )}

        {!completada && cargada && !registrando && (
          <>
            <section className="space-y-2">
              <div className="grid grid-cols-3 gap-3">
                <Cifra etiqueta="Moldeadas" valor={num(r.totalMoldeado)} detalle={`de ${num(r.totalPlaneado)}`} />
                <Cifra etiqueta="Avance" valor={`${r.pctAvance}%`} />
                <Cifra etiqueta="Kg" valor={kg(r.kgMoldeados)} detalle="moldeados" />
              </div>
              <BarraProgreso pct={r.pctAvance} />
              {resumenArena}
              {r.hayStockAlerta && !cancelada && (
                <p className="flex items-start gap-1.5 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  <AlertTriangle size={14} className="shrink-0 mt-px" />
                  Hay piezas con stock en bodega menor a lo que falta por moldear.
                </p>
              )}
            </section>

            <Segmentado valor={vistaAbierta[orden.id] || 'pieza'}
              onCambiar={v => setVistaAbierta(prev => ({ ...prev, [orden.id]: v }))}
              opciones={[{ valor: 'pieza', texto: 'Por pieza' }, { valor: 'moldeador', texto: 'Por moldeador' }, { valor: 'historial', texto: 'Historial' }]} />

            {/* Vista: Por pieza */}
            {(vistaAbierta[orden.id] || 'pieza') === 'pieza' && (
              <ul className="divide-y divide-feisen-borde-suave -mt-1">
                {piezas.map(p => {
                  const av        = avOrden[p.id]?.total || 0
                  const plan      = Number(p.cantidad_planeada || 0)
                  const pendiente = Math.max(0, plan - av)
                  const pct       = plan > 0 ? Math.round((av / plan) * 100) : 0
                  const stock     = stOrden[p.item_id] ?? null
                  const alerta    = stock !== null && stock < pendiente && pendiente > 0
                  const peso      = Number(p.items?.peso_unitario || 0)
                  const kgAv      = av * peso
                  return (
                    <li key={p.id} className="py-3">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-feisen-texto break-words">{p.items?.nombre}</p>
                          <p className="text-xs text-feisen-texto-2 mt-0.5">
                            {p.asignado_a || 'Sin moldeador'}{av > 0 && peso > 0 ? ` · ${kg(kgAv)} kg` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-semibold text-feisen-texto tabular-nums">
                            {num(av)} <span className="font-normal text-gray-400">/ {num(plan)}</span>
                          </p>
                          <p className="text-xs tabular-nums text-feisen-texto-2">
                            {pendiente === 0
                              ? <span className="inline-flex items-center gap-1"><Check size={12} /> Completa</span>
                              : `Faltan ${num(pendiente)}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <BarraProgreso pct={pct} />
                        <span className="text-xs text-feisen-texto-2 tabular-nums w-9 text-right shrink-0">{pct}%</span>
                      </div>
                      {stock !== null && (
                        <p className={`mt-1.5 text-xs tabular-nums ${alerta ? 'text-amber-700' : 'text-gray-400'}`}>
                          {alerta && <AlertTriangle size={12} className="inline -mt-0.5 mr-1" />}
                          Stock en bodega: {num(stock)}{alerta ? ' · menor a lo que falta' : ''}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Vista: Por moldeador */}
            {(vistaAbierta[orden.id] || 'pieza') === 'moldeador' && (
              <ul className="space-y-4">
                {Object.entries(r.porMoldeador).map(([mol, d]) => {
                  const pct = d.plan > 0 ? Math.round((d.moldeado / d.plan) * 100) : 0
                  return (
                    <li key={mol} className="border border-feisen-borde rounded-xl p-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar nombre={mol} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-semibold truncate ${mol === 'Sin asignar' ? 'text-gray-400 italic' : 'text-feisen-texto'}`}>{mol}</p>
                          <p className="text-xs text-feisen-texto-2">{d.piezas.length} pieza{d.piezas.length !== 1 ? 's' : ''} asignada{d.piezas.length !== 1 ? 's' : ''}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-semibold text-feisen-texto tabular-nums">{num(d.moldeado)} <span className="font-normal text-gray-400">/ {num(d.plan)}</span></p>
                          <p className="text-xs text-feisen-texto-2 tabular-nums">{pct}%{d.kg > 0 ? ` · ${kg(d.kg)} kg` : ''}</p>
                        </div>
                      </div>
                      <div className="mt-2.5"><BarraProgreso pct={pct} /></div>
                      <ul className="mt-2 divide-y divide-feisen-borde-suave">
                        {d.piezas.map(p => {
                          const pPct = p.cantidad_planeada > 0 ? Math.round((p.avance / p.cantidad_planeada) * 100) : 0
                          const pKg  = p.avance * Number(p.items?.peso_unitario || 0)
                          return (
                            <li key={p.id} className="flex items-center gap-3 py-2">
                              <span className="text-xs text-feisen-texto flex-1 min-w-0 break-words">{p.items?.nombre}</span>
                              <span className="text-xs text-feisen-texto-2 tabular-nums text-right shrink-0">
                                {num(p.avance)}/{num(p.cantidad_planeada)}{pKg > 0 ? ` · ${kg(pKg)} kg` : ''}
                              </span>
                              <span className="text-xs font-medium text-feisen-texto-2 tabular-nums w-9 text-right shrink-0">{pPct}%</span>
                            </li>
                          )
                        })}
                      </ul>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Vista: Historial diario */}
            {(vistaAbierta[orden.id] || 'pieza') === 'historial' && (
              fechasHistorial.length === 0 ? (
                <div className="text-center py-8">
                  <TrendingUp size={28} className="mx-auto mb-2 text-gray-300" />
                  <p className="text-sm font-medium text-feisen-texto">Sin avances registrados</p>
                  {!cancelada && <p className="text-xs text-feisen-texto-2 mt-1">Usa “Registrar avance del día” al final de cada turno.</p>}
                </div>
              ) : (
                <div className="space-y-4">
                  {fechasHistorial.map(fecha => {
                    const entradas = r.historialPorFecha[fecha] || []
                    const arenaDia = arenaPorFecha[fecha] || []
                    const totalDia = entradas.reduce((s, e) => s + e.cantidad, 0)
                    const editando = corr?.ordenId === orden.id && corr.fecha === fecha
                    if (editando) return (
                      <section key={fecha} className="rounded-xl border border-feisen-azul/40 p-3 space-y-3">
                        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-feisen-texto"><Pencil size={14} /> Corregir avance del {fmtFecha(fecha)}</h4>
                        <p className="text-xs text-feisen-texto-2">Cambia lo que se moldeó y la arena gastada ese día. Pon 0 si no hubo.</p>
                        <AvisoBorrador borrador={borradorCorr} />
                        <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
                          {piezas.map(p => (
                            <li key={p.id} className="flex items-center gap-3 py-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-feisen-texto break-words">{p.items?.nombre}</p>
                                <p className="text-xs text-feisen-texto-2">{p.asignado_a || 'Sin moldeador'}{(corr.basePiezas[p.id] || 0) > 0 ? ` · antes ${num(corr.basePiezas[p.id])}` : ''}</p>
                              </div>
                              <Contador valor={corr.piezas[p.id] ?? ''} onCambiar={v => setCorr(c => ({ ...c, piezas: { ...c.piezas, [p.id]: v } }))}
                                etiqueta={`Moldeadas el ${fmtFecha(fecha)} de ${p.items?.nombre || 'la pieza'}`} ancho="w-14" />
                            </li>
                          ))}
                          {arenas.map(a => (
                            <li key={a.id} className="flex items-center gap-3 py-2">
                              <label htmlFor={`corr-ar-${a.id}`} className="flex-1 min-w-0">
                                <span className="block text-sm text-feisen-texto break-words">{a.nombre}</span>
                                <span className="block text-xs text-feisen-texto-2">Arena usada{(corr.baseArenas[a.id] || 0) > 0 ? ` · antes ${kg(corr.baseArenas[a.id])} kg` : ''}</span>
                              </label>
                              <div className="relative w-28 shrink-0">
                                <input id={`corr-ar-${a.id}`} inputMode="decimal" value={corr.arenas[a.id] ?? ''} placeholder="0"
                                  onChange={e => { const v = e.target.value.replace(/[^0-9.,]/g, ''); setCorr(c => ({ ...c, arenas: { ...c.arenas, [a.id]: v } })) }}
                                  onFocus={e => e.target.select()}
                                  className={`${claseInput} pr-9 text-right tabular-nums font-semibold`} />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">kg</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                        {errorCorr && (
                          <div role="alert" className="flex items-start gap-2 bg-feisen-rojo-suave text-feisen-rojo text-sm rounded-lg px-3 py-2.5">
                            <AlertTriangle size={16} className="shrink-0 mt-px" /> {errorCorr}
                          </div>
                        )}
                        <p className="text-xs text-feisen-texto-2">Si cambias la arena, solo se mueve la diferencia en la bodega Fundición (sale si sube, vuelve si baja).</p>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setCorr(null)} disabled={guardandoCorr}
                            className="border border-feisen-borde rounded-lg px-4 min-h-[44px] text-sm font-medium text-feisen-texto-2 hover:bg-feisen-fondo">Cancelar</button>
                          <button type="button" onClick={() => guardarCorreccion(orden)} disabled={guardandoCorr}
                            className="flex-1 bg-feisen-azul text-white rounded-lg min-h-[44px] text-sm font-semibold disabled:opacity-60">
                            {guardandoCorr ? 'Guardando…' : 'Guardar corrección'}
                          </button>
                        </div>
                      </section>
                    )
                    return (
                      <section key={fecha}>
                        <h4 className="flex items-center justify-between gap-2 text-xs font-semibold text-feisen-texto-2 mb-1">
                          <span className="inline-flex items-center gap-1.5"><Calendar size={13} /> {fmtFecha(fecha)}</span>
                          <span className="inline-flex items-center gap-2">
                            <span className="font-normal tabular-nums">{num(totalDia)} moldeadas</span>
                            {!completada && !cancelada && !corr && (
                              <button type="button" onClick={() => abrirCorreccion(orden, fecha)}
                                className="inline-flex items-center gap-1 rounded-md px-2 min-h-[32px] text-feisen-azul font-semibold hover:bg-feisen-azul-suave">
                                <Pencil size={12} /> Corregir
                              </button>
                            )}
                          </span>
                        </h4>
                        <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
                          {entradas.map((e, i) => (
                            <li key={i} className="flex items-start gap-3 py-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-feisen-texto break-words">{e.pieza}</p>
                                <p className="text-xs text-feisen-texto-2">{e.moldeador}</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-semibold text-feisen-texto tabular-nums">{num(e.cantidad)}</p>
                                {e.kg > 0 && <p className="text-xs text-feisen-texto-2 tabular-nums">{kg(e.kg)} kg</p>}
                              </div>
                            </li>
                          ))}
                          {arenaDia.map((m, i) => (
                            <li key={`ar${i}`} className="flex items-start gap-3 py-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-feisen-texto break-words">{nombreArena(m.item_id)}</p>
                                <p className="text-xs text-feisen-texto-2">Arena usada</p>
                              </div>
                              <p className="text-sm font-semibold text-feisen-texto tabular-nums shrink-0">{kg(m.cantidad)} kg</p>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )
                  })}
                </div>
              )
            )}

            {!cancelada && (
              <div className="sticky -bottom-4 -mx-5 px-5 pt-3 pb-4 bg-white border-t border-feisen-borde-suave">
                <button type="button" onClick={() => setPanelAvance(prev => ({ ...prev, [orden.id]: true }))}
                  className="w-full inline-flex items-center justify-center gap-2 bg-feisen-azul text-white rounded-lg min-h-[48px] text-[15px] font-semibold hover:opacity-90 active:scale-[.98] transition">
                  <TrendingUp size={18} /> Registrar avance del día
                </button>
              </div>
            )}
          </>
        )}

        {/* ── Formulario: registrar avance del día ── */}
        {registrando && cargada && (
          <>
            <AvisoBorrador borrador={borradorAv} />
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-feisen-texto">Registrar avance del día</h4>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-feisen-texto-2 block mb-1">Fecha del avance</span>
                <input type="date"
                  value={fechaAvance[orden.id] || hoyCol()}
                  onChange={e => setFechaAvance(prev => ({ ...prev, [orden.id]: e.target.value }))}
                  className={claseInput} />
              </label>

              {errorAv[orden.id] && (
                <div role="alert" className="flex items-start gap-2 bg-feisen-rojo-suave text-feisen-rojo text-sm rounded-lg px-3 py-2.5">
                  <AlertTriangle size={16} className="shrink-0 mt-px" /> {errorAv[orden.id]}
                </div>
              )}

              <p className="text-xs text-feisen-texto-2">Escribe cuántas piezas se moldearon. Deja en blanco las que no tuvieron avance.</p>
              {(() => {
                // Filtro por moldeador: solo cambia lo que se ve; lo escrito en los demás también se guarda
                const claveMol = p => sinTildes(String(p.asignado_a || '').replace(/\s+/g, ' ').trim())
                const mols = []
                for (const p of piezas) {
                  const k = claveMol(p)
                  const m = mols.find(x => x.k === k)
                  if (m) m.n++
                  else mols.push({ k, nombre: (p.asignado_a || '').trim() || 'Sin moldeador', n: 1 })
                }
                mols.sort((a, b) => (a.k === '') - (b.k === '') || a.nombre.localeCompare(b.nombre, 'es'))
                const sel = mols.some(m => m.k === filtroMold[orden.id]) ? filtroMold[orden.id] : ''
                const consulta = buscaAv[orden.id] || ''
                const visibles = piezas.filter(p =>
                  (sel === '' || claveMol(p) === sel) &&
                  (!consulta.trim() || coincideBusqueda(`${p.items?.nombre || ''} ${p.asignado_a || ''}`, consulta)))
                const ocultasConCant = piezas.filter(p => !visibles.includes(p) && Number(getAv(orden.id, p.id)) > 0).length
                const chip = (k, texto, n) => (
                  <button key={k || '_todos'} type="button" aria-pressed={sel === k}
                    onClick={() => setFiltroMold(prev => ({ ...prev, [orden.id]: k }))}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[36px] text-sm font-medium transition-colors
                      ${sel === k ? 'bg-feisen-azul border-feisen-azul text-white' : 'bg-white border-feisen-borde text-feisen-texto hover:bg-feisen-fondo'}`}>
                    {texto} <span className={`tabular-nums text-xs ${sel === k ? 'text-white/80' : 'text-feisen-texto-2'}`}>{n}</span>
                  </button>
                )
                return (
                  <>
                    {mols.length > 1 && (
                      <div role="group" aria-label="Ver piezas de un moldeador" className="flex gap-2 overflow-x-auto overscroll-contain -mx-5 px-5 pb-1">
                        {chip('', 'Todos', piezas.length)}
                        {mols.map(m => chip(m.k, m.nombre, m.n))}
                      </div>
                    )}
                    {piezas.length > 1 && (
                      <div className="relative">
                        <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                        <input type="search" value={consulta}
                          onChange={e => setBuscaAv(prev => ({ ...prev, [orden.id]: e.target.value }))}
                          placeholder="Buscar pieza…" aria-label="Buscar pieza en el avance"
                          className={`${claseInput} pl-10 pr-10`} />
                        {consulta && (
                          <button type="button" onClick={() => setBuscaAv(prev => ({ ...prev, [orden.id]: '' }))} aria-label="Borrar búsqueda de pieza"
                            className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-gray-400 hover:text-feisen-texto"><X size={16} /></button>
                        )}
                      </div>
                    )}
                    {ocultasConCant > 0 && (
                      <p className="text-xs text-feisen-azul">
                        {ocultasConCant === 1 ? 'Hay 1 pieza oculta' : `Hay ${ocultasConCant} piezas ocultas`} por el filtro con cantidad escrita; también se guardan.
                      </p>
                    )}
                    {visibles.length === 0 && consulta.trim() && (
                      <p className="text-sm text-feisen-texto-2 bg-feisen-fondo rounded-lg px-3 py-2.5">
                        Ninguna pieza coincide con «{consulta.trim()}»{sel !== '' ? ' para este moldeador' : ''}.{' '}
                        <button type="button" onClick={() => setBuscaAv(prev => ({ ...prev, [orden.id]: '' }))}
                          className="text-feisen-azul font-medium underline underline-offset-2 min-h-[44px] sm:min-h-0">Borrar búsqueda</button>
                      </p>
                    )}
              {visibles.length > 0 && (
              <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
                {visibles.map(p => {
                  const av        = avOrden[p.id]?.total || 0
                  const pendiente = Math.max(0, Number(p.cantidad_planeada || 0) - av)
                  const cant      = Number(getAv(orden.id, p.id)) || 0
                  const peso      = Number(p.items?.peso_unitario || 0)
                  return (
                    <li key={p.id} className="flex items-center gap-3 py-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-feisen-texto break-words">{p.items?.nombre}</p>
                        <p className="text-xs text-feisen-texto-2 tabular-nums">
                          {p.asignado_a ? `${p.asignado_a} · ` : ''}Faltan {num(pendiente)}
                          {cant > 0 && peso > 0 && <span className="text-feisen-azul font-medium"> · {kg(cant * peso)} kg</span>}
                        </p>
                      </div>
                      <Contador valor={getAv(orden.id, p.id)} onCambiar={v => setAv(orden.id, p.id, v)}
                        etiqueta={`Moldeadas de ${p.items?.nombre || 'la pieza'}`} ancho="w-14" />
                    </li>
                  )
                })}
              </ul>
              )}
                  </>
                )
              })()}
            </section>

            {/* Arenas usadas en el día: salen del stock de la bodega Fundición */}
            <section className="space-y-2">
              <div>
                <h4 className="text-sm font-semibold text-feisen-texto">Arenas y materiales de moldeo</h4>
                <p className="text-xs text-feisen-texto-2">Kg gastados ese día (arenas, carbón molido, bentonita, caolín). Se descuentan de la bodega Fundición. Deja en blanco los que no usaste.</p>
              </div>
              {arenaYaGuardada[orden.id] ? (
                <p className="flex items-start gap-1.5 text-xs text-feisen-texto-2 bg-feisen-fondo rounded-lg px-3 py-2">
                  <Check size={14} className="shrink-0 mt-px" /> La arena de este avance ya quedó descontada. Falta guardar las piezas.
                </p>
              ) : arenas.length === 0 ? (
                <p className="text-xs text-feisen-texto-2 bg-feisen-fondo rounded-lg px-3 py-2">
                  No hay arenas en el catálogo de Fundición. Crea el producto como materia prima de la bodega Fundición con “ARENA” (o carbón molido, bentonita, caolín) en el nombre y aparecerá aquí.
                </p>
              ) : (
                <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">
                  {arenas.map(a => {
                    const v     = getArena(orden.id, a.id)
                    const falta = decimal(v) > a.stock
                    return (
                      <li key={a.id} className="flex items-center gap-3 py-3">
                        <label htmlFor={`arena-${orden.id}-${a.id}`} className="flex-1 min-w-0">
                          <span className="block text-sm font-medium text-feisen-texto break-words">{a.nombre}</span>
                          <span className={`block text-xs tabular-nums ${falta ? 'text-amber-700' : 'text-feisen-texto-2'}`}>
                            {falta && <AlertTriangle size={12} className="inline -mt-0.5 mr-1" />}
                            En bodega: {kg(a.stock)} kg{falta ? ' · no alcanza' : ''}
                          </span>
                        </label>
                        <div className="relative w-28 shrink-0">
                          <input id={`arena-${orden.id}-${a.id}`} inputMode="decimal" value={v}
                            onChange={e => setArena(orden.id, a.id, e.target.value.replace(/[^0-9.,]/g, ''))}
                            onFocus={e => e.target.select()} placeholder="0"
                            className={`${claseInput} pr-9 text-right tabular-nums font-semibold`} />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">kg</span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <div className="sticky -bottom-4 -mx-5 px-5 pt-3 pb-4 bg-white border-t border-feisen-borde-suave flex gap-2">
              <button type="button" onClick={() => {
                  setPanelAvance(prev => ({ ...prev, [orden.id]: false }))
                  if (arenaYaGuardada[orden.id]) { // la arena ya se descontó: no dejarla marcada para el próximo avance
                    setArenaYaGuardada(prev => ({ ...prev, [orden.id]: false }))
                    setArenaHoy(prev => ({ ...prev, [orden.id]: {} }))
                    cargarAvancesYStock(orden, fundBodegaId); cargarArenas()
                  }
                }}
                className="border border-feisen-borde rounded-lg px-4 min-h-[48px] text-sm font-medium text-feisen-texto-2 hover:bg-feisen-fondo">
                Volver
              </button>
              <button type="button" onClick={() => guardarAvance(orden)} disabled={guardandoAv === orden.id}
                className="flex-1 inline-flex items-center justify-center gap-2 bg-feisen-azul text-white rounded-lg min-h-[48px] text-[15px] font-semibold hover:opacity-90 disabled:opacity-60 active:scale-[.98] transition">
                <Plus size={16} />
                {guardandoAv === orden.id ? 'Guardando…' : 'Guardar avance'}
              </button>
            </div>
          </>
        )}

        {/* ══ ORDEN COMPLETADA ══ */}
        {completada && (() => {
          const modo    = vistaOrden[orden.id] || 'pieza'
          const setModo = v => setVistaOrden(prev => ({ ...prev, [orden.id]: v }))
          const totPlan = piezas.reduce((s, p) => s + Number(p.cantidad_planeada || 0), 0)
          const totConf = piezas.reduce((s, p) => s + Number(p.cantidad_conforme || 0), 0)
          const totNC   = piezas.reduce((s, p) => s + Number(p.cantidad_nc || 0), 0)
          const rendTot = totPlan > 0 ? Math.round((totConf / totPlan) * 100) : null
          return (
            <>
              <section className="grid grid-cols-3 gap-3">
                <Cifra etiqueta="Planeadas" valor={num(totPlan)} />
                <Cifra etiqueta="Conformes" valor={num(totConf)} detalle={rendTot != null ? `${rendTot}% del plan` : null} />
                <div className="min-w-0">
                  <p className={claseEtiqueta}>No conformes</p>
                  <p className={`text-xl font-semibold tabular-nums mt-0.5 ${totNC > 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{num(totNC)}</p>
                </div>
              </section>
              {resumenArena}

              <Segmentado valor={modo} onCambiar={setModo}
                opciones={[{ valor: 'pieza', texto: 'Por pieza' }, { valor: 'moldeador', texto: 'Por moldeador' }]} />

              {modo === 'pieza' && (
                <ul className="divide-y divide-feisen-borde-suave -mt-1">
                  {piezas.map(p => {
                    const rend = p.cantidad_planeada > 0
                      ? Math.round(((p.cantidad_conforme || 0) / p.cantidad_planeada) * 100) : null
                    return (
                      <li key={p.id} className="py-3">
                        <div className="flex items-start gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-feisen-texto break-words">{p.items?.nombre}</p>
                            <p className="text-xs text-feisen-texto-2 mt-0.5">{p.asignado_a || 'Sin moldeador'} · Plan {num(p.cantidad_planeada)}</p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-sm font-semibold text-feisen-texto">
                              {p.cantidad_conforme ?? '—'} <span className="font-normal text-gray-400 text-xs">conf.</span>
                            </p>
                            <p className="text-xs text-feisen-texto-2">
                              {rend != null && `${rend}% · `}
                              <span className={Number(p.cantidad_nc) > 0 ? 'text-feisen-rojo font-medium' : ''}>{p.cantidad_nc ?? '—'} NC</span>
                            </p>
                          </div>
                        </div>
                        {p.motivo_nc && <p className="mt-1.5 text-xs text-feisen-texto-2 bg-feisen-fondo rounded-md px-2 py-1">Motivo NC: {p.motivo_nc}</p>}
                      </li>
                    )
                  })}
                  <li className="flex items-center justify-between py-3 text-sm font-semibold text-feisen-texto tabular-nums">
                    <span>Totales</span>
                    <span>
                      {num(totPlan)} plan · {num(totConf)} conf. · <span className={totNC > 0 ? 'text-feisen-rojo' : ''}>{num(totNC)} NC</span>
                    </span>
                  </li>
                </ul>
              )}

              {modo === 'moldeador' && (
                <ul className="space-y-4">
                  {Object.entries(r.porMoldeador).map(([mol, d]) => {
                    const mConf = d.piezas.reduce((s, p) => s + Number(p.cantidad_conforme || 0), 0)
                    const mNC   = d.piezas.reduce((s, p) => s + Number(p.cantidad_nc || 0), 0)
                    const rend  = d.plan > 0 ? Math.round((mConf / d.plan) * 100) : null
                    return (
                      <li key={mol} className="border border-feisen-borde rounded-xl overflow-hidden">
                        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-feisen-borde-suave">
                          <Avatar nombre={mol} chico />
                          <p className={`flex-1 min-w-0 truncate text-sm font-semibold ${mol === 'Sin asignar' ? 'text-gray-400 italic' : 'text-feisen-texto'}`}>{mol}</p>
                          <div className="text-right shrink-0 text-xs tabular-nums">
                            <p className="font-semibold text-feisen-texto">{num(mConf)} conf. · <span className={mNC > 0 ? 'text-feisen-rojo' : ''}>{num(mNC)} NC</span></p>
                            {rend != null && <p className="text-feisen-texto-2">{rend}% del plan</p>}
                          </div>
                        </div>
                        <ul className="divide-y divide-feisen-borde-suave px-3.5">
                          {d.piezas.map(p => (
                            <li key={p.id} className="py-2.5">
                              <div className="flex items-start gap-3">
                                <span className="flex-1 min-w-0 text-sm text-feisen-texto break-words">{p.items?.nombre}</span>
                                <span className="text-xs text-feisen-texto-2 tabular-nums text-right shrink-0">
                                  Plan {num(p.cantidad_planeada)} · <b className="font-semibold text-feisen-texto">{p.cantidad_conforme ?? '—'}</b> conf. · <span className={Number(p.cantidad_nc) > 0 ? 'text-feisen-rojo' : ''}>{p.cantidad_nc ?? '—'} NC</span>
                                </span>
                              </div>
                              {p.motivo_nc && <p className="text-xs text-feisen-texto-2 mt-0.5">{p.motivo_nc}</p>}
                            </li>
                          ))}
                        </ul>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )
        })()}
      </PanelLateral>
    )
  }
}

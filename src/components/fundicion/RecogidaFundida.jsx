import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { nombreBodega } from '../../utils/bodegasCatalogo'
import {
  PackageCheck, ChevronDown, ChevronUp, CheckCircle2, AlertTriangle, Search, Flame, User, Recycle,
  Info, Loader2, X
} from '../shared/iconos'
import { EncabezadoPagina, ChipBodega, Segmentado, Contador, useAviso, useAtajoBuscar } from '../shared/ui'
import { useUnaVez } from '../../hooks/useUnaVez'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador, { RetomarBorrador } from '../shared/AvisoBorrador'
import { MOTIVOS_NC_FUNDICION } from './indicadoresFundicion'
import { coincideBusqueda, sinTildes } from '../../utils/busqueda'

const claseInput = 'w-full border border-feisen-borde rounded-lg px-3 py-2.5 bg-white text-feisen-texto focus:outline-none focus:border-feisen-azul focus:ring-2 focus:ring-feisen-azul-suave'
// Kilos con formato colombiano (solo para mostrar; lo que se guarda no cambia)
const kg = (n, dec = 1) => Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: dec, maximumFractionDigits: dec })
// El Contador es un campo de texto: se deja solo dígitos y punto (como hacía el input type="number")
const soloNumero = v => String(v).replace(',', '.').replace(/[^0-9.]/g, '')

const HIERRO_COLADO_ITEM_ID = '52546e1a-dd2b-46c6-8857-9895497f228a'
const VACEADERO_ITEM_ID     = 'afc4f062-48c1-47cc-92c2-c9e4536bfff5'
// Antes se buscaba por nombre (ilike 'nombre','%FUNDICIÓN%'): si la bodega se
// renombraba, la búsqueda fallaba en silencio y los 3 movimientos de stock de
// esta pantalla se saltaban sin ningún aviso, aunque la orden igual quedaba
// marcada como completada. Se usa el id fijo (mismo que en
// TransferenciasPendientes.jsx) para que nunca dependa de un nombre editable.
const FUNDICION_BODEGA_ID = 'a0604489-2768-445b-8e68-e450ef8520ed'

function numOrden(n) { return `ORD-MOL-${String(n).padStart(4, '0')}` }
function numFun(n)   { return `FUN-${String(n).padStart(4, '0')}` }
function fmtFecha(f) {
  if (!f) return '—'
  const [y, m, d] = f.split('-')
  return `${d}/${m}/${y}`
}

// Búsqueda (palabras en cualquier orden, sin importar tildes: "boci" encuentra "BOCÍN").
// Si lo buscado es la orden misma (número o fecha) se muestran todas sus piezas; si no,
// solo las piezas cuyo nombre o moldeador coincide (se puede mezclar: "0012 bocin").
// Moldeador comparable (sin tildes, mayúsculas ni espacios de más); '' = sin moldeador
const claveMol = p => sinTildes(String(p.asignado_a || '').replace(/\s+/g, ' ').trim())

function textoOrden(o) { return `${numOrden(o.numero)} ${fmtFecha(o.fecha)}` }
function piezasQueCoinciden(o, consulta) {
  const piezas = o.ordenes_moldeo_piezas || []
  const q = String(consulta || '').trim()
  if (!q || coincideBusqueda(textoOrden(o), q)) return piezas
  return piezas.filter(p => coincideBusqueda(`${textoOrden(o)} ${p.items?.nombre || ''} ${p.asignado_a || ''}`, q))
}

async function generarNumero(perfil, prefix) {
  const iniciales = (perfil?.nombre || 'USR').trim().split(/\s+/).map(n => n.charAt(0).toUpperCase()).join('')
  const pre = `${prefix}-${iniciales}-`
  const { data: last } = await supabase
    .from('movimientos').select('numero').like('numero', `${pre}%`)
    .order('numero', { ascending: false }).limit(1).maybeSingle()
  const n = last?.numero ? parseInt(last.numero.replace(pre, ''), 10) || 0 : 0
  return `${pre}${String(n + 1).padStart(4, '0')}`
}

// Movimientos vigentes de un ítem con esa referencia exacta. Sirve para que reintentar una
// recogida que falló a mitad no vuelva a crear los movimientos que sí alcanzaron a guardarse.
async function movimientosDe(referencia, tipo, itemIds) {
  const { data, error } = await supabase.from('movimientos')
    .select('item_id').eq('referencia', referencia).eq('tipo', tipo)
    .in('item_id', itemIds).eq('revertido', false)
  if (error) throw error
  return data || []
}

export default function RecogidaFundida() {
  const unaVez = useUnaVez()
  const { perfil } = useAuth()

  const [tab,          setTab]          = useState('pendientes')
  const [ordenes,      setOrdenes]      = useState([])
  const [completadas,  setCompletadas]  = useState([])
  const [fundidas,     setFundidas]     = useState([])
  const [cargando,     setCargando]     = useState(true)
  const [expandido,    setExpandido]    = useState(null)
  const [busqueda,     setBusqueda]     = useState('')
  const [busquedaComp, setBusquedaComp] = useState('')

  // avances por orden: { [ordenId]: { [piezaId]: totalMoldeado } }
  const [avancesRef,   setAvancesRef]   = useState({})

  // inputs por orden: { [ordenId]: { [piezaId]: { conforme, nc, motivo } } }
  const [inputs,       setInputs]       = useState({})
  const [guardando,    setGuardando]    = useState(null)
  const [errores,      setErrores]      = useState({})
  const [exitoOrden,   setExitoOrden]   = useState(null)
  // órdenes donde se pidió "Ver todas" las piezas pese a la búsqueda: { [ordenId]: textoBuscado }
  // (vale solo para ese texto: si se cambia la búsqueda, se vuelve a filtrar)
  const [verTodas,     setVerTodas]     = useState({})
  const [filtroMol,    setFiltroMol]    = useState({})  // { [ordenId]: clave del moldeador } en Por recoger ('' / ausente = todos)

  // fundida vinculada por orden: { [ordenId]: fundidaId }
  const [fundidaSel,   setFundidaSel]   = useState({})
  // vaceadero en kg por orden: { [ordenId]: string }
  const [vaceaderoKg,  setVaceaderoKg]  = useState({})
  // movimientos hierro/vaceadero de órdenes completadas: { [numOrden]: { hierro, vaceadero } }
  const [movsComp,     setMovsComp]     = useState({})
  // fundidas cuyo hierro colado ya se descontó en una orden: { [fundidaId]: 'ORD-MOL-xxxx' }
  const [fundidaUsada, setFundidaUsada] = useState({})
  // Fundidas que ya descontaron su hierro al registrarse (salida "FUN-xxxx" aún sin orden): id → true
  const [fundidaPropia, setFundidaPropia] = useState({})

  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)

  useEffect(() => { cargar() }, [])

  // Borrador automático (hooks/useBorrador.js): uno por orden, el de la orden que está abierta.
  // No necesita id propio: guardar de nuevo una recogida no repite lo que ya quedó (movimientosDe).
  const ordenAbierta = tab === 'pendientes' && exitoOrden !== expandido ? ordenes.find(o => o.id === expandido) : null
  const abiertaId = ordenAbierta?.id
  const borrador = useBorrador({
    clave: abiertaId ? `recogida:${abiertaId}` : null,
    datos: { inputs: inputs[abiertaId] || {}, fundida: fundidaSel[abiertaId] || '', vaceadero: vaceaderoKg[abiertaId] || '' },
    hayDatos: !!fundidaSel[abiertaId] || !!vaceaderoKg[abiertaId] || Object.values(inputs[abiertaId] || {}).some(c => Object.values(c).some(v => String(v ?? '').trim())),
    alRecuperar: d => {
      setInputs(p => ({ ...p, [abiertaId]: d.inputs })); setFundidaSel(p => ({ ...p, [abiertaId]: d.fundida })); setVaceaderoKg(p => ({ ...p, [abiertaId]: d.vaceadero }))
    },
    alDescartar: () => {
      setInputs(p => ({ ...p, [abiertaId]: {} })); setFundidaSel(p => ({ ...p, [abiertaId]: '' })); setVaceaderoKg(p => ({ ...p, [abiertaId]: '' }))
    },
  })

  async function cargar() {
    setCargando(true)
    const piezasSelect = `
      id, item_id, cantidad_planeada, asignado_a,
      cantidad_conforme, cantidad_nc, motivo_nc,
      items(id, nombre, precio_costo, peso_unitario)
    `
    const [{ data: ords }, { data: comps }, { data: funs }] = await Promise.all([
      supabase.from('ordenes_moldeo')
        .select(`id, numero, fecha, estado, ordenes_moldeo_piezas(${piezasSelect}), ordenes_moldeo_maquinas(cantidad_maquinas, paquetes(nombre))`)
        .eq('estado', 'pendiente')
        .order('fecha', { ascending: false }),
      supabase.from('ordenes_moldeo')
        .select(`id, numero, fecha, estado, ordenes_moldeo_piezas(${piezasSelect})`)
        .eq('estado', 'completado')
        .order('fecha', { ascending: false })
        .limit(60),
      supabase.from('fundidas')
        .select('id, numero, fecha, hierro_colado')
        .not('hierro_colado', 'is', null)
        .gt('hierro_colado', 0)
        .order('fecha', { ascending: false })
        .limit(90),
    ])
    setOrdenes(ords || [])
    setCompletadas(comps || [])
    setFundidas(funs || [])

    // El hierro de una fundida se descuenta una sola vez: ver a qué orden ya se cargó cada una
    // (referencia "ORD-MOL-xxxx · FUN-xxxx" de la salida de hierro colado)
    if ((funs || []).length > 0) {
      const { data: salHierro } = await supabase.from('movimientos')
        .select('referencia')
        .or(funs.map(f => `referencia.like.%${numFun(f.numero)}`).join(','))
        .eq('item_id', HIERRO_COLADO_ITEM_ID).eq('tipo', 'salida').eq('revertido', false)
      const usadas = {}, propias = {}
      for (const m of (salHierro || [])) {
        const f = funs.find(x => m.referencia?.endsWith(numFun(x.numero)))
        if (!f) continue
        // Desde 04/12/2026 la fundida descuenta su hierro al registrarse ("FUN-xxxx"): eso no es estar usada
        if (m.referencia === numFun(f.numero)) propias[f.id] = true
        else usadas[f.id] = m.referencia.split('·')[0].trim()
      }
      setFundidaUsada(usadas)
      setFundidaPropia(propias)
    }

    // Cargar movimientos de hierro colado y vaceadero para órdenes completadas
    const numRefs = (comps || []).map(o => numOrden(o.numero))
    if (numRefs.length > 0) {
      const orFilter = numRefs.map(r => `referencia.like.${r}%`).join(',')
      const { data: movsData } = await supabase
        .from('movimientos')
        .select('referencia, item_id, tipo, cantidad')
        .or(orFilter)
        .in('item_id', [HIERRO_COLADO_ITEM_ID, VACEADERO_ITEM_ID])
        .eq('revertido', false)
      const mapa = {}
      for (const m of (movsData || [])) {
        const ref = numRefs.find(r => m.referencia?.startsWith(r))
        if (!ref) continue
        if (!mapa[ref]) mapa[ref] = { hierro: 0, vaceadero: 0 }
        if (m.item_id === HIERRO_COLADO_ITEM_ID && m.tipo === 'salida') mapa[ref].hierro += Number(m.cantidad)
        if (m.item_id === VACEADERO_ITEM_ID     && m.tipo === 'entrada') mapa[ref].vaceadero += Number(m.cantidad)
      }
      setMovsComp(mapa)
    }

    setCargando(false)
  }

  async function cargarAvances(orden) {
    const piezaIds = (orden.ordenes_moldeo_piezas || []).map(p => p.id)
    if (piezaIds.length === 0) return
    const { data } = await supabase
      .from('ordenes_moldeo_avances')
      .select('orden_pieza_id, cantidad_moldeada')
      .in('orden_pieza_id', piezaIds)
    const map = {}
    for (const a of (data || [])) {
      map[a.orden_pieza_id] = (map[a.orden_pieza_id] || 0) + a.cantidad_moldeada
    }
    setAvancesRef(prev => ({ ...prev, [orden.id]: map }))
  }

  async function toggle(orden) {
    if (expandido === orden.id) { setExpandido(null); return }
    setExpandido(orden.id)
    if (!avancesRef[orden.id]) await cargarAvances(orden)
  }

  function setField(ordenId, piezaId, campo, val) {
    setInputs(prev => ({
      ...prev,
      [ordenId]: {
        ...(prev[ordenId] || {}),
        [piezaId]: { ...(prev[ordenId]?.[piezaId] || {}), [campo]: val },
      },
    }))
  }
  function getField(ordenId, piezaId, campo) {
    return inputs[ordenId]?.[piezaId]?.[campo] ?? ''
  }

  // Piezas que se ven de una orden con la búsqueda actual (guardar SIEMPRE usa todas)
  function piezasVisibles(orden, consulta, conMoldeador = false) {
    const q = String(consulta || '').trim()
    const base = (q && verTodas[orden.id] === q) ? (orden.ordenes_moldeo_piezas || []) : piezasQueCoinciden(orden, q)
    const mol = conMoldeador ? filtroMol[orden.id] : undefined
    return mol === undefined ? base : base.filter(p => claveMol(p) === mol)
  }

  // Error de validación que nombra una pieza: si la búsqueda la está ocultando, se muestran
  // todas las piezas de la orden para que se pueda corregir sin tener que borrar la búsqueda.
  function errorDePieza(orden, pieza, msg) {
    const oculta = pieza && !piezasVisibles(orden, busqueda, true).some(p => p.id === pieza.id)
    if (oculta) {
      setVerTodas(prev => ({ ...prev, [orden.id]: busqueda.trim() }))
      setFiltroMol(prev => { const c = { ...prev }; delete c[orden.id]; return c })
    }
    setErrores(prev => ({ ...prev, [orden.id]: oculta ? `${msg} (Esa pieza estaba oculta por el filtro: ahora se muestran todas.)` : msg }))
  }

  // Peso de una pieza: el del producto, o el que se escribe aquí cuando la pieza es nueva y no se
  // conocía antes de fundir (se guarda en el producto al registrar la recogida).
  function pesoDe(ordenId, p) {
    const guardado = Number(p.items?.peso_unitario || 0)
    if (guardado > 0) return guardado
    const escrito = Number(String(getField(ordenId, p.id, 'peso') || '').replace(',', '.'))
    return escrito > 0 ? escrito : 0
  }

  // Pre-rellenar conformes con el avance registrado
  function preRellenar(orden) {
    const avOrden = avancesRef[orden.id] || {}
    const nuevos = {}
    for (const p of (orden.ordenes_moldeo_piezas || [])) {
      const av = avOrden[p.id] || 0
      nuevos[p.id] = {
        conforme: av > 0 ? String(av) : '',
        nc:       '',
        motivo:   '',
      }
    }
    setInputs(prev => ({ ...prev, [orden.id]: nuevos }))
  }

  // Calcular kg de piezas buenas para una orden
  function calcKgPiezas(orden) {
    return (orden.ordenes_moldeo_piezas || []).reduce((s, p) => {
      const conf = Number(getField(orden.id, p.id, 'conforme') || 0)
      return s + conf * pesoDe(orden.id, p)
    }, 0)
  }

  async function guardarRecogida(orden) {
    setErrores(prev => ({ ...prev, [orden.id]: '' }))
    const piezas = orden.ordenes_moldeo_piezas || []

    // Validaciones
    for (const p of piezas) {
      const conf = Number(getField(orden.id, p.id, 'conforme') || 0)
      const nc   = Number(getField(orden.id, p.id, 'nc') || 0)
      const plan = Number(p.cantidad_planeada || 0)
      if (conf < 0 || nc < 0) {
        errorDePieza(orden, p, `"${p.items?.nombre}": las cantidades no pueden ser negativas.`)
        return
      }
      // El motivo alimenta el KPI de piezas no conformes por motivo (2026-11-20)
      if (nc > 0 && !String(getField(orden.id, p.id, 'motivo') || '').trim()) {
        errorDePieza(orden, p, `"${p.items?.nombre}": elige el motivo de ${nc === 1 ? 'la pieza no conforme' : `las ${nc} piezas no conformes`}.`)
        return
      }
      // Si la suma supera lo planeado SÍ se permite (piezas de otras fundidas que solo
      // se identifican al pulir). Si queda POR DEBAJO también se permite, pero exige
      // una aclaración de por qué no salió todo lo planeado.
      if (plan > 0 && conf + nc < plan) {
        const aclar = String(getField(orden.id, p.id, 'faltante') || '').trim()
        if (aclar.length < 3) {
          errorDePieza(orden, p, `"${p.items?.nombre}": faltan ${plan - conf - nc} por contabilizar (conformes ${conf} + NC ${nc} de ${plan} planeadas). Escribe la aclaración de por qué no salió todo lo planeado.`)
          return
        }
      }
    }

    const hayAlgo = piezas.some(p => {
      const conf = Number(getField(orden.id, p.id, 'conforme') || 0)
      const nc   = Number(getField(orden.id, p.id, 'nc') || 0)
      const aclar = String(getField(orden.id, p.id, 'faltante') || '').trim()
      return conf > 0 || nc > 0 || aclar.length >= 3
    })
    if (!hayAlgo) {
      setErrores(prev => ({ ...prev, [orden.id]: 'Ingresa al menos una cantidad de conformes o NC.' }))
      return
    }

    // El hierro de una fundida solo se descuenta una vez (si ya se cargó a otra orden, no se repite)
    const usadaEn = fundidaUsada[fundidaSel[orden.id]]
    if (fundidaSel[orden.id] && usadaEn && usadaEn !== numOrden(orden.numero)) {
      setErrores(prev => ({ ...prev, [orden.id]: `El hierro de esa fundida ya se descontó en ${usadaEn}. Elige otra fundida o deja "Sin vincular".` }))
      return
    }

    // Piezas nuevas creadas sin peso: hay que pesarlas antes de recoger (los kg del moldeador salen de
    // ese peso). Las no conformes ya no lo necesitan: su peso no se calcula (11/12/2026)
    const sinPeso = piezas.find(p => {
      const cant = Number(getField(orden.id, p.id, 'conforme') || 0)
      return cant > 0 && !(pesoDe(orden.id, p) > 0)
    })
    if (sinPeso) {
      errorDePieza(orden, sinPeso, `"${sinPeso.items?.nombre}" no tiene peso. Pesa una pieza y escribe su peso en kg.`)
      return
    }

    setGuardando(orden.id)
    try {
      // 0. Guardar en el producto el peso de las piezas que no lo tenían (se puede repetir sin problema)
      for (const p of piezas) {
        if (Number(p.items?.peso_unitario || 0) > 0) continue
        const peso = pesoDe(orden.id, p)
        if (!(peso > 0)) continue
        const { error: errPeso } = await supabase.from('items').update({ peso_unitario: peso, updated_at: new Date().toISOString() }).eq('id', p.item_id)
        if (errPeso) throw errPeso
        if (p.items) p.items.peso_unitario = peso
      }
      const ref = numOrden(orden.numero)
      const ccFundicion = await nombreBodega(FUNDICION_BODEGA_ID, 'FUNDICIÓN') // nombre actual de la bodega
      // 1. Actualizar piezas con conformes/NC/motivo
      for (const p of piezas) {
        const conf   = Number(getField(orden.id, p.id, 'conforme') || 0)
        const nc     = Number(getField(orden.id, p.id, 'nc') || 0)
        const motivoNC = String(getField(orden.id, p.id, 'motivo') || '').trim()
        const plan   = Number(p.cantidad_planeada || 0)
        const falta  = plan > 0 ? plan - conf - nc : 0
        const aclar  = String(getField(orden.id, p.id, 'faltante') || '').trim()
        // La aclaración del faltante se guarda junto al motivo (no requiere columna nueva)
        const motivo = [motivoNC, falta > 0 && aclar ? `Faltante ${falta} de ${plan}: ${aclar}` : '']
          .filter(Boolean).join(' | ') || null
        const { error } = await supabase.from('ordenes_moldeo_piezas')
          .update({ cantidad_conforme: conf, cantidad_nc: nc, motivo_nc: motivo })
          .eq('id', p.id)
        if (error) throw error
      }

      // Fecha de los movimientos = el día en que se registra la recogida (hora Colombia), no la fecha de la
      // orden (11/12/2026, pedido de Fundición por trazabilidad). La fecha de la orden queda en el motivo.
      const fechaRecogida = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
      const deLaOrden = `Recogida ${numOrden(orden.numero)} · orden del ${fmtFecha(orden.fecha)}`

      // 2. Movimientos de entrada por piezas conformes (se omite si un intento anterior ya la guardó)
      const piezasConformes = piezas.filter(p => Number(getField(orden.id, p.id, 'conforme') || 0) > 0)
      const entradasPrevias = piezasConformes.length > 0
        ? await movimientosDe(ref, 'entrada', piezasConformes.map(p => p.item_id)) : []
      if (piezasConformes.length > 0 && entradasPrevias.length === 0) {
        const numero = await generarNumero(perfil, 'ENT')
        const { error: errMov } = await supabase.from('movimientos').insert(
          piezasConformes.map(p => ({
            numero,
            tipo:                  'entrada',
            item_id:               p.item_id,
            bodega_destino_id:     FUNDICION_BODEGA_ID,
            bodega_origen_id:      null,
            cantidad:              Number(getField(orden.id, p.id, 'conforme')),
            precio_costo_snapshot: p.items?.precio_costo || 0,
            centro_costo:          ccFundicion,
            usuario_id:            perfil.id,
            proveedor:             'Producción interna',
            referencia:            numOrden(orden.numero),
            fecha_movimiento:      fechaRecogida,
            foto_remision_url: null, destino: null,
            numero_of: null, serial_motor: null, motivo: deLaOrden, cliente: null,
          }))
        )
        if (errMov) throw errMov
      }

      // 3. Salida automática de HIERRO COLADO si hay fundida vinculada
      const fundidaId = fundidaSel[orden.id]
      if (fundidaId) {
        const fundida = fundidas.find(f => f.id === fundidaId)
        // Revisión en la base (no solo en lo cargado): otra persona pudo vincularla mientras tanto
        const { data: salidasFun, error: errFun } = fundida ? await supabase.from('movimientos')
          .select('referencia').like('referencia', `%${numFun(fundida.numero)}`)
          .eq('item_id', HIERRO_COLADO_ITEM_ID).eq('tipo', 'salida').eq('revertido', false)
          : { data: [] }
        if (errFun) throw errFun
        const propia = (salidasFun || []).filter(m => m.referencia === numFun(fundida.numero))
        const otraOrden = (salidasFun || []).find(m => m.referencia !== numFun(fundida.numero) && !m.referencia?.startsWith(ref))
        if (otraOrden) {
          throw new Error(`el hierro de ${numFun(fundida.numero)} ya se descontó en ${otraOrden.referencia.split('·')[0].trim()}. Elige otra fundida o deja "Sin vincular"`)
        }
        const yaDescontado = (salidasFun || []).length > 0
        if (propia.length > 0) {
          // La fundida ya descontó el hierro al registrarse: solo se le agrega el número de esta orden
          // a esa salida (no mueve stock), para la merma por orden y los informes
          const { error: errVin } = await supabase.rpc('vincular_hierro_fundida', { p_fundida: fundida.numero, p_orden: orden.numero })
          if (errVin) throw errVin
        } else if (fundida?.hierro_colado > 0 && !yaDescontado) {
          // Fundidas registradas antes del 04/12/2026: el hierro se descuenta aquí, como antes
          const numSal = await generarNumero(perfil, 'SAL')
          const { error: errHC } = await supabase.from('movimientos').insert({
            numero:                numSal,
            tipo:                  'salida',
            item_id:               HIERRO_COLADO_ITEM_ID,
            bodega_origen_id:      FUNDICION_BODEGA_ID,
            bodega_destino_id:     null,
            cantidad:              fundida.hierro_colado,
            precio_costo_snapshot: 0,
            centro_costo:          ccFundicion,
            usuario_id:            perfil.id,
            referencia:            `${numOrden(orden.numero)} · ${numFun(fundida.numero)}`,
            fecha_movimiento:      fechaRecogida,
            motivo:                'Consumo horno fundición',
            foto_remision_url: null, destino: null,
            numero_of: null, serial_motor: null, cliente: null, proveedor: null,
          })
          if (errHC) throw errHC
        }
      }

      // 4. Entrada de VACEADERO = solo los kg recogidos aparte, pesados (11/12/2026, pedido de Fundición).
      // Las piezas no conformes ya NO suman su peso unitario: casi todas son incompletas (mal llenado) y
      // pesan menos que la pieza terminada; su peso real se pesa junto con lo recogido aparte.
      const kgManual = Number(vaceaderoKg[orden.id] || 0)
      const kgVacTotal = kgManual
      const vacPrevio = kgVacTotal > 0 ? await movimientosDe(ref, 'entrada', [VACEADERO_ITEM_ID]) : []
      if (kgVacTotal > 0 && vacPrevio.length === 0) {
        const numVac = await generarNumero(perfil, 'ENT')
        const { error: errVac } = await supabase.from('movimientos').insert({
          numero:                numVac,
          tipo:                  'entrada',
          item_id:               VACEADERO_ITEM_ID,
          bodega_destino_id:     FUNDICION_BODEGA_ID,
          bodega_origen_id:      null,
          cantidad:              kgVacTotal,
          precio_costo_snapshot: 0,
          centro_costo:          ccFundicion,
          usuario_id:            perfil.id,
          proveedor:             'Producción interna',
          referencia:            numOrden(orden.numero),
          fecha_movimiento:      fechaRecogida,
          motivo:                `${deLaOrden} · Vaceadero recogido aparte: ${kgManual} kg`,
          foto_remision_url: null, destino: null,
          numero_of: null, serial_motor: null, cliente: null,
        })
        if (errVac) throw errVac
      }

      // 5. Marcar orden como completada
      const { error: errOrd } = await supabase.from('ordenes_moldeo')
        .update({ estado: 'completado' }).eq('id', orden.id)
      if (errOrd) throw errOrd

      borrador.borrar()
      setExitoOrden(orden.id)
      avisar(`Recogida de ${numOrden(orden.numero)} registrada`)
      setTimeout(() => {
        setExitoOrden(null)
        setExpandido(null)
        cargar()
      }, 2500)
    } catch (e) {
      setErrores(prev => ({ ...prev, [orden.id]: `Error al guardar: ${e.message}. Puedes volver a intentar: lo que alcanzó a guardarse no se repite.` }))
    } finally {
      setGuardando(null)
    }
  }

  const filtradas = ordenes.filter(o => piezasQueCoinciden(o, busqueda).length > 0 || coincideBusqueda(textoOrden(o), busqueda))

  const q = (tab === 'pendientes' ? busqueda : busquedaComp).trim()

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {aviso}

      <EncabezadoPagina modulo="Fundición" titulo="Recogida de fundida"
        subtitulo={<span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">Lo que salió de cada orden de moldeo · Bodega <ChipBodega>Fundición</ChipBodega></span>} />

      {tab === 'pendientes' && !cargando && (
        <RetomarBorrador prefijo="recogida:" abierto={!!expandido}
          texto={c => { const o = ordenes.find(x => `recogida:${x.id}` === c); return o ? `Recogida de ${numOrden(o.numero)} a medias` : null }}
          onAbrir={c => { setBusqueda(''); toggle(ordenes.find(x => `recogida:${x.id}` === c)) }} />
      )}

      {/* Pestañas */}
      <Segmentado valor={tab}
        onCambiar={id => { setTab(id); setBusqueda(''); setBusquedaComp('') }}
        opciones={[
          { valor: 'pendientes',  texto: `Por recoger · ${ordenes.length}`, icono: PackageCheck },
          { valor: 'completadas', texto: `Completadas · ${completadas.length}`, icono: CheckCircle2 },
        ]} />

      {/* Buscador */}
      <div className="relative">
        <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-feisen-texto-2 pointer-events-none" />
        <input ref={buscarRef} type="text"
          value={tab === 'pendientes' ? busqueda : busquedaComp}
          onChange={e => tab === 'pendientes' ? setBusqueda(e.target.value) : setBusquedaComp(e.target.value)}
          placeholder="Buscar orden, fecha o pieza"
          className={claseInput + ' pl-10 pr-10 min-h-[44px]'}
        />
        {q && (
          <button type="button" aria-label="Borrar búsqueda"
            onClick={() => tab === 'pendientes' ? setBusqueda('') : setBusquedaComp('')}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center text-feisen-texto-2 hover:text-feisen-texto">
            <X size={16} />
          </button>
        )}
      </div>

      {cargando && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-feisen-texto-2">
          <Loader2 size={18} className="animate-spin" /> Cargando órdenes…
        </div>
      )}

      {/* ── Vista Completadas ── */}
      {tab === 'completadas' && !cargando && (() => {
        const q = busquedaComp.trim()
        const filtComp = completadas.filter(o => piezasQueCoinciden(o, q).length > 0 || coincideBusqueda(textoOrden(o), q))
        return filtComp.length === 0 ? (
          <Vacio icono={CheckCircle2}
            titulo={q ? `Ninguna recogida coincide con "${busquedaComp.trim()}"` : 'Todavía no hay recogidas completadas'}
            texto={q ? 'Prueba con el número de la orden (ORD-MOL-…), la fecha dd/mm/aaaa, parte del nombre de la pieza o el moldeador.'
              : 'Cuando registres la recogida de una orden en "Por recoger", aparecerá aquí con sus kilos y la merma.'} />
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-feisen-texto-2 tabular-nums">
              {filtComp.length === completadas.length ? `Últimas ${completadas.length} órdenes completadas` : `Mostrando ${filtComp.length} de ${completadas.length}`}
            </p>
            {filtComp.map(orden => {
              const piezas = orden.ordenes_moldeo_piezas || []
              const totalConf = piezas.reduce((s, p) => s + Number(p.cantidad_conforme || 0), 0)
              const totalNC   = piezas.reduce((s, p) => s + Number(p.cantidad_nc || 0), 0)
              const hayAsignados = piezas.some(p => p.asignado_a)
              // Con búsqueda se listan solo las piezas que coinciden; los subtotales y el total
              // siguen siendo de toda la orden / de todo el moldeador.
              const visibles = piezasVisibles(orden, q)
              const idsVisibles = new Set(visibles.map(p => p.id))
              // Agrupar por moldeador (si no hay asignados, un solo grupo sin título)
              const grupos = {}
              for (const p of piezas) {
                const key = hayAsignados ? (p.asignado_a || 'Sin asignar') : ''
                if (!grupos[key]) grupos[key] = []
                grupos[key].push(p)
              }
              return (
                <article key={orden.id} className="bg-white rounded-xl border border-feisen-borde">
                  <header className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-feisen-texto font-mono text-sm">{numOrden(orden.numero)}</p>
                      <p className="text-xs text-feisen-texto-2 tabular-nums">{fmtFecha(orden.fecha)}</p>
                    </div>
                    <span className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-fondo text-feisen-texto-2 border border-feisen-borde-suave">
                      Completada
                    </span>
                  </header>

                  {q && piezasQueCoinciden(orden, q).length < piezas.length && (
                    <div className="px-4 pb-1">
                      <AvisoFiltroPiezas visibles={visibles.length} total={piezas.length} consulta={q}
                        filtrando={verTodas[orden.id] !== q}
                        onVerTodas={() => setVerTodas(prev => ({ ...prev, [orden.id]: q }))}
                        onFiltrar={() => setVerTodas(prev => ({ ...prev, [orden.id]: undefined }))} />
                    </div>
                  )}

                  <div className="divide-y divide-feisen-borde-suave">
                    {Object.entries(grupos).filter(([, ps]) => ps.some(p => idsVisibles.has(p.id))).map(([persona, ps]) => {
                      const subConf = ps.reduce((s, p) => s + Number(p.cantidad_conforme || 0), 0)
                      const subNC   = ps.reduce((s, p) => s + Number(p.cantidad_nc || 0), 0)
                      const conPeso = ps.some(p => Number(p.items?.peso_unitario || 0) > 0)
                      const subKg   = ps.reduce((s, p) => s + Number(p.cantidad_conforme || 0) * Number(p.items?.peso_unitario || 0), 0)
                      return (
                        <div key={persona || 'todos'} className="px-4 py-2">
                          {hayAsignados && (
                            <div className="flex items-center justify-between gap-2 py-1">
                              <p className="text-sm font-semibold text-feisen-texto flex items-center gap-1.5 min-w-0">
                                <User size={15} className="text-feisen-texto-2 shrink-0" /><span className="truncate">{persona}</span>
                              </p>
                              <p className="text-xs text-feisen-texto-2 tabular-nums text-right shrink-0">
                                {subConf} conf{conPeso && <> · <span className="font-semibold text-feisen-texto">{kg(subKg, 1)} kg</span></>}{subNC > 0 && ` · ${subNC} NC`}
                              </p>
                            </div>
                          )}
                          <ul className="divide-y divide-feisen-borde-suave">
                            {ps.filter(p => idsVisibles.has(p.id)).map(p => {
                              const conf = Number(p.cantidad_conforme || 0)
                              const nc   = Number(p.cantidad_nc || 0)
                              const peso = Number(p.items?.peso_unitario || 0)
                              return (
                                <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                                  <div className="min-w-0">
                                    <p className="text-sm text-feisen-texto truncate">{p.items?.nombre}</p>
                                    {hayAsignados && peso > 0 && <p className="text-xs text-feisen-texto-2 tabular-nums">{kg(peso, 2)} kg/ud</p>}
                                  </div>
                                  <div className="text-right shrink-0 tabular-nums">
                                    <p className="text-sm font-semibold text-feisen-texto">{conf} <span className="font-normal text-feisen-texto-2 text-xs">conf</span></p>
                                    {hayAsignados && peso > 0 && <p className="text-xs text-feisen-texto-2">{kg(conf * peso, 1)} kg</p>}
                                    {nc > 0 && <p className="text-xs text-feisen-texto-2">{nc} NC</p>}
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      )
                    })}
                  </div>

                  {(totalConf > 0 || totalNC > 0) && (
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-feisen-borde-suave text-sm tabular-nums">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">Total</span>
                      <span className="text-right">
                        <span className="font-semibold text-feisen-texto">{totalConf} conformes</span>
                        {totalNC > 0 && <span className="text-feisen-texto-2"> · {totalNC} NC</span>}
                      </span>
                    </div>
                  )}

                  {/* Panel merma completada */}
                  {(() => {
                    const ref = numOrden(orden.numero)
                    const mov = movsComp[ref]
                    const kgHierro    = mov?.hierro    || 0
                    const kgVaceadero = mov?.vaceadero || 0
                    const kgPiezas    = piezas.reduce((s, p) => s + Number(p.cantidad_conforme || 0) * Number(p.items?.peso_unitario || 0), 0)
                    const hayPesos    = piezas.some(p => Number(p.items?.peso_unitario || 0) > 0)
                    if (!kgHierro && !kgVaceadero) return null
                    const kgMerma  = kgHierro - kgPiezas - kgVaceadero
                    const pctMerma = kgHierro > 0 ? (kgMerma / kgHierro * 100) : 0
                    return (
                      <div className="border-t border-feisen-borde-suave px-4 py-3">
                        <BalanceKg
                          hierro={`${kg(kgHierro, 1)} kg`}
                          piezas={hayPesos ? `${kg(kgPiezas, 1)} kg` : '—'}
                          vaceadero={`${kg(kgVaceadero, 2)} kg`}
                          merma={hayPesos && kgMerma > 0 ? `${kg(kgMerma, 1)} kg` : '—'}
                          mermaPct={hayPesos && kgMerma > 0 ? `${kg(pctMerma, 1)} % del hierro` : null} />
                      </div>
                    )
                  })()}
                </article>
              )
            })}
          </div>
        )
      })()}

      {/* ── Vista Por recoger ── */}
      {tab === 'pendientes' && !cargando && filtradas.length === 0 && (
        <Vacio icono={PackageCheck}
          titulo={busqueda ? `Ninguna orden coincide con "${busqueda.trim()}"` : 'No hay órdenes por recoger'}
          texto={busqueda ? 'Prueba con el número de la orden (ORD-MOL-…), la fecha dd/mm/aaaa, parte del nombre de la pieza o el moldeador.'
            : 'Las órdenes de moldeo pendientes aparecen aquí para registrar lo que salió del vaciado. Crea una orden de moldeo y vuelve después de la fundida.'} />
      )}

      {tab === 'pendientes' && !cargando && filtradas.length > 0 && (
        <div className="space-y-3">
          {filtradas.map(orden => {
            const piezas  = orden.ordenes_moldeo_piezas || []
            const avOrden = avancesRef[orden.id] || {}
            const totalMoldeado = piezas.reduce((s, p) => s + (avOrden[p.id] || 0), 0)
            const totalPlaneado = piezas.reduce((s, p) => s + Number(p.cantidad_planeada || 0), 0)
            const abierta = expandido === orden.id
            // Piezas que se ven con la búsqueda; totales, validaciones y guardar usan TODAS
            const visibles = piezasVisibles(orden, busqueda, true)
            const qPend = busqueda.trim()
            const filtrandoPiezas = qPend && visibles.length < piezas.length

            return (
              <article key={orden.id}
                className={`bg-white rounded-xl border ${abierta ? 'border-feisen-azul/40' : 'border-feisen-borde'}`}>

                {/* Fila resumen */}
                <button type="button" onClick={() => toggle(orden)} aria-expanded={abierta}
                  className="w-full flex items-center gap-3 px-4 py-3 min-h-[64px] text-left rounded-xl hover:bg-feisen-fondo active:bg-feisen-fondo transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-feisen-texto font-mono text-sm">{numOrden(orden.numero)}</span>
                      <span className="rounded-md px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-700">Por recoger</span>
                    </div>
                    <p className="text-xs text-feisen-texto-2 mt-0.5 tabular-nums">
                      {fmtFecha(orden.fecha)} · {piezas.length} {piezas.length === 1 ? 'pieza' : 'piezas'} · {totalPlaneado} planeadas
                      {avancesRef[orden.id] && totalMoldeado > 0 && ` · ${totalMoldeado} moldeadas`}
                    </p>
                    {filtrandoPiezas && (
                      <p className="text-xs text-feisen-azul font-medium mt-0.5 tabular-nums">
                        {visibles.length} {visibles.length === 1 ? 'pieza coincide' : 'piezas coinciden'} con «{qPend}»
                      </p>
                    )}
                  </div>
                  {abierta
                    ? <ChevronUp size={18} className="text-feisen-texto-2 shrink-0" />
                    : <ChevronDown size={18} className="text-feisen-texto-2 shrink-0" />}
                </button>

                {/* Éxito */}
                {exitoOrden === orden.id && (
                  <div className="border-t border-feisen-borde-suave px-4 py-6 flex flex-col items-center gap-2 text-center">
                    <span className="w-11 h-11 rounded-full bg-emerald-50 grid place-items-center">
                      <CheckCircle2 size={26} className="text-emerald-700" />
                    </span>
                    <p className="text-sm font-semibold text-feisen-texto">Recogida registrada</p>
                    <p className="text-xs text-feisen-texto-2 max-w-sm">
                      Las piezas conformes ingresaron al inventario de Fundición
                      {fundidaSel[orden.id] ? ' · se descontó el hierro colado' : ''}
                      {Number(vaceaderoKg[orden.id] || 0) > 0 ? ` · ${vaceaderoKg[orden.id]} kg de vaceadero registrados` : ''}.
                    </p>
                  </div>
                )}

                {/* Detalle expandido */}
                {abierta && exitoOrden !== orden.id && (() => {
                  const kgVacManual = Number(vaceaderoKg[orden.id] || 0)
                  const kgVacTotal = kgVacManual
                  const totConf = piezas.reduce((s, p) => s + Number(getField(orden.id, p.id, 'conforme') || 0), 0)
                  const totNC   = piezas.reduce((s, p) => s + Number(getField(orden.id, p.id, 'nc') || 0), 0)
                  // No conformes: solo informativo, en unidades y % de lo recogido (no en kg)
                  const pctNC   = totConf + totNC > 0 ? (totNC / (totConf + totNC)) * 100 : 0
                  const conCantidad = piezas.some(p => Number(getField(orden.id, p.id, 'conforme') || 0) + Number(getField(orden.id, p.id, 'nc') || 0) > 0)
                  const faltanAclarar = piezas.filter(p => {
                    const plan = Number(p.cantidad_planeada || 0)
                    const suma = Number(getField(orden.id, p.id, 'conforme') || 0) + Number(getField(orden.id, p.id, 'nc') || 0)
                    return plan > 0 && suma < plan && String(getField(orden.id, p.id, 'faltante') || '').trim().length < 3
                  }).length

                  return (
                    <div className="border-t border-feisen-borde-suave px-3 sm:px-4 pt-4 pb-3 space-y-4">
                      <AvisoBorrador borrador={borrador} />

                      {/* ── Piezas ── */}
                      <section className="space-y-2">
                        <TituloSeccion titulo="Piezas" detalle={`${piezas.length} ${piezas.length === 1 ? 'pieza' : 'piezas'} · ${totalPlaneado} planeadas`} />
                        {qPend && piezasQueCoinciden(orden, qPend).length < piezas.length && (
                          <AvisoFiltroPiezas visibles={visibles.length} total={piezas.length} consulta={qPend}
                            filtrando={verTodas[orden.id] !== qPend}
                            onVerTodas={() => setVerTodas(prev => ({ ...prev, [orden.id]: qPend }))}
                            onFiltrar={() => setVerTodas(prev => ({ ...prev, [orden.id]: undefined }))}
                            nota="Al registrar se guardan todas las piezas de la orden, también las ocultas." />
                        )}
                        {(() => {
                          // Filtro por moldeador (solo cambia lo que se ve; registrar guarda todas las piezas)
                          const mols = []
                          for (const p of piezas) {
                            const k = claveMol(p)
                            const m = mols.find(x => x.k === k)
                            if (m) m.n++; else mols.push({ k, nombre: (p.asignado_a || '').trim() || 'Sin moldeador', n: 1 })
                          }
                          if (mols.length < 2) return null
                          mols.sort((a, b) => (a.k === '') - (b.k === '') || a.nombre.localeCompare(b.nombre, 'es'))
                          const sel = filtroMol[orden.id]
                          const chip = (k, texto, n) => {
                            const activo = sel === k
                            return (
                              <button key={k ?? '_todos'} type="button" aria-pressed={activo}
                                onClick={() => setFiltroMol(prev => { const c = { ...prev }; if (k === undefined) delete c[orden.id]; else c[orden.id] = k; return c })}
                                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[36px] text-sm font-medium transition-colors
                                  ${activo ? 'bg-feisen-azul border-feisen-azul text-white' : 'bg-white border-feisen-borde text-feisen-texto hover:bg-feisen-fondo'}`}>
                                {texto} <span className={`tabular-nums text-xs ${activo ? 'text-white/80' : 'text-feisen-texto-2'}`}>{n}</span>
                              </button>
                            )
                          }
                          return (
                            <div className="space-y-1">
                              <div role="group" aria-label="Ver piezas de un moldeador" className="flex gap-2 overflow-x-auto overscroll-contain pb-1">
                                {chip(undefined, 'Todos', piezas.length)}
                                {mols.map(m => chip(m.k, m.nombre, m.n))}
                              </div>
                              {sel !== undefined && (
                                <p className="text-xs text-feisen-texto-2">Al registrar se guardan todas las piezas de la orden, también las de otros moldeadores.</p>
                              )}
                            </div>
                          )
                        })()}
                        {visibles.length === 0 && (
                          <p className="text-sm text-feisen-texto-2 bg-feisen-fondo rounded-lg px-3 py-3">Ninguna pieza de este moldeador coincide con la búsqueda.</p>
                        )}
                        {visibles.map(p => {
                          const conf = Number(getField(orden.id, p.id, 'conforme') || 0)
                          const nc   = Number(getField(orden.id, p.id, 'nc') || 0)
                          const plan = Number(p.cantidad_planeada || 0)
                          return (
                            <div key={p.id} className="border border-feisen-borde rounded-xl p-3 space-y-3">
                              {/* Encabezado pieza */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="font-semibold text-feisen-texto text-sm leading-snug">{p.items?.nombre}</p>
                                  <p className="text-xs text-feisen-texto-2 mt-0.5">
                                    {[p.asignado_a && `Moldeador: ${p.asignado_a}`, p.items?.peso_unitario && `${kg(Number(p.items.peso_unitario), 2)} kg/ud`].filter(Boolean).join(' · ')}
                                  </p>
                                  {!(Number(p.items?.peso_unitario || 0) > 0) && (
                                    <label className="mt-2 block">
                                      <span className="flex items-center gap-1 text-xs font-medium text-amber-700">
                                        <AlertTriangle size={12} /> Pieza sin peso: pesa una y escríbelo
                                      </span>
                                      <span className="mt-1 flex items-center gap-2">
                                        <input type="text" inputMode="decimal" placeholder="Ej. 2,5"
                                          value={getField(orden.id, p.id, 'peso')}
                                          onChange={e => setField(orden.id, p.id, 'peso', e.target.value.replace(/[^0-9.,]/g, ''))}
                                          aria-label={`Peso en kg de una pieza de ${p.items?.nombre}`}
                                          className={claseInput + ' min-h-[44px] w-28 tabular-nums'} />
                                        <span className="text-sm text-feisen-texto-2 whitespace-nowrap">kg por pieza</span>
                                      </span>
                                    </label>
                                  )}
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <p className="text-lg font-semibold text-feisen-texto leading-tight">{p.cantidad_planeada}</p>
                                  <p className="text-[11px] uppercase tracking-wide text-feisen-texto-2">planeadas</p>
                                  {avOrden[p.id] > 0 && (
                                    <p className="text-xs text-feisen-azul font-medium mt-0.5">{avOrden[p.id]} moldeadas</p>
                                  )}
                                </div>
                              </div>

                              {/* Conformes / NC */}
                              <div className="divide-y divide-feisen-borde-suave border-t border-feisen-borde-suave">
                                <div className="flex items-center justify-between gap-3 pt-2 pb-2">
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-feisen-texto">Conformes</p>
                                    <p className="text-xs text-feisen-texto-2">Entran a Fundición</p>
                                  </div>
                                  <Contador etiqueta="Conformes" valor={getField(orden.id, p.id, 'conforme')}
                                    onCambiar={v => {
                                      const conf = soloNumero(v)
                                      setField(orden.id, p.id, 'conforme', conf)
                                      const plan = Number(p.cantidad_planeada || 0)
                                      const ncAuto = Math.max(0, plan - Number(conf || 0))
                                      if (plan > 0) setField(orden.id, p.id, 'nc', String(ncAuto))
                                    }} />
                                </div>
                                <div className="flex items-center justify-between gap-3 pt-2">
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-feisen-texto">No conformes</p>
                                    <p className="text-xs text-feisen-texto-2">Solo se cuentan; su peso real va en “recogidos aparte”</p>
                                  </div>
                                  <Contador etiqueta="No conformes" valor={getField(orden.id, p.id, 'nc')}
                                    onCambiar={v => setField(orden.id, p.id, 'nc', soloNumero(v))} />
                                </div>
                              </div>

                              {nc > 0 && (
                                <label className="block space-y-1.5">
                                  <span className="block text-sm font-medium text-feisen-texto">Motivo de las no conformes *</span>
                                  <select
                                    value={getField(orden.id, p.id, 'motivo')}
                                    onChange={e => setField(orden.id, p.id, 'motivo', e.target.value)}
                                    className={claseInput + ' min-h-[44px]'}>
                                    <option value="">Elige el motivo…</option>
                                    {/* Si la orden ya traía un motivo escrito a mano, se conserva como opción */}
                                    {getField(orden.id, p.id, 'motivo') && !MOTIVOS_NC_FUNDICION.includes(getField(orden.id, p.id, 'motivo')) &&
                                      <option value={getField(orden.id, p.id, 'motivo')}>{getField(orden.id, p.id, 'motivo')}</option>}
                                    {MOTIVOS_NC_FUNDICION.map(m => <option key={m} value={m}>{m}</option>)}
                                  </select>
                                </label>
                              )}

                              {/* Avisos: suma por encima o por debajo de lo planeado */}
                              {plan > 0 && conf + nc > plan && (
                                <p className="text-xs text-amber-700 flex items-start gap-1.5">
                                  <AlertTriangle size={14} className="shrink-0 mt-px" />
                                  <span>La suma ({conf + nc}) supera lo planeado ({plan}) en {conf + nc - plan}. Se puede guardar (piezas de otras fundidas).</span>
                                </p>
                              )}
                              {plan > 0 && conf + nc < plan && (
                                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
                                  <p className="text-xs text-amber-800 font-semibold flex items-start gap-1.5">
                                    <AlertTriangle size={14} className="shrink-0 mt-px" />
                                    <span>No salió todo lo planeado: faltan <span className="tabular-nums">{plan - conf - nc} de {plan}</span>. Explica por qué.</span>
                                  </p>
                                  <input type="text"
                                    aria-label={`Aclaración del faltante de ${p.items?.nombre || 'la pieza'}`}
                                    value={getField(orden.id, p.id, 'faltante')}
                                    onChange={e => setField(orden.id, p.id, 'faltante', e.target.value)}
                                    placeholder="Ej: no se moldeó, se rompió el molde, falta arena…"
                                    className="w-full min-h-[44px] border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm text-feisen-texto focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                                  />
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </section>

                      {/* ── Vincular fundida ── */}
                      <section className="space-y-2">
                        <TituloSeccion titulo="Fundida" detalle="Opcional" />
                        <label className="block space-y-1.5">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-feisen-texto">
                            <Flame size={16} className="text-feisen-texto-2" /> ¿De qué fundida salieron estas piezas?
                          </span>
                          <select
                            value={fundidaSel[orden.id] || ''}
                            onChange={e => setFundidaSel(prev => ({ ...prev, [orden.id]: e.target.value }))}
                            className={claseInput + ' min-h-[44px] text-sm'}
                          >
                            <option value="">Sin vincular</option>
                            {fundidas.map(f => {
                              const usada = fundidaUsada[f.id] && fundidaUsada[f.id] !== numOrden(orden.numero)
                              return (
                                <option key={f.id} value={f.id} disabled={usada}>
                                  {numFun(f.numero)} · {fmtFecha(f.fecha)} · {usada ? `hierro ya descontado en ${fundidaUsada[f.id]}` : `${f.hierro_colado} kg hierro colado`}
                                </option>
                              )
                            })}
                          </select>
                        </label>

                        {/* Panel de merma */}
                        {fundidaSel[orden.id] && (() => {
                          const fundida   = fundidas.find(f => f.id === fundidaSel[orden.id])
                          const kgEntrada = Number(fundida?.hierro_colado || 0)
                          const kgPiezas  = calcKgPiezas(orden)
                          const hayPesos  = piezas.some(p => pesoDe(orden.id, p) > 0)
                          // Vaceadero = lo recogido aparte (pesado); las NC no suman peso unitario
                          const kgVaceadero = kgVacManual
                          // Merma real = hierro - piezas buenas - vaceadero
                          const kgMerma  = kgEntrada - kgPiezas - kgVaceadero
                          const pctMerma = kgEntrada > 0 ? (kgMerma / kgEntrada * 100) : 0

                          return (
                            <div className="space-y-2">
                              <BalanceKg
                                hierro={`${kg(kgEntrada, 1)} kg`}
                                piezas={hayPesos ? `${kg(kgPiezas, 1)} kg` : 'Sin peso unitario'}
                                vaceadero={`${kg(kgVaceadero, 2)} kg`}
                                vaceaderoDetalle={null}
                                merma={hayPesos ? (kgMerma > 0 ? `${kg(kgMerma, 1)} kg` : '0 kg') : '—'}
                                mermaPct={hayPesos && kgMerma > 0 ? `${kg(pctMerma, 1)} % del hierro` : null} />
                              {hayPesos && kgEntrada > 0 && (
                                <p className="text-xs text-feisen-texto-2 tabular-nums">
                                  Merma = hierro colado − piezas buenas − vaceadero
                                </p>
                              )}
                              <p className="text-xs text-feisen-texto-2 flex items-start gap-1.5">
                                <Info size={14} className="shrink-0 mt-px" />
                                {fundidaPropia[fundida?.id]
                                  ? <span>Los <strong className="font-semibold text-feisen-texto tabular-nums">{kg(kgEntrada, 1)} kg</strong> de hierro ya se descontaron al registrar la fundida (había − quedó). Aquí solo se usan para la merma.</span>
                                  : <span>Al guardar se descuentan <strong className="font-semibold text-feisen-texto tabular-nums">{kg(kgEntrada, 1)} kg</strong> de hierro colado del inventario de Fundición.</span>}
                              </p>
                            </div>
                          )
                        })()}
                      </section>

                      {/* ── Vaceadero ── */}
                      <section className="space-y-2">
                        <TituloSeccion titulo="Vaceadero" detalle="Entra al inventario" />
                        <label className="block space-y-1.5">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-feisen-texto">
                            <Recycle size={16} className="text-feisen-texto-2" /> Kg recogidos aparte <span className="font-normal text-feisen-texto-2">(opcional)</span>
                          </span>
                          <div className="relative">
                            <input
                              type="number" min="0" step="0.1" inputMode="decimal"
                              value={vaceaderoKg[orden.id] || ''}
                              onChange={e => setVaceaderoKg(prev => ({ ...prev, [orden.id]: e.target.value }))}
                              placeholder="0"
                              className={claseInput + ' min-h-[44px] pr-12 text-right font-semibold tabular-nums'}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-feisen-texto-2 pointer-events-none">kg</span>
                          </div>
                        </label>
                        <p className="text-xs text-feisen-texto-2">
                          Pese aquí el vaceadero, lo recuperado y las piezas no conformes: su peso real es el que entra al inventario.
                        </p>
                        {totConf + totNC > 0 && (
                          <dl className="text-sm tabular-nums divide-y divide-feisen-borde-suave border border-feisen-borde-suave rounded-lg">
                            <div className="flex justify-between gap-3 px-3 py-2">
                              <dt className="text-feisen-texto-2">No conformes <span className="text-xs">(informativo)</span></dt>
                              <dd className={totNC > 0 ? 'text-amber-700 font-medium' : 'text-feisen-texto'}>
                                {totNC} und · {kg(pctNC, 1)} % de lo recogido
                              </dd>
                            </div>
                            <div className="flex justify-between gap-3 px-3 py-2 font-semibold">
                              <dt className="text-feisen-texto">Vaceadero que entra</dt>
                              <dd className="text-feisen-texto">{kg(kgVacTotal, 2)} kg</dd>
                            </div>
                          </dl>
                        )}
                      </section>

                      {/* Error */}
                      {errores[orden.id] && (
                        <div role="alert" className="flex items-start gap-2 bg-feisen-rojo-suave text-feisen-rojo rounded-lg px-3 py-2.5 text-sm">
                          <AlertTriangle size={16} className="shrink-0 mt-0.5" /> <span>{errores[orden.id]}</span>
                        </div>
                      )}

                      {/* Guardar: fijo abajo en celular, con el resumen */}
                      <div className="sticky bottom-[calc(4.5rem_+_env(safe-area-inset-bottom,0px))] lg:bottom-4 z-10">
                        <div className="flex items-center gap-3 bg-white border border-feisen-borde rounded-xl shadow-sm pl-3 pr-2 py-2">
                          <div className="flex-1 min-w-0 text-sm leading-tight">
                            {conCantidad
                              ? <p className="font-semibold text-feisen-texto tabular-nums">{totConf} conf · {totNC} NC{totNC > 0 ? ` (${kg(pctNC, 1)} %)` : ''}</p>
                              : <p className="font-semibold text-feisen-texto">Sin cantidades</p>}
                            <p className={`text-xs truncate ${faltanAclarar ? 'text-amber-700' : 'text-feisen-texto-2'}`}>
                              {faltanAclarar
                                ? `${faltanAclarar} ${faltanAclarar === 1 ? 'pieza' : 'piezas'} sin aclarar faltante`
                                : [fundidaSel[orden.id] && 'descuenta hierro', kgVacTotal > 0 && `${kg(kgVacTotal, 1)} kg vaceadero`].filter(Boolean).join(' · ') || 'Cierra la orden'}
                            </p>
                          </div>
                          <button type="button" onClick={unaVez(() => guardarRecogida(orden))} disabled={guardando === orden.id}
                            className="inline-flex items-center gap-2 bg-feisen-azul text-white rounded-lg px-4 min-h-[48px] text-[15px] font-semibold disabled:opacity-60 hover:opacity-90 active:scale-[.98] transition">
                            {guardando === orden.id
                              ? <><Loader2 size={18} className="animate-spin" /> Registrando…</>
                              : 'Registrar recogida'}
                          </button>
                        </div>
                      </div>

                    </div>
                  )
                })()}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Piezas visuales de esta pantalla ────────────────────────────────────────
function TituloSeccion({ titulo, detalle }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">{titulo}</h3>
      {detalle && <span className="text-xs text-feisen-texto-2 tabular-nums">{detalle}</span>}
    </div>
  )
}

// Aviso cuando la búsqueda deja ver solo algunas piezas de una orden (con botón para ver todas)
function AvisoFiltroPiezas({ visibles, total, consulta, filtrando, onVerTodas, onFiltrar, nota }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-feisen-azul-suave px-3 py-1.5 text-xs text-feisen-texto">
      <span className="tabular-nums">
        {filtrando
          ? <>Mostrando {visibles} de {total} piezas que coinciden con «{consulta}»</>
          : <>Mostrando las {total} piezas de la orden</>}
      </span>
      <button type="button" onClick={filtrando ? onVerTodas : onFiltrar}
        className="font-semibold text-feisen-azul underline underline-offset-2 hover:opacity-80 min-h-[32px]">
        {filtrando ? 'Ver todas' : `Solo las que coinciden con «${consulta}»`}
      </button>
      {nota && filtrando && <span className="basis-full text-feisen-texto-2">{nota}</span>}
    </div>
  )
}

// Balance de kilos de la fundida: hierro colado → piezas buenas + vaceadero + merma
function BalanceKg({ hierro, piezas, vaceadero, vaceaderoDetalle, merma, mermaPct }) {
  const filas = [
    ['Hierro colado', hierro, null],
    ['Piezas buenas', piezas, null],
    ['Vaceadero', vaceadero, vaceaderoDetalle],
    ['Merma real', merma, mermaPct],
  ]
  return (
    <dl className="grid grid-cols-2 gap-px bg-feisen-borde-suave border border-feisen-borde-suave rounded-lg overflow-hidden">
      {filas.map(([etq, valor, extra]) => (
        <div key={etq} className="bg-white px-3 py-2 min-w-0">
          <dt className="text-[11px] uppercase tracking-wide text-feisen-texto-2">{etq}</dt>
          <dd className="text-right tabular-nums">
            <span className="block text-base font-semibold text-feisen-texto">{valor}</span>
            {extra && <span className="block text-xs text-feisen-texto-2">{extra}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Vacio({ icono: Icono, titulo, texto }) {
  return (
    <div className="bg-white border border-feisen-borde rounded-xl px-6 py-12 text-center">
      <Icono size={36} className="text-feisen-texto-2 mx-auto mb-3" />
      <p className="font-semibold text-feisen-texto">{titulo}</p>
      <p className="text-sm text-feisen-texto-2 mt-1 max-w-sm mx-auto">{texto}</p>
    </div>
  )
}

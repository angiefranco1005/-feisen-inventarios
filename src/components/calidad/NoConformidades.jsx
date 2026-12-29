import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { siguienteNumero } from '../../utils/siguienteNumero'
import { useAuth } from '../../contexts/AuthContext'
import Spinner from '../shared/Spinner'
import Modal from '../shared/Modal'
import Alerta from '../shared/Alerta'
import { MOTIVOS_NC_FUNDICION } from '../fundicion/indicadoresFundicion'
import { nombreBodega } from '../../utils/bodegasCatalogo'
import { useBorradorForm, useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador, { RetomarBorrador } from '../shared/AvisoBorrador'
import { ShieldAlert, Plus, RefreshCw, ChevronRight, Check, X, Search, User, AlertTriangle } from '../shared/iconos'

// Tipos de defecto según el área (2026-11-20, KPIs 2027): Fundición usa la misma lista que la
// recogida; Mecanizados tiene la suya. Áreas sin lista propia ven las dos.
const BODEGA_FUNDICION   = 'a0604489-2768-445b-8e68-e450ef8520ed'
const BODEGA_MECANIZADOS = '03a709ac-0bee-457a-80a1-0a1603218d34'
const TIPOS_MECANIZADO = [
  'Dimensión incorrecta / fuera de tolerancia',
  'Acabado superficial deficiente',
  'Rotura / pieza partida',
  'Rosca defectuosa',
  'Error de programa o de montaje',
  'Golpe o daño al manipular',
  'Defecto de fundición encontrado al mecanizar',
  'Otro',
]
function tiposDe(bodegaId) {
  if (bodegaId === BODEGA_FUNDICION) return MOTIVOS_NC_FUNDICION
  if (bodegaId === BODEGA_MECANIZADOS) return TIPOS_MECANIZADO
  return [...new Set([...MOTIVOS_NC_FUNDICION.filter(t => t !== 'Otro'), ...TIPOS_MECANIZADO])]
}
// Quién responde por la pieza y a qué orden se refiere, según el área
const esMec = bodegaId => bodegaId === BODEGA_MECANIZADOS
const esFund = bodegaId => bodegaId === BODEGA_FUNDICION
// Mecanizados: hay que decir a qué área se devuelve (29/12/2026). Con área, la pieza sale del
// inventario de Mecanizados; con SIN_DEVOLVER no se mueve nada.
const SIN_DEVOLVER = 'no'

// Consecutivo del usuario (SAL-/ENT-iniciales-0001), igual que en Fundidas y Recogida
async function generarNumero(perfil, prefijo) {
  const iniciales = (perfil?.nombre || 'USR').trim().split(/\s+/).map(n => n.charAt(0).toUpperCase()).join('')
  const pre = `${prefijo}-${iniciales}-`
  const { data: last } = await supabase.from('movimientos').select('numero').like('numero', `${pre}%`)
    .order('numero', { ascending: false }).limit(1).maybeSingle()
  const n = last?.numero ? parseInt(last.numero.replace(pre, ''), 10) || 0 : 0
  return `${pre}${String(n + 1).padStart(4, '0')}`
}

const DESTINOS = [
  { value: 'vaceadero', label: 'Vaceadero (refundir)' },
  { value: 'reproceso', label: 'Reproceso' },
  { value: 'chatarra',  label: 'Chatarra / desecho' },
  { value: 'aprobado',  label: 'Aprobado con observación' },
  { value: 'otro',      label: 'Otro' },
]

const ESTADO_CONFIG = {
  abierto:  { label: 'Abierto',  color: 'bg-red-100 text-red-700' },
  cerrado:  { label: 'Cerrado',  color: 'bg-gray-100 text-gray-600' },
}

const FORM_VACIO = {
  item_nombre: '',
  item_id: '',
  cantidad_afectada: '1',
  bodega_nombre: '',
  bodega_id: '',
  area_devolucion: '',
  fecha_deteccion: new Date().toISOString().split('T')[0],
  tipo_defecto: '',
  tipo_defecto_otro: '',
  descripcion: '',
  referencia_orden: '',
  moldeador: '',
}

const FORM_CIERRE_VACIO = {
  destino_final: '',
  accion_tomada: '',
  observaciones_cierre: '',
}

export default function NoConformidades() {
  const { perfil, esAdmin, rolEfectivo } = useAuth()
  // Área por defecto según el rol: Mecanizados (William y el centro de mecanizado de Leonardo) o Fundición
  const bodegaPorRol = ['JEFE_MECANIZADOS', 'JEFE_MANTENIMIENTO'].includes(rolEfectivo) ? BODEGA_MECANIZADOS
    : rolEfectivo === 'JEFE_FUNDICION' ? BODEGA_FUNDICION : ''
  const [ncs,           setNcs]           = useState([])
  const [items,         setItems]         = useState([])
  const [bodegas,       setBodegas]       = useState([])
  const [cargando,      setCargando]      = useState(true)
  const [filtroEstado,  setFiltroEstado]  = useState('abierto')
  const [busqueda,      setBusqueda]      = useState('')
  const [expandido,     setExpandido]     = useState(null)
  const [modalCrear,    setModalCrear]    = useState(false)
  const [ncACerrar,     setNcACerrar]     = useState(null)
  const [form,          setForm]          = useState(FORM_VACIO)
  const [formCierre,    setFormCierre]    = useState(FORM_CIERRE_VACIO)
  const [guardando,     setGuardando]     = useState(false)
  const [msg,           setMsg]           = useState(null)

  // NC de Fundición ya guardada a la que le falta descontar el inventario (reintento sin duplicar)
  const [pendienteInv,  setPendienteInv]  = useState(null)
  // Moldeadores para elegir: los de RRHH y los nombres que ya se usan en las órdenes de moldeo
  const [moldeadores,   setMoldeadores]   = useState([])

  // Selector de item
  const [busqItem,        setBusqItem]        = useState('')
  const [mostrarItems,    setMostrarItems]    = useState(false)

  useEffect(() => { cargar() }, [])

  // Borrador automático (hooks/useBorrador.js), solo mientras la ventana de crear está abierta
  const borradorCierre = useBorradorForm({ clave: ncACerrar ? `nc-cerrar:${ncACerrar.id}` : null, form: formCierre, setForm: setFormCierre })
  const borrador = useBorrador({
    clave: modalCrear ? 'nc-nueva' : null, descartable: !pendienteInv,
    datos: { form, busqItem, pendienteInv },
    hayDatos: !!pendienteInv || [form.item_nombre, form.tipo_defecto, form.descripcion, form.referencia_orden, form.moldeador, busqItem].some(v => String(v || '').trim()),
    alRecuperar: d => {
      setForm(f => ({ ...f, ...d.form })); setBusqItem(d.busqItem); setPendienteInv(d.pendienteInv)
      return d.pendienteInv ? [`La ${d.pendienteInv.numero} ya quedó registrada; falta descontar el inventario. Toca “Reintentar descuento”.`] : []
    },
    alDescartar: () => formVacio(),
    // Las que descuentan (Fundición, o Mecanizados con devolución) están completas cuando ya salió del inventario
    yaGuardado: async id => {
      const { data: nc, error } = await supabase.from('no_conformidades').select('numero, bodega_id, area_devolucion_id').eq('id', id).maybeSingle()
      if (error) throw error
      if (!nc || !(esFund(nc.bodega_id) || nc.area_devolucion_id)) return !!nc
      const { data, error: e2 } = await supabase.from('movimientos').select('id').eq('referencia', nc.numero).eq('tipo', 'salida').eq('revertido', false).limit(1)
      if (e2) throw e2
      return data.length > 0
    },
  })

  async function cargar() {
    setCargando(true)
    const [{ data: ncsData }, { data: itsData }, { data: bodData }, rrhh, usados] = await Promise.all([
      supabase.from('no_conformidades')
        .select('*, items(nombre), bodegas(nombre), detectado_por:profiles!no_conformidades_detectado_por_fkey(nombre), cerrado_por:profiles!no_conformidades_cerrado_por_fkey(nombre)')
        .order('created_at', { ascending: false })
        .limit(500),
      fetchAllPages((d, h) => supabase.from('items').select('id, nombre, bodega_id, peso_unitario, precio_costo').eq('activo', true).order('nombre').order('id').range(d, h)),
      supabase.from('bodegas').select('id, nombre').order('nombre'),
      supabase.rpc('moldeadores_fundicion'),
      supabase.from('ordenes_moldeo_piezas').select('asignado_a').not('asignado_a', 'is', null).limit(3000),
    ])
    const nombres = [
      ...(rrhh?.error ? [] : (rrhh?.data || []).map(m => `${m.nombres || ''} ${m.apellidos || ''}`.trim())),
      ...(usados?.data || []).map(r => (r.asignado_a || '').trim()),
    ].filter(Boolean)
    setMoldeadores([...new Map(nombres.map(n => [n.toUpperCase(), n])).values()].sort((a, b) => a.localeCompare(b, 'es')))
    setNcs(ncsData || [])
    setItems(itsData || [])
    setBodegas(bodData || [])
    setCargando(false)
  }

  // ── Crear NC ──────────────────────────────────────────────────────────────────
  async function crearNC() {
    // La NC ya quedó guardada en un intento anterior: solo falta el inventario
    if (pendienteInv) { await descontarInventario(pendienteInv); return }
    if (!form.cantidad_afectada || Number(form.cantidad_afectada) <= 0) {
      setMsg({ tipo: 'error', texto: 'La cantidad debe ser mayor a 0.' }); return
    }
    if (!form.bodega_id) { setMsg({ tipo: 'error', texto: 'Elige el área donde se encontró.' }); return }
    if (!form.tipo_defecto) { setMsg({ tipo: 'error', texto: 'Elige el tipo de defecto.' }); return }
    const tipoDefecto = form.tipo_defecto === 'Otro' ? (form.tipo_defecto_otro.trim() ? `Otro: ${form.tipo_defecto_otro.trim()}` : 'Otro') : form.tipo_defecto
    // Fundición: la pieza se descuenta del inventario y los kg se le restan al moldeador (Angie, 24/11/2026)
    const fund = esFund(form.bodega_id)
    // Mecanizados: si se devuelve a otra área, sale del inventario de Mecanizados (Angie, 29/12/2026)
    const mec = esMec(form.bodega_id)
    if (mec && !form.area_devolucion) { setMsg({ tipo: 'error', texto: 'Elige a qué área se devuelve, o “No se devuelve”.' }); return }
    const area = mec && form.area_devolucion !== SIN_DEVOLVER ? bodegas.find(b => b.id === form.area_devolucion) : null
    if (mec && form.area_devolucion !== SIN_DEVOLVER && !area) { setMsg({ tipo: 'error', texto: 'Elige de nuevo a qué área se devuelve.' }); return }
    const descuenta = fund || !!area
    const item = descuenta ? items.find(i => i.id === form.item_id) : null
    if (area && item?.bodega_id !== BODEGA_MECANIZADOS) { setMsg({ tipo: 'error', texto: 'Elige la pieza de la lista de Mecanizados: hace falta para descontarla del inventario.' }); return }
    if (descuenta && !Number.isInteger(Number(form.cantidad_afectada))) { setMsg({ tipo: 'error', texto: 'La cantidad debe ser un número entero de piezas.' }); return }
    if (fund && !item) { setMsg({ tipo: 'error', texto: 'Elige la pieza de la lista: hace falta para descontarla del inventario de Fundición.' }); return }
    if (fund && !form.moldeador.trim()) { setMsg({ tipo: 'error', texto: 'Elige el moldeador: se le restan los kg de estas piezas.' }); return }
    setGuardando(true)
    setMsg(null)
    if (await borrador.yaQuedo()) {
      borrador.borrar(); setGuardando(false); setModalCrear(false); setForm(FORM_VACIO); setBusqItem('')
      setMsg({ tipo: 'exito', texto: 'Esa no conformidad ya había quedado registrada.' })
      cargar(); return
    }
    if (descuenta) {
      const { data: st, error: eSt } = await supabase.from('stock').select('cantidad_actual')
        .eq('item_id', item.id).eq('bodega_id', form.bodega_id).maybeSingle()
      const hay = Number(st?.cantidad_actual ?? 0)
      if (eSt || hay < Number(form.cantidad_afectada)) {
        setMsg({ tipo: 'error', texto: eSt ? 'No se pudo revisar el stock: ' + eSt.message
          : area ? `En Mecanizados hay ${hay} de "${item.nombre}" y quieres devolver ${form.cantidad_afectada}. Revisa la cantidad, o si la pieza es la mecanizada o la que está sin mecanizar.`
          : `En Fundición hay ${hay} de "${item.nombre}" y la NC es de ${form.cantidad_afectada}. Si las piezas ya salieron a otra bodega, registra la NC en esa área.` })
        setGuardando(false); return
      }
    }

    // ¿Un intento anterior la creó sin que llegara la respuesta? Se sigue con esa
    const id = borrador.idParaGuardar()
    const { data: previa, error: ePrev } = await supabase.from('no_conformidades').select('numero').eq('id', id).maybeSingle()
    if (ePrev) { setMsg({ tipo: 'error', texto: 'Error al registrar: ' + ePrev.message }); setGuardando(false); return }

    // Generar número
    let numero
    try { numero = previa?.numero || await siguienteNumero('no_conformidades', 'NC') }
    catch (eNum) { setMsg({ tipo: 'error', texto: 'No se pudo generar el número: ' + (eNum.message || eNum) }); setGuardando(false); return }

    const payload = {
      id,
      numero,
      estado: 'abierto',
      item_id: form.item_id || null,
      item_nombre: form.item_nombre || null,
      cantidad_afectada: Number(form.cantidad_afectada),
      bodega_id: form.bodega_id || null,
      bodega_nombre: form.bodega_nombre || null,
      area_devolucion_id: area?.id || null,
      area_devolucion_nombre: area?.nombre || (mec ? 'No se devuelve' : null),
      detectado_por: perfil.id,
      fecha_deteccion: form.fecha_deteccion,
      tipo_defecto: tipoDefecto,
      descripcion: form.descripcion || null,
      referencia_orden: form.referencia_orden || null,
      moldeador: form.moldeador || null,
      creado_por: perfil.id,
    }

    const { error } = previa ? {} : await supabase.from('no_conformidades').insert(payload)
    if (error) {
      setMsg({ tipo: 'error', texto: 'Error al registrar: ' + error.message })
      setGuardando(false)
      return
    }

    if (descuenta) {
      await descontarInventario({ numero, bodega_id: form.bodega_id, area: area?.nombre || null, item_id: item.id, nombre: item.nombre, cantidad: Number(form.cantidad_afectada),
        peso: Number(item.peso_unitario || 0), precio: Number(item.precio_costo || 0), fecha: form.fecha_deteccion })
      return
    }
    borrador.borrar()
    setGuardando(false)
    setModalCrear(false)
    setForm(FORM_VACIO)
    setBusqItem('')
    setMsg({ tipo: 'exito', texto: `${numero} registrada correctamente.` })
    cargar()
  }

  // Salen las piezas del stock del área donde se encontraron. En Mecanizados, "destino" dice a qué área
  // se devuelven; allá NO entran al inventario, porque están dañadas (Angie, 29/12/2026).
  // Fundición: su peso YA NO entra al VACEADERO (11/12/2026, pedido de
  // Fundición): las NC van al vaceadero que se pesa y se registra completo en cada fundida/recogida, y
  // muchas están incompletas (no pesan lo de la pieza buena). La salida se revisa antes de insertar
  // (referencia = número de la NC), así un reintento no la repite.
  async function descontarInventario(p) {
    setGuardando(true); setMsg(null)
    try {
      const bodegaSale = p.bodega_id || BODEGA_FUNDICION // los borradores viejos no la traen
      const cc = await nombreBodega(bodegaSale, esMec(bodegaSale) ? 'MECANIZADOS' : 'FUNDICIÓN')
      const ya = async (tipo, itemId) => {
        const { data, error } = await supabase.from('movimientos').select('id').eq('referencia', p.numero)
          .eq('tipo', tipo).eq('item_id', itemId).eq('revertido', false).limit(1)
        if (error) throw error
        return (data || []).length > 0
      }
      const base = {
        centro_costo: cc, usuario_id: perfil.id, referencia: p.numero, fecha_movimiento: p.fecha || null,
        foto_remision_url: null, destino: p.area || null, numero_of: null, serial_motor: null, cliente: null,
      }
      if (!(await ya('salida', p.item_id))) {
        const { error } = await supabase.from('movimientos').insert({
          ...base, numero: await generarNumero(perfil, 'SAL'), tipo: 'salida', item_id: p.item_id,
          bodega_origen_id: bodegaSale, bodega_destino_id: null, cantidad: p.cantidad,
          precio_costo_snapshot: p.precio, proveedor: null, motivo: `No conformidad ${p.numero}${p.area ? ` · Devuelto a ${p.area}` : ''}`,
        })
        if (error) throw error
      }
      borrador.borrar()
      setPendienteInv(null)
      setModalCrear(false)
      setForm(FORM_VACIO)
      setBusqItem('')
      setMsg({ tipo: 'exito', texto: `${p.numero} registrada: salieron ${p.cantidad} × ${p.nombre} de ${p.area ? `Mecanizados, devueltas a ${p.area}` : 'Fundición'}.` })
      cargar()
    } catch (e) {
      setPendienteInv(p)
      setMsg({ tipo: 'error', texto: `La NC ${p.numero} quedó registrada, pero no se pudo descontar el inventario: ${e.message}. Toca "Reintentar descuento": no se vuelve a crear la NC.` })
    } finally {
      setGuardando(false)
    }
  }

  // ── Cerrar NC ─────────────────────────────────────────────────────────────────
  async function cerrarNC() {
    if (!formCierre.destino_final) {
      setMsg({ tipo: 'error', texto: 'Selecciona el destino final.' }); return
    }
    setGuardando(true)
    setMsg(null)

    const { error } = await supabase.from('no_conformidades').update({
      estado: 'cerrado',
      destino_final: formCierre.destino_final,
      accion_tomada: formCierre.accion_tomada || null,
      observaciones_cierre: formCierre.observaciones_cierre || null,
      cerrado_por: perfil.id,
      cerrado_at: new Date().toISOString(),
    }).eq('id', ncACerrar.id)

    if (error) {
      setMsg({ tipo: 'error', texto: 'Error: ' + error.message })
      setGuardando(false)
      return
    }

    setGuardando(false)
    borradorCierre.borrar()
    setNcACerrar(null)
    setFormCierre(FORM_CIERRE_VACIO)
    setMsg({ tipo: 'exito', texto: `${ncACerrar.numero} cerrada.` })
    cargar()
  }

  // Formulario en blanco, con el área del rol ya elegida
  function formVacio() {
    const bod = bodegas.find(b => b.id === bodegaPorRol)
    setForm({ ...FORM_VACIO, fecha_deteccion: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), bodega_id: bod?.id || '', bodega_nombre: bod?.nombre || '' })
    setBusqItem('')
    setPendienteInv(null)
  }
  function abrirCrear() { formVacio(); setModalCrear(true) } // si quedó una a medias, el borrador la trae

  function setF(campo, val) { setForm(p => ({ ...p, [campo]: val })) }
  function setFC(campo, val) { setFormCierre(p => ({ ...p, [campo]: val })) }

  const filtradas = ncs.filter(nc => {
    const matchEstado = nc.estado === filtroEstado
    const matchBusq = !busqueda ||
      nc.numero?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.item_nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.moldeador?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.referencia_orden?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.tipo_defecto?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.area_devolucion_nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
      nc.detectado_por?.nombre?.toLowerCase().includes(busqueda.toLowerCase())
    return matchEstado && matchBusq
  })

  if (cargando) return <Spinner texto="Cargando no conformidades..." />

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-red-50 p-2.5 rounded-xl">
            <ShieldAlert size={22} className="text-feisen-rojo" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-800">No Conformidades</h1>
            <p className="text-xs text-gray-500">Registro de defectos de calidad</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={cargar} className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50">
            <RefreshCw size={16} />
          </button>
          <button onClick={() => { abrirCrear(); setMsg(null) }}
            className="flex items-center gap-2 bg-feisen-rojo text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:opacity-90">
            <Plus size={16} /> Nueva NC
          </button>
        </div>
      </div>

      {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}
      <RetomarBorrador prefijo="nc-nueva" abierto={modalCrear} texto={() => 'No conformidad sin terminar'} onAbrir={() => { abrirCrear(); setMsg(null) }} />

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar por N° NC, pieza, responsable, quién reportó, orden..."
            className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul bg-white" />
        </div>
        <div className="flex gap-2">
          {['abierto', 'cerrado'].map(e => (
            <button key={e} onClick={() => setFiltroEstado(e)}
              className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors
                ${filtroEstado === e ? 'bg-feisen-azul text-white border-feisen-azul' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
              {ESTADO_CONFIG[e].label}
              <span className="ml-1.5 text-xs opacity-70">
                ({ncs.filter(n => n.estado === e).length})
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Lista */}
      <div className="space-y-2">
        {filtradas.length === 0 ? (
          <div className="bg-white rounded-2xl text-center py-16 text-gray-400 border border-gray-100">
            <ShieldAlert size={36} className="mx-auto mb-3 opacity-20" />
            <p>No hay no conformidades {filtroEstado === 'abierto' ? 'abiertas' : 'cerradas'}.</p>
          </div>
        ) : filtradas.map(nc => {
          const abierto = expandido === nc.id
          const est = ESTADO_CONFIG[nc.estado] || ESTADO_CONFIG.abierto
          const fecha = nc.fecha_deteccion
            ? new Date(nc.fecha_deteccion + 'T12:00:00').toLocaleDateString('es-CO')
            : '—'

          return (
            <div key={nc.id} className={`bg-white rounded-2xl border transition-all ${abierto ? 'border-feisen-rojo/40 shadow-sm' : 'border-gray-100'}`}>
              {/* Fila resumen */}
              <button type="button" onClick={() => setExpandido(abierto ? null : nc.id)}
                className="w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-gray-50 rounded-2xl transition-colors">
                <span className={`text-gray-400 transition-transform shrink-0 ${abierto ? 'rotate-90' : ''}`}>▶</span>
                <span className="font-mono text-xs text-gray-500 w-24 shrink-0">{nc.numero}</span>
                <span className="text-xs text-gray-400 w-20 shrink-0">{fecha}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${est.color}`}>{est.label}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-gray-800 truncate">
                    {nc.item_nombre || nc.items?.nombre || 'Sin pieza'}
                    {nc.cantidad_afectada && <span className="ml-1.5 text-xs text-feisen-rojo font-bold">× {nc.cantidad_afectada}</span>}
                  </span>
                  {/* Quién la reportó (2026-11-27: Angie no veía quién creaba cada reporte) */}
                  <span className="block text-xs text-gray-500 truncate">Reportó: {nc.detectado_por?.nombre || '—'}{nc.area_devolucion_id && ` · Devuelta a ${nc.area_devolucion_nombre}`}</span>
                </span>
                {nc.tipo_defecto && (
                  <span className="text-xs text-gray-400 hidden sm:block shrink-0 max-w-36 truncate">{nc.tipo_defecto}</span>
                )}
                {nc.moldeador && (
                  <span className="text-xs text-orange-500 font-medium hidden md:flex items-center gap-1 shrink-0"><User size={13} />{nc.moldeador}</span>
                )}
                {nc.estado === 'abierto' && (
                  <button type="button"
                    onClick={e => { e.stopPropagation(); setNcACerrar(nc); setFormCierre(FORM_CIERRE_VACIO); setMsg(null) }}
                    className="shrink-0 flex items-center gap-1.5 bg-gray-100 hover:bg-green-100 hover:text-green-700 text-gray-500 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors">
                    <Check size={12} /> Cerrar
                  </button>
                )}
              </button>

              {/* Detalle */}
              {abierto && (
                <div className="border-t border-gray-100 px-5 py-4 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Pieza</p>
                      <p className="font-semibold text-gray-800">{nc.item_nombre || nc.items?.nombre || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Cantidad afectada</p>
                      <p className="font-semibold text-feisen-rojo">{nc.cantidad_afectada}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Bodega / Área</p>
                      <p className="font-semibold text-gray-800">{nc.bodega_nombre || nc.bodegas?.nombre || '—'}</p>
                    </div>
                    {nc.area_devolucion_nombre && (
                      <div>
                        <p className="text-xs text-gray-400 font-medium mb-0.5">Se devuelve a</p>
                        <p className="font-semibold text-gray-800">{nc.area_devolucion_nombre}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Tipo de defecto</p>
                      <p className="font-semibold text-gray-800">{nc.tipo_defecto || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Orden / Referencia</p>
                      <p className="font-semibold text-gray-800">{nc.referencia_orden || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">{esMec(nc.bodega_id) ? 'Operario' : 'Moldeador'}</p>
                      <p className="font-semibold text-orange-600">{nc.moldeador || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Reportado por</p>
                      <p className="font-semibold text-gray-800">{nc.detectado_por?.nombre || '—'}</p>
                      <p className="text-xs text-gray-400">{nc.created_at ? new Date(nc.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' }) : ''}</p>
                    </div>
                  </div>
                  {nc.descripcion && (
                    <div>
                      <p className="text-xs text-gray-400 font-medium mb-0.5">Descripción</p>
                      <p className="text-sm text-gray-700 bg-gray-50 rounded-xl px-3 py-2">{nc.descripcion}</p>
                    </div>
                  )}
                  {/* Resolución (si está cerrada) */}
                  {nc.estado === 'cerrado' && (
                    <div className="border-t border-gray-100 pt-3 space-y-2">
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wide">Resolución</p>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-gray-400 font-medium mb-0.5">Destino final</p>
                          <p className="font-semibold text-gray-800 capitalize">{nc.destino_final || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 font-medium mb-0.5">Cerrado por</p>
                          <p className="font-semibold text-gray-800">{nc['cerrado_por']?.nombre || '—'}</p>
                        </div>
                      </div>
                      {nc.accion_tomada && (
                        <div>
                          <p className="text-xs text-gray-400 font-medium mb-0.5">Acción tomada</p>
                          <p className="text-sm text-gray-700 bg-green-50 rounded-xl px-3 py-2">{nc.accion_tomada}</p>
                        </div>
                      )}
                      {nc.observaciones_cierre && (
                        <div>
                          <p className="text-xs text-gray-400 font-medium mb-0.5">Observaciones</p>
                          <p className="text-sm text-gray-700 bg-gray-50 rounded-xl px-3 py-2">{nc.observaciones_cierre}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Modal crear NC ───────────────────────────────────────────────────────── */}
      {modalCrear && (
        <Modal titulo="Registrar No Conformidad" onCerrar={() => { setModalCrear(false); setMsg(null) }}>
          <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            <AvisoBorrador borrador={borrador} />
            {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}

            {/* Pieza */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Pieza afectada</label>
              <div className="relative">
                <input
                  value={busqItem}
                  onChange={e => { setBusqItem(e.target.value); setMostrarItems(true); if (!e.target.value) { setF('item_id', ''); setF('item_nombre', '') } }}
                  onFocus={() => setMostrarItems(true)}
                  onBlur={() => setTimeout(() => setMostrarItems(false), 150)}
                  placeholder="Buscar pieza en inventario..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul"
                />
                {form.item_nombre && (
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs bg-blue-100 text-feisen-azul px-2 py-0.5 rounded-lg font-medium max-w-40 truncate">
                    {form.item_nombre}
                  </span>
                )}
                {mostrarItems && (
                  <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                    {items
                      .filter(i => !(esFund(form.bodega_id) || esMec(form.bodega_id)) || i.bodega_id === form.bodega_id)
                      .filter(i => !busqItem.trim() || i.nombre.toLowerCase().includes(busqItem.toLowerCase()))
                      .slice(0, 30)
                      .map(i => (
                        <button key={i.id} type="button"
                          onMouseDown={() => { setF('item_id', i.id); setF('item_nombre', i.nombre); setBusqItem(i.nombre); setMostrarItems(false) }}
                          className="w-full text-left px-3 py-2.5 text-sm hover:bg-blue-50 border-b border-gray-50 last:border-0 text-gray-800">
                          {i.nombre}
                        </button>
                      ))}
                    <button type="button"
                      onMouseDown={() => { setF('item_id', ''); setMostrarItems(false) }}
                      className="w-full text-left px-3 py-2.5 text-sm text-gray-400 hover:bg-gray-50 italic">
                      Ingresar nombre manual ↓
                    </button>
                  </div>
                )}
              </div>
              {/* Nombre manual si no está en inventario (si se descuenta, tiene que ser de la lista) */}
              {!form.item_id && !esFund(form.bodega_id) && !(esMec(form.bodega_id) && form.area_devolucion !== SIN_DEVOLVER) && (
                <input value={form.item_nombre}
                  onChange={e => setF('item_nombre', e.target.value)}
                  placeholder="O escribe el nombre manualmente"
                  className="mt-2 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Cantidad */}
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">Cantidad afectada *</label>
                <input type="number" min="1" step="1" value={form.cantidad_afectada}
                  onChange={e => setF('cantidad_afectada', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
              </div>
              {/* Fecha */}
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">Fecha detección</label>
                <input type="date" value={form.fecha_deteccion}
                  onChange={e => setF('fecha_deteccion', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
              </div>
            </div>

            {/* Bodega */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Área / Bodega donde se encontró *</label>
              <select value={form.bodega_id}
                onChange={e => {
                  const bod = bodegas.find(b => b.id === e.target.value)
                  setF('bodega_id', e.target.value)
                  setF('bodega_nombre', bod?.nombre || '')
                  if (!esMec(e.target.value)) setF('area_devolucion', '')
                  if (!tiposDe(e.target.value).includes(form.tipo_defecto)) setF('tipo_defecto', '')
                }}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul bg-white">
                <option value="">Seleccionar área...</option>
                {bodegas.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
              </select>
            </div>

            {/* Mecanizados: a qué área se devuelve */}
            {esMec(form.bodega_id) && (
              <div>
                <label htmlFor="nc-area-devolucion" className="text-xs text-gray-500 font-medium block mb-1">¿A qué área se devuelve? *</label>
                <select id="nc-area-devolucion" value={form.area_devolucion} onChange={e => setF('area_devolucion', e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul bg-white">
                  <option value="">Seleccionar área...</option>
                  {bodegas.filter(b => !esMec(b.id)).map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                  <option value={SIN_DEVOLVER}>No se devuelve (sigue en Mecanizados)</option>
                </select>
              </div>
            )}

            {/* Tipo de defecto */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Tipo de defecto *</label>
              <div className="flex flex-wrap gap-2 mb-2">
                {tiposDe(form.bodega_id).map(t => (
                  <button key={t} type="button"
                    onClick={() => setF('tipo_defecto', form.tipo_defecto === t ? '' : t)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors
                      ${form.tipo_defecto === t ? 'bg-feisen-rojo text-white border-feisen-rojo' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                    {t}
                  </button>
                ))}
              </div>
              {form.tipo_defecto === 'Otro' && (
                <input value={form.tipo_defecto_otro}
                  onChange={e => setF('tipo_defecto_otro', e.target.value)}
                  placeholder="Describir tipo de defecto..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
              )}
            </div>

            {/* Descripción */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Descripción del problema</label>
              <textarea value={form.descripcion} onChange={e => setF('descripcion', e.target.value)}
                rows={2} placeholder="¿Qué se encontró exactamente?"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul resize-none" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Orden de referencia */}
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">{esMec(form.bodega_id) ? 'Registro de mecanizado / OF' : 'Orden de moldeo / fundida'}</label>
                <input value={form.referencia_orden} onChange={e => setF('referencia_orden', e.target.value)}
                  placeholder={esMec(form.bodega_id) ? 'MEC-0001 u OF' : 'ORD-MOL-0001 o FUN-0001'}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
              </div>
              {/* Moldeador */}
              <div>
                <label className="text-xs text-gray-500 font-medium block mb-1">{esMec(form.bodega_id) ? 'Operario responsable' : 'Moldeador responsable'}</label>
                <input value={form.moldeador} onChange={e => setF('moldeador', e.target.value)}
                  list={esFund(form.bodega_id) ? 'nc-moldeadores' : undefined}
                  placeholder={esMec(form.bodega_id) ? 'Nombre del operario' : esFund(form.bodega_id) ? 'Elige o escribe el moldeador *' : 'Nombre del moldeador'}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
                <datalist id="nc-moldeadores">{moldeadores.map(n => <option key={n} value={n} />)}</datalist>
              </div>
            </div>

            {esFund(form.bodega_id) ? (
              <p className="text-xs text-feisen-texto-2 bg-feisen-fondo px-3 py-2 rounded-xl flex gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                Al registrar, las piezas salen del inventario de Fundición y los kg se le restan al moldeador en Fundición › Nómina. Su peso no se suma al vaceadero: va en el vaceadero que se pesa en cada fundida.
              </p>
            ) : esMec(form.bodega_id) && form.area_devolucion !== SIN_DEVOLVER ? (
              <p className="text-xs text-feisen-texto-2 bg-feisen-fondo px-3 py-2 rounded-xl flex gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                Al registrar, las piezas salen del inventario de Mecanizados. No suman al inventario del área que las recibe.
              </p>
            ) : (
              <p className="text-xs text-amber-600 font-medium bg-amber-50 px-3 py-2 rounded-xl flex gap-2">
                <AlertTriangle size={16} className="shrink-0" /> Los movimientos de inventario y el ajuste de nómina se hacen manualmente desde sus respectivos módulos.
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button onClick={() => { setModalCrear(false); setMsg(null) }}
                className="flex-1 border border-feisen-borde rounded-xl py-2.5 text-sm font-medium text-gray-600">
                Cancelar
              </button>
              <button onClick={crearNC} disabled={guardando}
                className="flex-1 bg-feisen-rojo text-white rounded-xl py-2.5 text-sm font-semibold disabled:opacity-60">
                {guardando ? 'Guardando...' : pendienteInv ? 'Reintentar descuento' : 'Registrar NC'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Modal cerrar NC ──────────────────────────────────────────────────────── */}
      {ncACerrar && (
        <Modal titulo={`Cerrar ${ncACerrar.numero}`} onCerrar={() => { setNcACerrar(null); setMsg(null) }}>
          <div className="space-y-4">
            <AvisoBorrador borrador={borradorCierre} />
            {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}

            <div className="bg-gray-50 rounded-xl px-4 py-3 text-sm space-y-1">
              <p><span className="text-gray-500">Pieza:</span> <span className="font-semibold">{ncACerrar.item_nombre || ncACerrar.items?.nombre || '—'}</span></p>
              <p><span className="text-gray-500">Cantidad:</span> <span className="font-semibold text-feisen-rojo">{ncACerrar.cantidad_afectada}</span></p>
              {ncACerrar.moldeador && <p><span className="text-gray-500">{esMec(ncACerrar.bodega_id) ? 'Operario' : 'Moldeador'}:</span> <span className="font-semibold text-orange-600">{ncACerrar.moldeador}</span></p>}
            </div>

            {/* Destino final */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-2">Destino final *</label>
              <div className="grid grid-cols-2 gap-2">
                {DESTINOS.map(d => (
                  <button key={d.value} type="button"
                    onClick={() => setFC('destino_final', d.value)}
                    className={`px-3 py-2.5 rounded-xl text-sm font-medium border transition-colors text-left
                      ${formCierre.destino_final === d.value ? 'bg-feisen-azul text-white border-feisen-azul' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Acción tomada */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Acción tomada</label>
              <textarea value={formCierre.accion_tomada} onChange={e => setFC('accion_tomada', e.target.value)}
                rows={2} placeholder="¿Qué se hizo con la pieza?"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul resize-none" />
            </div>

            {/* Observaciones */}
            <div>
              <label className="text-xs text-gray-500 font-medium block mb-1">Observaciones</label>
              <textarea value={formCierre.observaciones_cierre} onChange={e => setFC('observaciones_cierre', e.target.value)}
                rows={2} placeholder="Notas adicionales para el registro..."
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul resize-none" />
            </div>

            {esFund(ncACerrar.bodega_id) ? (
              <p className="text-xs text-feisen-texto-2 bg-feisen-fondo px-3 py-2 rounded-xl">
                El inventario ya se descontó al registrarla y los kg se restan solos en la nómina de Fundición.
              </p>
            ) : ncACerrar.area_devolucion_id ? (
              <p className="text-xs text-feisen-texto-2 bg-feisen-fondo px-3 py-2 rounded-xl">
                El inventario de Mecanizados ya se descontó al registrarla. Se devolvió a {ncACerrar.area_devolucion_nombre}.
              </p>
            ) : (
              <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-xl font-medium">
                Recuerda hacer manualmente: el movimiento de inventario y el ajuste de nómina del moldeador si aplica.
              </p>
            )}

            <div className="flex gap-3">
              <button onClick={() => { setNcACerrar(null); setMsg(null) }}
                className="flex-1 border border-feisen-borde rounded-xl py-2.5 text-sm font-medium text-gray-600">
                Cancelar
              </button>
              <button onClick={cerrarNC} disabled={guardando}
                className="flex-1 bg-feisen-azul text-white rounded-xl py-2.5 text-sm font-semibold disabled:opacity-60">
                {guardando ? 'Cerrando...' : 'Cerrar NC'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

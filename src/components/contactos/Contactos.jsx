// Contactos (19-dic-2026): una sola lista de clientes, proveedores y empleados. Responde: ¿quién es,
// cómo lo ubico y qué tenemos con él? La lista es conta_terceros; proveedores, empleados y clientes de OF
// se enlazan con contacto_id y se sincronizan solos en la base (supabase/migraciones/2026-12-19_contactos_paso1.sql).
// La hoja de vida del empleado se queda en RRHH: aquí solo cargo, área y estado.
// Reemplaza Terceros (Contabilidad), Clientes (OF) y Proveedores (Logística), que ahora abren esta lista.
// Cada área ve lo suyo (RLS contacto_puede_ver, paso 3): Contabilidad y gerencia todo, Ventas los clientes,
// Logística los proveedores, RRHH los empleados; quien es cliente y proveedor lo ven las dos.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ModalEvaluarProveedor from '../pedidos/ModalEvaluarProveedor'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { coincideBusqueda } from '../../utils/busqueda'
import { useAtajoBuscar } from '../shared/ui'
import { ArrowLeft, ExternalLink, Edit2, Plus } from '../shared/iconos'
import { Franja, Tarjeta, Persona, tarjeta, botonAnchoSecundario } from '../contabilidad/FormatoDocumento'
import { botonFino, fechaBreve } from '../contabilidad/ListaFina'
import { Cargando, Error as Aviso, botonPrincipal, botonSecundario, campo, etiqueta, mensajeError, pesos } from '../contabilidad/comun'
import { numeroRM } from '../ventas/comun'
import DocumentosContacto from './DocumentosContacto'

const ROL = { es_cliente: 'Cliente', es_proveedor: 'Proveedor', es_empleado: 'Empleado' }
const TIPOS_DOC = [['NIT', 'NIT'], ['CC', 'Cédula'], ['CE', 'Cédula de extranjería'], ['PPT', 'PPT'], ['PAS', 'Pasaporte'], ['TI', 'Tarjeta de identidad'], ['OTRO', 'Otro']]
const PASO = 100
const roles = c => Object.keys(ROL).filter(k => c[k])
const doc = c => c.numero_documento ? `${c.tipo_documento} ${Number(c.numero_documento).toLocaleString('es-CO')}${c.dv ? `-${c.dv}` : ''}` : null
const promedio = evs => evs.length ? Math.round(evs.reduce((s, e) => s + (Number(e.calidad) + Number(e.cumplimiento) + Number(e.precio)) / 3, 0) / evs.length * 10) / 10 : null
const decimal = n => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

// ¿Qué áreas tiene la persona? (igual que contacto_areas() en la base). Cada área pone o quita solo su marca.
export function usePermisoContactos() {
  const { perfil, nivel } = useAuth()
  const rol = perfil?.rol
  const esAdmin = rol === 'ADMIN'
  const conta = nivel('contabilidad')
  const todo = esAdmin || conta !== 'no'
  const ventas = todo || ['COMERCIAL', 'JEFE_VENTAS'].includes(rol) || nivel('cotizaciones') !== 'no'
  const compras = todo || nivel('ordenes_compra') === 'todo'
  const rrhh = todo || nivel('rrhh') === 'todo'
  const n = nivel('contactos')
  return {
    esAdmin, todo, veEmpleados: esAdmin || nivel('rrhh') === 'todo',
    edita: esAdmin || ['registra', 'todo'].includes(conta) || ['registra', 'todo'].includes(n),
    marca: { es_cliente: ventas, es_proveedor: compras, es_empleado: false }, // empleado: solo desde la hoja de vida de RRHH
    califica: esAdmin || nivel('ordenes_compra') === 'todo',
  }
}

// ─── Lista ───
export default function Contactos() {
  const { edita, califica } = usePermisoContactos()
  const [params] = useSearchParams()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState({ clientes: 'es_cliente', proveedores: 'es_proveedor', empleados: 'es_empleado' }[params.get('ver')] || null)
  const [nota, setNota] = useState(null) // dentro de Proveedores: 'baja' | 'sin'
  const [limite, setLimite] = useState(PASO)
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro, nota])
  useEffect(() => { if (filtro !== 'es_proveedor') setNota(null) }, [filtro])

  useEffect(() => {
    (async () => {
      const [t, p, ev, em] = await Promise.all([
        fetchAllPages((d, h) => supabase.from('conta_terceros').select('id, nombre, tipo_documento, numero_documento, dv, ciudad, telefono, es_cliente, es_proveedor, es_empleado, activo').order('nombre').range(d, h)),
        fetchAllPages((d, h) => supabase.from('proveedores').select('id, contacto_id').not('contacto_id', 'is', null).range(d, h)),
        fetchAllPages((d, h) => supabase.from('proveedor_evaluaciones').select('proveedor_id, calidad, cumplimiento, precio').range(d, h)),
        fetchAllPages((d, h) => supabase.from('empleados').select('contacto_id, estado, cargo').not('contacto_id', 'is', null).range(d, h)),
      ])
      const err = t.error || p.error || ev.error
      if (err) { setError(mensajeError(err)); setCargando(false); return }
      const contactoDe = Object.fromEntries((p.data || []).map(x => [x.id, x.contacto_id]))
      const evs = {}
      for (const e of ev.data || []) { const c = contactoDe[e.proveedor_id]; if (c) (evs[c] ||= []).push(e) }
      const emp = Object.fromEntries((em.data || []).map(e => [e.contacto_id, e]))
      setFilas((t.data || []).map(c => ({ ...c, calificacion: promedio(evs[c.id] || []), calificadas: (evs[c.id] || []).length, empleado: emp[c.id] })))
      setCargando(false)
    })()
  }, [])

  const FILTROS = [[null, 'Todos', () => true], ['es_cliente', 'Clientes', c => c.es_cliente], ['es_proveedor', 'Proveedores', c => c.es_proveedor],
    ['es_empleado', 'Empleados', c => c.es_empleado], ['faltan', 'Faltan datos', c => !c.numero_documento]]
  const base = useMemo(() => filas.filter(c => coincideBusqueda(`${c.nombre} ${c.numero_documento || ''} ${c.ciudad || ''} ${c.telefono || ''}`, busqueda)), [filas, busqueda])
  const NOTAS = [[null, 'Todos'], ['baja', 'Nota baja', c => c.calificacion != null && c.calificacion < 3], ['sin', 'Sin calificar', c => c.calificacion == null && c.activo]]
  const lista = base.filter(FILTROS.find(f => f[0] === filtro)[2]).filter(NOTAS.find(n => n[0] === nota)[2] || (() => true))
  const grid = 'sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,.8fr)]'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">Contactos</p>
        {edita && <Link to="/contactos/nuevo" className={botonFino}><Plus size={16} /> Nuevo contacto</Link>}</div>
      <Aviso mensaje={error} />
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div><h1 className="text-xl font-normal tracking-tight text-feisen-texto">Contactos</h1>
              <p className="text-xs text-feisen-texto-2 tabular-nums">{lista.length.toLocaleString('es-CO')} {lista.length === 1 ? 'contacto' : 'contactos'} · clientes, proveedores y empleados en una sola lista</p></div>
            <input ref={buscarRef} type="search" aria-label="Buscar contactos" placeholder="Nombre, NIT, ciudad o teléfono" value={busqueda} onChange={e => setBusqueda(e.target.value)}
              className="w-full sm:w-64 min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul" />
          </div>
          <div role="group" aria-label="Qué es" className="px-4 sm:px-6 pt-2 sm:pt-4 flex gap-5 sm:gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-feisen-borde-suave">
            {FILTROS.filter(([k, , cumple]) => k === null || k === filtro || filas.some(cumple)).map(([k, n, cumple]) => (
              <button key={n} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${filtro === k ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {n} <span className="ml-0.5 text-gray-400 tabular-nums">{base.filter(cumple).length.toLocaleString('es-CO')}</span></button>))}
          </div>
          {filtro === 'es_proveedor' && califica && <div role="group" aria-label="Calificación" className="px-4 sm:px-6 pt-3 flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {NOTAS.map(([k, n, cumple]) => <button key={n} type="button" aria-pressed={nota === k} onClick={() => setNota(k)}
              className={`shrink-0 min-h-[44px] sm:min-h-0 px-3 sm:py-1 rounded-full border text-xs ${nota === k ? 'border-feisen-azul text-feisen-azul bg-feisen-azul-suave' : 'border-feisen-borde text-feisen-texto-2 hover:text-feisen-texto'}`}>
              {n}{cumple && <span className="ml-1 tabular-nums text-gray-400">{base.filter(c => c.es_proveedor && cumple(c)).length}</span>}</button>)}
          </div>}
          {lista.length === 0 ? (
            <p className="px-6 py-10 text-sm text-feisen-texto-2 text-center">{busqueda ? `Ningún contacto coincide con «${busqueda}». Revisa cómo está escrito o búscalo por el NIT.` : filtro === 'faltan' ? 'Todos los contactos tienen su NIT o cédula.' : nota === 'baja' ? 'Ningún proveedor tiene nota por debajo de 3.' : nota === 'sin' ? 'Todos los proveedores activos tienen calificación.' : 'Todavía no hay contactos aquí.'}</p>
          ) : <>
            <div aria-hidden="true" className={`hidden sm:grid ${grid} gap-4 px-6 pt-4 pb-2.5 text-[11px] text-feisen-texto-2`}>
              <span>Nombre</span><span>Documento</span><span>Ciudad</span><span>Es</span><span className="text-right">Calificación</span></div>
            <ul className="divide-y divide-feisen-borde-suave sm:border-t border-feisen-borde-suave">{lista.slice(0, limite).map(c => {
              const ultima = c.es_proveedor ? (c.calificacion != null ? `★ ${decimal(c.calificacion)}` : 'Sin calificar') : c.empleado?.estado === 'retirado' ? 'Retirado' : ''
              return <li key={c.id}><Link to={`/contactos/${c.id}`} className={`grid grid-cols-[minmax(0,1fr)_auto] ${grid} gap-x-4 gap-y-0.5 items-baseline px-4 sm:px-6 py-3 text-[13px] text-feisen-texto hover:bg-feisen-fondo ${c.activo ? '' : 'opacity-60'}`}>
                <span className="truncate text-feisen-azul">{c.nombre}</span>
                <span className={`text-xs sm:text-[13px] tabular-nums whitespace-nowrap truncate order-3 sm:order-none ${doc(c) ? 'text-feisen-texto-2' : 'text-amber-700'}`}>{doc(c) || 'Faltan datos'}</span>
                <span className="hidden sm:block truncate text-feisen-texto-2">{c.ciudad || '—'}</span>
                <span className="text-xs sm:text-[13px] text-right sm:text-left text-feisen-texto-2 order-4 sm:order-none">{roles(c).map(r => ROL[r]).join(' · ') || '—'}</span>
                <span className="text-right tabular-nums whitespace-nowrap order-2 sm:order-none text-feisen-texto-2">{ultima}</span>
              </Link></li>
            })}</ul>
            {lista.length > limite && <div className="px-6 py-3 border-t border-feisen-borde-suave text-center">
              <button type="button" onClick={() => setLimite(l => l + PASO)} className="min-h-[44px] sm:min-h-0 text-[13px] text-feisen-azul hover:underline underline-offset-4">Ver más · mostrando {limite} de {lista.length.toLocaleString('es-CO')}</button></div>}
          </>}
        </div>
      )}
    </div>
  )
}

// ─── Ficha ───
const Fila = ({ children }) => <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-3 sm:gap-6 py-2 text-[13px] whitespace-nowrap border-t border-feisen-borde-suave first:border-t-0 items-baseline">{children}</div>
const Barra = ({ v }) => <span className="inline-flex items-center gap-2 tabular-nums"><span className="relative block w-24 h-1.5 rounded-full bg-feisen-borde-suave overflow-hidden"><i className="absolute inset-y-0 left-0 bg-feisen-azul" style={{ width: `${(v / 5) * 100}%` }} /></span>{decimal(v)}</span>
const Dato = ({ titulo, children }) => <div className="flex justify-between gap-3 py-1.5"><dt className="text-feisen-texto-2">{titulo}</dt><dd className="text-right">{children}</dd></div>

export function Contacto() {
  const { id } = useParams()
  const { edita, veEmpleados, todo, marca, califica } = usePermisoContactos()
  const { puedeRuta } = useAuth()
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [editando, setEditando] = useState(false)
  const [vista, setVista] = useState(null)
  const [calificando, setCalificando] = useState(null) // orden de compra que se va a calificar
  const aviso = useLocation().state?.aviso

  const cargar = useCallback(async () => {
    const { data: c, error } = await supabase.from('conta_terceros').select('*').eq('id', id).maybeSingle()
    if (error || !c) { setError(error ? mensajeError(error) : 'Este contacto no existe o no tienes permiso para verlo.'); return }
    const [prov, emp, rem, cot, car, pp] = await Promise.all([
      supabase.from('proveedores').select('id, nombre').eq('contacto_id', id),
      supabase.from('empleados').select('id, cargo, area, estado, fecha_ingreso, fecha_retiro').eq('contacto_id', id).maybeSingle(),
      supabase.from('ventas_remisiones').select('id, numero, fecha, total, estado, odoo_nombre').eq('tercero_id', id).order('fecha', { ascending: false }).limit(8),
      supabase.from('ventas_cotizaciones').select('id', { count: 'exact', head: true }).eq('tercero_id', id),
      supabase.from('ventas_cartera').select('saldo, vence').eq('tercero_id', id),
      supabase.from('conta_por_pagar').select('saldo').eq('tercero_id', id),
    ])
    const provIds = (prov.data || []).map(p => p.id)
    let ordenes = [], evs = []
    if (provIds.length) {
      const [oc, ev] = await Promise.all([
        supabase.from('ordenes_compra').select('id, numero, fecha, anulada, proveedor_id, pedido_id, pedidos(id, numero, estado, fecha_estimada_llegada, fecha_recibido)').in('proveedor_id', provIds).order('fecha', { ascending: false }).limit(10),
        supabase.from('proveedor_evaluaciones').select('orden_compra_id, calidad, cumplimiento, precio, hubo_problema, problema, created_at').in('proveedor_id', provIds).order('created_at', { ascending: false }),
      ])
      const nombreDe = Object.fromEntries((prov.data || []).map(p => [p.id, p.nombre]))
      ordenes = (oc.data || []).map(o => ({ ...o, proveedores: { nombre: nombreDe[o.proveedor_id] } })); evs = ev.data || []
    }
    const hoyIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    setD({ c, empleado: emp.data, remisiones: rem.data || [], cotizaciones: cot.count || 0, ordenes, evs,
      cartera: car.error ? null : (car.data || []).reduce((s, x) => s + Number(x.saldo || 0), 0),
      vencido: car.error ? null : (car.data || []).filter(x => x.vence && x.vence < hoyIso).reduce((s, x) => s + Number(x.saldo || 0), 0),
      porPagar: pp.error ? null : (pp.data || []).reduce((s, x) => s + Number(x.saldo || 0), 0) })
  }, [id])
  useEffect(() => { setD(null); setEditando(false); cargar() }, [cargar])

  if (error) return <div className="space-y-4"><Volver /><Aviso mensaje={error} /></div>
  if (!d) return <Cargando />
  const { c } = d
  // Pestañas «Como …» solo de las áreas de la persona (Logística no ve lo de Ventas y al revés)
  const rs = roles(c).filter(r => todo || (r === 'es_empleado' ? veEmpleados : marca[r]))
  const v = vista && rs.includes(vista) ? vista : rs[0]
  const cal = promedio(d.evs)
  const prom = k => d.evs.length ? d.evs.reduce((s, e) => s + Number(e[k]), 0) / d.evs.length : 0
  const evDe = Object.fromEntries(d.evs.filter(e => e.orden_compra_id).map(e => [e.orden_compra_id, e]))
  const problemas = d.evs.filter(e => e.hubo_problema && e.problema)

  return (
    <div className="space-y-4 pb-4">
      <Volver />
      <Franja sobre={`Contacto · ${doc(c) || 'sin documento'}`} numero={c.nombre} estado={<span className="text-xs text-white/80">{rs.map(r => ROL[r]).join(' · ') || 'Sin marcar'}{!c.activo && ' · inactivo'}</span>} />
      {aviso && <p className={`${tarjeta} px-4 py-3 text-sm text-feisen-texto bg-feisen-azul-suave`}>{aviso}</p>}
      {!c.numero_documento && <p className={`${tarjeta} !border-amber-300 px-4 py-3 text-sm text-amber-800`}>Faltan datos: este contacto no tiene NIT ni cédula. {edita ? 'Escríbelo con «Editar datos» para poder facturarle o pagarle.' : 'Pídele a quien maneja Contactos que lo complete.'}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div className="space-y-4 min-w-0">
          {editando ? (
            <Tarjeta titulo="Editar datos" derecha="el cambio llega solo a Compras, RRHH y OF">
              <FormContacto contacto={c} onGuardado={() => { setEditando(false); cargar() }} onCancelar={() => setEditando(false)} />
            </Tarjeta>
          ) : (
            <Tarjeta titulo="Datos de contacto" derecha={c.es_empleado && !c.es_cliente && !c.es_proveedor ? 'lo básico; lo demás está en Recursos Humanos' : 'los mismos para Ventas, Compras, OF y Contabilidad'}>
              <Persona titulo={c.tipo_documento === 'NIT' ? 'Empresa' : 'Persona'} nombre={c.nombre} tercero={c} />
              <dl className="grid sm:grid-cols-3 gap-x-6 gap-y-3 mt-4 pt-4 border-t border-feisen-borde-suave text-[13px]">
                <div><dt className={etiqueta}>Persona de contacto</dt><dd>{c.contacto || '—'}</dd></div>
                <div className="sm:col-span-2"><dt className={etiqueta}>Lo usan</dt><dd>{[c.es_cliente && 'Ventas y OF', c.es_proveedor && 'Compras', c.es_empleado && 'Recursos Humanos', 'Contabilidad'].filter(Boolean).join(', ')}</dd></div>
              </dl>
            </Tarjeta>
          )}

          {(rs.includes('es_cliente') || rs.includes('es_proveedor')) && <DocumentosContacto key={c.id} contactoId={c.id} edita={edita} />}

          {rs.length > 1 && <div role="group" aria-label="Ver como" className="flex gap-6 border-b border-feisen-borde-suave">
            {rs.map(r => <button key={r} type="button" aria-pressed={v === r} onClick={() => setVista(r)}
              className={`min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${v === r ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>Como {ROL[r].toLowerCase()}</button>)}
          </div>}

          {v === 'es_proveedor' && <>
            <Tarjeta titulo="Calificación" derecha={d.evs.length ? `${d.evs.length} ${d.evs.length === 1 ? 'orden calificada' : 'órdenes calificadas'} al recibirlas` : 'se califica al recibir cada orden de compra'}>
              {d.evs.length ? <div className="grid sm:grid-cols-3 gap-4">
                {[['Calidad', 'calidad'], ['Cumplimiento', 'cumplimiento'], ['Precio', 'precio']].map(([n, k]) => <div key={k}><p className={etiqueta}>{n}</p><Barra v={prom(k)} /></div>)}
              </div> : <p className="text-sm text-feisen-texto-2">Todavía no tiene calificaciones. La primera llega cuando almacén reciba una orden de compra suya.</p>}
            </Tarjeta>
            <Tarjeta titulo="Órdenes de compra" derecha={d.ordenes.length ? 'las últimas' : null}>
              {d.ordenes.length ? d.ordenes.map(o => { const e = evDe[o.id]; return <Fila key={o.id}>
                <span className="text-feisen-azul tabular-nums">{/^\d+$/.test(String(o.numero)) ? `OC-${String(o.numero).padStart(4, '0')}` : o.numero}</span><span className="text-feisen-texto-2">{fechaBreve(o.fecha)}</span>
                <span />
                <span className="text-right text-feisen-texto-2 tabular-nums">{o.anulada ? 'Anulada' : e ? `★ ${decimal((Number(e.calidad) + Number(e.cumplimiento) + Number(e.precio)) / 3)}`
                  : califica ? <button type="button" onClick={() => setCalificando(o)} className="min-h-[44px] sm:min-h-0 text-feisen-azul hover:underline underline-offset-4">Calificar</button> : 'Sin calificar'}</span></Fila> })
                : <p className="text-sm text-feisen-texto-2">Todavía no tiene órdenes de compra en el ERP.</p>}
            </Tarjeta>
            {calificando && <ModalEvaluarProveedor
              pedido={{ id: calificando.pedido_id || null, numero: calificando.pedidos?.numero || calificando.numero, fecha_estimada_llegada: calificando.pedidos?.fecha_estimada_llegada, fecha_recibido: calificando.pedidos?.fecha_recibido }}
              ordenes={[calificando]} onCerrar={() => setCalificando(null)} onGuardado={() => { setCalificando(null); cargar() }} />}
            {problemas.length > 0 && <Tarjeta titulo="Problemas anotados">
              <div className="space-y-3">{problemas.slice(0, 5).map((e, i) => <p key={i} className="text-[13px] border-l border-feisen-rojo pl-3"><span className="text-feisen-texto-2">{fechaBreve(e.created_at.slice(0, 10))} ·</span> {e.problema}</p>)}</div>
            </Tarjeta>}
          </>}

          {v === 'es_cliente' && <Tarjeta titulo="Remisiones" derecha={`${d.cotizaciones} ${d.cotizaciones === 1 ? 'cotización' : 'cotizaciones'}`}>
            {d.remisiones.length ? d.remisiones.map(r => <Fila key={r.id}>
              <Link to={`/contabilidad/remisiones/${r.id}`} className="text-feisen-azul tabular-nums hover:underline underline-offset-4">{numeroRM(r.numero, r.odoo_nombre)}</Link>
              <span className="text-feisen-texto-2">{fechaBreve(r.fecha)}</span>
              <span className="text-right tabular-nums">{pesos(r.total)}</span>
              <span className="text-right text-feisen-texto-2 capitalize">{r.estado}</span></Fila>)
              : <p className="text-sm text-feisen-texto-2">Todavía no tiene remisiones en el ERP.</p>}
          </Tarjeta>}

          {v === 'es_empleado' && <Tarjeta titulo="Empleado">
            {d.empleado ? <>
              <dl className="grid sm:grid-cols-3 gap-x-6 gap-y-3 text-[13px]">
                <div><dt className={etiqueta}>Cargo</dt><dd>{d.empleado.cargo || '—'}</dd></div>
                <div><dt className={etiqueta}>Área</dt><dd>{d.empleado.area || '—'}</dd></div>
                <div><dt className={etiqueta}>Estado</dt><dd>{d.empleado.estado?.replace(/^./, x => x.toUpperCase())}{d.empleado.estado === 'retirado' ? d.empleado.fecha_retiro ? ` el ${fechaBreve(d.empleado.fecha_retiro, true)}` : '' : d.empleado.fecha_ingreso ? ` desde ${fechaBreve(d.empleado.fecha_ingreso, true)}` : ''}</dd></div>
              </dl>
              <p className="mt-4 pt-3 border-t border-feisen-borde-suave text-[13px] text-feisen-texto-2">La hoja de vida, los documentos, las evaluaciones y toda su historia siguen en Recursos Humanos.</p>
              {puedeRuta('/rrhh/empleados/:id') && <Link to={`/rrhh/empleados/${d.empleado.id}`} className="mt-2 inline-flex items-center gap-1 text-[13px] text-feisen-azul hover:underline underline-offset-4">Ver hoja de vida en Recursos Humanos <ExternalLink size={13} /></Link>}
            </> : <p className="text-sm text-feisen-texto-2">{veEmpleados ? 'Está marcado como empleado, pero no tiene hoja de vida en Recursos Humanos.' : 'Los datos de empleado solo los ve Recursos Humanos.'}</p>}
          </Tarjeta>}
        </div>

        <aside className="space-y-4 min-w-0">
          {(v === 'es_proveedor' || v === 'es_cliente') && <section className={`${tarjeta} p-4`}>
            {v === 'es_proveedor' ? <>
              {d.porPagar > 0 && <><p className={etiqueta}>Le debemos</p><p className="text-[28px] leading-tight font-semibold tabular-nums text-feisen-azul">{pesos(d.porPagar)}</p></>}
              <dl className={`text-sm ${d.porPagar > 0 ? 'mt-3 pt-3 border-t border-feisen-borde-suave' : ''}`}>
                <Dato titulo="Calificación">{cal != null ? `★ ${decimal(cal)} de 5` : 'Sin calificar'}</Dato>
                <Dato titulo="Órdenes de compra">{d.ordenes.length >= 8 ? '8 o más' : d.ordenes.length}</Dato></dl>
              {puedeRuta('/ordenes-compra') && <div className="mt-4"><Link to="/ordenes-compra" className={botonAnchoSecundario}>Ir a órdenes de compra</Link></div>}
            </> : <>
              {d.cartera > 0 && <><p className={etiqueta}>Nos debe</p><p className="text-[28px] leading-tight font-semibold tabular-nums text-feisen-azul">{pesos(d.cartera)}</p>
                {d.vencido > 0 && <p className="text-xs text-feisen-rojo">{pesos(d.vencido)} vencido</p>}</>}
              <dl className={`text-sm ${d.cartera > 0 ? 'mt-3 pt-3 border-t border-feisen-borde-suave' : ''}`}>
                <Dato titulo="Cotizaciones">{d.cotizaciones}</Dato>
                <Dato titulo="Remisiones">{d.remisiones.length >= 8 ? '8 o más' : d.remisiones.length}</Dato></dl>
              {puedeRuta('/ventas/cotizaciones') && <div className="mt-4"><Link to="/ventas/cotizaciones" className={botonAnchoSecundario}>Ir a cotizaciones</Link></div>}
            </>}
          </section>}
          {d.cartera > 0 && d.porPagar > 0 && puedeRuta('/contabilidad/cruces/nuevo') && <section className={`${tarjeta} p-4`}>
            <p className={etiqueta}>Se puede cruzar</p><p className="text-[28px] leading-tight font-semibold tabular-nums text-feisen-azul">{pesos(Math.min(d.cartera, d.porPagar))}</p>
            <dl className="mt-3 pt-3 border-t border-feisen-borde-suave text-sm"><Dato titulo="Nos debe">{pesos(d.cartera)}</Dato><Dato titulo="Le debemos">{pesos(d.porPagar)}</Dato></dl>
            <div className="mt-4"><Link to={`/contabilidad/cruces/nuevo?contacto=${c.id}`} className={botonAnchoSecundario}>Cruzar cuentas</Link></div>
          </section>}
          {rs.includes('es_cliente') && !editando && <EnOdoo key={c.id} contactoId={c.id} edita={edita} />}
          <section className={`${tarjeta} p-4 text-[13px]`}>
            <p className={etiqueta}>Es</p>
            {Object.entries(ROL).map(([k, n]) => <p key={k} className="flex items-center gap-2 py-1.5"><input type="checkbox" readOnly tabIndex={-1} checked={!!c[k]} className="w-4 h-4 accent-feisen-azul" /> {n}</p>)}
            {edita && !editando && <button type="button" onClick={() => setEditando(true)} className="mt-2 min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 text-feisen-azul hover:underline underline-offset-4"><Edit2 size={13} /> Editar datos</button>}
          </section>
        </aside>
      </div>
    </div>
  )
}

const Volver = () => <Link to="/contactos" className="text-xs text-gray-400 inline-flex items-center gap-1 py-3 -my-3 hover:text-feisen-texto"><ArrowLeft size={12} /> Contactos</Link>

// Cliente nuevo → Odoo Feisen. Lo manda la base al crearlo (supabase/migraciones/2026-12-23_clientes_a_odoo_feisen.sql);
// aquí solo se ve cómo va y se reintenta. Los clientes de antes no tienen fila y no muestran nada.
export function EnOdoo({ contactoId, edita }) {
  const [o, setO] = useState(null)
  const [vueltas, setVueltas] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const leer = useCallback(async () => {
    const { data } = await supabase.from('contacto_odoo_feisen').select('estado, ya_estaba, error').eq('contacto_id', contactoId).maybeSingle()
    setO(data || null)
  }, [contactoId])
  useEffect(() => { leer() }, [leer])
  const enCurso = o?.estado === 'pendiente' || o?.estado === 'enviando'
  useEffect(() => { // mientras Odoo responde, se vuelve a mirar cada 3 segundos, hasta 30
    if (!enCurso || enviando || vueltas >= 10) return
    const t = setTimeout(async () => { await leer(); setVueltas(n => n + 1) }, 3000)
    return () => clearTimeout(t)
  }, [enCurso, enviando, vueltas, leer])
  const reintentar = async () => {
    setEnviando(true)
    const { error } = await supabase.functions.invoke('cliente-a-odoo', { body: { contacto_id: contactoId } })
    await leer(); setVueltas(0); setEnviando(false)
    if (error) setO(x => ({ ...x, estado: 'error', error: 'No se pudo conectar. Inténtalo otra vez en un momento.' }))
  }
  if (!o) return null
  const espera = enviando || (enCurso && vueltas < 10)
  return <section className={`${tarjeta} p-4 text-[13px]`}>
    <p className={etiqueta}>Odoo Feisen</p>
    {o.estado === 'listo' ? <p className="mt-1">{o.ya_estaba ? 'Ya estaba en Odoo: quedó enlazado.' : 'Creado en Odoo.'}</p>
      : espera ? <p className="mt-1 text-feisen-texto-2">Creándolo en Odoo…</p>
      : <>
        <p className="mt-1 text-feisen-rojo">No se pudo crear en Odoo.</p>
        {o.error && <p className="mt-1 text-feisen-texto-2 break-words">{o.error}</p>}
        {edita && <button type="button" onClick={reintentar} className="mt-2 min-h-[44px] sm:min-h-0 text-feisen-azul hover:underline underline-offset-4">Reintentar</button>}
      </>}
  </section>
}

// ─── Nuevo ───
export function NuevoContacto() {
  const navigate = useNavigate()
  const { edita } = usePermisoContactos()
  return (
    <div className="space-y-4 max-w-2xl">
      <Volver />
      <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Nuevo contacto</h1>
      {edita ? <section className={`${tarjeta} p-4 sm:p-6`}><FormContacto onGuardado={c => navigate(`/contactos/${c.id}`, { replace: true, state: c.ya_existia ? { aviso: `Ese documento ya estaba en Contactos como ${c.nombre}: no se creó otro, se le agregó la marca.` } : null })} onCancelar={() => navigate('/contactos')} /></section>
        : <Aviso mensaje="No tienes permiso para crear contactos." />}
    </div>
  )
}

// Formulario: el NIT o la cédula es obligatorio (decisión del 19-dic). Empleado no se marca aquí: lo crea RRHH.
export function FormContacto({ contacto, onGuardado, onCancelar }) {
  const { marca, todo } = usePermisoContactos()
  // Nuevo: si la persona es de una sola área, ya viene marcado (Ventas → cliente, Logística → proveedor)
  const base = contacto || { tipo_documento: 'NIT', activo: true, es_cliente: marca.es_cliente && !marca.es_proveedor, es_proveedor: marca.es_proveedor && !marca.es_cliente }
  const [f, setF] = useState({
    tipo_documento: base.tipo_documento || 'NIT', numero_documento: base.numero_documento || '', dv: base.dv || '', nombre: base.nombre || '',
    es_cliente: !!base.es_cliente, es_proveedor: !!base.es_proveedor, direccion: base.direccion || '', ciudad: base.ciudad || '',
    telefono: base.telefono || '', email: base.email || '', contacto: base.contacto || '', activo: base.activo !== false,
  })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [repetido, setRepetido] = useState(null)
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))

  const guardar = async () => {
    const numero = f.numero_documento.replace(/\D/g, '')
    if (!f.nombre.trim()) { setError('Escribe el nombre o la razón social.'); return }
    if (!numero) { setError('Escribe el NIT o la cédula. Sin documento no se le puede facturar ni pagar.'); return }
    if (!contacto && !f.es_cliente && !f.es_proveedor) { setError('Marca si es cliente, proveedor o los dos.'); return }
    setGuardando(true); setError(''); setRepetido(null)
    const dv = f.tipo_documento === 'NIT' ? (f.dv.trim() || null) : null
    const datos = { direccion: f.direccion.trim() || null, ciudad: f.ciudad.trim() || null, telefono: f.telefono.trim() || null, email: f.email.trim() || null, contacto: f.contacto.trim() || null }
    if (!contacto) {
      // En la base: si el documento ya existe (aunque sea de otra área), le pone la marca y lo devuelve; no lo repite
      const { data, error } = await supabase.rpc('contacto_crear', { p_tipo: f.tipo_documento, p_numero: numero, p_dv: dv, p_nombre: f.nombre, p_cliente: f.es_cliente, p_proveedor: f.es_proveedor, p_datos: datos })
      setGuardando(false)
      if (error) { setError(mensajeError(error)); return }
      onGuardado(data[0])
      return
    }
    const { data: otros } = await supabase.from('conta_terceros').select('id, nombre').eq('numero_documento', numero).neq('id', contacto.id).limit(1)
    if (otros?.length) { setGuardando(false); setRepetido(otros[0]); return }
    const fila = { tipo_documento: f.tipo_documento, nombre: f.nombre.trim().toUpperCase(), numero_documento: numero, dv, activo: f.activo, ...datos }
    for (const k of ['es_cliente', 'es_proveedor']) if ((todo || marca[k]) && f[k] !== !!contacto[k]) fila[k] = f[k] // cada área, solo su marca
    const r = await supabase.from('conta_terceros').update(fila).eq('id', contacto.id)
    setGuardando(false)
    if (r.error) { setError(mensajeError(r.error)); return }
    onGuardado({ ...contacto, ...fila })
  }

  const input = (k, props = {}) => <input className={campo} value={f[k]} onChange={e => cambiar(k, e.target.value)} {...props} />
  return (
    <div className="space-y-3">
      <label className="block"><span className={etiqueta}>Nombre o razón social</span>{input('nombre', { autoFocus: !contacto })}</label>
      <div className="grid grid-cols-[1fr_1.4fr_64px] gap-2">
        <label className="block"><span className={etiqueta}>Documento</span>
          <select className={campo} value={f.tipo_documento} onChange={e => cambiar('tipo_documento', e.target.value)}>{TIPOS_DOC.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label className="block"><span className={etiqueta}>Número</span>{input('numero_documento', { inputMode: 'numeric' })}</label>
        <label className="block"><span className={etiqueta}>DV</span>
          <input className={campo} inputMode="numeric" maxLength={1} value={f.dv} disabled={f.tipo_documento !== 'NIT'} onChange={e => cambiar('dv', e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {[['es_cliente', 'Cliente', 'Ventas'], ['es_proveedor', 'Proveedor', 'Logística']].map(([k, n, area]) => <label key={k} title={todo || marca[k] ? undefined : `Esta marca la pone ${area} o Contabilidad`}
          className={`flex items-center gap-2 min-h-[44px] sm:min-h-0 sm:py-1 text-sm ${todo || marca[k] ? 'text-feisen-texto' : 'text-feisen-texto-2'}`}>
          <input type="checkbox" className="w-4 h-4 accent-feisen-azul" checked={f[k]} disabled={!(todo || marca[k])} onChange={e => cambiar(k, e.target.checked)} /> {n}</label>)}
        {contacto?.es_empleado && <span className="flex items-center gap-2 text-sm text-feisen-texto-2"><input type="checkbox" className="w-4 h-4" checked readOnly disabled /> Empleado (lo maneja RRHH)</span>}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className={etiqueta}>Ciudad</span>{input('ciudad')}</label>
        <label className="block"><span className={etiqueta}>Teléfono</span>{input('telefono', { inputMode: 'tel' })}</label>
        <label className="block sm:col-span-2"><span className={etiqueta}>Dirección</span>{input('direccion')}</label>
        <label className="block"><span className={etiqueta}>Correo</span>{input('email', { type: 'email' })}</label>
        <label className="block"><span className={etiqueta}>Persona de contacto</span>{input('contacto')}</label>
      </div>
      {contacto && <label className="flex items-center gap-2 text-sm text-feisen-texto"><input type="checkbox" className="w-4 h-4 accent-feisen-azul" checked={f.activo} onChange={e => cambiar('activo', e.target.checked)} /> Activo</label>}
      {repetido && <p className="text-sm text-feisen-rojo">Ya existe un contacto con ese documento: <Link to={`/contactos/${repetido.id}`} className="underline underline-offset-4">{repetido.nombre}</Link>. Ábrelo y márcalo como cliente o proveedor en vez de crear otro.</p>}
      <Aviso mensaje={error} />
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={botonSecundario} onClick={onCancelar}>Cancelar</button>
        <button type="button" className={botonPrincipal} disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : contacto ? 'Guardar cambios' : 'Crear contacto'}</button>
      </div>
    </div>
  )
}

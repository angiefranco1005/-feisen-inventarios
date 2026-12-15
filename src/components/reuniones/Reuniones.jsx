import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { useBorradorForm, esYaGuardado } from '../../hooks/useBorrador'
import { hoyColombia } from '../../utils/diasHabiles'
import { siguienteNumero } from '../../utils/siguienteNumero'
import { fetchAllPages } from '../../utils/fetchAllPages'
import AvisoBorrador from '../shared/AvisoBorrador'
import Spinner from '../shared/Spinner'
import Modal from '../shared/Modal'
import Alerta from '../shared/Alerta'
import { EncabezadoPagina, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight, ListChecks, Plus, Search, UsersThree, X } from '../shared/iconos'
import { ESTADOS_REUNION, abierta, fechaCorta, fechaLarga, paraCerrar, plazo, sinTildes } from './comun'
import { cargarPersonas } from './datosReuniones'
import { Badge, Etiqueta, FilaTarea, PanelTarea, alternarHecha, btnAzul, btnBorde, campo } from './piezas'

const FILTROS = [
  { clave: 'abiertas', texto: 'Abiertas', cumple: abierta },
  { clave: 'vencidas', texto: 'Vencidas', cumple: t => plazo(t).clave === 'vencida' },
  { clave: 'pronto',   texto: 'Vencen en 7 días', cumple: t => plazo(t).clave === 'pronto' },
  { clave: 'hechas',   texto: 'Hechas', cumple: t => t.estado === 'hecha' },
  { clave: 'todas',    texto: 'Todas', cumple: () => true },
]

// ¿Qué tareas están vencidas y qué actas faltan por aprobar? Dos vistas: reuniones y tareas.
export default function Reuniones() {
  const { perfil } = useAuth()
  const [params, setParams] = useSearchParams()
  const vista = params.get('vista') === 'tareas' ? 'tareas' : 'reuniones'
  const filtro = FILTROS.some(f => f.clave === params.get('filtro')) ? params.get('filtro') : 'abiertas'
  const ver = (v, f) => setParams(v === 'tareas' ? { vista: v, filtro: f || 'abiertas' } : {}, { replace: true })
  const [reuniones, setReuniones] = useState([])
  const [tareas, setTareas] = useState([])
  const [personas, setPersonas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [persona, setPersona] = useState('')
  const [creando, setCreando] = useState(false)
  const [abiertaT, setAbiertaT] = useState(null)
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)

  const cargar = useCallback(async () => {
    try {
      const [r, t, ps] = await Promise.all([
        fetchAllPages((d, h) => supabase.from('reuniones').select('id, numero, titulo, fecha, lugar, estado, version, enviada_at, reunion_asistentes(nombre, asistio, respuesta)')
          .order('fecha', { ascending: false }).order('numero', { ascending: false }).range(d, h)),
        fetchAllPages((d, h) => supabase.from('reunion_tareas').select('*').order('vence', { nullsFirst: true }).order('id').range(d, h)),
        cargarPersonas(perfil?.id),
      ])
      if (r.error || t.error) throw r.error || t.error
      setReuniones(r.data || []); setTareas(t.data || []); setPersonas(ps); setError('')
    } catch (e) { setError('No se pudieron cargar las reuniones: ' + e.message) }
    setCargando(false)
  }, [perfil?.id])
  useEffect(() => { cargar() }, [cargar])

  const deReunion = useMemo(() => Object.fromEntries(reuniones.map(r => [r.id, r])), [reuniones])
  // Las tareas de un acta en borrador todavía no están acordadas: se ven solo dentro de esa acta
  const acordadas = useMemo(() => tareas.filter(t => deReunion[t.reunion_id] && (deReunion[t.reunion_id].estado !== 'borrador' || deReunion[t.reunion_id].version > 1)), [tareas, deReunion])
  const cuantas = clave => acordadas.filter(FILTROS.find(f => f.clave === clave).cumple).length
  const hechas = acordadas.filter(t => t.estado === 'hecha')
  const aTiempo = hechas.filter(t => !plazo(t).tarde).length
  const porAprobar = reuniones.filter(r => r.estado === 'en_aprobacion')
  const palabras = sinTildes(busqueda).split(/\s+/).filter(Boolean)
  const coincide = txt => { const s = sinTildes(txt); return palabras.every(w => s.includes(w)) }
  const listaR = reuniones.filter(r => coincide(`${r.numero} ${r.titulo} ${r.lugar || ''} ${fechaLarga(r.fecha)}`))
  const listaT = acordadas.filter(FILTROS.find(f => f.clave === filtro).cumple)
    .filter(t => (!persona || t.responsable === persona) && coincide(`${t.titulo} ${t.responsable || ''} ${t.resultado || ''} ${deReunion[t.reunion_id].numero}`))
  const responsables = [...new Set(acordadas.map(t => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))

  async function marcar(t) {
    const { error: err } = await alternarHecha(t)
    if (err) { setError('No se pudo cambiar la tarea: ' + err.message); return }
    avisar(t.estado === 'hecha' ? 'Tarea reabierta' : 'Tarea hecha'); cargar()
  }

  if (cargando) return <Spinner texto="Cargando reuniones..." />

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <EncabezadoPagina titulo="Reuniones de jefes" subtitulo="Actas, aprobación y tareas de cada jefe. Por ahora solo las ves tú.">
        <button type="button" onClick={() => setCreando(true)} className={btnAzul}><Plus size={16} /> Nueva reunión</button>
      </EncabezadoPagina>
      <Alerta tipo="error" mensaje={error} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tarjeta etiqueta="Tareas vencidas" cifra={cuantas('vencidas')} contexto={`de ${cuantas('abiertas')} abiertas`} color={cuantas('vencidas') ? 'text-feisen-rojo' : ''} onClick={() => ver('tareas', 'vencidas')} />
        <Tarjeta etiqueta="Vencen en 7 días" cifra={cuantas('pronto')} contexto="incluye las de hoy" color={cuantas('pronto') ? 'text-amber-700' : ''} onClick={() => ver('tareas', 'pronto')} />
        <Tarjeta etiqueta="Actas por aprobar" cifra={porAprobar.length} contexto={porAprobar.length ? porAprobar.map(r => r.numero).slice(0, 2).join(', ') : 'ninguna pendiente'} color={porAprobar.length ? 'text-amber-700' : ''} onClick={() => ver('reuniones')} />
        <Tarjeta etiqueta="Cumplidas a tiempo" cifra={hechas.length ? `${Math.round(aTiempo / hechas.length * 100)} %` : '—'} contexto={hechas.length ? `${aTiempo} de ${hechas.length} hechas` : 'ninguna tarea hecha aún'} onClick={() => ver('tareas', 'hechas')} />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-feisen-borde bg-white p-0.5" role="group" aria-label="Vista">
            {[['reuniones', 'Reuniones', UsersThree], ['tareas', 'Tareas', ListChecks]].map(([v, t, Icono]) => (
              <button key={v} type="button" onClick={() => ver(v)} aria-pressed={vista === v}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-md text-sm ${vista === v ? 'bg-feisen-azul-suave text-feisen-azul font-semibold' : 'text-feisen-texto-2 hover:bg-feisen-fondo'}`}>
                <Icono size={16} /> {t}
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input ref={buscarRef} type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} aria-label="Buscar"
              placeholder={vista === 'tareas' ? 'Buscar por tarea o persona  ( / )' : 'Buscar por título, número o fecha  ( / )'} className={`${campo} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`} />
            {busqueda && <button type="button" onClick={() => setBusqueda('')} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-gray-400"><X size={14} /></button>}
          </div>
        </div>
        {vista === 'tareas' && (
          <div className="flex flex-wrap items-center gap-2">
            {FILTROS.map(f => (
              <button key={f.clave} type="button" onClick={() => ver('tareas', f.clave)} aria-pressed={filtro === f.clave}
                className={`px-3 min-h-[40px] rounded-lg text-sm border ${filtro === f.clave ? 'bg-feisen-azul-suave text-feisen-azul border-transparent font-semibold' : 'bg-white text-feisen-texto-2 border-feisen-borde hover:bg-feisen-fondo'}`}>
                {f.texto} · {cuantas(f.clave)}
              </button>
            ))}
            {responsables.length > 1 && (
              <select value={persona} onChange={e => setPersona(e.target.value)} aria-label="Responsable" className="border border-feisen-borde bg-white rounded-lg px-3 min-h-[40px] text-sm">
                <option value="">Todas las personas</option>
                {responsables.map(r => <option key={r}>{r}</option>)}
              </select>
            )}
          </div>
        )}
      </div>

      {vista === 'reuniones' ? (
        listaR.length ? (
          <div className="bg-white border border-feisen-borde rounded-xl divide-y divide-feisen-borde-suave overflow-hidden">
            {listaR.map(r => <FilaReunion key={r.id} r={r} tareas={tareas.filter(t => t.reunion_id === r.id)} />)}
          </div>
        ) : <Vacio titulo={reuniones.length ? 'Ninguna reunión coincide con la búsqueda' : 'Todavía no hay reuniones'}
          texto={reuniones.length ? 'Prueba con otra palabra o borra la búsqueda.' : 'Crea la primera con «Nueva reunión». Los jefes ya salen marcados como asistentes.'} />
      ) : listaT.length ? (
        <div className="bg-white border border-feisen-borde rounded-xl divide-y divide-feisen-borde-suave">
          {listaT.map(t => <FilaTarea key={t.id} t={t} reunion={deReunion[t.reunion_id].numero} onAbrir={setAbiertaT} onMarcar={marcar} />)}
        </div>
      ) : <Vacio titulo={acordadas.length ? 'No hay tareas con este filtro' : 'Todavía no hay tareas acordadas'}
        texto={acordadas.length ? 'Cambia el filtro, la persona o la búsqueda.' : 'Aparecen aquí cuando envías a aprobación el acta de una reunión.'} />}

      {creando && <NuevaReunion reuniones={reuniones} personas={personas} onCerrar={() => setCreando(false)} />}
      {abiertaT && <PanelTarea key={abiertaT.id} tarea={abiertaT} reunionId={abiertaT.reunion_id} estadoReunion={deReunion[abiertaT.reunion_id].estado} numero={deReunion[abiertaT.reunion_id].numero}
        personas={personas} onCerrar={() => setAbiertaT(null)} onGuardado={m => { setAbiertaT(null); avisar(m); cargar() }} />}
      {aviso}
    </div>
  )
}

function Tarjeta({ etiqueta, cifra, contexto, color, onClick }) {
  return (
    <button type="button" onClick={onClick} className="text-left bg-white border border-feisen-borde rounded-xl p-4 hover:bg-feisen-fondo">
      <span className="block text-xs text-feisen-texto-2">{etiqueta}</span>
      <span className={`block text-2xl font-semibold tabular-nums mt-1 ${color || 'text-feisen-texto'}`}>{cifra}</span>
      <span className="block text-xs text-feisen-texto-2 mt-0.5">{contexto}</span>
    </button>
  )
}

const Vacio = ({ titulo, texto }) => (
  <div className="bg-white border border-feisen-borde rounded-xl p-8 text-center">
    <UsersThree size={28} className="mx-auto text-gray-400" />
    <p className="font-semibold text-feisen-texto mt-2">{titulo}</p>
    <p className="text-sm text-feisen-texto-2 mt-1">{texto}</p>
  </div>
)

function FilaReunion({ r, tareas }) {
  const navigate = useNavigate()
  const e = ESTADOS_REUNION[r.estado], c = paraCerrar(r, r.reunion_asistentes || [])
  const vivas = tareas.filter(t => t.estado !== 'cancelada'), hechas = vivas.filter(t => t.estado === 'hecha').length
  const detalle = r.estado === 'en_aprobacion'
    ? (c.ajustes ? `${c.ajustes} ${c.ajustes === 1 ? 'pidió' : 'pidieron'} ajuste` : `${c.aprobaron} de ${c.total} aprobaron`)
    : vivas.length ? `${hechas} de ${vivas.length} tareas hechas` : 'Sin tareas'
  return (
    <button type="button" onClick={() => navigate(`/reuniones/${r.id}`)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-feisen-texto break-words">{r.titulo}</span>
        <span className="block text-xs text-feisen-texto-2 mt-0.5">{r.numero} · {fechaCorta(r.fecha)} · {detalle}</span>
      </span>
      <Badge clase={e.clase}>{e.texto}</Badge>
      <ChevronRight size={16} className="text-gray-400 shrink-0" />
    </button>
  )
}

function NuevaReunion({ reuniones, personas, onCerrar }) {
  const navigate = useNavigate()
  const [f, setF] = useState(() => ({ titulo: 'Reunión de jefes', fecha: hoyColombia(), hora: '', lugar: reuniones[0]?.lugar || '' }))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const borrador = useBorradorForm({ clave: 'reunion-nueva', form: f, setForm: setF, tabla: 'reuniones' })
  const poner = (k, v) => setF(x => ({ ...x, [k]: v }))

  async function crear(e) {
    e.preventDefault()
    if (!f.titulo.trim() || !f.fecha) { setError('La reunión necesita título y fecha.'); return }
    setGuardando(true); setError('')
    try {
      const id = borrador.idParaGuardar()
      const numero = await siguienteNumero('reuniones', 'RJ')
      const { error: e1 } = await supabase.from('reuniones').insert({ id, numero, titulo: f.titulo.trim(), fecha: f.fecha, hora: f.hora || null, lugar: f.lugar.trim() || null })
      if (e1 && !esYaGuardado(e1)) throw e1
      // Arranca con los jefes marcados; en el acta se quita o agrega a quien haga falta
      const filas = personas.filter(p => p.esJefe).map(p => ({ reunion_id: id, profile_id: p.profile_id, nombre: p.nombre, cargo: p.cargo }))
      if (filas.length) {
        const { error: e2 } = await supabase.from('reunion_asistentes').upsert(filas, { onConflict: 'reunion_id,profile_id', ignoreDuplicates: true })
        if (e2) throw e2
      }
      borrador.borrar(); navigate(`/reuniones/${id}`)
    } catch (err) { setError('No se pudo crear: ' + err.message); setGuardando(false) }
  }

  return (
    <Modal titulo="Nueva reunión" onCerrar={onCerrar}>
      <form onSubmit={crear} className="space-y-4">
        <AvisoBorrador borrador={borrador} />
        <label className="block"><Etiqueta>Título</Etiqueta><input value={f.titulo} onChange={e => poner('titulo', e.target.value)} className={campo} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><Etiqueta>Fecha</Etiqueta><input type="date" value={f.fecha} onChange={e => poner('fecha', e.target.value)} className={campo} /></label>
          <label className="block"><Etiqueta>Hora (opcional)</Etiqueta><input type="time" value={f.hora} onChange={e => poner('hora', e.target.value)} className={campo} /></label>
        </div>
        <label className="block"><Etiqueta>Lugar (opcional)</Etiqueta><input value={f.lugar} onChange={e => poner('lugar', e.target.value)} placeholder="Ej.: Sala de juntas" className={campo} /></label>
        <Alerta tipo="error" mensaje={error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className={btnBorde}>Cancelar</button>
          <button disabled={guardando} className={btnAzul}>{guardando ? 'Creando…' : 'Crear reunión'}</button>
        </div>
      </form>
    </Modal>
  )
}

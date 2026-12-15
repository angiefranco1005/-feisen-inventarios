import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { marcarPendiente, quitarPendiente } from '../../lib/actualizacion'
import { descargarActaPDF } from '../../utils/actaReunionPDF'
import Spinner from '../shared/Spinner'
import Alerta from '../shared/Alerta'
import Modal from '../shared/Modal'
import { useAviso } from '../shared/ui'
import { ArrowLeft, Check, FileDown, Plus, Sparkles, Trash2, X } from '../shared/iconos'
import { ESTADOS_REUNION, RESPUESTAS, abierta, fechaHora, fechaLarga, paraCerrar, pedidoParaClaude, renglones } from './comun'
import { cargarPersonas } from './datosReuniones'
import { Badge, Etiqueta, FilaTarea, PanelTarea, alternarHecha, btnAzul, btnBorde, campo } from './piezas'
import ModalPegarActa from './ModalPegarActa'

const CAMPOS = ['titulo', 'fecha', 'hora', 'lugar', 'notas', 'resumen', 'decisiones', 'abiertos']
const aForm = r => Object.fromEntries(CAMPOS.map(k => [k, k === 'hora' ? (r.hora || '').slice(0, 5) : r[k] ?? '']))

// Una reunión: asistentes, acta, tareas y aprobación. En borrador se guarda sola.
export default function Reunion() {
  const { id } = useParams()
  return <Contenido key={id} id={id} />
}

function Contenido({ id }) {
  const navigate = useNavigate()
  const { perfil } = useAuth()
  const [reunion, setReunion] = useState(null)
  const [f, setF] = useState(null)
  const [asistentes, setAsistentes] = useState([])
  const [tareas, setTareas] = useState([])
  const [anteriores, setAnteriores] = useState([])
  const [personas, setPersonas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [guardado, setGuardado] = useState('guardado') // guardado | pendiente | guardando | error
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [panel, setPanel] = useState(null)       // { tarea, estado, numero }
  const [pegando, setPegando] = useState(false)
  const [ajuste, setAjuste] = useState(null)     // asistente que pidió ajuste
  const [aviso, avisar] = useAviso()
  const parche = useRef({}), timer = useRef(null), cola = useRef(Promise.resolve(true))

  const cargar = useCallback(async () => {
    try {
      const [r, a, t, ps] = await Promise.all([
        supabase.from('reuniones').select('*').eq('id', id).maybeSingle(),
        supabase.from('reunion_asistentes').select('*').eq('reunion_id', id).order('nombre'),
        supabase.from('reunion_tareas').select('*').eq('reunion_id', id).order('vence', { nullsFirst: true }).order('created_at'),
        cargarPersonas(perfil?.id),
      ])
      const err = r.error || a.error || t.error
      if (err) throw err
      setReunion(r.data); setAsistentes(a.data || []); setTareas(t.data || []); setPersonas(ps)
      if (r.data) {
        setF({ ...aForm(r.data), ...parche.current })
        // Lo que sigue abierto de reuniones anteriores se revisa al empezar
        const { data: ant, error: e2 } = await supabase.from('reunion_tareas').select('*, reuniones!inner(numero, fecha, estado)')
          .in('estado', ['pendiente', 'en_curso']).neq('reunion_id', id).neq('reuniones.estado', 'borrador').lte('reuniones.fecha', r.data.fecha).order('vence')
        if (e2) throw e2
        setAnteriores((ant || []).filter(x => x.reuniones.fecha < r.data.fecha || x.reuniones.numero < r.data.numero))
      }
    } catch (e) { setError('No se pudo cargar la reunión: ' + e.message) }
    setCargando(false)
  }, [id, perfil?.id])
  useEffect(() => { cargar() }, [cargar])

  // Guardado automático: los cambios se juntan y se mandan en orden, uno detrás de otro
  const guardar = useCallback(() => {
    clearTimeout(timer.current)
    cola.current = cola.current.then(async () => {
      const cambios = parche.current
      if (!Object.keys(cambios).length) return true
      parche.current = {}; setGuardado('guardando')
      const { error: err } = await supabase.from('reuniones').update({ ...cambios, ...('hora' in cambios && { hora: cambios.hora || null }) }).eq('id', id)
      if (err) { parche.current = { ...cambios, ...parche.current }; setGuardado('error'); setError('No se pudo guardar: ' + err.message); return false }
      if (!Object.keys(parche.current).length) { setGuardado('guardado'); quitarPendiente(`reunion:${id}`) }
      setError(''); return true
    })
    return cola.current
  }, [id])
  const cambiar = (k, v) => {
    setF(x => ({ ...x, [k]: v }))
    if ((k === 'titulo' && !v.trim()) || (k === 'fecha' && !v)) { delete parche.current[k]; return } // obligatorios: no se guardan vacíos
    parche.current[k] = v; setGuardado('pendiente'); marcarPendiente(`reunion:${id}`, false)
    clearTimeout(timer.current); timer.current = setTimeout(guardar, 900)
  }
  useEffect(() => {
    const alSalir = e => { if (Object.keys(parche.current).length) { guardar(); e.preventDefault(); e.returnValue = '' } }
    const alOcultar = () => { if (document.visibilityState === 'hidden') guardar() }
    window.addEventListener('beforeunload', alSalir); document.addEventListener('visibilitychange', alOcultar)
    return () => { window.removeEventListener('beforeunload', alSalir); document.removeEventListener('visibilitychange', alOcultar); guardar(); quitarPendiente(`reunion:${id}`) }
  }, [guardar, id])

  // Corre una operación en la base, muestra el error si lo hay y recarga
  async function hacer(op, mensaje) {
    setOcupado(true); setError('')
    const ok = await guardar()
    if (!ok) { setOcupado(false); return false }
    const { error: err } = await op()
    if (err) setError(err.message)
    else if (mensaje) avisar(mensaje)
    await cargar(); setOcupado(false)
    return !err
  }
  const accion = (a, m) => hacer(() => supabase.rpc('reunion_accion', { p_id: id, p_accion: a }), m)
  const marcar = t => hacer(() => alternarHecha(t), t.estado === 'hecha' ? 'Tarea reabierta' : 'Tarea hecha')
  const responder = (a, respuesta, comentario = null) => hacer(() => supabase.from('reunion_asistentes').update({ respuesta, comentario }).eq('id', a.id))

  if (cargando) return <Spinner texto="Cargando reunión..." />
  if (!reunion || !f) return (
    <div className="max-w-md mx-auto mt-16 bg-white border border-feisen-borde rounded-xl p-6 text-center space-y-3">
      <p className="font-semibold text-feisen-texto">{error || 'Esta reunión no existe o fue eliminada.'}</p>
      <button type="button" onClick={() => navigate('/reuniones')} className={btnBorde}>Volver a Reuniones</button>
    </div>
  )

  const editable = reunion.estado === 'borrador'
  const e = ESTADOS_REUNION[reunion.estado]
  const c = paraCerrar(reunion, asistentes)
  const incompletas = tareas.filter(t => t.estado !== 'cancelada' && (!t.responsable || !t.vence)).length
  const falta = [
    (!f.titulo.trim() || !f.fecha) && 'ponerle título y fecha',
    !asistentes.some(a => a.asistio) && 'marcar quiénes asistieron',
    !f.resumen.trim() && !f.decisiones.trim() && 'escribir el resumen o las decisiones',
    incompletas > 0 && `completar responsable o fecha en ${incompletas} ${incompletas === 1 ? 'tarea' : 'tareas'}`,
  ].filter(Boolean)
  // Pueden quedar con tareas los asistentes y cualquier usuario de la lista
  const elegibles = [...asistentes.map(a => ({ profile_id: a.profile_id, nombre: a.nombre })), ...personas.filter(p => !asistentes.some(a => a.profile_id === p.profile_id))]

  async function pdf(foto) {
    setError('')
    if (!foto) {
      if (!await guardar()) return
      const { data, error: err } = reunion.acta_final ? { data: reunion.acta_final } : await supabase.rpc('reunion_foto', { p_id: id })
      if (err || !data) { setError('No se pudo armar el PDF: ' + (err?.message || 'sin datos')); return }
      foto = data
    }
    try { descargarActaPDF(foto) } catch (err) { setError('No se pudo armar el PDF: ' + err.message) }
  }
  async function copiarPedido() {
    try { await navigator.clipboard.writeText(pedidoParaClaude({ ...reunion, ...f }, asistentes)); avisar('Copiado. Pégalo en Claude.') }
    catch { setError('El navegador no dejó copiar. Selecciona las notas y cópialas a mano.') }
  }
  async function eliminar() {
    if (!window.confirm(`¿Eliminar ${reunion.numero} con sus notas y tareas? No se puede deshacer.`)) return
    clearTimeout(timer.current); parche.current = {}
    await cola.current
    const { error: err } = await supabase.from('reuniones').delete().eq('id', id)
    if (err) setError(err.message); else navigate('/reuniones', { replace: true })
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-6">
      <div>
        <button type="button" onClick={() => navigate('/reuniones')} className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-feisen-texto-2 hover:text-feisen-texto"><ArrowLeft size={16} /> Reuniones</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-feisen-texto break-words">{f.titulo || 'Sin título'}</h1>
            <p className="text-sm text-feisen-texto-2 mt-0.5">{reunion.numero} · {fechaLarga(f.fecha)}{reunion.version > 1 && ` · versión ${reunion.version}`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editable && <span role="status" className={`text-xs ${guardado === 'error' ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{{ guardado: 'Guardado', pendiente: 'Guardando…', guardando: 'Guardando…', error: 'Sin guardar' }[guardado]}</span>}
            <Badge clase={e.clase}>{e.texto}</Badge>
            <button type="button" onClick={() => pdf()} className={btnBorde}><FileDown size={16} /> PDF</button>
          </div>
        </div>
      </div>
      {error && <div className="space-y-2"><Alerta tipo="error" mensaje={error} />{guardado === 'error' && <button type="button" onClick={guardar} className={btnBorde}>Intentar de nuevo</button>}</div>}

      {reunion.estado === 'en_aprobacion' && (
        <Seccion titulo="Aprobación" nota={`${c.aprobaron} de ${c.total} aprobaron · enviada el ${fechaHora(reunion.enviada_at)}`}>
          <p className="px-4 pt-3 text-sm text-feisen-texto-2">Descarga el PDF y compártelo con los jefes. Anota aquí lo que responda cada uno.</p>
          <ul className="divide-y divide-feisen-borde-suave">
            {asistentes.filter(a => a.asistio).map(a => (
              <li key={a.id} className="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex-1 min-w-[180px]">
                  <p className="text-sm font-medium text-feisen-texto">{a.nombre}</p>
                  <p className="text-xs text-feisen-texto-2">{a.respondido_at ? `Anotado el ${fechaHora(a.respondido_at)}` : a.cargo}</p>
                  {a.comentario && <p className="text-sm text-feisen-rojo mt-1 break-words">{a.comentario}</p>}
                </div>
                {a.respuesta === 'pendiente' ? <>
                  <button type="button" disabled={ocupado} onClick={() => responder(a, 'aprobada')} className={btnBorde}><Check size={16} /> Aprobó</button>
                  <button type="button" disabled={ocupado} onClick={() => setAjuste(a)} className={btnBorde}>Pidió ajuste</button>
                </> : <>
                  <Badge clase={RESPUESTAS[a.respuesta].clase}>{RESPUESTAS[a.respuesta].texto}</Badge>
                  <button type="button" disabled={ocupado} onClick={() => responder(a, 'pendiente')} className="min-h-[44px] px-2 text-sm text-feisen-texto-2 hover:text-feisen-texto">Deshacer</button>
                </>}
              </li>
            ))}
          </ul>
          <div className="px-4 py-3 border-t border-feisen-borde-suave flex flex-wrap items-center justify-end gap-2">
            <p className="flex-1 min-w-[200px] text-sm text-feisen-texto-2">
              {c.ajustes ? 'Hay un ajuste pedido: corrige el acta y vuelve a enviarla.'
                : !c.faltan ? 'Todos aprobaron. Ya puedes cerrarla.'
                  : c.puede ? 'Se cumplieron las 48 horas. Si la cierras, quien falta queda como «No respondió».'
                    : `Se puede cerrar cuando todos respondan, o desde el ${fechaHora(c.limite)}`}
            </p>
            <button type="button" disabled={ocupado} className={c.ajustes ? btnAzul : btnBorde}
              onClick={() => window.confirm('Al corregir el acta se borran las respuestas y todos tienen que aprobar de nuevo. ¿Continuar?') && accion('reabrir', 'Acta en borrador')}>Corregir acta</button>
            {!c.ajustes && <button type="button" disabled={ocupado || !c.puede} onClick={() => accion('cerrar', 'Acta cerrada')} className={btnAzul}>Cerrar acta</button>}
          </div>
        </Seccion>
      )}

      {anteriores.length > 0 && reunion.estado !== 'cerrada' && (
        <Seccion titulo="Pendientes de reuniones anteriores" nota={`${anteriores.length} por revisar`}>
          <div className="divide-y divide-feisen-borde-suave">
            {anteriores.map(t => <FilaTarea key={t.id} t={t} reunion={t.reuniones.numero} onMarcar={marcar} onAbrir={x => setPanel({ tarea: x, estado: x.reuniones.estado, numero: x.reuniones.numero })} />)}
          </div>
        </Seccion>
      )}

      {editable && (
        <Seccion titulo="Datos de la reunión">
          <div className="p-4 grid sm:grid-cols-2 gap-3">
            <label className="block"><Etiqueta>Título</Etiqueta><input value={f.titulo} onChange={x => cambiar('titulo', x.target.value)} className={campo} /></label>
            <label className="block"><Etiqueta>Lugar</Etiqueta><input value={f.lugar} onChange={x => cambiar('lugar', x.target.value)} className={campo} /></label>
            <label className="block"><Etiqueta>Fecha</Etiqueta><input type="date" value={f.fecha} onChange={x => cambiar('fecha', x.target.value)} className={campo} /></label>
            <label className="block"><Etiqueta>Hora</Etiqueta><input type="time" value={f.hora} onChange={x => cambiar('hora', x.target.value)} className={campo} /></label>
          </div>
        </Seccion>
      )}

      <Asistentes {...{ asistentes, personas, editable, ocupado, hacer, reunionId: id, cerrada: reunion.estado === 'cerrada' }} />

      {(editable || f.notas) && (
        <details open={editable} className="bg-white border border-feisen-borde rounded-xl">
          <summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-feisen-texto">Notas o transcripción <span className="font-normal text-feisen-texto-2">· no salen en el acta</span></summary>
          <div className="px-4 pb-4 space-y-3">
            {editable ? <>
              <textarea rows={6} value={f.notas} onChange={x => cambiar('notas', x.target.value)} aria-label="Notas o transcripción" placeholder="Pega aquí la transcripción del audio o tus apuntes." className={`${campo} py-2.5`} />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={copiarPedido} disabled={!f.notas.trim()} className={btnBorde}><Sparkles size={16} /> Copiar para Claude</button>
                <button type="button" onClick={async () => { if (await guardar()) setPegando(true) }} className={btnBorde}>Pegar acta redactada</button>
                <p className="text-xs text-feisen-texto-2 basis-full">Copia las notas, pégalas en Claude y trae aquí el acta que te devuelva.</p>
              </div>
            </> : <p className="text-sm text-feisen-texto-2 whitespace-pre-wrap break-words max-h-80 overflow-y-auto">{f.notas}</p>}
          </div>
        </details>
      )}

      <Seccion titulo="Acta">
        <div className="p-4 space-y-4">
          {[['resumen', 'Resumen', 'De qué se habló, en pocas líneas', 5], ['decisiones', 'Decisiones', 'Una por renglón', 4], ['abiertos', 'Temas abiertos', 'Lo que quedó sin resolver, uno por renglón', 3]].map(([k, t, ayuda, filas]) => editable ? (
            <label key={k} className="block"><Etiqueta>{t}</Etiqueta>
              <textarea rows={filas} value={f[k]} onChange={x => cambiar(k, x.target.value)} placeholder={ayuda} className={`${campo} py-2.5`} /></label>
          ) : f[k].trim() && (
            <div key={k}><Etiqueta>{t}</Etiqueta>
              {k === 'resumen' ? <p className="text-sm text-feisen-texto whitespace-pre-wrap break-words">{f[k]}</p>
                : <ul className="list-disc pl-5 space-y-1 text-sm text-feisen-texto">{renglones(f[k]).map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul>}
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Tareas de esta reunión" nota={tareas.length ? `${tareas.filter(abierta).length} abiertas` : ''}
        accion={editable && <button type="button" onClick={() => setPanel({ tarea: {}, estado: 'borrador', numero: reunion.numero })} className={btnBorde}><Plus size={16} /> Agregar</button>}>
        {tareas.length ? (
          <div className="divide-y divide-feisen-borde-suave">
            {tareas.map(t => <FilaTarea key={t.id} t={t} marcable={!editable || reunion.version > 1} onMarcar={marcar} onAbrir={x => setPanel({ tarea: x, estado: reunion.estado, numero: reunion.numero })} />)}
          </div>
        ) : <p className="p-4 text-sm text-feisen-texto-2">{editable ? 'Agrega cada compromiso con un solo responsable y una fecha.' : 'En esta reunión no quedaron tareas.'}</p>}
      </Seccion>

      {editable && (
        <div className="bg-white border border-feisen-borde rounded-xl p-4 flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-[220px] text-sm text-feisen-texto-2">{falta.length ? `Antes de enviarla falta ${falta.join(', ')}.` : 'Al enviarla ya no se edita y empiezan a correr las 48 horas. No se manda ningún mensaje: tú compartes el PDF.'}</p>
          {reunion.version === 1 && <button type="button" onClick={eliminar} disabled={ocupado} className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-sm font-medium text-feisen-rojo"><Trash2 size={16} /> Eliminar</button>}
          <button type="button" disabled={ocupado || falta.length > 0} onClick={() => accion('enviar', 'Acta en aprobación')} className={btnAzul}>Pasar a aprobación</button>
        </div>
      )}
      {(reunion.estado === 'cerrada' || reunion.versiones?.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-feisen-texto-2">
          {reunion.estado === 'cerrada' && <p className="flex-1 min-w-[200px]">Cerrada el {fechaHora(reunion.cerrada_at)} · El PDF queda como se aprobó, aunque las tareas avancen.</p>}
          {(reunion.versiones || []).map((v, i) => <button key={i} type="button" onClick={() => pdf(v)} className={btnBorde}><FileDown size={16} /> Versión {v.version}</button>)}
          {reunion.estado === 'cerrada' && <button type="button" disabled={ocupado} className={btnBorde}
            onClick={() => window.confirm('Se crea una versión nueva y todos tienen que aprobarla otra vez. La actual queda guardada. ¿Continuar?') && accion('reabrir', 'Versión nueva en borrador')}>Corregir acta</button>}
        </div>
      )}

      {panel && <PanelTarea key={panel.tarea.id || 'nueva'} tarea={panel.tarea} reunionId={panel.tarea.reunion_id || id} estadoReunion={panel.estado} numero={panel.numero} personas={elegibles}
        onCerrar={() => setPanel(null)} onGuardado={m => { setPanel(null); avisar(m); cargar() }} />}
      {pegando && <ModalPegarActa reunion={reunion} personas={elegibles} tareas={tareas} tieneTexto={!!(f.resumen || f.decisiones || f.abiertos).trim()} onCerrar={() => setPegando(false)}
        onAplicado={n => { setPegando(false); avisar(n ? `Acta lista con ${n} ${n === 1 ? 'tarea' : 'tareas'}. Revísala antes de enviarla.` : 'Acta lista. Revísala antes de enviarla.'); cargar() }} />}
      {ajuste && <ModalAjuste nombre={ajuste.nombre} onCerrar={() => setAjuste(null)} onGuardar={async t => { if (await responder(ajuste, 'ajuste', t)) setAjuste(null) }} />}
      {aviso}
    </div>
  )
}

function Seccion({ titulo, nota, accion, children }) {
  return (
    <section className="bg-white border border-feisen-borde rounded-xl">
      <div className="flex flex-wrap items-center gap-x-3 px-4 py-2 min-h-[48px] border-b border-feisen-borde-suave">
        <h2 className="text-sm font-semibold text-feisen-texto">{titulo}</h2>
        {nota && <p className="text-xs text-feisen-texto-2">{nota}</p>}
        {accion && <div className="ml-auto">{accion}</div>}
      </div>
      {children}
    </section>
  )
}

// Tocar un nombre cambia entre asistió y no asistió; la X lo saca de la lista
function Asistentes({ asistentes, personas, editable, cerrada, ocupado, hacer, reunionId }) {
  const [invitado, setInvitado] = useState('')
  const tabla = () => supabase.from('reunion_asistentes')
  const faltan = personas.filter(p => !asistentes.some(a => a.profile_id === p.profile_id))
  const presentes = asistentes.filter(a => a.asistio).length
  async function invitar(e) {
    e.preventDefault()
    const nombre = invitado.trim().replace(/\s+/g, ' ')
    if (nombre && await hacer(() => tabla().insert({ reunion_id: reunionId, nombre, cargo: 'Invitado' }))) setInvitado('')
  }
  return (
    <Seccion titulo="Asistentes" nota={`${presentes} de ${asistentes.length} asistieron`}>
      <div className="p-4 space-y-3">
        {editable && <p className="text-xs text-feisen-texto-2">Toca un nombre para marcar que no asistió. Quien no asistió no tiene que aprobar.</p>}
        <ul className="flex flex-wrap gap-2">
          {asistentes.map(a => (
            <li key={a.id} className={`inline-flex items-center rounded-lg border text-sm ${a.asistio ? 'border-transparent bg-feisen-azul-suave text-feisen-azul' : 'border-feisen-borde text-feisen-texto-2'}`}>
              {editable ? <>
                <button type="button" disabled={ocupado} aria-pressed={a.asistio} onClick={() => hacer(() => tabla().update({ asistio: !a.asistio }).eq('id', a.id))} className="min-h-[44px] pl-3 pr-1 font-medium">
                  {a.nombre}{!a.asistio && <span className="font-normal"> · no asistió</span>}</button>
                <button type="button" disabled={ocupado} aria-label={`Quitar a ${a.nombre}`} onClick={() => hacer(() => tabla().delete().eq('id', a.id))} className="w-9 min-h-[44px] grid place-items-center opacity-70 hover:opacity-100"><X size={14} /></button>
              </> : <span className="px-3 py-2 font-medium">{a.nombre}{!a.asistio ? <span className="font-normal"> · no asistió</span> : cerrada && <span className="font-normal"> · {RESPUESTAS[a.respuesta].texto}</span>}</span>}
            </li>
          ))}
        </ul>
        {editable && (
          <div className="grid sm:grid-cols-2 gap-2">
            {faltan.length > 0 && <select value="" disabled={ocupado} aria-label="Agregar usuario" className={campo}
              onChange={e => { const p = faltan.find(x => x.profile_id === e.target.value); if (p) hacer(() => tabla().insert({ reunion_id: reunionId, profile_id: p.profile_id, nombre: p.nombre, cargo: p.cargo })) }}>
              <option value="">Agregar a alguien con usuario…</option>
              {faltan.map(p => <option key={p.profile_id} value={p.profile_id}>{p.nombre}</option>)}
            </select>}
            <form onSubmit={invitar} className="flex gap-2">
              <input value={invitado} onChange={e => setInvitado(e.target.value)} aria-label="Nombre del invitado" placeholder="Invitado sin usuario" className={campo} />
              <button disabled={ocupado || !invitado.trim()} className={btnBorde}>Agregar</button>
            </form>
          </div>
        )}
      </div>
    </Seccion>
  )
}

function ModalAjuste({ nombre, onCerrar, onGuardar }) {
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)
  return (
    <Modal titulo={`Ajuste que pidió ${nombre}`} onCerrar={onCerrar}>
      <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setGuardando(true); await onGuardar(texto.trim()); setGuardando(false) }}>
        <label className="block"><Etiqueta>Qué hay que corregir</Etiqueta>
          <textarea autoFocus rows={4} value={texto} onChange={e => setTexto(e.target.value)} className={`${campo} py-2.5`} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className={btnBorde}>Cancelar</button>
          <button disabled={guardando || !texto.trim()} className={btnAzul}>Guardar ajuste</button>
        </div>
      </form>
    </Modal>
  )
}

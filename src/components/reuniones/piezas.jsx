import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBorradorForm } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import Alerta from '../shared/Alerta'
import { PanelLateral } from '../shared/ui'
import { Check } from '../shared/iconos'
import { ESTADOS_TAREA, abierta, fechaCorta, plazo } from './comun'

export const campo = 'w-full border border-feisen-borde bg-white rounded-lg px-3 min-h-[44px] text-sm text-feisen-texto placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul disabled:bg-feisen-fondo'
export const btnAzul = 'inline-flex items-center justify-center gap-2 bg-feisen-azul text-white rounded-lg px-4 min-h-[44px] text-sm font-semibold hover:opacity-90 disabled:opacity-60'
export const btnBorde = 'inline-flex items-center justify-center gap-2 border border-feisen-borde bg-white text-feisen-texto rounded-lg px-4 min-h-[44px] text-sm font-medium hover:bg-feisen-fondo disabled:opacity-60'

export const Etiqueta = ({ children }) => <span className="block text-xs font-medium text-feisen-texto-2 mb-1">{children}</span>
export const Badge = ({ clase, children }) => <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${clase}`}>{children}</span>

// Marca la tarea como hecha, o la devuelve a en curso
export const alternarHecha = t => supabase.from('reunion_tareas').update({ estado: t.estado === 'hecha' ? 'en_curso' : 'hecha' }).eq('id', t.id)

// Una tarea: círculo para marcarla hecha y el resto abre el detalle
export function FilaTarea({ t, reunion, onAbrir, onMarcar, marcable = true }) {
  const p = plazo(t), hecha = t.estado === 'hecha'
  return (
    <div className="flex items-start gap-1 px-2 sm:px-3 py-1.5">
      {marcable && (
        <button type="button" onClick={() => onMarcar(t)} disabled={t.estado === 'cancelada'} aria-pressed={hecha}
          aria-label={hecha ? `Reabrir: ${t.titulo}` : `Marcar hecha: ${t.titulo}`}
          className="w-11 h-11 grid place-items-center shrink-0 disabled:opacity-40">
          <span className={`w-5 h-5 rounded-full border grid place-items-center ${hecha ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-gray-400 hover:border-feisen-azul'}`}>{hecha && <Check size={12} />}</span>
        </button>
      )}
      <button type="button" onClick={() => onAbrir(t)} className="flex-1 min-w-0 text-left rounded-lg px-2 py-2 hover:bg-feisen-fondo sm:flex sm:items-start sm:gap-4">
        <span className="block flex-1 min-w-0">
          <span className={`block text-sm font-medium break-words ${abierta(t) ? 'text-feisen-texto' : 'text-feisen-texto-2 line-through'}`}>{t.titulo}</span>
          <span className="block text-xs text-feisen-texto-2 mt-0.5 break-words">
            {t.responsable || <b className="font-medium text-amber-700">Sin responsable</b>}
            {reunion && ` · ${reunion}`}{t.resultado && ` · Entrega: ${t.resultado}`}
          </span>
          {t.avance && <span className="block text-xs text-feisen-texto-2 mt-0.5 break-words">Avance: {t.avance}</span>}
        </span>
        <span className="block mt-1.5 sm:mt-0 shrink-0"><Badge clase={p.clase}>{p.texto}</Badge></span>
      </button>
    </div>
  )
}

// Detalle de una tarea. estadoReunion decide qué se puede cambiar (la base lo cuida igual):
// borrador = todo · en_aprobacion = estado y avance · cerrada = además responsable y fecha.
export function PanelTarea({ tarea, reunionId, estadoReunion, numero, personas, onCerrar, onGuardado }) {
  const nueva = !tarea.id
  const [f, setF] = useState({ titulo: '', resultado: '', responsable_id: '', responsable: '', vence: '', estado: 'pendiente', avance: '',
    ...Object.fromEntries(Object.entries(tarea).map(([k, v]) => [k, v ?? ''])) })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const borrador = useBorradorForm({ clave: nueva ? `reunion-tarea-nueva:${reunionId}` : `reunion-tarea:${tarea.id}`, form: f, setForm: setF, editando: !nueva, tabla: 'reunion_tareas' })
  const enBorrador = estadoReunion === 'borrador', mueve = estadoReunion !== 'en_aprobacion'
  const poner = (k, v) => setF(x => ({ ...x, [k]: v }))
  // Quien no tiene usuario (invitado) se identifica por el nombre
  const valorPersona = f.responsable_id || (f.responsable ? `n:${f.responsable}` : '')
  const opciones = personas.map(p => ({ valor: p.profile_id || `n:${p.nombre}`, ...p }))
  if (valorPersona && !opciones.some(o => o.valor === valorPersona)) opciones.push({ valor: valorPersona, nombre: f.responsable, profile_id: f.responsable_id || null })

  async function guardar(e) {
    e.preventDefault()
    if (!f.titulo.trim()) { setError('Escribe qué hay que hacer.'); return }
    if (!enBorrador && mueve && (!f.responsable || !f.vence)) { setError('La tarea necesita responsable y fecha.'); return }
    setGuardando(true); setError('')
    const fila = { estado: f.estado, avance: f.avance.trim() || null }
    if (mueve) Object.assign(fila, { responsable_id: f.responsable_id || null, responsable: f.responsable || null, vence: f.vence || null })
    if (enBorrador) Object.assign(fila, { titulo: f.titulo.trim(), resultado: f.resultado.trim() || null })
    const { error: err } = nueva
      ? await supabase.from('reunion_tareas').upsert({ ...fila, id: borrador.idParaGuardar(), reunion_id: reunionId })
      : await supabase.from('reunion_tareas').update(fila).eq('id', tarea.id)
    setGuardando(false)
    if (err) { setError('No se pudo guardar: ' + err.message); return }
    borrador.borrar(); onGuardado(nueva ? 'Tarea agregada' : 'Tarea guardada')
  }
  async function eliminar() {
    if (!window.confirm('¿Eliminar esta tarea?')) return
    const { error: err } = await supabase.from('reunion_tareas').delete().eq('id', tarea.id)
    if (err) { setError('No se pudo eliminar: ' + err.message); return }
    borrador.borrar(); onGuardado('Tarea eliminada')
  }

  return (
    <PanelLateral etiqueta="Tarea" onCerrar={onCerrar} encabezado={<>
      <p className="text-xs text-feisen-texto-2">{numero}</p>
      <h2 className="font-semibold text-feisen-texto break-words">{nueva ? 'Nueva tarea' : tarea.titulo}</h2>
    </>}>
      <form onSubmit={guardar} className="space-y-4">
        <AvisoBorrador borrador={borrador} />
        {enBorrador ? <>
          <label className="block"><Etiqueta>Qué hay que hacer</Etiqueta>
            <textarea rows={2} value={f.titulo} onChange={e => poner('titulo', e.target.value)} placeholder="Ej.: Contar el inventario de láminas" className={`${campo} py-2.5`} /></label>
          <label className="block"><Etiqueta>Resultado que entrega</Etiqueta>
            <input value={f.resultado} onChange={e => poner('resultado', e.target.value)} placeholder="Ej.: Conteo firmado y diferencias explicadas" className={campo} /></label>
        </> : <>
          {f.resultado && <div><Etiqueta>Resultado que entrega</Etiqueta><p className="text-sm text-feisen-texto">{f.resultado}</p></div>}
          {!mueve && <Alerta tipo="info" mensaje="El acta está en aprobación: el responsable y la fecha no se mueven hasta que la cierres o la reabras." />}
        </>}
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><Etiqueta>Responsable</Etiqueta>
            <select disabled={!mueve} value={valorPersona} className={campo}
              onChange={e => { const p = opciones.find(o => o.valor === e.target.value); setF(x => ({ ...x, responsable_id: p?.profile_id || '', responsable: p?.nombre || '' })) }}>
              <option value="">Por confirmar</option>
              {opciones.map(o => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}
            </select></label>
          <label className="block"><Etiqueta>Fecha límite</Etiqueta>
            <input type="date" disabled={!mueve} value={f.vence} onChange={e => poner('vence', e.target.value)} className={campo} /></label>
        </div>
        {tarea.vence_inicial && tarea.vence_inicial !== tarea.vence && <p className="text-xs text-amber-700">Se había acordado para el {fechaCorta(tarea.vence_inicial)}.</p>}
        {!nueva && <>
          <label className="block"><Etiqueta>Estado</Etiqueta>
            <select value={f.estado} onChange={e => poner('estado', e.target.value)} className={campo}>
              {Object.entries(ESTADOS_TAREA).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select></label>
          <label className="block"><Etiqueta>Avance</Etiqueta>
            <textarea rows={3} value={f.avance} onChange={e => poner('avance', e.target.value)} placeholder="Qué se ha hecho o qué lo tiene frenado" className={`${campo} py-2.5`} /></label>
        </>}
        <Alerta tipo="error" mensaje={error} />
        <div className="flex gap-2">
          {!nueva && enBorrador && <button type="button" onClick={eliminar} className="px-3 min-h-[44px] text-sm font-medium text-feisen-rojo">Eliminar</button>}
          <button disabled={guardando} className={`${btnAzul} ml-auto`}>{guardando ? 'Guardando…' : nueva ? 'Agregar tarea' : 'Guardar'}</button>
        </div>
      </form>
    </PanelLateral>
  )
}

import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useBorradorForm } from '../../../hooks/useBorrador'
import AvisoBorrador from '../../shared/AvisoBorrador'
import Spinner from '../../shared/Spinner'
import Alerta from '../../shared/Alerta'
import { ArrowLeft, ChevronLeft, ChevronRight, Target, Sparkles, TrendingUp, MessageSquare, ListChecks, Plus, X, CheckCircle2, Trash2, FileText } from '../../shared/iconos'
import * as E from '../estilos'
import { descargarPDFEvaluacion } from '../../../utils/evaluacionDesempenoPDF'
import { nombreCompleto, formatoFecha, hoyISO } from '../catalogosRRHH'
import { calcularResultado, resultadoFinal, porcentaje, etiquetaDe, nivelDesempeno, POTENCIALES, CUADRANTES, ESTADOS_EVAL, notaDePorcentaje, PREGUNTAS_PROYECCION, potencialDeProyeccion } from './desempenoCalculo'

const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 2 }))

function Tarjeta({ titulo, icon: Icon, accion, children }) {
  return (
    <div className={E.tarjeta}>
      <div className={E.cabTarjeta}>
        <h2 className={E.tituloTarj}>{Icon && <Icon {...E.ICONO} className={E.iconoTitulo} />} {titulo}</h2>
        {accion}
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  )
}

// Botones de la escala (1 a 5) para calificar un ítem, y una casilla para notas con
// decimales (p. ej. 4,5), pedido de Angie 2026-12-15. Se acepta coma o punto.
const textoNota = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)).replace('.', ','))
function Calificacion({ valor, escala, onChange, disabled, tenue }) {
  const min = Math.min(...escala.map(e => Number(e.valor)))
  const max = Math.max(...escala.map(e => Number(e.valor)))
  const [texto, setTexto] = useState(textoNota(valor))
  const [malo, setMalo] = useState(false)
  // Si la nota cambia por un botón (u otra vía), la casilla la muestra
  useEffect(() => {
    const actual = Number(String(texto).replace(',', '.'))
    if (valor === null || valor === undefined || valor === '' ? texto !== '' : actual !== Number(valor)) { setTexto(textoNota(valor)); setMalo(false) }
  }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  const escribir = (t) => {
    setTexto(t)
    const limpio = t.trim().replace(',', '.')
    if (limpio === '') { setMalo(false); onChange(null); return }
    const n = Number(limpio)
    if (!Number.isFinite(n) || n < min || n > max) { setMalo(true); return }
    setMalo(false)
    onChange(Math.round(n * 100) / 100)
  }
  return (
    <div className="flex items-center gap-1">
      {escala.map(e => (
        <button key={e.valor} type="button" disabled={disabled} title={e.etiqueta}
          onClick={() => onChange(Number(valor) === e.valor ? null : e.valor)}
          className={`w-8 h-8 rounded-lg text-sm font-medium border transition-colors disabled:cursor-default
            ${Number(valor) === e.valor
              ? (tenue ? 'bg-feisen-fondo border-feisen-azul/40 text-feisen-azul' : 'bg-feisen-azul border-feisen-azul text-white')
              : 'border-feisen-borde text-feisen-texto-2 hover:border-feisen-azul/50 disabled:hover:border-feisen-borde'}`}>
          {e.valor}
        </button>
      ))}
      <input value={texto} disabled={disabled} inputMode="decimal" placeholder="4,5"
        title={malo ? `La nota debe estar entre ${min} y ${max}` : `Nota con decimales (entre ${min} y ${max})`}
        onChange={ev => escribir(ev.target.value)}
        className={`w-14 h-8 ml-1 rounded-lg border text-sm text-center disabled:bg-feisen-fondo focus:outline-none focus:ring-2 focus:ring-feisen-azul/20
          ${malo ? 'border-feisen-rojo text-feisen-rojo' : valor !== null && valor !== undefined && valor !== '' && !escala.some(e => Number(e.valor) === Number(valor)) ? 'border-feisen-azul text-feisen-azul font-medium' : 'border-feisen-borde text-feisen-texto'}`} />
    </div>
  )
}

// Evaluación de desempeño de una persona en un ciclo
export default function EvaluacionPersona() {
  const { cicloId, evalId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [ciclo,     setCiclo]     = useState(null)
  const [ev,        setEv]        = useState(null)
  const [emp,       setEmp]       = useState(null)
  const [orden,     setOrden]     = useState([])
  const [cargando,  setCargando]  = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [cambios,   setCambios]   = useState(false)
  const [msg,       setMsg]       = useState(null)

  const { estado: _e, completada_en: _c, updated_at: _u, ...escrito } = ev || {}
  const borrador = useBorradorForm({
    clave: ev && ciclo && ciclo.estado !== 'cerrado' ? `desempeno-eval:${ev.id}` : null, listo: !cargando, editando: true, form: escrito,
    setForm: (d, descartado) => { setEv(x => ({ ...x, ...d })); setCambios(!descartado) },
  })

  useEffect(() => { cargar() }, [evalId])

  async function cargar() {
    setCargando(true); setMsg(null); setCambios(false)
    const [{ data: e, error }, { data: c }, { data: todas }] = await Promise.all([
      supabase.from('desempeno_evaluaciones').select('*').eq('id', evalId).single(),
      supabase.from('desempeno_ciclos').select('*').eq('id', cicloId).single(),
      supabase.from('desempeno_evaluaciones').select('id, empleado_id').eq('ciclo_id', cicloId),
    ])
    if (error) { setMsg({ tipo: 'error', texto: error.message }); setCargando(false); return }
    const [{ data: em }, { data: nombres }] = await Promise.all([
      supabase.from('empleados').select('id, nombres, apellidos, tipo_documento, numero_documento, cargo, area, fecha_ingreso').eq('id', e.empleado_id).single(),
      supabase.from('empleados').select('id, nombres, apellidos').in('id', (todas || []).map(t => t.empleado_id)),
    ])
    const nom = new Map((nombres || []).map(n => [n.id, nombreCompleto(n)]))
    setOrden((todas || []).sort((a, b) => (nom.get(a.empleado_id) || '').localeCompare(nom.get(b.empleado_id) || '')).map(t => t.id))
    setEv({
      ...e, items: e.items || [], plan_accion: e.plan_accion || [],
      resultado_calibrado: e.resultado_calibrado ?? '', fecha_evaluacion: e.fecha_evaluacion || hoyISO(),
    })
    setCiclo(c); setEmp(em); setCargando(false)
  }

  const resultado = useMemo(() => (ev && ciclo ? calcularResultado(ev.items, ciclo, { faltaGrave: !!ev.falta_grave }) : null), [ev, ciclo])

  if (cargando) return <Spinner />
  if (!ev || !ciclo) return (
    <div className="max-w-6xl mx-auto space-y-4">
      <button onClick={() => navigate(`/rrhh/desempeno/${cicloId}`)} className={`${E.btnTexto} -ml-2.5`}><ArrowLeft {...E.ICONO} /> Volver</button>
      <Alerta tipo="error" mensaje={msg?.texto || 'No se encontró la evaluación.'} />
    </div>
  )

  const escala = ciclo.escala?.length ? ciclo.escala : []
  const bloqueada = ciclo.estado === 'cerrado'
  const set = (k, v) => { setEv(x => ({ ...x, [k]: v })); setCambios(true) }
  const setItem = (i, campo, v) => set('items', ev.items.map((it, j) => (j === i ? { ...it, [campo]: v } : it)))
  const setItemCampos = (i, campos) => set('items', ev.items.map((it, j) => (j === i ? { ...it, ...campos } : it)))
  const esJefes = ciclo.tipo === 'jefes'
  // Evaluación individual (creada desde la ficha): se vuelve a la ficha del trabajador
  const esIndividual = ciclo.tipo === 'individual'
  // Si se abrió desde una pestaña de Desempeño (individuales o matriz), se vuelve a ella
  const volverA = location.state?.volver ? location.state.volver : esIndividual ? `/rrhh/empleados/${ev.empleado_id}?seccion=desempeno` : `/rrhh/desempeno/${cicloId}`
  const objetivos = ev.items.map((it, i) => ({ ...it, i })).filter(it => it.tipo === 'objetivo')
  const competencias = ev.items.map((it, i) => ({ ...it, i })).filter(it => it.tipo === 'competencia')
  // Formato del cargo: los KPI's de un mismo criterio van juntos debajo del criterio
  const gruposObjetivos = objetivos.reduce((gs, it) => {
    const ult = gs[gs.length - 1]
    if (it.grupo && ult?.grupo === it.grupo) ult.items.push(it)
    else gs.push({ grupo: it.grupo || null, peso: it.peso_grupo, items: [it] })
    return gs
  }, [])
  const calibrado = ev.resultado_calibrado === '' || ev.resultado_calibrado === null ? null : Number(ev.resultado_calibrado)
  const final = calibrado ?? resultado.resultado
  const nivel = nivelDesempeno(final, escala)
  const pos = orden.indexOf(evalId)
  const siguiente = pos >= 0 && pos < orden.length - 1 ? orden[pos + 1] : null
  const anterior = pos > 0 ? orden[pos - 1] : null
  const sinNota = ev.items.filter(it => (it.nota === null || it.nota === undefined || it.nota === '') && !(ev.falta_grave && it.tipo === 'competencia')).length

  async function guardar(completar, irA) {
    if (completar && sinNota) { setMsg({ tipo: 'error', texto: `Faltan ${sinNota} ${sinNota === 1 ? 'calificación' : 'calificaciones'} del evaluador para completar la evaluación.` }); return }
    setGuardando(true); setMsg(null)
    const campos = {
      items: ev.items, ...resultado,
      resultado_calibrado: calibrado, justificacion_calibracion: ev.justificacion_calibracion?.trim() || null,
      potencial: ev.potencial || null, proyeccion: ev.proyeccion || {}, evaluador: ev.evaluador?.trim() || null, falta_grave: !!ev.falta_grave,
      fortalezas: ev.fortalezas?.trim() || null, oportunidades: ev.oportunidades?.trim() || null,
      observaciones: ev.observaciones?.trim() || null, recomendaciones: ev.recomendaciones?.trim() || null,
      comentario_colaborador: ev.comentario_colaborador?.trim() || null,
      plan_accion: ev.plan_accion.filter(p => (p.accion || '').trim()),
      fecha_evaluacion: ev.fecha_evaluacion || null,
      estado: completar ? 'completa' : (ev.estado === 'completa' ? 'completa' : (ev.items.some(it => it.nota) ? 'en_curso' : 'pendiente')),
      completada_en: completar ? new Date().toISOString() : ev.completada_en,
    }
    const { data, error } = await supabase.from('desempeno_evaluaciones').update(campos).eq('id', evalId).select('*').single()
    setGuardando(false)
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    setCambios(false)
    borrador.borrar()
    if (irA) { navigate(irA); return }
    setEv(x => ({ ...x, ...data, resultado_calibrado: data.resultado_calibrado ?? '' }))
    setMsg({ tipo: 'exito', texto: completar ? 'Evaluación completa.' : 'Cambios guardados.' })
  }

  async function reabrir() {
    const { error } = await supabase.from('desempeno_evaluaciones').update({ estado: 'en_curso', completada_en: null }).eq('id', evalId)
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    setEv(x => ({ ...x, estado: 'en_curso', completada_en: null }))
  }

  async function quitar() {
    if (!window.confirm(esIndividual ? `¿Eliminar esta evaluación de ${nombreCompleto(emp)}? No se puede deshacer.` : `¿Quitar a ${nombreCompleto(emp)} de esta evaluación grupal?`)) return
    // Individual: se borra su ciclo (y con él la evaluación)
    const { error } = esIndividual
      ? await supabase.from('desempeno_ciclos').delete().eq('id', cicloId)
      : await supabase.from('desempeno_evaluaciones').delete().eq('id', evalId)
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    navigate(volverA)
  }

  function ir(destino) {
    if (cambios && !bloqueada && window.confirm('Tienes cambios sin guardar. ¿Guardarlos antes de salir?')) { guardar(false, destino); return }
    navigate(destino)
  }

  // Ciclos de jefes: KPI con meta/mínimo y resultado real; competencia con el % de su encuesta o visita
  const filaJefe = (it) => (
    <div key={it.i} className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-feisen-texto">{it.nombre}</p>
        <span className="text-xs text-feisen-gris-medio whitespace-nowrap">Peso {it.peso || 0}%</span>
      </div>
      {it.tipo === 'objetivo' ? (
        <>
          {it.formula && <p className="text-[11px] text-feisen-gris-medio mt-0.5 line-clamp-2" title={it.formula}>{it.formula}</p>}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-feisen-texto-2">
            {it.linea_base && <span>Base: {it.linea_base}</span>}
            <span>Meta: <span className="text-feisen-texto">{it.meta || 'por definir'}</span></span>
            {it.minimo && <span>Mínimo: {it.minimo}</span>}
          </div>
          <div className="mt-2 flex flex-col sm:flex-row sm:items-end gap-2 sm:gap-4">
            <div className="flex-1">
              <p className="text-[10px] text-feisen-gris-medio mb-0.5">Resultado real del trimestre</p>
              <input value={it.real || ''} disabled={bloqueada} placeholder="Ej: 87 % · $2.340 M · 5 días"
                onChange={e => setItem(it.i, 'real', e.target.value)} className={`${E.input} py-1.5 disabled:bg-feisen-fondo`} />
            </div>
            <div>
              <p className="text-[10px] text-feisen-gris-medio mb-0.5">Nota</p>
              <Calificacion valor={it.nota} escala={escala} disabled={bloqueada} onChange={v => setItem(it.i, 'nota', v)} />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-feisen-texto-2">
            {it.quien_califica && <span>Califica: {it.quien_califica}</span>}
            {it.meta && <span>Meta: {it.meta}</span>}
          </div>
          <div className="mt-2 flex items-end gap-3">
            <div className="w-40">
              <p className="text-[10px] text-feisen-gris-medio mb-0.5">Indicador (%)</p>
              <input type="number" min="0" max="100" step="any" value={it.porcentaje ?? ''} disabled={bloqueada || ev.falta_grave} placeholder="0 a 100"
                onChange={e => { const v = e.target.value === '' ? null : Number(e.target.value); setItemCampos(it.i, { porcentaje: v, nota: notaDePorcentaje(v) }) }}
                className={`${E.input} py-1.5 disabled:bg-feisen-fondo`} />
            </div>
            <p className="text-xs text-feisen-texto-2 pb-2">Nota {fmt(it.nota)} de 5</p>
          </div>
        </>
      )}
      <input value={it.comentario || ''} disabled={bloqueada} placeholder={it.tipo === 'objetivo' ? 'Comentario o soporte del dato (opcional)' : 'Casos anotados o comentario (opcional)'}
        onChange={e => setItem(it.i, 'comentario', e.target.value)} className={`${E.input} mt-2 py-1.5 text-xs disabled:bg-feisen-fondo`} />
    </div>
  )

  // Función de render (no componente): así los campos no se re-montan y no pierden el foco al escribir
  const fila = (it) => esJefes ? filaJefe(it) : (
    <div key={it.i} className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-feisen-texto">{it.nombre}</p>
          {it.tipo === 'objetivo' && (
            <p className="text-[11px] text-feisen-gris-medio">
              {it.grupo ? `${it.peso_en_grupo}% del criterio · ${String(it.peso).replace('.', ',')}% del total` : `Peso ${it.peso || 0}%`}
              {it.meta && <span className="text-feisen-texto-2"> · Meta: {it.meta}</span>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {ciclo.incluye_autoevaluacion && (
            <div>
              <p className="text-[10px] text-feisen-gris-medio mb-0.5">Autoevaluación</p>
              <Calificacion valor={it.nota_auto} escala={escala} disabled={bloqueada} tenue onChange={v => setItem(it.i, 'nota_auto', v)} />
            </div>
          )}
          <div>
            {ciclo.incluye_autoevaluacion && <p className="text-[10px] text-feisen-gris-medio mb-0.5">Evaluador</p>}
            <Calificacion valor={it.nota} escala={escala} disabled={bloqueada} onChange={v => setItem(it.i, 'nota', v)} />
          </div>
        </div>
      </div>
      <input value={it.comentario || ''} disabled={bloqueada} placeholder="Comentario (opcional)"
        onChange={e => setItem(it.i, 'comentario', e.target.value)} className={`${E.input} mt-2 py-1.5 text-xs disabled:bg-feisen-fondo`} />
    </div>
  )

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => ir(volverA)} className={`${E.btnTexto} -ml-2.5`}><ArrowLeft {...E.ICONO} /> {location.state?.volver ? 'Desempeño' : esIndividual ? 'Ficha del colaborador' : ciclo.nombre}</button>
        {!esIndividual && <div className="flex items-center gap-1">
          <button disabled={!anterior} onClick={() => ir(`/rrhh/desempeno/${cicloId}/${anterior}`)} className="p-1.5 rounded-lg text-feisen-texto-2 hover:bg-white disabled:opacity-30"><ChevronLeft size={16} strokeWidth={1.8} /></button>
          <span className="text-xs text-feisen-gris-medio">{pos + 1} de {orden.length}</span>
          <button disabled={!siguiente} onClick={() => ir(`/rrhh/desempeno/${cicloId}/${siguiente}`)} className="p-1.5 rounded-lg text-feisen-texto-2 hover:bg-white disabled:opacity-30"><ChevronRight size={16} strokeWidth={1.8} /></button>
        </div>}
      </div>

      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className={E.tituloPagina}>{nombreCompleto(emp)}</h1>
          <p className={E.subtituloPagina}>{ev.cargo_nombre || 'Sin cargo'}{ev.area && ` · ${ev.area}`} · {emp?.tipo_documento} {emp?.numero_documento}</p>
          <p className="text-xs text-feisen-gris-medio mt-0.5">Periodo evaluado: {formatoFecha(ciclo.fecha_inicio)} – {formatoFecha(ciclo.fecha_fin)}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-feisen-texto-2 border border-feisen-borde rounded-full px-2.5 py-1">
          <span className={`w-1.5 h-1.5 rounded-full ${ESTADOS_EVAL[ev.estado]?.punto}`} /> {ESTADOS_EVAL[ev.estado]?.label}
        </span>
      </div>

      <AvisoBorrador borrador={borrador} />
      {bloqueada && <Alerta tipo="info" mensaje="La evaluación está cerrada: solo lectura." />}
      {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full space-y-4">
          <Tarjeta titulo="Datos de la evaluación">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={E.labelForm}>{esJefes ? 'Evaluador' : 'Evaluador (jefe inmediato)'}</label><input value={ev.evaluador || ''} disabled={bloqueada} onChange={e => set('evaluador', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
              <div><label className={E.labelForm}>Fecha de la evaluación</label><input type="date" value={ev.fecha_evaluacion || ''} disabled={bloqueada} onChange={e => set('fecha_evaluacion', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
            </div>
          </Tarjeta>

          <Tarjeta titulo={esJefes ? `KPIs del área (${ciclo.peso_objetivos}%)` : `Formato del cargo (${ciclo.peso_objetivos}%)`} icon={Target}>
            {esJefes && objetivos.length > 0 && <p className="text-[11px] text-feisen-gris-medio mb-3">Guía de nota: debajo del mínimo 1 o 2 · entre mínimo y meta 3 · en la meta 4 · por encima de la meta 5.</p>}
            {objetivos.length === 0
              ? esJefes ? <p className="text-sm text-feisen-gris-medio">El área no tenía KPIs en el plan cuando se creó la evaluación.</p> : <p className="text-sm text-feisen-gris-medio">El cargo no tenía formato de evaluación cuando se creó la evaluación. Se define en Organigrama → cargo → Evaluación de desempeño (criterios y KPI's que suman 100 %).</p>
              : esJefes ? <div className="divide-y divide-feisen-borde-suave">{objetivos.map(fila)}</div>
              : <div className="divide-y divide-feisen-borde-suave">{gruposObjetivos.map(g => g.grupo ? (
                  <div key={`g-${g.grupo}`} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <p className="text-sm font-medium text-feisen-texto">{g.grupo}</p>
                      <span className="text-[11px] text-feisen-gris-medio whitespace-nowrap">Peso {g.peso}% · {g.items.length} KPI's</span>
                    </div>
                    <div className="ml-2 pl-3 border-l-2 border-feisen-borde-suave divide-y divide-feisen-borde-suave">{g.items.map(fila)}</div>
                  </div>
                ) : fila(g.items[0]))}</div>}
          </Tarjeta>

          {(competencias.length > 0 || esJefes || Number(ciclo.peso_competencias) > 0) && <Tarjeta titulo={esJefes ? `Competencias comunes (${ciclo.peso_competencias}%)` : `Competencias (${ciclo.peso_competencias}%)`} icon={Sparkles}>
            {esJefes && <p className="text-[11px] text-feisen-gris-medio mb-3">Anota el % que salió de la encuesta, la visita o la calificación (promedio ÷ 5 × 100). {ciclo.con_encuesta ? 'Trimestre con encuesta.' : 'Trimestre sin encuesta: liderazgo y trabajo en equipo no cuentan.'}</p>}
            {esJefes && (
              <label className={`flex items-start gap-2.5 text-sm cursor-pointer mb-3 rounded-lg border px-3 py-2 ${ev.falta_grave ? 'border-red-200 bg-red-50 text-red-800' : 'border-feisen-borde-suave text-feisen-texto'}`}>
                <input type="checkbox" checked={!!ev.falta_grave} disabled={bloqueada} onChange={e => set('falta_grave', e.target.checked)} className="w-4 h-4 mt-0.5 accent-feisen-rojo" />
                <span>Falta grave documentada en el trimestre<span className="block text-[11px] text-feisen-gris-medio">Respeto, honestidad o reglamento interno. Deja las competencias del trimestre en cero.</span></span>
              </label>
            )}
            {competencias.length === 0
              ? <p className="text-sm text-feisen-gris-medio">Sin competencias para evaluar.</p>
              : <div className="divide-y divide-feisen-borde-suave">{competencias.map(fila)}</div>}
          </Tarjeta>}

          <Tarjeta titulo="Proyección" icon={TrendingUp}>
            <p className="text-[11px] text-feisen-gris-medio -mt-1 mb-3">La responde el jefe. Con las tres respuestas se calcula el potencial (0 o 1 «sí»: bajo · 2: medio · 3: alto) y la ubicación en la matriz de talento.</p>
            <div className="divide-y divide-feisen-borde-suave">
              {PREGUNTAS_PROYECCION.map(q => {
                const v = ev.proyeccion?.[q.k]
                return (
                  <div key={q.k} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <p className="text-sm text-feisen-texto">{q.texto}</p>
                    <div className="flex border border-feisen-borde rounded-lg p-0.5 bg-white flex-shrink-0">
                      {[{ v: true, l: 'Sí' }, { v: false, l: 'No' }].map(o => (
                        <button key={o.l} type="button" disabled={bloqueada}
                          onClick={() => {
                            const proyeccion = { ...(ev.proyeccion || {}), [q.k]: v === o.v ? null : o.v }
                            setEv(x => ({ ...x, proyeccion, potencial: potencialDeProyeccion(proyeccion) })); setCambios(true)
                          }}
                          className={`w-12 py-1 rounded-md text-sm transition-colors ${v === o.v ? 'bg-feisen-azul-suave text-feisen-azul font-medium' : 'text-feisen-texto-2 hover:text-feisen-texto'}`}>
                          {o.l}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-feisen-texto-2 mt-3">
              Potencial: <span className="text-feisen-texto font-medium">{ev.potencial ? POTENCIALES.find(p => p.value === ev.potencial)?.label : 'falta responder'}</span>
              {nivel && ev.potencial && <> · Matriz de talento: <span className="text-feisen-texto font-medium">{CUADRANTES[ev.potencial][nivel]}</span></>}
            </p>
          </Tarjeta>

          <Tarjeta titulo="Retroalimentación" icon={MessageSquare}>
            <div className="space-y-3">
              <div><label className={E.labelForm}>Observaciones</label><textarea rows={3} value={ev.observaciones || ''} disabled={bloqueada} placeholder="Lo que se observó del desempeño en el periodo" onChange={e => set('observaciones', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
              <div><label className={E.labelForm}>Recomendaciones</label><textarea rows={3} value={ev.recomendaciones || ''} disabled={bloqueada} placeholder="Qué se le recomienda para mejorar o mantener su desempeño" onChange={e => set('recomendaciones', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
              <div><label className={E.labelForm}>Fortalezas</label><textarea rows={2} value={ev.fortalezas || ''} disabled={bloqueada} onChange={e => set('fortalezas', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
              <div><label className={E.labelForm}>Oportunidades de mejora</label><textarea rows={2} value={ev.oportunidades || ''} disabled={bloqueada} onChange={e => set('oportunidades', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
              <div><label className={E.labelForm}>Comentario del colaborador</label><textarea rows={2} value={ev.comentario_colaborador || ''} disabled={bloqueada} onChange={e => set('comentario_colaborador', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} /></div>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Compromisos (plan de acción)" icon={ListChecks}>
            <div className="space-y-2">
              {ev.plan_accion.length > 0 && (
                <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_10rem_9rem_7.5rem_2rem] gap-2 text-xs text-feisen-gris-medio">
                  <span>Compromiso</span><span>Responsable</span><span>Fecha</span><span>Estado</span><span />
                </div>
              )}
              {ev.plan_accion.map((p, i) => {
                const setP = (k, v) => set('plan_accion', ev.plan_accion.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
                return (
                  <div key={i} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_10rem_9rem_7.5rem_2rem] gap-2">
                    <input value={p.accion || ''} disabled={bloqueada} placeholder="Ej: Curso de lectura de planos" onChange={e => setP('accion', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} />
                    <input value={p.responsable || ''} disabled={bloqueada} placeholder="Responsable" onChange={e => setP('responsable', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} />
                    <input type="date" value={p.fecha || ''} disabled={bloqueada} onChange={e => setP('fecha', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`} />
                    <select value={p.estado || 'pendiente'} disabled={bloqueada} onChange={e => setP('estado', e.target.value)} className={`${E.input} disabled:bg-feisen-fondo`}>
                      <option value="pendiente">Pendiente</option><option value="en_curso">En curso</option><option value="cumplido">Cumplido</option>
                    </select>
                    {!bloqueada && <button type="button" onClick={() => set('plan_accion', ev.plan_accion.filter((_, j) => j !== i))} className="p-2 text-feisen-gris-medio hover:text-feisen-rojo"><X size={15} strokeWidth={1.8} /></button>}
                  </div>
                )
              })}
              {!bloqueada && (
                <button type="button" onClick={() => set('plan_accion', [...ev.plan_accion, { accion: '', responsable: '', fecha: '', estado: 'pendiente' }])} className={`${E.btnTextoAzul} -ml-2.5`}>
                  <Plus size={14} strokeWidth={1.8} /> Agregar compromiso
                </button>
              )}
            </div>
          </Tarjeta>
        </div>

        {/* Resultado */}
        <div className="w-full lg:w-72 flex-shrink-0 space-y-4 lg:sticky lg:top-6">
          <div className={E.tarjeta}>
            <div className="px-5 py-4 space-y-2 text-sm">
              {(esJefes || competencias.length > 0) && <>
                <div className="flex justify-between text-feisen-texto-2"><span>{esJefes ? 'KPIs' : 'Formato del cargo'}</span><span>{fmt(resultado.resultado_objetivos)}</span></div>
                <div className="flex justify-between text-feisen-texto-2"><span>Competencias{ev.falta_grave ? ' (falta grave)' : ''}</span><span>{fmt(resultado.resultado_competencias)}</span></div>
              </>}
              <div className="flex justify-between text-feisen-texto"><span>Resultado</span><span>{fmt(resultado.resultado)}</span></div>
              {calibrado !== null && <div className="flex justify-between text-feisen-texto"><span>Calibrado</span><span>{fmt(calibrado)}</span></div>}
              <div className="border-t border-feisen-borde-suave pt-2">
                <div className="flex justify-between items-baseline"><span className="text-feisen-texto font-semibold">Final</span><span className="text-xl font-semibold text-feisen-azul">{fmt(final)}</span></div>
                {final !== null && <p className="text-xs text-feisen-texto-2 text-right">{porcentaje(final, escala)} % · {etiquetaDe(final, escala)}</p>}
                {nivel && ev.potencial && <p className="text-xs text-feisen-gris-medio text-right mt-1">Matriz de talento: <span className="text-feisen-texto">{CUADRANTES[ev.potencial][nivel]}</span></p>}
              </div>
              {sinNota > 0 && <p className="text-xs text-amber-600">Faltan {sinNota} {sinNota === 1 ? 'calificación' : 'calificaciones'}.</p>}
            </div>
            {/* Terminada la evaluación: PDF para que firmen evaluado, jefe inmediato y RRHH */}
            {ev.estado === 'completa' && (
              <div className="px-5 pb-2">
                <button onClick={() => descargarPDFEvaluacion({ ev: { ...ev, ...resultado, resultado_calibrado: calibrado }, emp, ciclo })} disabled={cambios}
                  className={`${E.btnPrimario} w-full`}><FileText {...E.ICONO} /> PDF para firmar</button>
                {cambios && <p className="text-[11px] text-feisen-gris-medio mt-1">Guarda los cambios para descargarlo.</p>}
              </div>
            )}
            {!bloqueada && (
              <div className="px-5 pb-4 space-y-2">
                <button onClick={() => guardar(false)} disabled={guardando || !cambios} className={`${E.btnSecundario} w-full`}>{guardando ? 'Guardando…' : cambios ? 'Guardar borrador' : 'Guardado'}</button>
                {ev.estado !== 'completa'
                  ? <button onClick={() => guardar(true)} disabled={guardando} className={`${E.btnPrimario} w-full`}><CheckCircle2 {...E.ICONO} /> Marcar como completa</button>
                  : <button onClick={reabrir} className={`${E.btnTexto} w-full justify-center`}>Reabrir evaluación</button>}
                {siguiente && <button onClick={() => (cambios ? guardar(false, `/rrhh/desempeno/${cicloId}/${siguiente}`) : navigate(`/rrhh/desempeno/${cicloId}/${siguiente}`))} className={`${E.btnTexto} w-full justify-center`}>Siguiente persona <ChevronRight size={14} strokeWidth={1.8} /></button>}
              </div>
            )}
            {ev.completada_en && <p className="px-5 pb-4 -mt-1 text-xs text-feisen-gris-medio">Completada el {formatoFecha(ev.completada_en.slice(0, 10))}</p>}
          </div>
          {!bloqueada && (
            <button onClick={quitar} className="w-full inline-flex items-center justify-center gap-1.5 text-sm text-feisen-gris-medio hover:text-feisen-rojo py-1.5">
              <Trash2 size={14} strokeWidth={1.8} /> {esIndividual ? 'Eliminar evaluación' : 'Quitar de la evaluación grupal'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

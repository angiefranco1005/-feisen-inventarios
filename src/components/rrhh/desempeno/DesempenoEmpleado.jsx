import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import Spinner from '../../shared/Spinner'
import Modal from '../../shared/Modal'
import Alerta from '../../shared/Alerta'
import { Target, ChevronRight, Plus } from '../../shared/iconos'
import * as E from '../estilos'
import { formatoFecha, nombreCompleto, hoyISO } from '../catalogosRRHH'
import { resultadoFinal, porcentaje, etiquetaDe, nivelDesempeno, ESTADOS_EVAL, POTENCIALES, CUADRANTES, ESCALA_DEFECTO, itemsParaEmpleado, limpiarFormato } from './desempenoCalculo'

const haceSeisMeses = () => { const d = new Date(); d.setMonth(d.getMonth() - 6); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10) }

const fmt = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 2 }))

// Sección "Desempeño" de la ficha: historial de evaluaciones de la persona
export default function DesempenoEmpleado({ empleadoId }) {
  const navigate = useNavigate()
  const [evals,    setEvals]    = useState([])
  const [cargando, setCargando] = useState(true)
  const [modal,    setModal]    = useState(false)
  const [form,     setForm]     = useState(null)
  const [creando,  setCreando]  = useState(false)
  const [msg,      setMsg]      = useState(null)

  useEffect(() => {
    (async () => {
      setCargando(true)
      const { data } = await supabase.from('desempeno_evaluaciones')
        .select('*, desempeno_ciclos(id, nombre, fecha_inicio, fecha_fin, escala)')
        .eq('empleado_id', empleadoId)
      setEvals((data || []).sort((a, b) => (b.desempeno_ciclos?.fecha_inicio || '').localeCompare(a.desempeno_ciclos?.fecha_inicio || '')))
      setCargando(false)
    })()
  }, [empleadoId])

  async function abrirNueva() {
    setMsg(null)
    const { data: emp } = await supabase.from('empleados').select('id, nombres, apellidos, cargo, cargo_id, area, jefe_id').eq('id', empleadoId).single()
    const [{ data: cargo }, { data: jefe }] = await Promise.all([
      emp?.cargo_id ? supabase.from('cargos').select('id, nombre, competencias, evaluacion_criterios').eq('id', emp.cargo_id).maybeSingle() : { data: null },
      emp?.jefe_id ? supabase.from('empleados').select('nombres, apellidos').eq('id', emp.jefe_id).maybeSingle() : { data: null },
    ])
    setForm({ emp, cargo, fecha_evaluacion: hoyISO(), fecha_inicio: haceSeisMeses(), fecha_fin: hoyISO(), evaluador: jefe ? nombreCompleto(jefe) : '' })
    setModal(true)
  }

  // Evaluación individual: por dentro es un ciclo de una sola persona (tipo 'individual')
  async function crear(e) {
    e.preventDefault(); setMsg(null); setCreando(true)
    const { emp, cargo } = form
    const ciclo = {
      nombre: `Evaluación individual · ${formatoFecha(form.fecha_evaluacion)}`, tipo: 'individual',
      fecha_inicio: form.fecha_inicio, fecha_fin: form.fecha_fin, estado: 'abierto',
      peso_objetivos: 100, peso_competencias: 0, incluye_autoevaluacion: false,
      escala: ESCALA_DEFECTO, competencias_transversales: [],
    }
    const { data: c, error } = await supabase.from('desempeno_ciclos').insert(ciclo).select('id').single()
    if (error) { setMsg(error.message); setCreando(false); return }
    const { data: ev, error: e2 } = await supabase.from('desempeno_evaluaciones').insert({
      ciclo_id: c.id, empleado_id: emp.id, cargo_id: emp.cargo_id || null, cargo_nombre: cargo?.nombre || emp.cargo || null,
      area: emp.area || null, evaluador: form.evaluador.trim() || null, fecha_evaluacion: form.fecha_evaluacion,
      items: itemsParaEmpleado(cargo, ciclo),
    }).select('id').single()
    if (e2) { await supabase.from('desempeno_ciclos').delete().eq('id', c.id); setMsg(e2.message); setCreando(false); return }
    navigate(`/rrhh/desempeno/${c.id}/${ev.id}`)
  }

  const set = (k) => (ev) => setForm(f => ({ ...f, [k]: ev.target.value }))
  const sinFormato = form && !limpiarFormato(form.cargo?.evaluacion_criterios).length

  const completas = evals.filter(e => e.estado === 'completa' && resultadoFinal(e) !== null)

  return (
    <div className={E.tarjeta}>
      <div className={E.cabTarjeta}>
        <h2 className={E.tituloTarj}><Target {...E.ICONO} className={E.iconoTitulo} /> Evaluaciones de desempeño</h2>
        <button onClick={abrirNueva} className={`${E.btnTextoAzul} -mr-2`}><Plus size={14} strokeWidth={1.8} /> Nueva evaluación</button>
      </div>
      {cargando ? <Spinner /> : evals.length === 0 ? (
        <p className="px-5 py-4 text-sm text-feisen-gris-medio">Aún no tiene evaluaciones. Usa «Nueva evaluación» para evaluarlo con el formato de su cargo, o inclúyelo en una evaluación grupal desde Desempeño.</p>
      ) : (
        <>
          {completas.length > 1 && (
            // Evolución: una barra por evaluación completa, de la más antigua a la más reciente
            <div className="px-5 pt-4 flex items-end gap-2 h-24">
              {[...completas].reverse().map(e => {
                const pct = porcentaje(resultadoFinal(e), e.desempeno_ciclos?.escala) || 0
                return (
                  <div key={e.id} className="flex-1 flex flex-col items-center justify-end h-full" title={`${e.desempeno_ciclos?.nombre}: ${fmt(resultadoFinal(e))}`}>
                    <span className="text-[10px] text-feisen-texto-2">{fmt(resultadoFinal(e))}</span>
                    <div className="w-full max-w-10 rounded-t bg-feisen-azul/70" style={{ height: `${Math.max(6, pct * 0.6)}%` }} />
                  </div>
                )
              })}
            </div>
          )}
          <div className="divide-y divide-feisen-borde-suave mt-2">
            {evals.map(e => {
              const c = e.desempeno_ciclos
              const final = resultadoFinal(e)
              const nivel = nivelDesempeno(final, c?.escala)
              return (
                <button key={e.id} onClick={() => navigate(`/rrhh/desempeno/${c?.id}/${e.id}`)}
                  className="w-full flex items-center gap-3 px-5 py-2.5 hover:bg-feisen-fondo text-left">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-feisen-texto truncate">{c?.nombre}</p>
                    <p className="text-xs text-feisen-gris-medio truncate">
                      {formatoFecha(c?.fecha_inicio)} – {formatoFecha(c?.fecha_fin)} · {ESTADOS_EVAL[e.estado]?.label}
                      {e.potencial && ` · potencial ${POTENCIALES.find(p => p.value === e.potencial)?.label.toLowerCase()}`}
                      {nivel && e.potencial && ` · ${CUADRANTES[e.potencial][nivel]}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-feisen-texto">{fmt(final)}</p>
                    {final !== null && <p className="text-[11px] text-feisen-gris-medio">{etiquetaDe(final, c?.escala)}</p>}
                  </div>
                  <ChevronRight size={16} strokeWidth={1.8} className="text-feisen-gris-medio" />
                </button>
              )
            })}
          </div>
        </>
      )}

      {modal && form && (
        <Modal titulo="Nueva evaluación de desempeño" onCerrar={() => !creando && setModal(false)}>
          <form onSubmit={crear} className="space-y-4">
            {msg && <Alerta tipo="error" mensaje={msg} />}
            <p className="text-sm text-feisen-texto-2">
              {nombreCompleto(form.emp)} · {form.cargo?.nombre || form.emp.cargo || 'Sin cargo'}
            </p>
            {sinFormato && (
              <Alerta tipo="info" mensaje="Su cargo todavía no tiene formato de evaluación. Puedes crear la evaluación igual (con observaciones, recomendaciones y compromisos), pero sin criterios para calificar. El formato se define en Organigrama → cargo → Evaluación de desempeño." />
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><label className={E.labelForm}>Fecha de la evaluación *</label><input required type="date" value={form.fecha_evaluacion} onChange={set('fecha_evaluacion')} className={E.input} /></div>
              <div><label className={E.labelForm}>Evaluador</label><input value={form.evaluador} onChange={set('evaluador')} placeholder="Jefe inmediato" className={E.input} /></div>
              <div><label className={E.labelForm}>Periodo evaluado: desde *</label><input required type="date" value={form.fecha_inicio} onChange={set('fecha_inicio')} className={E.input} /></div>
              <div><label className={E.labelForm}>Hasta *</label><input required type="date" min={form.fecha_inicio} value={form.fecha_fin} onChange={set('fecha_fin')} className={E.input} /></div>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => setModal(false)} disabled={creando} className={E.btnSecundario}>Cancelar</button>
              <button type="submit" disabled={creando} className={E.btnPrimario}>{creando ? 'Creando…' : 'Crear y evaluar'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

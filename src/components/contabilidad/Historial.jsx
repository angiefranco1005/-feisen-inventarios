// Historial de un documento contable (como el de Odoo): quién hizo qué, cuándo y qué cambió, más notas a mano.
// Lo anota la base sola al guardar: ver supabase/migraciones/2026-12-15_historial_documentos.sql.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { nombreNivel } from '../ventas/comun'
import { Error as Aviso, mensajeError } from './comun'

const DOCUMENTO = { cotizacion: 'la cotización', remision: 'la remisión', recibo: 'el recibo', compra: 'la compra', egreso: 'el pago', cruce: 'el cruce', comprobante: 'el comprobante' }
const ACCION = { aprobada: 'Aprobó', perdida: 'Marcó como perdida', abierta: 'Volvió a abrir', contabilizado: 'Contabilizó', anulada: 'Anuló', anulado: 'Anuló', creado: 'Creó' }
const PRIMEROS = 6
const lineaNota = 'block w-full py-2 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none resize-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul'

const ZONA = { timeZone: 'America/Bogota' }
const dia = f => new Date(f).toLocaleDateString('es-CO', { ...ZONA, day: '2-digit', month: '2-digit', year: 'numeric' })
export const cuando = f => `${dia(f) === dia(Date.now()) ? 'Hoy' : dia(f)}, ${new Date(f).toLocaleTimeString('es-CO', { ...ZONA, hour: 'numeric', minute: '2-digit' })}`
export const iniciales = n => (n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('') || '·'
// La base escribe "$1.000.000,00"; aquí se lee como en el resto de la app: "$ 1.000.000"
const valor = (c, v) => c === 'Nivel de precio' ? nombreNivel(v) : v.replace(/\$(?=\d)/g, '$\u00a0').replace(/(\d),00(?!\d)/g, '$1')

function Cambio({ c, creado }) {
  const antes = c.antes != null && valor(c.campo, c.antes), despues = c.despues != null && valor(c.campo, c.despues)
  if (creado) return <li>{c.campo} {despues}</li>
  if (!despues) return <li>Quitó {c.campo} <span className="line-through">{antes}</span></li>
  return <li>{c.campo}: {antes && <>{antes} → </>}<span className="text-feisen-texto">{despues}</span></li>
}

// `version`: cualquier valor que cambie cuando el documento se recarga, para volver a leer el historial
export default function Historial({ documento, id, version, puedeNota = false, className = '' }) {
  const [filas, setFilas] = useState(null)
  const [error, setError] = useState('')
  const [apagado, setApagado] = useState(false)
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [todo, setTodo] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('conta_historial').select('id, accion, cambios, nota, created_at, usuario:profiles(nombre)')
      .eq('documento', documento).eq('documento_id', id).order('id', { ascending: false }).limit(500)
    if (error && ['PGRST205', '42P01'].includes(error.code)) { setApagado(true); return } // falta correr la migración
    setError(error ? mensajeError(error) : '')
    if (data) setFilas(data)
  }, [documento, id])
  useEffect(() => { cargar() }, [cargar, version])

  const anotar = async e => {
    e.preventDefault()
    setGuardando(true)
    const { error } = await supabase.rpc('conta_historial_nota', { p_doc: documento, p_id: id, p_nota: nota })
    setGuardando(false)
    if (error) { setError(mensajeError(error)); return }
    setNota(''); cargar()
  }

  if (apagado) return null
  return (
    <section className={className}>
      <h2 className="text-[11px] text-feisen-texto-2 pb-2 mb-3 border-b border-feisen-borde-suave">Historial</h2>
      {puedeNota && (
        <form onSubmit={anotar} className="mb-4">
          <textarea aria-label="Nota para el historial" rows={nota ? 2 : 1} maxLength={2000} className={lineaNota} value={nota} placeholder="Escribir una nota interna…" onChange={e => setNota(e.target.value)} />
          {nota.trim() && <button type="submit" disabled={guardando} className="mt-1 min-h-[44px] sm:min-h-0 sm:py-1.5 text-[13px] text-feisen-azul disabled:opacity-50">{guardando ? 'Guardando…' : 'Agregar nota'}</button>}
        </form>
      )}
      <Aviso mensaje={error} />
      {filas && (filas.length === 0
        ? <p className="text-[13px] text-feisen-texto-2">Aquí queda cada cambio: quién lo hizo y cuándo.</p>
        : <ol className="space-y-4">{(todo ? filas : filas.slice(0, PRIMEROS)).map(h => {
          const quien = h.usuario?.nombre || 'Sistema'
          return (
            <li key={h.id} className="flex gap-3 text-[13px]">
              <span aria-hidden="true" className="w-7 h-7 shrink-0 rounded-full border border-feisen-borde text-feisen-texto-2 text-[10px] grid place-items-center">{iniciales(quien)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-feisen-texto">{h.accion === 'nota' ? 'Nota' : h.accion === 'cambio' ? `Cambió ${DOCUMENTO[documento]}` : `${ACCION[h.accion] || h.accion} ${DOCUMENTO[documento]}`}</p>
                {h.nota && <p className="mt-1 border-l border-feisen-borde pl-3 text-feisen-texto whitespace-pre-wrap break-words">{h.nota}</p>}
                {h.cambios?.length > 0 && <ul className="text-xs text-feisen-texto-2 space-y-0.5 mt-0.5 break-words tabular-nums">{h.cambios.map(c => <Cambio key={c.campo} c={c} creado={h.accion === 'creado'} />)}</ul>}
                <p className="text-xs text-feisen-texto-2 mt-0.5">{quien} · {cuando(h.created_at)}</p>
              </div>
            </li>)
        })}</ol>)}
      {!todo && filas?.length > PRIMEROS && <button type="button" className="mt-2 min-h-[44px] sm:min-h-0 sm:py-2 text-[13px] text-feisen-azul" onClick={() => setTodo(true)}>Ver todo ({filas.length})</button>}
    </section>
  )
}

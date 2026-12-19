import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { RefreshCw } from '../../shared/iconos'

// Tiempo de respuesta a los clientes en los chats de Kommo (CRM, 2026-12-19).
// La función kommo-leads { accion: 'respuesta' } devuelve un turno por fila: f fecha, v vendedor,
// t tipo, s segundos en horario laboral hasta la respuesta (null = sin respuesta), n primer mensaje
// del lead, a segundos hábiles esperando (solo sin respuesta). Ver OBSERVACIONES.md.

const nf = new Intl.NumberFormat('es-CO')
const fmt = v => nf.format(v)
const pct = (a, b) => (b ? `${Math.round(a / b * 100)} %` : '—')
const MIN = 60, HORA = 3600

// Duración legible en horario laboral
export function dur(s) {
  if (s == null) return '—'
  if (s < MIN) return 'menos de 1 min'
  if (s < HORA) return `${Math.round(s / MIN)} min`
  const h = Math.floor(s / HORA), m = Math.round((s % HORA) / MIN)
  if (h < 10) return m ? `${h} h ${m} min` : `${h} h`
  return `${nf.format(Math.round(s / HORA))} h`
}
function mediana(arr) {
  if (!arr.length) return null
  const o = [...arr].sort((a, b) => a - b), k = Math.floor(o.length / 2)
  return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2
}

// Tramos de la barra de reparto (en segundos hábiles)
const TRAMOS = [
  { k: 'r5', t: 'Menos de 5 min', max: 5 * MIN, color: '#064794' },
  { k: 'r15', t: '5 a 15 min', max: 15 * MIN, color: '#4F79B5' },
  { k: 'r60', t: '15 min a 1 h', max: HORA, color: '#A9BCDB' },
  { k: 'r4h', t: '1 a 4 h', max: 4 * HORA, color: '#D7DEE8' },
  { k: 'mas', t: 'Más de 4 h', max: Infinity, color: '#E8A39D' },
  { k: 'sin', t: 'Sin respuesta', max: null, color: '#B4271D' },
]

function resumir(filas) {
  const resp = filas.filter(r => r.s != null).map(r => r.s)
  const prim = filas.filter(r => r.s != null && r.n).map(r => r.s)
  const sin = filas.filter(r => r.s == null)
  const tramos = Object.fromEntries(TRAMOS.map(x => [x.k, 0]))
  for (const s of resp) tramos[TRAMOS.find(x => x.max != null && s < x.max).k]++
  tramos.sin = sin.length
  return {
    turnos: filas.length, med: mediana(resp), medPrim: mediana(prim), nPrim: prim.length,
    r15: resp.filter(s => s < 15 * MIN).length, resp: resp.length,
    lentos: resp.filter(s => s >= 4 * HORA).length,
    sin: sin.length, esperando: sin.filter(r => (r.a ?? 0) >= HORA).length, tramos,
  }
}

function Cifra({ titulo, valor, pie, alerta }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-feisen-texto-2">{titulo}</p>
      <p className={`text-xl font-semibold tabular-nums mt-0.5 ${alerta ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{valor}</p>
      {pie && <p className="text-xs text-feisen-texto-2 mt-0.5 tabular-nums">{pie}</p>}
    </div>
  )
}

export default function TiemposRespuesta({ ventana, vendedor, tipo, setVendedor }) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(false)

  async function cargar(forzar = false) {
    setCargando(true); setError(null)
    try {
      const { data, error: e } = await supabase.functions.invoke('kommo-leads', { body: { accion: 'respuesta', forzar } })
      if (e) {
        let msg = e.message
        try { msg = (await e.context?.json?.())?.error || msg } catch { /* sin cuerpo */ }
        throw new Error(msg)
      }
      if (data?.error) throw new Error(data.error)
      setDatos(data)
    } catch (e) {
      setError(e.message || 'No se pudieron calcular los tiempos de respuesta.')
    } finally { setCargando(false) }
  }
  useEffect(() => { cargar() }, [])

  const calc = useMemo(() => {
    if (!datos) return null
    const desde = ventana.desde > datos.desde ? ventana.desde : datos.desde
    const enPeriodo = datos.filas.filter(r => r.f >= desde && r.f <= ventana.hasta && (!tipo || r.t === tipo))
    const sel = enPeriodo.filter(r => !vendedor || r.v === vendedor)
    const grupos = {}
    for (const r of enPeriodo) (grupos[r.v] ??= []).push(r)
    const vendedores = Object.entries(grupos).map(([v, rs]) => ({ v, ...resumir(rs) })).sort((a, b) => b.turnos - a.turnos)
    return { s: resumir(sel), vendedores, recortado: ventana.desde < datos.desde, desde }
  }, [datos, ventana.desde, ventana.hasta, vendedor, tipo])

  const encabezado = (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-sm font-semibold text-feisen-texto">Tiempo de respuesta a los clientes</h3>
        <p className="text-xs text-feisen-texto-2">Chats de WhatsApp en Kommo. Cuenta solo el horario laboral{datos?.horario ? ` (${datos.horario})` : ''}.</p>
      </div>
      {datos && (
        <button onClick={() => cargar(true)} disabled={cargando} title="Calcular de nuevo desde Kommo"
          className="p-1.5 rounded-lg border border-feisen-borde bg-white text-feisen-texto-2 hover:bg-feisen-fondo disabled:opacity-50">
          <RefreshCw size={14} className={cargando ? 'animate-spin' : ''} />
        </button>
      )}
    </div>
  )

  if (!datos) return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4">
      {encabezado}
      {error
        ? <div className="mt-3 text-sm"><p className="text-feisen-rojo">{error}</p>
          <button onClick={() => cargar(true)} className="mt-2 px-3 py-1.5 rounded-lg border border-feisen-borde text-[13px]">Reintentar</button></div>
        : <p className="mt-3 text-sm text-feisen-texto-2 flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />
          Leyendo los mensajes de los últimos 90 días en Kommo… la primera vez tarda uno o dos minutos.</p>}
    </div>
  )

  const { s } = calc
  return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4 space-y-4">
      {encabezado}
      {error && <p className="text-xs text-feisen-rojo">No se pudo actualizar: {error}. Se muestran los datos anteriores.</p>}

      {s.turnos === 0
        ? <p className="text-sm text-gray-400">No hubo mensajes de clientes en este periodo{vendedor ? ' para este vendedor' : ''}.</p>
        : <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Cifra titulo="Primera respuesta" valor={dur(s.medPrim)} pie={`mediana · ${fmt(s.nPrim)} conversaciones nuevas`} />
            <Cifra titulo="Respuesta típica" valor={dur(s.med)} pie={`mediana · ${fmt(s.resp)} mensajes respondidos`} />
            <Cifra titulo="Respondidos en 15 min" valor={pct(s.r15, s.resp)} pie={`${fmt(s.lentos)} tardaron más de 4 h`} />
            <Cifra titulo="Sin respuesta" valor={fmt(s.sin)} alerta={s.esperando > 0}
              pie={s.esperando ? `${fmt(s.esperando)} esperan hace más de 1 h hábil` : 'ninguno espera más de 1 h hábil'} />
          </div>

          <div>
            <div className="flex h-3 rounded overflow-hidden bg-feisen-borde-suave" role="img" aria-label="Reparto de los mensajes según el tiempo de respuesta">
              {TRAMOS.map(x => s.tramos[x.k] > 0 && <span key={x.k} title={`${x.t}: ${fmt(s.tramos[x.k])}`} style={{ width: `${s.tramos[x.k] / s.turnos * 100}%`, background: x.color }} />)}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-feisen-texto-2 tabular-nums">
              {TRAMOS.map(x => (
                <span key={x.k} className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: x.color }} />{x.t} <b className="font-medium text-feisen-texto">{pct(s.tramos[x.k], s.turnos)}</b>
                </span>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[13px] tabular-nums">
              <thead><tr className="text-[11px] uppercase tracking-wide text-feisen-texto-2 border-b border-feisen-borde">
                <th className="text-left font-medium py-2">Vendedor</th>
                <th className="text-right font-medium hidden sm:table-cell">Primera respuesta</th>
                <th className="text-right font-medium">Típica</th>
                <th className="text-right font-medium">En 15 min</th>
                <th className="text-right font-medium hidden sm:table-cell">Más de 4 h</th>
                <th className="text-right font-medium">Sin respuesta</th>
              </tr></thead>
              <tbody className="divide-y divide-feisen-borde-suave">
                {calc.vendedores.map(v => (
                  <tr key={v.v} onClick={() => setVendedor(vendedor === v.v ? '' : v.v)} tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVendedor(vendedor === v.v ? '' : v.v) } }}
                    className={`cursor-pointer hover:bg-feisen-fondo ${vendedor === v.v ? 'bg-feisen-azul-suave' : ''}`}>
                    <td className={`py-2.5 ${vendedor === v.v ? 'font-semibold text-feisen-azul' : 'text-feisen-texto'}`}>{v.v}</td>
                    <td className="text-right whitespace-nowrap hidden sm:table-cell">{dur(v.medPrim)}</td>
                    <td className="text-right font-semibold whitespace-nowrap">{dur(v.med)}</td>
                    <td className="text-right">{pct(v.r15, v.resp)}</td>
                    <td className="text-right hidden sm:table-cell">{fmt(v.lentos)}</td>
                    <td className={`text-right ${v.esperando ? 'text-feisen-rojo font-semibold' : ''}`}>{fmt(v.sin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}

      <p className="text-xs text-feisen-texto-2">
        {calc.recortado && <>Kommo se consulta solo desde el {calc.desde.split('-').reverse().join('/')} (últimos 90 días). </>}
        Cada vez que el cliente escribe después de una respuesta empieza un turno; se mide hasta el siguiente mensaje del equipo.
        Las respuestas automáticas (las que salen en menos de 20 segundos) no cuentan como respuesta. Noches y fines de semana no suman; los festivos sí cuentan como día laboral.
        El vendedor es el responsable del lead hoy en Kommo.
      </p>
    </div>
  )
}

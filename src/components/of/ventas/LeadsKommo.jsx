import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts'
import { supabase } from '../../../lib/supabase'
import Spinner from '../../shared/Spinner'
import TiemposRespuesta from './TiemposRespuesta'
import { RefreshCw, AlertTriangle, X } from '../../shared/iconos'

// Pestaña "Leads Kommo" del Inicio (gerencia y gerente de ventas). Los datos los trae en el
// momento la función kommo-leads (solo lectura, sin datos de clientes). Ver OBSERVACIONES.md.

const KOMMO_URL = 'https://ventasconstruequiposfrancocomco.kommo.com/leads/pipeline/'
const PERIODOS = [['30d', '30 días', 30], ['90d', '90 días', 90], ['12m', '12 meses', 365], ['todo', 'Todo', null]]
const TIPOS = [['', 'Todos'], ['Nuevo', 'Nuevos'], ['Fidelizado', 'Fidelizados']]
const GRUPOS = ['Ganado', 'Perdido', 'Basura', 'Abierto']
const COLOR = { Ganado: '#064794', Perdido: '#9CA3AF', Basura: '#B4271D', Abierto: '#A9BCDB' }
const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const ETIQUETA = { 'Closed - won': 'Cerrado ganado', 'Closed - lost': 'Cerrado perdido', 'Incoming leads': 'Leads entrantes', 'INDESEADOS': 'Indeseados (basura)' }

const nf = new Intl.NumberFormat('es-CO')
const n1 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const fmt = v => nf.format(v)
const pct = v => (v == null ? '—' : `${n1.format(v)} %`)
const r1 = x => Math.round(x * 10) / 10
const etiqueta = s => ETIQUETA[s] || (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s)
const mesCorto = ym => `${MESES_C[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`
const mesLargo = ym => `${MESES_L[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
const fechaLarga = iso => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}` }

function leer(clave, def) { try { const v = localStorage.getItem(clave); return v == null ? def : v } catch { return def } }
function guardar(clave, v) { try { localStorage.setItem(clave, v) } catch { /* sin almacenamiento */ } }

// Suma días a 'YYYY-MM-DD' (en UTC para no correr el día)
function sumarDias(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

// 'YYYY-MM' movido n meses
function moverMes(ym, n) { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const finMes = ym => sumarDias(moverMes(ym, 1) + '-01', -1)

// periodo: '30d' | '90d' | '12m' | 'todo' | 'm:YYYY-MM' (un mes calendario)
function ventana(periodo, corte) {
  if (periodo.startsWith('m:')) {
    const mes = periodo.slice(2), ant = moverMes(mes, -1)
    // Mes en curso: se compara contra los mismos días del mes anterior
    if (mes === corte.slice(0, 7)) {
      const dia = corte.slice(8, 10), finAnt = finMes(ant)
      return { mes, enCurso: true, desde: mes + '-01', hasta: corte, prev: { desde: ant + '-01', hasta: `${ant}-${dia}` > finAnt ? finAnt : `${ant}-${dia}` } }
    }
    return { mes, desde: mes + '-01', hasta: finMes(mes), prev: { desde: ant + '-01', hasta: finMes(ant) } }
  }
  const dias = PERIODOS.find(p => p[0] === periodo)?.[2]
  if (!dias) return { desde: '0000-00-00', hasta: corte, prev: null }
  const desde = sumarDias(corte, -(dias - 1))
  return { desde, hasta: corte, prev: { desde: sumarDias(desde, -dias), hasta: sumarDias(desde, -1) } }
}
const en = (r, w) => r.f >= w.desde && r.f <= w.hasta

function stats(filas) {
  let g = 0, p = 0, b = 0, a = 0, e = 0
  for (const r of filas) {
    if (r.g === 'Ganado') g++; else if (r.g === 'Perdido') p++; else if (r.g === 'Basura') b++
    else { a++; if (r.d > 30) e++ }
  }
  const n = filas.length, validos = n - b
  return { leads: n, ganados: g, perdidos: p, basura: b, abiertos: a, estancados: e,
    conversion: validos ? r1(g / validos * 100) : null, pctBasura: n ? r1(b / n * 100) : null }
}

function Delta({ valor, unidad, subeBien, texto }) {
  if (valor == null) return <p className="text-xs text-gray-400 mt-1">{texto ? 'Sin periodo anterior para comparar' : ''}</p>
  const bueno = valor === 0 ? null : (valor > 0) === subeBien
  return (
    <p className="text-xs mt-1 tabular-nums">
      <span className={bueno == null ? 'text-feisen-texto-2' : bueno ? 'text-emerald-700' : 'text-feisen-rojo'}>
        {valor > 0 ? '▲' : valor < 0 ? '▼' : ''} {n1.format(Math.abs(valor))}{unidad}
      </span>
      <span className="text-gray-400"> {texto}</span>
    </p>
  )
}

function Kpi({ titulo, valor, pie, children }) {
  return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4">
      <p className="text-[11px] uppercase tracking-wide text-feisen-texto-2">{titulo}</p>
      <p className="text-2xl font-semibold tabular-nums text-feisen-texto mt-1">{valor}</p>
      {pie && <p className="text-xs text-feisen-texto-2 mt-1 tabular-nums">{pie}</p>}
      {children}
    </div>
  )
}

function TooltipMes({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-white border border-feisen-borde rounded-lg shadow-sm px-3 py-2 text-xs">
      <p className="font-semibold text-feisen-texto mb-1">{mesCorto(label)}</p>
      {GRUPOS.map(k => (
        <p key={k} className="flex justify-between gap-6 tabular-nums">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: COLOR[k] }} />{k}</span>{fmt(d[k])}
        </p>
      ))}
      <p className="flex justify-between gap-6 tabular-nums border-t border-feisen-borde-suave mt-1 pt-1"><span>Total</span><b>{fmt(d.total)}</b></p>
      <p className="flex justify-between gap-6 tabular-nums"><span>Conversión</span>{pct(d.conversion)}</p>
    </div>
  )
}

function Embudo({ titulo, filas }) {
  const max = Math.max(1, ...filas.map(f => f.n))
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-feisen-texto-2 mb-2">{titulo}</p>
      {filas.length === 0
        ? <p className="text-sm text-gray-400">Sin leads de este embudo con los filtros elegidos.</p>
        : <div className="space-y-1.5">
          {filas.map(f => (
            <div key={f.etapa} className="grid grid-cols-[minmax(0,42%)_1fr_3rem] items-center gap-2 text-[13px]">
              <span className="truncate text-feisen-texto" title={etiqueta(f.etapa)}>{etiqueta(f.etapa)}</span>
              <span className="h-3.5 rounded bg-feisen-borde-suave overflow-hidden">
                <span className="block h-full rounded" style={{ width: `${(f.n / max) * 100}%`, background: COLOR[f.g] }} />
              </span>
              <span className="text-right tabular-nums font-semibold">{fmt(f.n)}</span>
            </div>
          ))}
        </div>}
    </div>
  )
}

export default function LeadsKommo() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [periodo, setPeriodoE] = useState(() => leer('kommo-periodo', '12m'))
  const [vendedor, setVendedorE] = useState(() => leer('kommo-vendedor', ''))
  const [tipo, setTipoE] = useState(() => leer('kommo-tipo', ''))
  const setPeriodo = v => { setPeriodoE(v); guardar('kommo-periodo', v) }
  const setVendedor = v => { setVendedorE(v); guardar('kommo-vendedor', v) }
  const setTipo = v => { setTipoE(v); guardar('kommo-tipo', v) }

  async function cargar(forzar = false) {
    setCargando(true); setError(null)
    try {
      const { data, error: e } = await supabase.functions.invoke('kommo-leads', { body: { forzar } })
      if (e) {
        let msg = e.message
        try { msg = (await e.context?.json?.())?.error || msg } catch { /* respuesta sin cuerpo */ }
        throw new Error(msg)
      }
      if (data?.error) throw new Error(data.error)
      setDatos(data)
    } catch (e) {
      setError(e.message || 'No se pudieron traer los leads de Kommo.')
    } finally { setCargando(false) }
  }
  useEffect(() => { cargar() }, [])

  const calc = useMemo(() => {
    if (!datos) return null
    const filas = datos.filas
    const w = ventana(periodo, datos.corte)
    const porTipo = filas.filter(r => !tipo || r.t === tipo)
    const sel = porTipo.filter(r => !vendedor || r.v === vendedor)
    const cur = sel.filter(r => en(r, w))
    const s = stats(cur)
    const prevS = w.prev ? stats(sel.filter(r => en(r, w.prev))) : null
    const pv = prevS && prevS.leads ? prevS : null
    const mesesConLeads = new Set(porTipo.filter(r => en(r, w)).map(r => r.f.slice(0, 7))).size
    const nVend = vendedor ? (cur.length ? 1 : 0) : new Set(cur.map(r => r.v)).size

    // Mes a mes, con los meses vacíos (se ven los huecos)
    // Con un mes elegido, la gráfica muestra ese mes y los 5 anteriores para tener contexto
    const ultimo = w.mes || datos.corte.slice(0, 7)
    const primero = w.mes ? moverMes(w.mes, -5) : w.prev ? w.desde.slice(0, 7) : (filas[0]?.f.slice(0, 7) ?? datos.corte.slice(0, 7))
    const meses = []
    for (let ym = primero; ym <= ultimo; ym = moverMes(ym, 1)) meses.push(ym)
    const enGrafica = w.mes ? sel.filter(r => r.f.slice(0, 7) >= primero && r.f.slice(0, 7) <= ultimo) : cur
    const porMes = {}
    for (const r of enGrafica) (porMes[r.f.slice(0, 7)] ??= []).push(r)
    const mensual = meses.map(mes => { const x = stats(porMes[mes] || []); return { mes, Ganado: x.ganados, Perdido: x.perdidos, Basura: x.basura, Abierto: x.abiertos, total: x.leads, conversion: x.conversion } })

    // Etapas en el orden de Kommo
    const etapas = {}
    for (const [emb, orden] of Object.entries(datos.orden || {})) {
      const cuenta = {}
      for (const r of cur) if (r.emb === emb) (cuenta[r.e] ??= { n: 0, g: r.g }).n++
      const nombres = [...orden, ...Object.keys(cuenta).filter(e => !orden.includes(e))]
      etapas[emb] = nombres.filter(e => cuenta[e]).map(e => ({ etapa: e, n: cuenta[e].n, g: cuenta[e].g }))
    }

    // Vendedores (periodo + tipo, sin el filtro de vendedor)
    const curVend = porTipo.filter(r => en(r, w))
    const grupos = {}
    for (const r of curVend) (grupos[r.v] ??= []).push(r)
    const vendedores = Object.entries(grupos).map(([v, rs]) => ({ v, ...stats(rs), prom: mesesConLeads ? r1(rs.length / mesesConLeads) : null }))
      .sort((a, b) => b.leads - a.leads)

    // Nuevos vs fidelizados (periodo + vendedor, sin el filtro de tipo)
    const curTipo = filas.filter(r => (!vendedor || r.v === vendedor) && en(r, w))
    const tipos = ['Nuevo', 'Fidelizado'].map(t => { const x = stats(curTipo.filter(r => r.t === t)); return { t, ...x, pct: curTipo.length ? r1(x.leads / curTipo.length * 100) : null } })

    return {
      s, w, mesesConLeads, nVend, mensual, etapas, vendedores, tipos,
      prom: mesesConLeads && nVend ? r1(s.leads / nVend / mesesConLeads) : null,
      dLeads: pv ? r1((s.leads / pv.leads - 1) * 100) : null,
      dConv: pv && s.conversion != null && pv.conversion != null ? r1(s.conversion - pv.conversion) : null,
      dBasura: pv && s.pctBasura != null && pv.pctBasura != null ? r1(s.pctBasura - pv.pctBasura) : null,
      huecos: mensual.filter(m => m.total === 0).map(m => mesCorto(m.mes)),
      todosVend: [...new Set(filas.map(r => r.v))].sort(),
      todosMeses: [...new Set(filas.map(r => r.f.slice(0, 7)))].sort().reverse(),
    }
  }, [datos, periodo, vendedor, tipo])

  if (error && !datos) return (
    <div className="max-w-xl mx-auto text-center py-16 space-y-3">
      <p className="text-feisen-texto font-medium">No se pudieron traer los leads de Kommo.</p>
      <p className="text-sm text-feisen-texto-2">{error}</p>
      <button onClick={() => cargar(true)} className="px-3 py-2 rounded-lg border border-feisen-borde bg-white text-sm">Reintentar</button>
    </div>
  )
  if (!calc) return <Spinner texto="Trayendo los leads de Kommo..." />

  const { s } = calc
  const mesSel = calc.w.mes || ''
  const textoCmp = mesSel
    ? (calc.w.enCurso ? `vs. 1 al ${Number(calc.w.prev.hasta.slice(8, 10))} de ${MESES_L[Number(calc.w.prev.desde.slice(5, 7)) - 1].toLowerCase()}` : `vs. ${MESES_L[Number(calc.w.prev.desde.slice(5, 7)) - 1].toLowerCase()}`)
    : { '30d': 'vs. 30 días anteriores', '90d': 'vs. 90 días anteriores', '12m': 'vs. 12 meses anteriores' }[periodo] || ''
  const chip = (activo) => `px-3 py-1.5 text-[13px] ${activo ? 'bg-feisen-azul-suave text-feisen-azul font-semibold' : 'text-feisen-texto-2 hover:bg-feisen-fondo'}`
  const generado = datos.generado ? new Date(datos.generado).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : ''

  return (
    <div className="space-y-5">
      {/* Filtros */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-feisen-texto">CRM</h2>
          <p className="text-xs text-feisen-texto-2 mt-0.5">Consultado en Kommo hoy, {fechaLarga(datos.corte)}{generado && `, a las ${generado}`} · sin datos de los clientes</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => cargar(true)} disabled={cargando} title="Traer de nuevo desde Kommo"
            className="p-2 rounded-lg border border-feisen-borde bg-white text-feisen-texto-2 hover:bg-feisen-fondo disabled:opacity-50">
            <RefreshCw size={15} className={cargando ? 'animate-spin' : ''} />
          </button>
          <div className="inline-flex border border-feisen-borde rounded-lg overflow-hidden bg-white" role="group" aria-label="Periodo">
            {PERIODOS.map(([k, t]) => <button key={k} onClick={() => setPeriodo(k)} aria-pressed={periodo === k} className={chip(periodo === k)}>{t}</button>)}
          </div>
          <select value={mesSel} onChange={e => setPeriodo(e.target.value ? `m:${e.target.value}` : '12m')} aria-label="Mes"
            className={`border rounded-lg px-2.5 py-1.5 text-[13px] ${mesSel ? 'border-feisen-azul bg-feisen-azul-suave text-feisen-azul font-semibold' : 'border-feisen-borde bg-white text-feisen-texto-2'}`}>
            <option value="">Por mes…</option>
            {[...new Set([...(mesSel ? [mesSel] : []), ...calc.todosMeses])].sort().reverse().map(m => <option key={m} value={m}>{mesLargo(m)}</option>)}
          </select>
          <select value={vendedor} onChange={e => setVendedor(e.target.value)} aria-label="Vendedor"
            className={`border rounded-lg px-2.5 py-1.5 text-[13px] ${vendedor ? 'border-feisen-azul bg-feisen-azul-suave text-feisen-azul font-semibold' : 'border-feisen-borde bg-white text-feisen-texto-2'}`}>
            <option value="">Todos los vendedores</option>
            {calc.todosVend.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <div className="inline-flex border border-feisen-borde rounded-lg overflow-hidden bg-white" role="group" aria-label="Tipo de cliente">
            {TIPOS.map(([k, t]) => <button key={k || 'todos'} onClick={() => setTipo(k)} aria-pressed={tipo === k} className={chip(tipo === k)}>{t}</button>)}
          </div>
        </div>
      </div>
      {error && <p className="text-xs text-feisen-rojo">No se pudo actualizar: {error}. Se muestran los datos anteriores.</p>}
      {(mesSel || vendedor) && (
        <div className="flex flex-wrap gap-2">
          {mesSel && (
            <button onClick={() => setPeriodo('12m')} className="inline-flex items-center gap-1.5 rounded-md bg-feisen-azul-suave text-feisen-azul text-xs font-medium px-2 py-1">
              Mes: {mesLargo(mesSel)}{calc.w.enCurso && ' (va al día de hoy)'} <X size={13} />
            </button>
          )}
          {vendedor && (
        <button onClick={() => setVendedor('')} className="inline-flex items-center gap-1.5 rounded-md bg-feisen-azul-suave text-feisen-azul text-xs font-medium px-2 py-1">
          Vendedor: {vendedor} <X size={13} />
        </button>
          )}
        </div>
      )}

      {/* Requiere atención */}
      {(s.estancados > 0 || calc.huecos.length > 0) && (
        <div className="space-y-2">
          {s.estancados > 0 && (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-feisen-rojo/30 bg-feisen-rojo-suave px-4 py-3">
              <div className="flex gap-2.5">
                <AlertTriangle size={18} className="text-feisen-rojo shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-feisen-texto">{fmt(s.estancados)} de {fmt(s.abiertos)} leads abiertos llevan más de 30 días sin movimiento</p>
                  <p className="text-xs text-feisen-texto-2 mt-0.5">Mientras no se cierren como ganados o perdidos en Kommo, la conversión real no se puede medir.</p>
                </div>
              </div>
              <a href={KOMMO_URL} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-feisen-azul hover:underline whitespace-nowrap">Abrir Kommo →</a>
            </div>
          )}
          {calc.huecos.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              Meses sin leads registrados en Kommo: {calc.huecos.join(', ')}. Revisa si en esos meses se dejó de usar Kommo; las comparaciones con esos periodos no son confiables.
            </p>
          )}
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi titulo="Leads recibidos" valor={fmt(s.leads)}>
          <Delta valor={calc.dLeads} unidad=" %" subeBien texto={textoCmp} />
        </Kpi>
        <Kpi titulo="Conversión" valor={pct(s.conversion)} pie={`${fmt(s.ganados)} ganados de ${fmt(s.leads - s.basura)} sin basura`}>
          <Delta valor={calc.dConv} unidad=" pts" subeBien texto={textoCmp} />
        </Kpi>
        <Kpi titulo="Leads basura" valor={pct(s.pctBasura)} pie={`${fmt(s.basura)} en Indeseados`}>
          <Delta valor={calc.dBasura} unidad=" pts" subeBien={false} texto={textoCmp} />
        </Kpi>
        <Kpi titulo="Promedio por vendedor" valor={calc.prom == null ? '—' : `${n1.format(calc.prom)} / mes`}
          pie={`${fmt(calc.nVend)} vendedor${calc.nVend === 1 ? '' : 'es'} · ${fmt(calc.mesesConLeads)} mes${calc.mesesConLeads === 1 ? '' : 'es'} con leads`} />
      </div>

      {/* Mes a mes */}
      <div className="bg-white border border-feisen-borde rounded-xl p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-feisen-texto">Leads por mes y cómo terminaron</h3>
            <p className="text-xs text-feisen-texto-2">Por el mes en que entró el lead, según la etapa en que está hoy.{mesSel && ` Resaltado ${mesLargo(mesSel).toLowerCase()}, con los 5 meses anteriores.`}</p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-feisen-texto-2">
            {GRUPOS.map(k => <span key={k} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: COLOR[k] }} />{k}</span>)}
          </div>
        </div>
        <div className="h-64" role="img" aria-label="Barras apiladas de leads por mes: ganados, perdidos, basura y abiertos">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={calc.mensual} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EEF0F3" />
              <XAxis dataKey="mes" tickFormatter={mesCorto} tick={{ fontSize: 11, fill: '#5B6472' }} tickLine={false} axisLine={{ stroke: '#E3E6EB' }} interval="preserveStartEnd" minTickGap={12} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5B6472' }} tickLine={false} axisLine={false} tickFormatter={fmt} />
              <Tooltip content={<TooltipMes />} cursor={{ fill: '#F7F8FA' }} />
              {GRUPOS.map(k => (
                <Bar key={k} dataKey={k} stackId="a" fill={COLOR[k]} maxBarSize={36}>
                  {calc.mensual.map(m => <Cell key={m.mes} fillOpacity={mesSel && m.mes !== mesSel ? 0.35 : 1} />)}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tiempo de respuesta en los chats (se calcula aparte: tarda más) */}
      <TiemposRespuesta ventana={calc.w} vendedor={vendedor} tipo={tipo} setVendedor={setVendedor} />

      <div className="grid lg:grid-cols-2 gap-3">
        {/* Estado por etapa */}
        <div className="bg-white border border-feisen-borde rounded-xl p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-feisen-texto">Estado de los leads</h3>
            <p className="text-xs text-feisen-texto-2">Dónde están hoy los leads del periodo.</p>
          </div>
          {Object.entries(calc.etapas).map(([emb, filas]) => <Embudo key={emb} titulo={emb} filas={filas} />)}
        </div>

        {/* Nuevos vs fidelizados */}
        <div className="bg-white border border-feisen-borde rounded-xl p-4">
          <h3 className="text-sm font-semibold text-feisen-texto">Clientes nuevos y fidelizados</h3>
          <p className="text-xs text-feisen-texto-2">Fidelizado = el lead está en el embudo Clientes fidelizados.</p>
          <div className="flex h-3.5 rounded overflow-hidden bg-feisen-borde-suave mt-3" role="img" aria-label="Proporción de leads nuevos y fidelizados">
            {calc.tipos.map(t => t.leads > 0 && <span key={t.t} style={{ width: `${t.pct}%`, background: t.t === 'Nuevo' ? COLOR.Ganado : COLOR.Abierto }} />)}
          </div>
          <table className="w-full text-[13px] mt-3 tabular-nums">
            <thead><tr className="text-[11px] uppercase tracking-wide text-feisen-texto-2">
              <th className="text-left font-medium py-1.5">Tipo</th><th className="text-right font-medium">Leads</th><th className="text-right font-medium">%</th>
              <th className="text-right font-medium">Ganados</th><th className="text-right font-medium">Conversión</th>
            </tr></thead>
            <tbody className="divide-y divide-feisen-borde-suave">
              {calc.tipos.map(t => (
                <tr key={t.t}>
                  <td className="py-2 flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: t.t === 'Nuevo' ? COLOR.Ganado : COLOR.Abierto }} />{t.t === 'Nuevo' ? 'Nuevos' : 'Fidelizados'}</td>
                  <td className="text-right font-semibold">{fmt(t.leads)}</td>
                  <td className="text-right text-feisen-texto-2">{pct(t.pct)}</td>
                  <td className="text-right">{fmt(t.ganados)}</td>
                  <td className="text-right">{pct(t.conversion)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Vendedores */}
      <div className="bg-white border border-feisen-borde rounded-xl p-4">
        <h3 className="text-sm font-semibold text-feisen-texto">Vendedores</h3>
        <p className="text-xs text-feisen-texto-2">Toca un vendedor para ver todo el tablero solo con sus leads.</p>
        {calc.vendedores.length === 0
          ? <p className="text-sm text-gray-400 mt-3">{mesSel ? `No entraron leads en ${mesLargo(mesSel).toLowerCase()}.` : 'No entraron leads en este periodo. Prueba con un periodo más largo.'}</p>
          : <div className="overflow-x-auto mt-2">
            <table className="w-full text-[13px] tabular-nums">
              <thead><tr className="text-[11px] uppercase tracking-wide text-feisen-texto-2 border-b border-feisen-borde">
                <th className="text-left font-medium py-2">Vendedor</th><th className="text-right font-medium">Leads</th>
                <th className="text-right font-medium">Al mes</th><th className="text-right font-medium">Ganados</th>
                <th className="text-right font-medium">Conversión</th><th className="text-right font-medium hidden sm:table-cell">% basura</th>
                <th className="text-right font-medium hidden sm:table-cell">Abiertos +30 días</th>
              </tr></thead>
              <tbody className="divide-y divide-feisen-borde-suave">
                {calc.vendedores.map(v => (
                  <tr key={v.v} onClick={() => setVendedor(vendedor === v.v ? '' : v.v)} tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVendedor(vendedor === v.v ? '' : v.v) } }}
                    className={`cursor-pointer hover:bg-feisen-fondo ${vendedor === v.v ? 'bg-feisen-azul-suave' : ''}`}>
                    <td className={`py-2.5 ${vendedor === v.v ? 'font-semibold text-feisen-azul' : 'text-feisen-texto'}`}>{v.v}</td>
                    <td className="text-right font-semibold">{fmt(v.leads)}</td>
                    <td className="text-right">{v.prom == null ? '—' : n1.format(v.prom)}</td>
                    <td className="text-right">{fmt(v.ganados)}</td>
                    <td className="text-right">{pct(v.conversion)}</td>
                    <td className="text-right hidden sm:table-cell">{pct(v.pctBasura)}</td>
                    <td className={`text-right hidden sm:table-cell ${v.estancados ? 'text-feisen-rojo font-semibold' : ''}`}>{fmt(v.estancados)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
      </div>

      <details className="text-xs text-feisen-texto-2">
        <summary className="cursor-pointer text-feisen-texto">Cómo se calcula cada indicador</summary>
        <ul className="list-disc pl-5 mt-2 space-y-1">
          <li><b>Ganado:</b> Compra, Closed - won y Postventa (Embudo de ventas); Confirmado, Leads ganados y Postventa positiva o negativa (Clientes fidelizados).</li>
          <li><b>Perdido:</b> No compra, Closed - lost, No confirmado y Leads perdidos. <b>Basura:</b> Indeseados. <b>Abierto:</b> cualquier otra etapa.</li>
          <li><b>Conversión:</b> ganados ÷ (leads − basura). El cambio se mide en puntos frente al periodo anterior de igual duración.</li>
          <li><b>Promedio por vendedor:</b> leads ÷ vendedores con leads ÷ meses en que entró al menos un lead.</li>
          <li><b>Sin movimiento:</b> días desde la última modificación del lead en Kommo. No se incluye el embudo Chats internos.</li>
        </ul>
      </details>
    </div>
  )
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CartesianGrid, Legend, Line, LineChart, Bar, BarChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ChartLine, Percent, Scale, TrendingUp } from '../../shared/iconos'
import { MES_CORTO, calculoPorMes, nombreCorto, nombreLargo, useAno, useBalanceMeses } from '../../finanzas/datosAno'
import { resumenDe, sumarResumenes } from '../../finanzas/indicadoresResultados'
import { cifrasDe } from '../../finanzas/indicadoresBalance'
import { hoyCol } from '../../finanzas/comun'

// ─────────────────────────────────────────────────────────────────────────────
// FINANZAS EN EL INICIO (pedido de Angie, 11/12/2026)
//
// "Quiero que en el inicio me salgan gráfica financiera, donde pueda yo seleccionar la
// información del margen bruto por centro de costo y consolidado, margen neto por centro
// de costo y consolidado, evoluciones de los márgenes en el año, y el nivel de
// endeudamiento."
//
// Aquí no hay NI UNA cuenta nueva: los márgenes salen de `resumenDe` (el mismo resumen que
// usan los indicadores de la pantalla de EEFF) y el endeudamiento de `cifrasDe`. Los datos
// los traen `useAno` y `useBalanceMeses`, que son los mismos cargadores de EEFF. Si algún
// día cambia una regla de costos, esta pantalla cambia sola y nunca puede decir una cifra
// distinta a la del estado de resultados.
//
// El año se pide primero y el balance después, cuando el P&G ya terminó: así abrir el
// Inicio no dispara dos recorridos del año a Odoo al mismo tiempo.
// ─────────────────────────────────────────────────────────────────────────────

// Consolidado + los tres centros. El id null es el consolidado, igual que en calculoEeff.
const VISTAS = [
  { id: 'consolidado', centroId: null, nombre: 'Consolidado', color: '#064794' },
  { id: 'construequipos', centroId: 'construequipos', nombre: 'Construequipos', color: '#0F766E' },
  { id: 'hierro', centroId: 'hierro', nombre: 'Fundición Hierro', color: '#B4271D' },
  { id: 'aluminio', centroId: 'aluminio', nombre: 'Aluminio', color: '#d97706' },
]

// Los tres márgenes, con el campo del resumen del que sale cada uno
const MARGENES = [
  { id: 'bruto', nombre: 'Margen bruto', campo: 'utilidadBruta', color: '#064794',
    explica: 'De cada $100 que se vende, lo que queda después de la materia prima, la mano de obra y los costos indirectos de planta.' },
  { id: 'operativo', nombre: 'Margen operativo', campo: 'utilidadOperacional', color: '#6E93C8',
    explica: 'Lo mismo, ya descontando administración y ventas. Es lo que deja el negocio operando.' },
  { id: 'neto', nombre: 'Margen neto', campo: 'utilidadNeta', color: '#16a34a',
    explica: 'Lo que queda al final, después de intereses y 4x1000, y antes del impuesto de renta.' },
]

const pct = v => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1).replace('.', ',')} %`)
// El signo va antes del peso: "−$17,9 M", no "$-17,9 M"
const mill = n => {
  const v = Number(n || 0) / 1e6
  return `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
}
const margenDe = (r, campo) => (r && r.ingresos ? r[campo] / r.ingresos : null)

const leer = (k, def) => { try { return localStorage.getItem(k) || def } catch { return def } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

// Un grupo de botones, como los de la barra de EEFF
function Grupo({ etiqueta, valor, opciones, onCambiar }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2 shrink-0">{etiqueta}</span>
      <div className="flex rounded-lg border border-feisen-borde bg-white overflow-hidden">
        {opciones.map(o => (
          <button key={o.id} type="button" onClick={() => onCambiar(o.id)}
            className={`px-2.5 py-1.5 text-[13px] whitespace-nowrap border-r border-feisen-borde last:border-r-0 ${
              valor === o.id ? 'bg-feisen-azul-suave text-feisen-azul font-semibold' : 'text-feisen-texto-2 hover:bg-feisen-fondo'}`}>
            {o.nombre}
          </button>
        ))}
      </div>
    </div>
  )
}

function Tarjeta({ Icono, titulo, valor, detalle, tono = 'text-feisen-texto' }) {
  return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4 flex flex-col gap-1 min-w-0">
      <span className="flex items-center gap-2">
        <span className="w-8 h-8 rounded-lg grid place-items-center shrink-0 bg-feisen-azul-suave text-feisen-azul"><Icono size={18} weight="duotone" /></span>
        <span className="text-xs font-semibold uppercase tracking-wide text-feisen-texto-2 truncate">{titulo}</span>
      </span>
      <span className={`text-2xl font-semibold tabular-nums truncate ${tono}`}>{valor}</span>
      {detalle && <span className="text-xs text-feisen-texto-2 truncate">{detalle}</span>}
    </div>
  )
}

function Marco({ titulo, nota, children, alto = 300 }) {
  return (
    <section className="bg-white border border-feisen-borde rounded-xl p-4">
      <h3 className="text-sm font-semibold text-feisen-texto">{titulo}</h3>
      {nota && <p className="text-xs text-feisen-texto-2 mt-0.5 leading-relaxed">{nota}</p>}
      <div style={{ height: alto }} className="mt-3">{children}</div>
    </section>
  )
}

const ejeY = { tickFormatter: v => `${v.toFixed(0)} %`, tick: { fontSize: 11 }, width: 46 }
const ejeX = { dataKey: 'mes', tick: { fontSize: 11 } }

// El tooltip dice el porcentaje y, debajo, los pesos de donde sale. Un margen sin las
// cifras al lado se presta para leer mal un mes flojo.
function Globo({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-feisen-borde rounded-lg px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-feisen-texto mb-1">{label}</p>
      {payload.filter(p => p.value != null).map(p => (
        <p key={p.dataKey} className="flex items-center gap-2 tabular-nums">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: p.color }} />
          <span className="text-feisen-texto-2">{p.name}</span>
          <span className="font-semibold text-feisen-texto ml-auto">{pct(p.value / 100)}</span>
          {p.payload[`${p.dataKey}_pesos`] != null && (
            <span className="text-feisen-texto-2">· {mill(p.payload[`${p.dataKey}_pesos`])}</span>
          )}
        </p>
      ))}
    </div>
  )
}

export default function FinanzasInicio() {
  const anio = hoyCol().slice(0, 4)
  const [vista, setVista] = useState(() => leer('inicio-fin-vista', 'consolidado'))
  const [comparar, setComparar] = useState(() => leer('inicio-fin-comparar', 'margenes'))
  const [margen, setMargen] = useState(() => leer('inicio-fin-margen', 'bruto'))
  const elegir = (set, clave) => v => { set(v); guardar(clave, v) }

  const ano = useAno(anio, true)
  // El balance solo se pide cuando el P&G del año ya terminó: dos recorridos a la vez
  // dejaban el Inicio pegado medio minuto.
  const mesesCerrados = useMemo(() => {
    const cerrados = ano.lista.filter(m => m < hoyCol().slice(0, 7))
    return cerrados.length ? cerrados : ano.lista
  }, [ano.lista])
  const bal = useBalanceMeses(mesesCerrados, !ano.cargando && ano.lista.length > 0)

  // Un resumen del P&G por mes y por vista, para las cuatro vistas de una vez: cambiar de
  // centro no vuelve a pedir nada, solo rehace esta cuenta (es instantánea).
  const porVista = useMemo(() => Object.fromEntries(VISTAS.map(v => {
    const meses = calculoPorMes(ano, v.centroId)
    const resumenes = meses.map(x => (x.listo ? resumenDe(x.calc) : null))
    return [v.id, { meses, resumenes, ano: sumarResumenes(resumenes) }]
  })), [ano])

  const actual = VISTAS.find(v => v.id === vista) || VISTAS[0]
  const datosVista = porVista[actual.id]
  const listos = datosVista.meses.filter(x => x.listo)

  // ── Serie de la gráfica de evolución ──
  const serie = useMemo(() => ano.lista.map((mes, i) => {
    const fila = { mes: MES_CORTO[Number(mes.slice(5, 7)) - 1] }
    if (comparar === 'margenes') {
      const r = datosVista.resumenes[i]
      for (const m of MARGENES) {
        const v = margenDe(r, m.campo)
        fila[m.id] = v == null ? null : v * 100
        fila[`${m.id}_pesos`] = r ? r[m.campo] : null
      }
    } else {
      const campo = MARGENES.find(m => m.id === margen).campo
      for (const v of VISTAS) {
        const r = porVista[v.id].resumenes[i]
        const val = margenDe(r, campo)
        fila[v.id] = val == null ? null : val * 100
        fila[`${v.id}_pesos`] = r ? r[campo] : null
      }
    }
    return fila
  }), [ano.lista, datosVista, porVista, comparar, margen])

  // ── Barras: el margen del año de cada centro, bruto y neto lado a lado ──
  const barras = useMemo(() => VISTAS.map(v => {
    const r = porVista[v.id].ano
    return {
      mes: v.nombre,
      bruto: r ? (margenDe(r, 'utilidadBruta') ?? 0) * 100 : 0,
      bruto_pesos: r?.utilidadBruta ?? null,
      neto: r ? (margenDe(r, 'utilidadNeta') ?? 0) * 100 : 0,
      neto_pesos: r?.utilidadNeta ?? null,
      ventas: r?.ingresos ?? 0,
    }
  }), [porVista])

  // ── Endeudamiento mes a mes (el balance es uno solo: no se abre por centro) ──
  const serieDeuda = useMemo(() => bal.meses
    .filter(m => bal.porMes[m])
    .map(m => {
      const k = cifrasDe(bal.porMes[m])
      return {
        clave: m,
        mes: nombreCorto(m),
        endeudamiento: k.activoTotal ? (k.pasivoTotal / k.activoTotal) * 100 : null,
        endeudamiento_pesos: k.pasivoTotal,
        activo: k.activoTotal,
      }
    }), [bal.porMes, bal.meses])
  const ultimaDeuda = serieDeuda.length ? serieDeuda[serieDeuda.length - 1] : null

  const rAno = datosVista.ano
  const parcial = listos.length < ano.lista.length

  if (!listos.length) {
    return (
      <div className="bg-white border border-feisen-borde rounded-xl py-16 flex flex-col items-center gap-3">
        <span className="animate-spin h-8 w-8 border-[3px] border-feisen-azul border-t-transparent rounded-full" />
        <p className="text-sm text-feisen-texto-2">
          {ano.error ? ano.error : `Trayendo el año mes por mes · vamos por ${nombreLargo(ano.actual || ano.lista[0])}…`}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* ── Controles ── */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Grupo etiqueta="Vista" valor={vista} opciones={VISTAS} onCambiar={elegir(setVista, 'inicio-fin-vista')} />
        <Grupo etiqueta="Gráfica" valor={comparar} onCambiar={elegir(setComparar, 'inicio-fin-comparar')}
          opciones={[{ id: 'margenes', nombre: 'Los tres márgenes' }, { id: 'centros', nombre: 'Comparar centros' }]} />
        {comparar === 'centros' && (
          <Grupo etiqueta="Margen" valor={margen} opciones={MARGENES} onCambiar={elegir(setMargen, 'inicio-fin-margen')} />
        )}
        <Link to="/finanzas/eeff" className="text-[13px] text-feisen-azul font-medium hover:underline ml-auto">Ver el estado de resultados →</Link>
      </div>

      {/* ── Las cuatro cifras del año ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tarjeta Icono={TrendingUp} titulo={`Ventas ${anio}`} valor={mill(rAno?.ingresos)}
          detalle={`${actual.nombre} · ${listos.length} ${listos.length === 1 ? 'mes' : 'meses'}${parcial ? ' (año en curso)' : ''}`} />
        <Tarjeta Icono={Percent} titulo="Margen bruto" valor={pct(margenDe(rAno, 'utilidadBruta'))}
          detalle={`${mill(rAno?.utilidadBruta)} de utilidad bruta`} />
        <Tarjeta Icono={ChartLine} titulo="Margen neto" valor={pct(margenDe(rAno, 'utilidadNeta'))}
          detalle={`${mill(rAno?.utilidadNeta)} de utilidad neta`}
          tono={(rAno?.utilidadNeta ?? 0) < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'} />
        <Tarjeta Icono={Scale} titulo="Endeudamiento"
          valor={bal.cargando && !ultimaDeuda ? '…' : ultimaDeuda ? pct(ultimaDeuda.endeudamiento / 100) : '—'}
          detalle={ultimaDeuda ? `A fin de ${nombreLargo(ultimaDeuda.clave)} · consolidado` : 'Trayendo el balance…'}
          tono={ultimaDeuda && ultimaDeuda.endeudamiento > 70 ? 'text-feisen-rojo' : 'text-feisen-texto'} />
      </div>

      {/* ── Evolución mes a mes ── */}
      <Marco
        titulo={comparar === 'margenes'
          ? `Cómo vienen los márgenes de ${actual.nombre} en ${anio}`
          : `${MARGENES.find(m => m.id === margen).nombre} de cada centro en ${anio}`}
        nota={comparar === 'margenes'
          ? MARGENES.map(m => `${m.nombre}: ${m.explica}`).join(' · ')
          : 'Cada línea es un centro de costo. Las transferencias internas entran como ingreso de la fundición que las hace, así que el consolidado no es el promedio de los tres.'}
        alto={330}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={serie} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
            <XAxis {...ejeX} />
            <YAxis {...ejeY} />
            <Tooltip content={<Globo />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine y={0} stroke="#9ca3af" />
            {(comparar === 'margenes' ? MARGENES : VISTAS).map(s => (
              <Line key={s.id} type="monotone" dataKey={s.id} name={s.nombre} stroke={s.color}
                strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </Marco>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* ── Margen del año por centro ── */}
        <Marco titulo={`Margen bruto y neto del año por centro`}
          nota="Calculado sobre los totales del año, no promediando meses: así cada mes pesa lo que vendió.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barras} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
              <XAxis {...ejeX} interval={0} tick={{ fontSize: 10 }} />
              <YAxis {...ejeY} />
              <Tooltip content={<Globo />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={0} stroke="#9ca3af" />
              <Bar dataKey="bruto" name="Margen bruto" fill="#064794" radius={[3, 3, 0, 0]} />
              <Bar dataKey="neto" name="Margen neto" fill="#16a34a" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Marco>

        {/* ── Endeudamiento ── */}
        <Marco titulo="Nivel de endeudamiento mes a mes"
          nota="De todo lo que tiene la empresa, qué parte está financiada con deuda. Sale del balance consolidado a fin de cada mes cerrado: un balance es una foto de un día y no se abre por centro de costo.">
          {bal.cargando && !serieDeuda.length ? (
            <div className="h-full grid place-items-center text-sm text-feisen-texto-2 gap-2">
              <span className="animate-spin h-6 w-6 border-[3px] border-feisen-azul border-t-transparent rounded-full" />
              {bal.actual ? `Armando el balance de ${nombreLargo(bal.actual)}…` : 'Trayendo el balance…'}
            </div>
          ) : !serieDeuda.length ? (
            <div className="h-full grid place-items-center text-sm text-feisen-texto-2 text-center px-4">
              {bal.error || 'Todavía no hay balances para dibujar.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={serieDeuda} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
                <XAxis {...ejeX} />
                <YAxis {...ejeY} domain={[0, dataMax => Math.max(100, Math.ceil(dataMax / 10) * 10)]} />
                <Tooltip content={<Globo />} />
                {/* Raya de referencia: por encima de 70 % la deuda ya manda sobre el patrimonio */}
                <ReferenceLine y={70} stroke="#B4271D" strokeDasharray="4 4"
                  label={{ value: '70 %', position: 'insideTopRight', fontSize: 10, fill: '#B4271D' }} />
                <Line type="monotone" dataKey="endeudamiento" name="Endeudamiento" stroke="#064794" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Marco>
      </div>

      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        Todo sale del mismo cálculo de Finanzas › EEFF: si una cifra no cuadra, se corrige allá y aquí cambia sola.
        De enero a septiembre los meses vienen de tu Excel de EEFF 2026; de octubre en adelante, de las dos contabilidades de Odoo.
        {ano.error && <span className="text-feisen-rojo"> · {ano.error}</span>}
        {bal.error && <span className="text-feisen-rojo"> · {bal.error}</span>}
      </p>
    </div>
  )
}

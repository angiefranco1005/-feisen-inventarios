import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Cargando, Error as Aviso, hoy } from '../contabilidad/comun'
import { fechaBreve } from '../contabilidad/ListaFina'
import { Cabecera, canalDeFuente, enlaceFino, millones, moverMes, pestana, useGoogleAds, useKommo } from './comun'

// Google Ads: gasto, clics y conversiones por campaña, palabras clave y búsquedas reales.
// Se cruza con Kommo: leads nuevos cuya fuente es Google en el mismo periodo.
const sumarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const finMes = ym => sumarDias(moverMes(ym, 1) + '-01', -1)
function rangos(h) {
  const mes = h.slice(0, 7), ant = moverMes(mes, -1)
  return [
    ['7', '7 días', sumarDias(h, -6), h],
    ['30', '30 días', sumarDias(h, -29), h],
    ['mes', 'Este mes', mes + '-01', h],
    ['ant', 'Mes anterior', ant + '-01', finMes(ant)],
    ['90', '90 días', sumarDias(h, -89), h],
  ]
}
const nf = v => Math.round(v).toLocaleString('es-CO')
const pct = (a, b) => b ? `${(a / b * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %` : '—'
const div = (a, b) => b ? a / b : null
const ESTADO = { ENABLED: 'Activa', PAUSED: 'Pausada', REMOVED: 'Eliminada' }
const TIPO_COINC = { EXACT: 'exacta', PHRASE: 'frase', BROAD: 'amplia' }

function Dato({ titulo, valor, pie }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wide text-gray-400">{titulo}</p>
      <p className="text-xl font-normal tabular-nums text-feisen-texto mt-0.5 whitespace-nowrap">{valor}</p>
      {pie && <p className="text-xs text-feisen-texto-2 tabular-nums">{pie}</p>}
    </div>
  )
}

const COLS = 'grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] sm:grid-cols-[minmax(0,2.4fr)_repeat(6,minmax(0,1fr))]'
function Tabla({ filas, primera, conEstado }) {
  return (
    <>
      <div className={`${COLS} gap-3 px-4 sm:px-6 py-2 text-[11px] uppercase tracking-wide text-gray-400 border-b border-feisen-borde-suave`}>
        <span>{primera}</span><span className="text-right">Gasto</span><span className="text-right">Clics</span>
        <span className="text-right hidden sm:block">CTR</span><span className="text-right hidden sm:block">Costo/clic</span>
        <span className="text-right">Conv.</span><span className="text-right hidden sm:block">Costo/conv.</span>
      </div>
      {filas.map((f, i) => {
        const sinConvertir = f.costo > 0 && !f.conv
        return (
          <div key={i} className={`${COLS} gap-3 px-4 sm:px-6 py-2.5 text-[13px] tabular-nums border-b border-feisen-borde-suave last:border-0`}>
            <span className="min-w-0">
              <span className={`block truncate ${f.estado && f.estado !== 'ENABLED' ? 'text-gray-400' : 'text-feisen-texto'}`}>{f.texto}</span>
              <span className="block truncate text-xs text-gray-400">{[conEstado && ESTADO[f.estado], f.tipo && TIPO_COINC[f.tipo] && `concordancia ${TIPO_COINC[f.tipo]}`, f.campana].filter(Boolean).join(' · ')}</span>
            </span>
            <span className={`text-right ${sinConvertir ? 'text-feisen-rojo' : 'text-feisen-texto'}`} title={sinConvertir ? 'Gasta sin conversiones en el periodo' : undefined}>{millones(f.costo)}</span>
            <span className="text-right text-feisen-texto">{nf(f.clics)}</span>
            <span className="text-right hidden sm:block text-feisen-texto-2">{pct(f.clics, f.imp)}</span>
            <span className="text-right hidden sm:block text-feisen-texto-2">{millones(div(f.costo, f.clics))}</span>
            <span className="text-right text-feisen-texto">{f.conv ? f.conv.toLocaleString('es-CO') : '—'}</span>
            <span className="text-right hidden sm:block text-feisen-texto-2">{millones(div(f.costo, f.conv))}</span>
          </div>
        )
      })}
      {!filas.length && <p className="px-4 sm:px-6 py-5 text-[13px] text-feisen-texto-2">Sin datos en este periodo.</p>}
    </>
  )
}

function PasosConexion({ faltan }) {
  return (
    <div className="bg-white border border-feisen-borde rounded-xl px-4 sm:px-6 py-5 space-y-3 text-[13px] text-feisen-texto">
      <p className="text-base font-normal">Falta conectar la cuenta de Google Ads</p>
      <ol className="list-decimal pl-5 space-y-1.5 text-feisen-texto-2">
        <li>En Google Cloud: crear (o escoger) un proyecto y activar la <span className="text-feisen-texto">Google Ads API</span>.</li>
        <li>En Google Ads API › Overview: <span className="text-feisen-texto">Upgrade access level → Explorer</span> (lectura de la cuenta real; suele aprobarse solo).</li>
        <li>Crear el cliente OAuth (pantalla de consentimiento <span className="text-feisen-texto">En producción</span> o interna, para que el permiso no venza a los 7 días).</li>
        <li>Generar el permiso de larga duración (refresh token) con el usuario que entra a Google Ads.</li>
        <li>Guardar en Supabase › Edge Functions › Secrets: {faltan.map((f, i) => <span key={f}>{i > 0 && ', '}<code className="text-feisen-texto">{f}</code></span>)}.</li>
      </ol>
      <p className="text-xs text-gray-400">Google ya no pide token de desarrollador ni cuenta de administrador (cambio de septiembre de 2026).</p>
    </div>
  )
}

export default function GoogleAds() {
  const h = hoy()
  const [rango, setRango] = useState('30')
  const [vista, setVista] = useState('busquedas')
  const [soloSinConv, setSoloSinConv] = useState(false)
  const [, , desde, hasta] = rangos(h).find(r => r[0] === rango)
  const g = useGoogleAds(desde, hasta)
  const kommo = useKommo()
  const d = g.datos

  const total = useMemo(() => (d?.dias || []).reduce((s, r) => ({ costo: s.costo + r.costo, clics: s.clics + r.clics, imp: s.imp + r.imp, conv: s.conv + r.conv }), { costo: 0, clics: 0, imp: 0, conv: 0 }), [d])
  const campanas = useMemo(() => {
    const m = {}
    for (const r of d?.dias || []) {
      const c = (m[r.id] ||= { texto: r.campana, estado: r.estado, costo: 0, clics: 0, imp: 0, conv: 0 })
      c.costo += r.costo; c.clics += r.clics; c.imp += r.imp; c.conv += r.conv
    }
    return Object.values(m).filter(c => c.imp || c.costo).sort((a, b) => b.costo - a.costo)
  }, [d])
  const porDia = useMemo(() => {
    const m = {}
    for (const r of d?.dias || []) m[r.f] = (m[r.f] || 0) + r.costo
    const out = []
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) out.push({ f, costo: m[f] || 0 })
    return out
  }, [d, desde, hasta])
  const leadsGoogle = (kommo.datos?.filas || []).filter(l => l.t === 'Nuevo' && l.f >= desde && l.f <= hasta && canalDeFuente(l.o) === 'Google')
  const hayFuente = (kommo.datos?.filas || []).some(l => l.o)
  const lista = (vista === 'busquedas' ? d?.busquedas : d?.palabras) || []
  const listaVista = soloSinConv ? lista.filter(r => r.costo > 0 && !r.conv) : lista
  const fugas = lista.filter(r => r.costo > 0 && !r.conv).reduce((s, r) => s + r.costo, 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">Marketing</p>
        {d && !d.sinConfigurar && <button type="button" onClick={g.recargar} disabled={g.cargando} className={enlaceFino}>{g.cargando ? 'Leyendo Google…' : 'Actualizar'}</button>}</div>
      <Aviso mensaje={g.error && `Google Ads: ${g.error}`} />

      {d?.sinConfigurar ? <PasosConexion faltan={d.faltan} /> : (
        <>
          <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
            <Cabecera titulo="Google Ads" detalle={d ? `${d.cuenta.nombre || 'Cuenta'} · ${fechaBreve(desde)} – ${fechaBreve(hasta)}` : ' '} />
            <div role="group" aria-label="Periodo" className="px-4 sm:px-6 pt-3 flex gap-5 sm:gap-6 overflow-x-auto border-b border-feisen-borde-suave">
              {rangos(h).map(([k, t]) => <button key={k} type="button" aria-pressed={rango === k} onClick={() => setRango(k)} className={pestana(rango === k)}>{t}</button>)}
            </div>
            {g.cargando && !d ? <Cargando texto="Leyendo Google Ads…" /> : d && (
              <>
                <div className="px-4 sm:px-6 py-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5">
                  <Dato titulo="Gasto" valor={millones(total.costo)} />
                  <Dato titulo="Clics" valor={nf(total.clics)} pie={`CTR ${pct(total.clics, total.imp)}`} />
                  <Dato titulo="Costo por clic" valor={millones(div(total.costo, total.clics))} />
                  <Dato titulo="Conversiones" valor={total.conv ? total.conv.toLocaleString('es-CO') : '—'} pie={total.conv ? `${millones(div(total.costo, total.conv))} c/u` : 'Sin conversiones medidas'} />
                  <Dato titulo="Leads Google" valor={hayFuente ? nf(leadsGoogle.length) : '—'} pie={!kommo.datos ? 'Leyendo Kommo…' : hayFuente ? `en Kommo · ${leadsGoogle.filter(l => l.g === 'Ganado').length} ganados` : 'Kommo sin fuente'} />
                  <Dato titulo="Costo por lead" valor={hayFuente ? millones(div(total.costo, leadsGoogle.length)) : '—'} pie="gasto ÷ leads de Kommo" />
                </div>
                <div className="h-36 px-2 sm:px-4 pb-3">
                  <ResponsiveContainer>
                    <AreaChart data={porDia} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#EEF1F5" vertical={false} />
                      <XAxis dataKey="f" tickFormatter={fechaBreve} tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} minTickGap={24} />
                      <YAxis tickFormatter={v => v >= 1e6 ? `${(v / 1e6).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M` : `${Math.round(v / 1000)} mil`} tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} width={52} />
                      <Tooltip formatter={v => [millones(v), 'Gasto']} labelFormatter={fechaBreve} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                      <Area type="monotone" dataKey="costo" stroke="#064794" strokeWidth={1.5} fill="#064794" fillOpacity={0.08} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>

          {d && (
            <>
              <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
                <p className="px-4 sm:px-6 pt-4 pb-2 text-[13px] text-feisen-texto">Campañas</p>
                <Tabla filas={campanas} primera="Campaña" conEstado />
              </div>
              <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
                <div className="px-4 sm:px-6 pt-3 flex flex-wrap items-end justify-between gap-x-6 border-b border-feisen-borde-suave">
                  <div role="group" aria-label="Vista" className="flex gap-5 sm:gap-6">
                    <button type="button" aria-pressed={vista === 'busquedas'} onClick={() => setVista('busquedas')} className={pestana(vista === 'busquedas')}>Lo que buscó la gente</button>
                    <button type="button" aria-pressed={vista === 'palabras'} onClick={() => setVista('palabras')} className={pestana(vista === 'palabras')}>Palabras clave</button>
                  </div>
                  <label className="flex items-center gap-2 pb-2.5 text-[13px] text-feisen-texto-2 cursor-pointer">
                    <input type="checkbox" checked={soloSinConv} onChange={e => setSoloSinConv(e.target.checked)} className="accent-feisen-azul" />
                    Solo las que gastan sin convertir{fugas > 0 && <span className="text-feisen-rojo tabular-nums"> ({millones(fugas)})</span>}
                  </label>
                </div>
                <Tabla filas={listaVista} primera={vista === 'busquedas' ? 'Búsqueda' : 'Palabra clave'} />
                <p className="px-4 sm:px-6 py-3 text-xs text-feisen-texto-2 border-t border-feisen-borde-suave">Las 300 que más gastaron en el periodo. En rojo: gastaron y no trajeron ninguna conversión (candidatas a palabra negativa). Las conversiones dependen de lo que esté configurado en Google Ads.</p>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

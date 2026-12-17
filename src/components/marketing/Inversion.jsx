import { useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Cargando, Error as Aviso, hoy } from '../contabilidad/comun'
import { botonFino, fechaBreve } from '../contabilidad/ListaFina'
import FormularioPanel from './FormularioPanel'
import { CANALES, Cabecera, canalDeFuente, enlaceFino, mesCorto, mesLargo, millones, moverMes, normalizarCanal, pestana, useGoogleAds, useKommo, useTabla } from './comun'

// ¿Cuánto se invierte en marketing y qué trae? Inversión = gastos registrados aquí (mkt_gastos).
// Leads = leads NUEVOS de Kommo (sin el embudo de clientes fidelizados) creados en el mes.
// Clientes = de esos leads nuevos, los ganados, contados en el mes en que se cerraron.
// Ventas = valor del lead en Kommo de esos ganados (si el vendedor no lo llena, queda en 0).
const RANGOS = [[1, 'Último mes'], [3, '3 meses'], [6, '6 meses'], [12, '12 meses']]
const veces = v => v == null ? '—' : `${v.toLocaleString('es-CO', { maximumFractionDigits: 1 })}×`

function sumar(gastos, leads, desde, hasta, clave, google = []) {
  const fila = { inversion: 0, leads: 0, basura: 0, ganados: 0, ventas: 0 }
  // La pauta de Google Ads entra sola desde la API (no se registra a mano)
  if (!clave || clave === 'Google') for (const m of google) if (m.mes >= desde && m.mes <= hasta) fila.inversion += m.costo
  for (const g of gastos) if (g.fecha.slice(0, 7) >= desde && g.fecha.slice(0, 7) <= hasta && (!clave || normalizarCanal(g.canal) === clave)) fila.inversion += Number(g.valor)
  for (const l of leads) {
    if (clave && canalDeFuente(l.o) !== clave) continue
    if (l.f.slice(0, 7) >= desde && l.f.slice(0, 7) <= hasta) { fila.leads++; if (l.g === 'Basura') fila.basura++ }
    const cierre = (l.c || l.f).slice(0, 7)
    if (l.g === 'Ganado' && cierre >= desde && cierre <= hasta) { fila.ganados++; fila.ventas += l.p || 0 }
  }
  return {
    ...fila,
    porLead: fila.inversion && fila.leads ? fila.inversion / fila.leads : null,
    porCliente: fila.inversion && fila.ganados ? fila.inversion / fila.ganados : null,
    retorno: fila.inversion && fila.ventas ? fila.ventas / fila.inversion : null,
  }
}

const COLS = 'grid grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))] sm:grid-cols-[minmax(0,1.4fr)_repeat(7,minmax(0,1fr))]'
function TablaRetorno({ titulo, filas, nota }) {
  return (
    <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
      <p className="px-4 sm:px-6 pt-4 pb-2 text-[13px] text-feisen-texto">{titulo}</p>
      <div className={`${COLS} gap-3 px-4 sm:px-6 py-2 text-[11px] uppercase tracking-wide text-gray-400 border-b border-feisen-borde-suave`}>
        <span />
        <span className="text-right">Inversión</span>
        <span className="text-right">Leads</span>
        <span className="text-right hidden sm:block">Costo por lead</span>
        <span className="text-right">Clientes</span>
        <span className="text-right hidden sm:block">Costo por cliente</span>
        <span className="text-right hidden sm:block">Ventas</span>
        <span className="text-right hidden sm:block">Retorno</span>
      </div>
      {filas.map(f => (
        <div key={f.nombre} className={`${COLS} gap-3 px-4 sm:px-6 py-2.5 text-[13px] tabular-nums border-b border-feisen-borde-suave last:border-0 ${f.apagada ? 'text-gray-400' : 'text-feisen-texto'}`}>
          <span className="truncate">{f.nombre}</span>
          <span className="text-right">{millones(f.inversion)}</span>
          <span className="text-right" title={f.basura ? `${f.basura} de ellos marcados como basura en Kommo` : undefined}>{f.leads || '—'}</span>
          <span className="text-right hidden sm:block">{millones(f.porLead)}</span>
          <span className="text-right">{f.ganados || '—'}</span>
          <span className="text-right hidden sm:block">{millones(f.porCliente)}</span>
          <span className="text-right hidden sm:block">{millones(f.ventas)}</span>
          <span className="text-right hidden sm:block">{veces(f.retorno)}</span>
        </div>
      ))}
      {nota && <p className="px-4 sm:px-6 py-3 text-xs text-feisen-texto-2 border-t border-feisen-borde-suave">{nota}</p>}
    </div>
  )
}

export default function Inversion() {
  const gastos = useTabla('mkt_gastos', 'fecha')
  const campanas = useTabla('mkt_campanas', 'inicio')
  const kommo = useKommo()
  const google = useGoogleAds()
  const gMeses = google.datos?.meses || []
  const googleConectado = !!google.datos && !google.datos.sinConfigurar
  const [rango, setRango] = useState(3)
  const [abierto, setAbierto] = useState(null) // {} nuevo · fila para editar
  const [aviso, avisar] = useAviso()
  const corte = hoy().slice(0, 7)

  const nuevos = useMemo(() => (kommo.datos?.filas || []).filter(l => l.t === 'Nuevo'), [kommo.datos])
  const meses = useMemo(() => Array.from({ length: 12 }, (_, i) => moverMes(corte, -i)), [corte])
  const porMes = meses.map(m => ({ nombre: m === corte ? `${mesCorto(m)} (en curso)` : mesCorto(m), ...sumar(gastos.filas, nuevos, m, m, null, gMeses) }))
  const desde = moverMes(corte, -(rango - 1))
  const canales = [...new Set([...CANALES, 'Otro', 'Sin fuente'])]
    .map(c => ({ nombre: c, ...sumar(gastos.filas, nuevos, desde, corte, c, gMeses) }))
    .filter(f => f.inversion || f.leads || f.ganados)
    .map(f => ({ ...f, apagada: f.nombre === 'Sin fuente' }))
  const enRango = nuevos.filter(l => l.f.slice(0, 7) >= desde)
  const sinFuente = enRango.length ? Math.round(enRango.filter(l => !l.o).length / enRango.length * 100) : 0
  const totalRango = gastos.filas.filter(g => g.fecha.slice(0, 7) >= desde).reduce((s, g) => s + Number(g.valor), 0) + gMeses.filter(m => m.mes >= desde).reduce((s, m) => s + m.costo, 0)
  const nombreCampana = Object.fromEntries(campanas.filas.map(c => [c.id, c.nombre]))

  const campos = [
    { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true, ancho: 'mitad' },
    { k: 'valor', t: 'Valor', tipo: 'pesos', req: true, ancho: 'mitad' },
    { k: 'concepto', t: 'Concepto', tipo: 'texto', req: true },
    { k: 'canal', t: 'Canal', tipo: 'texto', req: true, lista: CANALES, ancho: 'mitad' },
    { k: 'proveedor', t: 'Proveedor', tipo: 'texto', ancho: 'mitad' },
    { k: 'campana_id', t: 'Campaña', tipo: 'lista', opciones: campanas.filas.map(c => [c.id, c.nombre]) },
    { k: 'notas', t: 'Notas', tipo: 'area' },
  ]
  async function guardar(datos) {
    if (!(datos.valor > 0)) return 'El valor debe ser mayor que cero.'
    const q = abierto.id ? supabase.from('mkt_gastos').update(datos).eq('id', abierto.id) : supabase.from('mkt_gastos').insert(datos)
    const { error } = await q
    if (error) return `No se pudo guardar: ${error.message}`
    setAbierto(null); avisar(abierto.id ? 'Gasto actualizado' : 'Gasto registrado'); gastos.recargar()
  }
  async function borrar() {
    const { error } = await supabase.from('mkt_gastos').delete().eq('id', abierto.id)
    if (error) return `No se pudo borrar: ${error.message}`
    setAbierto(null); avisar('Gasto borrado'); gastos.recargar()
  }

  const camposKommo = Object.entries(kommo.datos?.campos || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 8)
  const notaCanal = kommo.datos && (sinFuente === 100
    ? `Ningún lead trae fuente desde Kommo. Para separar por canal hay que llenar un campo "Fuente" u "Origen" en Kommo${camposKommo.length ? ` (hoy los leads tienen: ${camposKommo.join(', ')})` : ''}.`
    : sinFuente > 0 ? `${sinFuente} % de los leads de este periodo no tiene fuente en Kommo y queda en «Sin fuente».` : null)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">Marketing</p>
        <button type="button" onClick={() => setAbierto({ fecha: hoy() })} className={botonFino}>Registrar gasto</button></div>
      <Aviso mensaje={gastos.error || kommo.error && `Kommo: ${kommo.error}` || google.error && `Google Ads: ${google.error}`} />

      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <Cabecera titulo="Inversión y retorno"
          detalle={`${millones(totalRango)} invertidos desde ${mesLargo(desde).toLowerCase()}${kommo.datos ? ` · Kommo al ${fechaBreve(kommo.datos.corte)}` : ''}`}>
          <button type="button" onClick={kommo.recargar} disabled={kommo.cargando} className={enlaceFino}>{kommo.cargando ? 'Leyendo Kommo…' : 'Actualizar Kommo'}</button>
        </Cabecera>
        <div role="group" aria-label="Periodo" className="px-4 sm:px-6 pt-3 flex gap-5 sm:gap-6 overflow-x-auto">
          {RANGOS.map(([n, t]) => <button key={n} type="button" aria-pressed={rango === n} onClick={() => setRango(n)} className={pestana(rango === n)}>{t}</button>)}
        </div>
      </div>

      {gastos.cargando || (kommo.cargando && !kommo.datos) ? <Cargando /> : (
        <>
          <TablaRetorno titulo="Por canal" filas={canales.length ? canales : [{ nombre: 'Sin datos en el periodo', apagada: true }]} nota={notaCanal} />
          <TablaRetorno titulo="Mes a mes" filas={porMes}
            nota={`${googleConectado ? 'Inversión incluye el gasto de Google Ads que llega solo desde la cuenta. ' : ''}Leads: leads nuevos creados en el mes (sin clientes fidelizados). Clientes: leads nuevos ganados, en el mes en que se cerraron. Ventas: valor del lead en Kommo. Retorno: ventas ÷ inversión.`} />
        </>
      )}

      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <p className="px-4 sm:px-6 pt-4 pb-2 text-[13px] text-feisen-texto">Gastos registrados</p>
        {!gastos.cargando && !gastos.filas.length && <p className="px-4 sm:px-6 pb-5 text-[13px] text-feisen-texto-2">Todavía no hay gastos. Registra la pauta, ferias, diseño o lo que se pague por marketing.</p>}
        {gastos.filas.map(g => (
          <button key={g.id} type="button" onClick={() => setAbierto(g)}
            className="w-full text-left grid grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:grid-cols-[6rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)_8rem] gap-3 px-4 sm:px-6 py-2.5 text-[13px] border-t border-feisen-borde-suave hover:bg-feisen-fondo">
            <span className="text-feisen-texto-2 tabular-nums">{fechaBreve(g.fecha)}</span>
            <span className="truncate text-feisen-texto">{g.concepto}{g.proveedor && <span className="text-gray-400"> · {g.proveedor}</span>}</span>
            <span className="hidden sm:block truncate text-feisen-texto-2">{g.canal}</span>
            <span className="hidden sm:block truncate text-feisen-texto-2">{nombreCampana[g.campana_id] || ''}</span>
            <span className="text-right tabular-nums text-feisen-texto">$ {Number(g.valor).toLocaleString('es-CO')}</span>
          </button>
        ))}
      </div>

      {abierto && (
        <FormularioPanel titulo={abierto.id ? abierto.concepto : 'Nuevo gasto'} subtitulo={googleConectado ? 'Inversión en marketing · la pauta de Google Ads entra sola: aquí solo agencia, diseño u otros costos' : 'Inversión en marketing'} campos={campos} inicial={abierto}
          onGuardar={guardar} onBorrar={abierto.id ? borrar : null} onCerrar={() => setAbierto(null)} />
      )}
      {aviso}
    </div>
  )
}

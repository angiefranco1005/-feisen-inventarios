// Estado de resultados (PyG) y balance general de FC, como los de Odoo, con lo contabilizado en el ERP.
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { ChevronDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, mensajeError, nombreMes, pesos, primerDiaMes, ultimoDiaMes, useCentros, useCuentas } from './comun'
import { SIN_CENTRO, calcularBalance, calcularPyg, costosSinCentro } from './calculoInformes'

const suelto = 'min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none text-feisen-texto focus:outline-none focus:border-feisen-azul'
const Filtro = ({ titulo, children }) => <label className="block min-w-0"><span className="block text-[11px] text-feisen-texto-2">{titulo}</span>{children}</label>
const Cifra = ({ v }) => <span className={`tabular-nums whitespace-nowrap ${v < 0 ? 'text-feisen-rojo' : ''}`}>{v ? pesos(v) : '—'}</span>

// Lo contabilizado en cuentas de resultado (clases 4 a 7) entre dos fechas, con su centro
const lineasDeResultado = (desde, hasta) => fetchAllPages((d, h) => supabase.from('conta_lineas')
  .select('id, debito, credito, centro_costo, cuenta:conta_cuentas!inner(id, codigo, nombre), comp:conta_comprobantes!inner(fecha, estado)')
  .eq('comp.estado', 'contabilizado').gte('comp.fecha', desde).lte('comp.fecha', hasta)
  .or('codigo.like.4%,codigo.like.5%,codigo.like.6%,codigo.like.7%', { referencedTable: 'cuenta' }).order('id').range(d, h))

function Informe({ titulo, detalle, filtros, pestanas, error, cargando, children }) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">Contabilidad › Reportes</p>
      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 pt-5 pb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-feisen-borde-suave">
          <div><h1 className="text-xl font-normal tracking-tight text-feisen-texto">{titulo}</h1><p className="text-xs text-feisen-texto-2">{detalle}</p></div>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-2">{filtros}</div>
        </div>
        {pestanas}
        {error ? <div className="p-4 sm:px-6"><Aviso mensaje={error} /></div> : cargando ? <div className="p-6"><Cargando /></div> : children}
      </div>
    </div>
  )
}
const Pestana = ({ activa, onClick, children }) => <button type="button" aria-pressed={activa} onClick={onClick} className={`shrink-0 min-h-[44px] sm:min-h-0 sm:py-2.5 text-[13px] border-b-2 ${activa ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>{children}</button>

function useFiltros() {
  const [params, setParams] = useSearchParams()
  const fijar = cambios => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(cambios)) v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }) }
  return [params, fijar]
}
const mesAnterior = () => { const [a, m] = hoy().split('-').map(Number); return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01` }

// ¿Cuánto ganó o perdió FC, en total o en un centro de costo?
export function EstadoResultados() {
  const [params, fijar] = useFiltros()
  const { centros, nombreCentro } = useCentros()
  const desde = params.get('desde') || primerDiaMes(hoy()), hasta = params.get('hasta') || ultimoDiaMes(hoy())
  const centro = params.get('centro') || '', columnas = params.get('columnas') || ''      // '' · centro · mes
  const [lineas, setLineas] = useState(null)
  const [error, setError] = useState('')
  const [cerradas, setCerradas] = useState([])
  useEffect(() => {
    let vivo = true
    setLineas(null)
    lineasDeResultado(desde, hasta).then(({ data, error }) => { if (vivo) { setError(error ? mensajeError(error) : ''); setLineas(data) } })
    return () => { vivo = false }
  }, [desde, hasta])

  const deCentro = l => l.centro_costo || SIN_CENTRO
  const { filas, claves, sinCentro } = useMemo(() => {
    const todas = lineas || []
    const suyas = centro ? todas.filter(l => deCentro(l) === centro) : todas
    const clave = columnas === 'centro' ? deCentro : l => l.comp.fecha.slice(0, 7)
    const orden = [...centros.map(c => c.codigo), SIN_CENTRO]
    const claves = !columnas ? [] : [...new Set(suyas.map(clave))].sort((a, b) => columnas === 'centro' ? orden.indexOf(a) - orden.indexOf(b) : a.localeCompare(b))
    return { filas: calcularPyg(suyas, columnas ? clave : undefined), claves, sinCentro: costosSinCentro(todas) }
  }, [lineas, centro, columnas, centros])
  const nombre = k => k === SIN_CENTRO ? 'Sin centro' : columnas === 'mes' ? nombreMes(`${k}-01`).replace(' de ', ' ') : nombreCentro(k)
  const ventas = filas.find(f => f.id === 'ingresos').total
  const parte = v => ventas > 0 && v ? `${(v / ventas * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %` : ''
  const anio = hoy().slice(0, 4), mp = mesAnterior()
  const periodos = [['Este mes', primerDiaMes(hoy()), ultimoDiaMes(hoy())], ['Mes pasado', mp, ultimoDiaMes(mp)], ['Este año', `${anio}-01-01`, `${anio}-12-31`]]
  const alternar = id => setCerradas(c => c.includes(id) ? c.filter(x => x !== id) : [...c, id])
  const centroEscogido = centro && (centro === SIN_CENTRO ? 'Sin centro' : nombreCentro(centro))

  return (
    <Informe titulo="Estado de resultados (PyG)" detalle={`Del ${fechaCorta(desde)} al ${fechaCorta(hasta)} · ${centroEscogido || 'todos los centros de costo'}`} error={error} cargando={!lineas}
      filtros={<>
        <Filtro titulo="Centro de costo"><select className={suelto} value={centro} onChange={e => fijar({ centro: e.target.value, ...(columnas === 'centro' && { columnas: '' }) })}>
          <option value="">Todos</option>{centros.map(c => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}<option value={SIN_CENTRO}>Sin centro</option></select></Filtro>
        <Filtro titulo="Desde"><input type="date" className={suelto} value={desde} max={hasta} onChange={e => e.target.value && fijar({ desde: e.target.value })} /></Filtro>
        <Filtro titulo="Hasta"><input type="date" className={suelto} value={hasta} min={desde} onChange={e => e.target.value && fijar({ hasta: e.target.value })} /></Filtro>
        <Filtro titulo="Columnas"><select className={suelto} value={columnas} onChange={e => fijar({ columnas: e.target.value, ...(e.target.value === 'centro' && { centro: '' }) })}>
          <option value="">Solo el total</option><option value="centro">Por centro de costo</option><option value="mes">Por mes</option></select></Filtro>
      </>}
      pestanas={<div role="group" aria-label="Periodo" className="px-4 sm:px-6 flex gap-5 border-b border-feisen-borde-suave">{periodos.map(([t, d, h]) => <Pestana key={t} activa={d === desde && h === hasta} onClick={() => fijar({ desde: d, hasta: h })}>{t}</Pestana>)}</div>}>
      {sinCentro !== 0 && (centro || columnas === 'centro') && centro !== SIN_CENTRO && <p className="mx-4 sm:mx-6 mt-4 border-l border-amber-500 pl-3 text-[13px] text-amber-700">Hay {pesos(sinCentro)} de costos y gastos sin centro de costo. Hasta que se les ponga, la utilidad por centro sale más alta de lo que es.</p>}
      {!lineas?.length ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">No hay ventas, costos ni gastos contabilizados en estas fechas. Aparecen al hacer una remisión, registrar una compra o contabilizar una nota.</p>
        : filas.every(f => f.tipo !== 'cuenta') ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{centroEscogido} no tiene nada contabilizado en estas fechas. <button type="button" className="text-feisen-azul" onClick={() => fijar({ centro: '' })}>Ver todos</button></p>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-feisen-texto">
                <thead><tr className="text-[11px] text-feisen-texto-2 text-right">
                  <th className="pl-4 sm:pl-6 pr-2 pt-4 pb-2.5 font-normal text-left">Cuenta</th>{claves.map(k => <th key={k} className="px-2 pt-4 pb-2.5 font-normal whitespace-nowrap first-letter:uppercase">{nombre(k)}</th>)}
                  <th className="px-2 max-sm:pr-4 pt-4 pb-2.5 font-normal">Total</th><th className="hidden sm:table-cell pl-2 pr-6 pt-4 pb-2.5 font-normal whitespace-nowrap">% de ventas</th></tr></thead>
                <tbody>{filas.filter(f => f.tipo !== 'cuenta' || !cerradas.includes(f.seccion)).map(f => {
                  const u = f.tipo === 'utilidad', hijas = f.tipo === 'seccion' && filas.some(x => x.seccion === f.id)
                  const cifras = f.final ? 'text-[15px] font-medium' : u ? 'font-medium' : f.tipo === 'cuenta' ? 'text-feisen-texto-2' : ''
                  return (
                    <tr key={f.tipo + (f.codigo || f.nombre)} className={`border-t border-feisen-borde-suave ${u ? 'bg-feisen-fondo' : ''} ${cifras}`}>
                      <td className={`pr-2 py-2.5 ${f.tipo === 'cuenta' ? 'pl-9 sm:pl-12' : 'pl-4 sm:pl-6'}`}>
                        {hijas ? <button type="button" aria-expanded={!cerradas.includes(f.id)} className="inline-flex items-center gap-1.5 text-left py-3 -my-3" onClick={() => alternar(f.id)}>{f.nombre}<ChevronDown size={12} className={`shrink-0 text-gray-400 ${cerradas.includes(f.id) ? '-rotate-90' : ''}`} /></button>
                          : f.tipo === 'cuenta' ? <Link className="inline-block py-3 -my-3 hover:text-feisen-azul" to={`/contabilidad/auxiliar?${new URLSearchParams({ cuenta: f.id, desde, hasta, ...(centro && { centro }) })}`}><span className="tabular-nums">{f.codigo}</span> · {f.nombre}</Link> : f.nombre}</td>
                      {claves.map(k => <td key={k} className="px-2 py-2.5 text-right"><Cifra v={f.por[k]} /></td>)}
                      <td className="px-2 max-sm:pr-4 py-2.5 text-right"><Cifra v={f.total} /></td><td className="hidden sm:table-cell pl-2 pr-6 py-2.5 text-right tabular-nums text-feisen-texto-2 font-normal text-[13px]">{parte(f.total)}</td>
                    </tr>)
                })}</tbody>
              </table>
            </div>)}
    </Informe>
  )
}

// ¿Qué tiene FC, qué debe y cuánto es de los dueños, a una fecha?
export function BalanceGeneral() {
  const [params, fijar] = useFiltros()
  const { nombreCentro } = useCentros()
  const { cuentas } = useCuentas()
  const corte = params.get('corte') || hoy()
  const enero = `${corte.slice(0, 4)}-01-01`
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    setDatos(null)
    Promise.all([supabase.rpc('conta_balance_prueba', { p_desde: enero, p_hasta: corte }), lineasDeResultado(enero, corte)]).then(([b, l]) => {
      if (!vivo) return
      const e = b.error || l.error
      setError(e ? mensajeError(e) : '')
      const por = {}
      for (const x of l.data || []) { const k = x.centro_costo || SIN_CENTRO; por[k] = (por[k] || 0) + Number(x.credito) - Number(x.debito) }
      setDatos({ ...calcularBalance(b.data || []), centros: Object.entries(por).sort((a, z) => z[1] - a[1]) })
    })
    return () => { vivo = false }
  }, [corte, enero])
  const b = datos
  const idDe = codigo => cuentas.find(c => c.codigo === codigo)?.id
  const pyg = centro => `/contabilidad/resultados?${new URLSearchParams({ desde: enero, hasta: corte, ...(centro && { centro }) })}`
  const fines = [['Hoy', hoy()], ['Fin del mes pasado', ultimoDiaMes(mesAnterior())], ['Fin del año pasado', `${Number(hoy().slice(0, 4)) - 1}-12-31`]]

  const fila = 'flex items-baseline justify-between gap-4 px-4 sm:px-6 py-2.5 border-t border-feisen-borde-suave'
  const detalle = (clave, texto, valor, a) => <div key={clave} className={`${fila} !pl-9 sm:!pl-12 text-feisen-texto-2`}>{a ? <Link className="min-w-0 py-3 -my-3 hover:text-feisen-azul" to={a}>{texto}</Link> : <span className="min-w-0">{texto}</span>}<Cifra v={valor} /></div>
  const grupo = g => <div key={g.codigo}><div className={fila}><span>{g.nombre}</span><Cifra v={g.valor} /></div>
    {g.cuentas.map(c => detalle(c.codigo, `${c.codigo} · ${c.nombre}`, c.valor, idDe(c.codigo) && `/contabilidad/auxiliar?${new URLSearchParams({ cuenta: idDe(c.codigo), desde: enero, hasta: corte })}`))}</div>
  const titulo = t => <h2 className="px-4 sm:px-6 pt-5 pb-2.5 text-[11px] text-feisen-texto-2">{t}</h2>
  const total = (t, v, grande) => <div className={`${fila} bg-feisen-fondo font-medium ${grande ? 'text-[15px]' : ''}`}><span>{t}</span><Cifra v={v} /></div>
  const totalIzquierdo = b && total(b.transitorias.length ? 'Total activo y transitorias' : 'Total activo', b.totalActivo + b.totalTransitorias, true) // en celular va al pie de su lista
  const nada = <p className={`${fila} text-feisen-texto-2`}>Nada a esta fecha.</p>

  return (
    <Informe titulo="Balance general" detalle={`Al ${fechaCorta(corte)}`} error={error} cargando={!b}
      filtros={<Filtro titulo="Al"><input type="date" className={suelto} value={corte} onChange={e => e.target.value && fijar({ corte: e.target.value })} /></Filtro>}
      pestanas={<div role="group" aria-label="Fecha de corte" className="px-4 sm:px-6 flex gap-5 border-b border-feisen-borde-suave overflow-x-auto overflow-y-hidden">{fines.map(([t, f]) => <Pestana key={t} activa={f === corte} onClick={() => fijar({ corte: f })}>{t}</Pestana>)}</div>}>
      {b && <div className="text-[13px] text-feisen-texto">
        {b.descuadre !== 0 && <p className="mx-4 sm:mx-6 mt-4 border-l border-feisen-rojo pl-3 text-feisen-rojo">No cuadra por {pesos(b.descuadre)}. Esto no debería pasar: avísale a sistemas.</p>}
        <div className="grid lg:grid-cols-2 lg:divide-x divide-feisen-borde-suave">
          <section>{titulo('Activo · lo que tiene')}{b.activo.length ? b.activo.map(grupo) : nada}
            {b.transitorias.length > 0 && <>{total('Total activo', b.totalActivo)}{titulo('Transitorias · por clasificar, deben quedar en cero')}{b.transitorias.map(grupo)}</>}
            <div className="lg:hidden">{totalIzquierdo}</div></section>
          <section className="max-lg:border-t border-feisen-borde">{titulo('Pasivo · lo que debe')}{b.pasivo.length ? b.pasivo.map(grupo) : nada}{total('Total pasivo', b.totalPasivo)}
            {titulo('Patrimonio · lo que es de los dueños')}{b.patrimonio.map(grupo)}
            <div className={fila}><Link className="text-feisen-azul py-3 -my-3" to={pyg()}>Resultado del ejercicio {corte.slice(0, 4)}</Link><Cifra v={b.ejercicio} /></div>
            {b.centros.map(([k, v]) => detalle(k, k === SIN_CENTRO ? 'Sin centro de costo' : nombreCentro(k), v, pyg(k)))}
            {b.anteriores !== 0 && <div className={fila}><span>Resultados de años anteriores sin cerrar</span><Cifra v={b.anteriores} /></div>}
            {total('Total patrimonio', b.totalPatrimonio)}</section>
        </div>
        <div className="grid lg:grid-cols-2 lg:divide-x divide-feisen-borde-suave border-t border-feisen-borde">
          <div className="max-lg:hidden">{totalIzquierdo}</div>{total('Total pasivo y patrimonio', b.totalPasivo + b.totalPatrimonio, true)}</div>
      </div>}
    </Informe>
  )
}

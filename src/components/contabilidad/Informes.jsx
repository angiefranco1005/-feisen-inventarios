// Estado de resultados (PyG) y balance general de FC, como los de Odoo, con lo contabilizado en el ERP.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { ChevronDown } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, mensajeError, nombreMes, pesos, primerDiaMes, ultimoDiaMes, useCentros, useCuentas } from './comun'
import { SIN_CENTRO, calcularBalance, calcularPyg, cortesBalance, costosSinCentro, matrizBalance } from './calculoInformes'
import { fechaBreve } from './ListaFina'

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

// ¿Qué tiene FC, qué debe y cuánto es de los dueños? Modelo B (Angie, 17/12/2026): resumen arriba y cierres lado a lado.
const millones = v => `$${(Math.abs(v) / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
const Segmento = ({ opciones, valor, onCambiar }) => (
  <div role="group" className="inline-flex border border-feisen-borde rounded-lg p-0.5 bg-feisen-fondo">{opciones.map(([v, t]) =>
    <button key={v} type="button" aria-pressed={valor === v} onClick={() => onCambiar(v)} className={`px-3 min-h-[40px] sm:min-h-[30px] text-[12.5px] rounded-md ${valor === v ? 'bg-white text-feisen-azul shadow-sm' : 'text-feisen-texto-2 hover:text-feisen-texto'}`}>{t}</button>)}</div>)

export function BalanceGeneral() {
  const [params, fijar] = useFiltros()
  const { nombreCentro } = useCentros()
  const { cuentas } = useCuentas()
  const dia = hoy(), anioHoy = dia.slice(0, 4)
  const modo = params.get('modo') || (params.get('corte') ? 'fecha' : 'mes')
  const corte = params.get('corte') || dia, mes = params.get('mes') || dia.slice(0, 7), anio = params.get('anio') || anioHoy
  const valor = modo === 'mes' ? mes : modo === 'anio' ? anio : corte
  const cortes = useMemo(() => cortesBalance(modo, valor, dia), [modo, valor, dia])
  const [columnas, setColumnas] = useState(null)
  const [error, setError] = useState('')
  const scrollRef = useRef(null)
  useEffect(() => {
    let vivo = true
    setColumnas(null)
    Promise.all(cortes.map(({ corte: c, enero }) => Promise.all([supabase.rpc('conta_balance_prueba', { p_desde: enero, p_hasta: c }), lineasDeResultado(enero, c)]))).then(res => {
      if (!vivo) return
      const e = res.flat().find(r => r.error)?.error
      setError(e ? mensajeError(e) : '')
      setColumnas(res.map(([b, l], i) => {
        const centros = {}
        for (const x of l.data || []) { const k = x.centro_costo || SIN_CENTRO; centros[k] = (centros[k] || 0) + Number(x.credito) - Number(x.debito) }
        return { ...cortes[i], b: calcularBalance(b.data || []), centros }
      }))
    })
    return () => { vivo = false }
  }, [cortes])
  // en celular la tabla se desliza de lado: que arranque mostrando el corte más nuevo
  useEffect(() => { const el = scrollRef.current; if (el) el.scrollLeft = el.scrollWidth }, [columnas])

  const m = useMemo(() => columnas && matrizBalance(columnas), [columnas])
  const n = cortes.length, ult = cortes[n - 1]
  const idDe = codigo => cuentas.find(c => c.codigo === codigo)?.id
  const pyg = centro => `/contabilidad/resultados?${new URLSearchParams({ desde: ult.enero, hasta: ult.corte, ...(centro && { centro }) })}`
  const auxiliar = codigo => idDe(codigo) && `/contabilidad/auxiliar?${new URLSearchParams({ cuenta: idDe(codigo), desde: ult.enero, hasta: ult.corte })}`
  const titulo = c => modo === 'anio' ? (c.corte.endsWith('-12-31') ? fechaBreve(c.corte, true) : `${c.corte.slice(0, 4)} a hoy`)
    : modo === 'mes' ? (c.corte === dia && c.corte !== ultimoDiaMes(dia) ? 'Hoy' : fechaBreve(c.corte)) : fechaBreve(c.corte, true)
  const meses = Array.from({ length: 24 }, (_, k) => { const t = Number(anioHoy) * 12 + Number(dia.slice(5, 7)) - 1 - k; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}` })
  const anios = [0, 1, 2, 3].map(k => String(Number(anioHoy) - k))
  const detalle = modo === 'mes' ? 'Cierre de los últimos 4 meses · el último en azul' : modo === 'anio' ? 'Cierre de cada año · el último en azul' : `Al ${fechaCorta(corte)}`

  // Resumen del corte más nuevo, comparado con el anterior
  const resumen = () => {
    const i = n - 1, a = m.totalActivo[i] + m.totalTransitorias[i], p = m.totalPasivo[i], pat = m.totalPatrimonio[i]
    const cambio = (f, v) => n > 1 ? ` · ${v - f >= 0 ? 'sube' : 'baja'} ${millones(v - f)} desde ${titulo(cortes[i - 1])}` : ''
    const cuenta = (lista, prefijo) => lista.flatMap(g => g.cuentas).filter(c => c.codigo.startsWith(prefijo)).reduce((s, c) => s + c.valores[i], 0)
    const clientes = cuenta(m.activo, '1305'), proveedores = cuenta(m.pasivo, '22'), ej = m.ejercicio[i]
    const cifra = (rot, v, nota) => <div className="px-4 sm:px-6 py-3 sm:py-4 min-w-0"><p className="text-[11px] text-feisen-texto-2">{rot}</p>
      <p className={`mt-1 text-xl sm:text-2xl font-normal tracking-tight tabular-nums ${v < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{pesos(v)}</p><p className="text-xs text-feisen-texto-2">{nota}</p></div>
    const parte = a > 0 ? Math.min(Math.max(Math.round(p / a * 100), 0), 100) : null
    return <>
      <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-feisen-borde-suave border-b border-feisen-borde-suave">
        {cifra('Lo que tiene · activo', a, <>{clientes ? `Clientes deben ${millones(clientes)}` : 'Nada por cobrar'}{n > 1 && cambio(m.totalActivo[i - 1] + m.totalTransitorias[i - 1], a)}</>)}
        {cifra('Lo que debe · pasivo', p, <>{proveedores ? `A proveedores ${millones(proveedores)}` : 'Nada a proveedores'}{n > 1 && cambio(m.totalPasivo[i - 1], p)}</>)}
        {cifra('Lo que es de los dueños · patrimonio', pat, ej ? `${ej > 0 ? 'Ganado' : 'Perdido'} en ${ult.corte.slice(0, 4)}: ${millones(ej)}` : `Sin resultado en ${ult.corte.slice(0, 4)}`)}
      </div>
      {parte != null && <div className="px-4 sm:px-6 pt-1 pb-4 border-b border-feisen-borde-suave">
        <div className="flex h-1.5 rounded-full overflow-hidden bg-feisen-borde-suave"><i style={{ width: `${parte}%` }} className="bg-[#B9C7DE]" /><i style={{ width: `${100 - parte}%` }} className="bg-feisen-azul" /></div>
        <p className="mt-2 text-xs text-feisen-texto-2">{pat < 0 ? 'FC debe más de lo que tiene.' : `De cada $100 que tiene FC, $${parte} se deben y $${100 - parte} son propios.`}</p></div>}
    </>
  }

  const suave = 'border-t border-feisen-borde-suave' // la línea va en cada celda: con la columna fija, la de la fila no se ve
  const celdas = (valores, fuerte, linea = suave) => valores.map((v, i) => <td key={i} className={`${linea} px-3 sm:px-3.5 py-2.5 text-right last:pr-4 sm:last:pr-6 ${i === n - 1 ? (fuerte ? '' : 'text-feisen-texto') : 'text-feisen-texto-2'}`}><Cifra v={v} /></td>)
  const nombreCelda = 'sticky left-0 z-[1] pl-4 sm:pl-6 pr-3 py-2.5 text-left min-w-[170px] sm:min-w-[240px]'
  const fila = (clave, texto, valores, { tipo = 'grupo', a } = {}) => {
    const fondo = tipo === 'total' || tipo === 'gran' ? 'bg-feisen-fondo' : 'bg-white'
    const linea = tipo === 'gran' ? 'border-t border-feisen-borde' : suave
    return <tr key={clave} className={`${tipo === 'gran' ? 'text-[14px] font-medium' : ''} ${tipo === 'total' ? 'font-medium' : ''} ${fondo} ${tipo === 'cuenta' ? 'text-feisen-texto-2' : ''}`}>
      <td className={`${nombreCelda} ${linea} ${fondo} ${tipo === 'cuenta' ? '!pl-8 sm:!pl-10' : ''}`}>{a ? <Link className="inline-block py-3 -my-3 hover:text-feisen-azul" to={a}>{texto}</Link> : texto}</td>{celdas(valores, tipo === 'total' || tipo === 'gran', linea)}</tr>
  }
  // el título va en la celda fija (una que ocupe toda la fila no se queda quieta al deslizar)
  const seccion = t => <tr key={t}><td className="sticky left-0 z-[1] bg-white pl-4 sm:pl-6 pr-3 pt-6 pb-2.5 text-[11px] uppercase tracking-wide text-feisen-texto-2 whitespace-nowrap">{t}</td><td colSpan={n} /></tr>
  const grupos = lista => lista.flatMap(g => [fila(g.codigo, g.nombre, g.valores), ...g.cuentas.map(c => fila(c.codigo, `${c.codigo} · ${c.nombre}`, c.valores, { tipo: 'cuenta', a: auxiliar(c.codigo) }))])
  const nada = t => <tr key={t}><td className={`${nombreCelda} ${suave} bg-white text-feisen-texto-2`}>Nada.</td><td colSpan={n} className={suave} /></tr>
  const hayTransitorias = m && m.transitorias.length > 0
  const malos = m ? cortes.filter((_, i) => m.descuadre[i] !== 0) : []

  return (
    <Informe titulo="Balance general" detalle={detalle} error={error} cargando={!m}
      filtros={<>
        <Filtro titulo="Ver"><Segmento valor={modo} onCambiar={v => fijar({ modo: v })} opciones={[['fecha', 'Fecha'], ['mes', 'Mes'], ['anio', 'Año']]} /></Filtro>
        {modo === 'fecha' && <Filtro titulo="Al"><input type="date" className={suelto} value={corte} onChange={e => e.target.value && fijar({ corte: e.target.value })} /></Filtro>}
        {modo === 'mes' && <Filtro titulo="Hasta el cierre de"><select className={`${suelto} first-letter:uppercase`} value={mes} onChange={e => fijar({ mes: e.target.value })}>
          {meses.map((x, k) => <option key={x} value={x}>{nombreMes(`${x}-01`).replace(' de ', ' ').replace(/^./, c => c.toUpperCase())}{k === 0 ? ' (en curso, a hoy)' : ''}</option>)}</select></Filtro>}
        {modo === 'anio' && <Filtro titulo="Hasta el cierre de"><select className={suelto} value={anio} onChange={e => fijar({ anio: e.target.value })}>
          {anios.map(x => <option key={x} value={x}>{x}{x === anioHoy ? ' (en curso, a hoy)' : ''}</option>)}</select></Filtro>}
      </>}>
      {m && <div className="text-[13px] text-feisen-texto">
        {resumen()}
        {malos.length > 0 && <p className="mx-4 sm:mx-6 mt-4 border-l border-feisen-rojo pl-3 text-feisen-rojo">No cuadra al {malos.map(c => fechaCorta(c.corte)).join(', ')}. Esto no debería pasar: avísale a sistemas.</p>}
        <div ref={scrollRef} className="overflow-x-auto">
          <table className={`w-full border-collapse ${n > 2 ? 'min-w-[640px]' : n > 1 ? 'min-w-[440px]' : ''}`}>
            <thead><tr className="text-[11px] text-feisen-texto-2">
              <th className={`${nombreCelda} bg-white pt-4 font-normal`}>Cuenta</th>
              {cortes.map((c, i) => <th key={c.corte} className={`px-3 sm:px-3.5 pt-4 pb-2.5 font-normal text-right whitespace-nowrap last:pr-4 sm:last:pr-6 ${i === n - 1 ? 'text-feisen-azul' : ''}`}>{titulo(c)}</th>)}</tr></thead>
            <tbody>
              {seccion('Activo')}{m.activo.length ? grupos(m.activo) : nada('a')}
              {fila('ta', hayTransitorias ? 'Total activo' : 'Total activo', m.totalActivo, { tipo: hayTransitorias ? 'total' : 'gran' })}
              {hayTransitorias && <>{seccion('Transitorias · por clasificar, deben quedar en cero')}{grupos(m.transitorias)}{fila('tat', 'Total activo y transitorias', m.totalActivo.map((v, i) => v + m.totalTransitorias[i]), { tipo: 'gran' })}</>}
              {seccion('Pasivo')}{m.pasivo.length ? grupos(m.pasivo) : nada('p')}{fila('tp', 'Total pasivo', m.totalPasivo, { tipo: 'total' })}
              {seccion('Patrimonio')}{grupos(m.patrimonio)}
              <tr className="bg-white"><td className={`${nombreCelda} ${suave} bg-white`}><Link className="inline-block py-3 -my-3 text-feisen-azul" to={pyg()}>Resultado del ejercicio</Link></td>{celdas(m.ejercicio)}</tr>
              {m.centros.map(c => fila(`c-${c.centro}`, c.centro === SIN_CENTRO ? 'Sin centro de costo' : nombreCentro(c.centro), c.valores, { tipo: 'cuenta', a: pyg(c.centro) }))}
              {m.anteriores.some(Boolean) && fila('ant', 'Resultados de años anteriores sin cerrar', m.anteriores)}
              {fila('tpat', 'Total patrimonio', m.totalPatrimonio, { tipo: 'total' })}
              {fila('tpp', 'Total pasivo y patrimonio', m.totalPasivo.map((v, i) => v + m.totalPatrimonio[i]), { tipo: 'gran' })}
            </tbody>
          </table>
        </div>
        {!m.activo.length && !m.pasivo.length && <p className="px-5 py-8 text-center text-sm text-feisen-texto-2">Todavía no hay nada contabilizado a estas fechas. El balance se llena con las remisiones, compras, recibos, pagos y notas contables.</p>}
      </div>}
    </Informe>
  )
}

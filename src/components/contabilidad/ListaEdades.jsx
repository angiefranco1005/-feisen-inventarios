import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { useAtajoBuscar } from '../shared/ui'
import { ChevronRight } from '../shared/iconos'
import { Cargando, Error as Aviso, fechaCorta, hoy, numeroComprobante, pesos } from './comun'

// Cuentas por edades, como el informe de Odoo (opción A, Angie 15/12/2026): un renglón por tercero con su deuda
// repartida por días de vencida, y la flechita abre sus documentos. La usan Cuentas por pagar y Cartera.
export const EDADES = ['En fecha', '1-30', '31-60', '61-90', '91-120', 'Antiguos']
// Días de vencida contados al corte (hoy, o la fecha que se escoja arriba)
export const diasVencido = (iso, corte = hoy()) => Math.round((Date.parse(corte) - Date.parse(iso)) / 864e5)
const edad = (iso, corte) => { const d = diasVencido(iso, corte); return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : d <= 120 ? 4 : 5 }
const redondo = n => Math.round(n * 100) / 100
const suma = (filas, f) => redondo(filas.reduce((t, x) => t + f(x), 0))
// Sin centavos, para que quepan las columnas; el valor exacto está en el documento y en el estado de cuenta
const cifra = n => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
const Cifra = ({ v }) => v ? <span className={v < 0 ? 'text-feisen-rojo' : ''}>{cifra(v)}</span> : <span className="text-gray-300">–</span>
const enlace = 'inline-flex items-center min-h-[44px] lg:min-h-0 text-xs text-feisen-azul hover:underline underline-offset-4'

// Notas contables hechas a mano que tocan la cuenta (ajustes, cruces, saldos iniciales). No son un documento, pero sin
// ellas el informe no cuadraría con la contabilidad. `signo`: 1 si el débito suma (clientes), −1 si resta (proveedores).
export async function cargarNotas(codigo, signo, corte = hoy()) {
  const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_lineas')
    .select('id, tercero_id, debito, credito, cuenta:conta_cuentas!inner(codigo), comp:conta_comprobantes!inner(id, tipo, numero, odoo_nombre, fecha, concepto, estado, origen)')
    .like('cuenta.codigo', `${codigo}%`).eq('comp.estado', 'contabilizado').eq('comp.origen', 'manual').lte('comp.fecha', corte).order('id').range(d, h))
  const m = new Map()
  for (const l of data || []) {
    const k = `${l.comp.id}·${l.tercero_id}`, v = signo * (Number(l.debito) - Number(l.credito))
    const n = m.get(k) || { id: k, tercero_id: l.tercero_id, numero: numeroComprobante(l.comp), detalle: l.comp.concepto, fecha: l.comp.fecha, vence: l.comp.fecha, valor: 0, a: `/contabilidad/comprobantes/${l.comp.id}` }
    n.valor = redondo(n.valor + v); m.set(k, n)
  }
  return { data: [...m.values()].filter(n => n.valor), error }
}

// docs: [{ id, tercero_id, numero, detalle?, fecha, vence, valor (negativo = a favor), a?: ruta, accion?: [texto, ruta] }]
// acciones: t => [[texto, ruta]], que se abren en otra ventana, además de «Estado de cuenta» y «Apuntes contables»
// corte: fecha del informe (las edades se cuentan a ese día); filtros: el selector de fecha, mes o año
export default function ListaEdades({ modulo, titulo, persona, personas, docs, terceros, cargando, error, acciones, vacio, corte = hoy(), filtros }) {
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [busqueda, setBusqueda] = useState('')
  const [abiertos, setAbiertos] = useState(() => new Set())
  const [orden, setOrden] = useState(null) // null = por nombre; 0-5 = esa edad; 6 = total (de mayor a menor)

  const filas = useMemo(() => {
    const nombres = new Map(terceros.map(t => [t.id, t.nombre])), m = new Map()
    for (const d of docs) {
      const f = m.get(d.tercero_id) || { id: d.tercero_id, nombre: nombres.get(d.tercero_id) || 'Sin tercero', docs: [], edades: [0, 0, 0, 0, 0, 0], total: 0 }
      const e = edad(d.vence, corte)
      f.docs.push({ ...d, edad: e }); f.edades[e] = redondo(f.edades[e] + d.valor); f.total = redondo(f.total + d.valor); m.set(d.tercero_id, f)
    }
    m.forEach(f => f.docs.sort((a, b) => a.vence.localeCompare(b.vence) || a.numero.localeCompare(b.numero)))
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [docs, terceros, corte])
  useEffect(() => { if (filas.length === 1) setAbiertos(new Set([filas[0].id])) }, [filas])
  const valor = (f, k) => k === 6 ? f.total : f.edades[k]
  const lista = filas.filter(f => coincideBusqueda(f.nombre, busqueda))
  if (orden != null) lista.sort((a, b) => valor(b, orden) - valor(a, orden))
  const totales = [0, 1, 2, 3, 4, 5, 6].map(k => suma(lista, f => valor(f, k)))
  const alternar = id => setAbiertos(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  const Acciones = ({ f }) => <>
    {f.id && <><Link className={enlace} to={`/contabilidad/cuentas/${f.id}`} target="_blank">Estado de cuenta</Link>
      <Link className={enlace} to={`/contabilidad/cuentas/${f.id}?ver=apuntes`} target="_blank">Apuntes contables</Link>
      {acciones(f).map(([t, ruta]) => <Link key={t} className={enlace} to={ruta} target="_blank">{t}</Link>)}</>}
  </>
  const Documento = ({ d }) => {
    const c = 'text-left text-feisen-azul hover:underline underline-offset-4'
    return <>{d.a ? <Link className={c} to={d.a}>{d.numero}</Link> : d.numero}
      {d.detalle && <span className="text-feisen-texto-2"> · {d.detalle}</span>}</>
  }
  const Flecha = ({ abierto }) => <ChevronRight size={13} className={`shrink-0 text-gray-400 transition-transform motion-reduce:transition-none ${abierto ? 'rotate-90' : ''}`} />
  const Titulo = ({ k, children }) => (
    <th scope="col" aria-sort={orden === k ? 'descending' : undefined} className="px-2 last:pr-6 pt-4 pb-2.5 font-normal text-right">
      <button type="button" title="Ordenar de mayor a menor" onClick={() => setOrden(orden === k ? null : k)} className={`hover:text-feisen-texto ${orden === k ? 'text-feisen-azul' : ''}`}>{children}{orden === k && ' ↓'}</button></th>)

  return (
    <>
      <p className="text-xs text-gray-400">{modulo}</p>
      <Aviso mensaje={error} />
      {(
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="px-4 lg:px-6 pt-5 pb-3 lg:pb-0 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div><h1 className="text-xl font-normal tracking-tight text-feisen-texto">{titulo}</h1>
              <p className="text-xs text-feisen-texto-2 tabular-nums">Al {fechaCorta(corte)}{!cargando && <> · {lista.length} {lista.length === 1 ? persona.toLowerCase() : personas} · {pesos(totales[6])}</>}</p></div>
            <div className="w-full sm:w-auto flex flex-wrap items-end gap-x-5 gap-y-2">{filtros}
            <input ref={buscarRef} type="search" aria-label={`Buscar ${persona.toLowerCase()}`} placeholder={`Buscar ${persona.toLowerCase()}`} value={busqueda} onChange={e => setBusqueda(e.target.value)}
              className="w-full sm:w-52 min-h-[44px] sm:min-h-0 sm:py-1.5 text-base sm:!text-[13px] bg-transparent border-0 border-b border-feisen-borde rounded-none placeholder:text-gray-400 focus:outline-none focus:border-feisen-azul" /></div>
          </div>
          {cargando ? <div className="px-4 lg:px-6 py-6"><Cargando /></div> : lista.length === 0 ? <p className="px-5 py-14 text-center text-sm text-feisen-texto-2">{filas.length ? `Ningún ${persona.toLowerCase()} se llama así.` : vacio}</p> : <>
            {/* Computador: las columnas de Odoo */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[900px] table-fixed text-[13px] text-feisen-texto tabular-nums">
                <colgroup><col /><col className="w-[9%]" />{EDADES.map(e => <col key={e} className="w-[9.5%]" />)}<col className="w-[12.5%]" /></colgroup>
                <thead className="text-[11px] text-feisen-texto-2"><tr>
                  <th scope="col" className="pl-6 pr-2 pt-4 pb-2.5 font-normal text-left"><button type="button" onClick={() => setOrden(null)} className="hover:text-feisen-texto">{persona}</button></th>
                  <th scope="col" className="px-2 pt-4 pb-2.5 font-normal text-right">Fecha</th>
                  {EDADES.map((e, k) => <Titulo key={e} k={k}>{e}</Titulo>)}<Titulo k={6}>Total</Titulo></tr></thead>
                <tbody>{lista.map(f => {
                  const abierto = abiertos.has(f.id)
                  return (
                    <Fragment key={f.id || 'sin'}>
                      <tr className="border-t border-feisen-borde-suave hover:bg-feisen-fondo align-baseline">
                        <td colSpan={2} className="pl-5 pr-2 py-2.5">
                          <button type="button" aria-expanded={abierto} onClick={() => alternar(f.id)} className="w-full flex items-center gap-1.5 min-w-0 text-left"><Flecha abierto={abierto} /><span className="truncate" title={f.nombre}>{f.nombre}</span></button></td>
                        {f.edades.map((v, k) => <td key={k} className="px-2 py-2.5 text-right whitespace-nowrap cursor-pointer" onClick={() => alternar(f.id)}><Cifra v={v} /></td>)}
                        <td className="pl-2 pr-6 py-2.5 text-right whitespace-nowrap cursor-pointer" onClick={() => alternar(f.id)}><Cifra v={f.total} /></td>
                      </tr>
                      {abierto && f.id && <tr><td colSpan={9} className="pl-[39px] pb-2.5"><div className="flex gap-x-5"><Acciones f={f} /></div></td></tr>}
                      {abierto && f.docs.map(d => (
                        <tr key={d.id} className="border-t border-feisen-borde-suave bg-feisen-fondo/50 text-feisen-texto-2">
                          <td className="pl-[39px] pr-2 py-2 truncate" title={d.detalle || undefined}><Documento d={d} /></td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">{fechaCorta(d.fecha)}</td>
                          {EDADES.map((e, k) => <td key={e} className="px-2 py-2 text-right whitespace-nowrap">{k === d.edad && <Cifra v={d.valor} />}</td>)}
                          <td className="pl-2 pr-6 py-2 text-right">{d.accion && <Link className="text-xs text-feisen-azul hover:underline underline-offset-4" to={d.accion[1]} target="_blank">{d.accion[0]}</Link>}</td>
                        </tr>))}
                    </Fragment>)
                })}</tbody>
                <tfoot><tr className="border-t border-feisen-borde"><td colSpan={2} className="pl-6 pr-2 py-3">Total</td>{totales.map((v, k) => <td key={k} className={`py-3 pl-2 text-right whitespace-nowrap ${k === 6 ? 'pr-6' : 'pr-2'}`}><Cifra v={v} /></td>)}</tr></tfoot>
              </table>
            </div>
            {/* Celular: nombre y total; al abrir, las edades que tienen algo y los documentos */}
            <ul className="lg:hidden text-[13px] text-feisen-texto tabular-nums border-t border-feisen-borde-suave divide-y divide-feisen-borde-suave">{lista.map(f => {
              const abierto = abiertos.has(f.id)
              return (
                <li key={f.id || 'sin'}>
                  <button type="button" aria-expanded={abierto} onClick={() => alternar(f.id)} className="w-full min-h-[48px] px-4 py-3 flex items-center gap-2 text-left"><Flecha abierto={abierto} /><span className="flex-1 min-w-0 truncate">{f.nombre}</span><Cifra v={f.total} /></button>
                  {abierto && <div className="pl-9 pr-4 pb-3">
                    <div className="flex flex-wrap gap-x-5"><Acciones f={f} /></div>
                    <p className="pb-2 text-xs text-feisen-texto-2 flex flex-wrap gap-x-4 gap-y-1">{f.edades.map((v, k) => v !== 0 && <span key={k}>{EDADES[k]}: <Cifra v={v} /></span>)}</p>
                    {f.docs.map(d => <div key={d.id} className="py-2.5 border-t border-feisen-borde-suave flex justify-between gap-3"><div className="min-w-0"><Documento d={d} />
                      <p className="text-xs text-feisen-texto-2">{fechaCorta(d.fecha)}{d.edad > 0 && d.valor > 0 && ` · vencida hace ${diasVencido(d.vence, corte)} días`}</p></div>
                      <div className="shrink-0 text-right"><Cifra v={d.valor} />{d.accion && <Link className={`${enlace} !flex justify-end`} to={d.accion[1]} target="_blank">{d.accion[0]}</Link>}</div></div>)}
                  </div>}
                </li>)
            })}<li className="px-4 py-3 flex justify-between text-sm"><span>Total</span><Cifra v={totales[6]} /></li></ul>
          </>}
        </div>
      )}
    </>
  )
}

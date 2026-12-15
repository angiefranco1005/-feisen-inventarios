import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight, Paperclip, Plus } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, botonSecundario, etiqueta, fechaCorta, hoy, mensajeError, pesos, textoCuenta, usePermisoConta } from './comun'
import Historial from './Historial'
import { TIPOS_SOPORTE, enlaceSoporte, numeroCE, numeroCP, redondear, subirSoporte } from './comunCompras'
import { Etiqueta } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'
import FormCompra from './FormCompra'
import FormEgreso from './FormEgreso'

// ¿Qué ha comprado FC, qué falta por pagar y qué compras están sin soporte?
const PASO = 100
const CAMPOS = '*, proveedor:conta_terceros(nombre, numero_documento, dv), conta_compra_lineas(*, cuenta:conta_cuentas(codigo, nombre)), conta_egreso_aplicaciones(id, valor, egreso:conta_egresos(id, numero, fecha, estado, valor))'
const conSaldo = c => {
  const pagos = c.conta_egreso_aplicaciones.filter(a => a.egreso?.estado === 'contabilizado')
  return { ...c, pagos, saldo: c.estado === 'anulada' ? 0 : redondear(Number(c.total) - pagos.reduce((s, a) => s + Number(a.valor), 0)) }
}
const vencida = c => c.saldo > 0 && c.vence < hoy()
const FILTROS = [
  ['vencidas', 'Vencidas', vencida],
  ['deben', 'Por pagar', c => c.saldo > 0],
  ['soporte', 'Sin soporte', c => c.estado === 'contabilizada' && !c.soporte_path],
  ['anuladas', 'Anuladas', c => c.estado === 'anulada'],
]
const queFue = c => { const l = [...c.conta_compra_lineas].sort((a, b) => a.orden - b.orden); return `${l[0]?.descripcion === 'Genérico' ? l[0]?.cuenta?.nombre : l[0]?.descripcion}${l.length > 1 ? ` y ${l.length - 1} más` : ''}` }

function Estado({ c }) {
  if (c.estado === 'anulada') return <Etiqueta tono="rojo">Anulada</Etiqueta>
  if (vencida(c)) return <Etiqueta tono="rojo">Vencida · {pesos(c.saldo)}</Etiqueta>
  return c.saldo > 0 ? <Etiqueta tono="ambar">Se deben {pesos(c.saldo)}</Etiqueta> : null
}

export default function Compras() {
  const { registra } = usePermisoConta()
  const [params, setParams] = useSearchParams()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [limite, setLimite] = useState(PASO)
  const [nueva, setNueva] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_compras').select(CAMPOS).order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(conSaldo)); setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro])

  const lista = useMemo(() => {
    const cumple = FILTROS.find(f => f[0] === filtro)?.[2] || (() => true)
    return filas.filter(c => cumple(c) && coincideBusqueda(`${numeroCP(c.numero)} ${c.proveedor?.nombre || ''} ${c.factura || ''} ${c.notas || ''} ${c.conta_compra_lineas.map(l => `${l.descripcion} ${l.cuenta?.nombre}`).join(' ')}`, busqueda))
  }, [filas, filtro, busqueda])
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Proveedores" titulo="Compras" subtitulo="Lo que se les compra a los proveedores. Cada compra se contabiliza sola.">
        {registra && <button type="button" className={botonPrincipal} disabled={cargando} onClick={() => setNueva(true)}><Plus size={16} /> Registrar compra</button>}
      </EncabezadoPagina>
      <Aviso mensaje={error} />
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por proveedor, producto, cuenta o factura  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todas · {filas.length}</Chip>
        {FILTROS.map(([k, n, cumple]) => <Chip key={k} activo={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>{n} · {filas.filter(cumple).length}</Chip>)}
      </div>
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{filas.length ? 'Ninguna compra coincide con el filtro.' : 'Todavía no hay compras. Regístralas con «Registrar compra»: proveedor, cuenta, valor y cómo se pagó.'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.slice(0, limite).map(c => (
              <li key={c.id}><button type="button" onClick={() => abrir(c.id)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-feisen-texto truncate">{c.proveedor?.nombre || '—'}</p><p className="text-xs text-feisen-texto-2 truncate">{numeroCP(c.numero)} · {fechaCorta(c.fecha)} · {queFue(c)}</p></div>
                {c.soporte_path && <Paperclip size={14} className="text-gray-400 shrink-0" aria-label="Con soporte" />}
                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-3 shrink-0"><Estado c={c} />
                  <span className={`sm:w-36 text-right text-sm font-semibold tabular-nums ${c.estado === 'anulada' ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>{pesos(c.total)}</span></div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" /></button></li>))}</ul>}
          {lista.length > limite && <button type="button" className="w-full py-3 text-sm font-medium text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}
      {nueva && <FormCompra compras={filas} onCerrar={() => setNueva(false)} onListo={async (t, otra) => { if (!otra) setNueva(false); avisar(t); await cargar() }} />}
      {params.get('ver') && <DetalleCompra key={params.get('ver')} id={params.get('ver')} onCerrar={() => abrir(null)} onCambio={async t => { avisar(t); await cargar() }} />}
      {aviso}
    </div>
  )
}

// Panel de una compra. Lo usan Compras, Cuentas por pagar y el comprobante CP. `onCambio(texto)` avisa que algo cambió.
export function DetalleCompra({ id, onCerrar, onCambio }) {
  const { registra } = usePermisoConta()
  const [c, setC] = useState(null)
  const [error, setError] = useState('')
  const [anulando, setAnulando] = useState(false)
  const [pagando, setPagando] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const archivoRef = useRef(null)
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('conta_compras')
      .select(`${CAMPOS}, creador:profiles!conta_compras_creado_por_fkey(nombre), anulador:profiles!conta_compras_anulada_por_fkey(nombre)`).eq('id', id).maybeSingle()
    if (error || !data) { setError(error ? mensajeError(error) : 'Esta compra no existe o no la puedes ver.'); return }
    setC(conSaldo(data))
  }, [id])
  useEffect(() => { cargar() }, [cargar])
  const cambio = async t => { await cargar(); onCambio(t) }

  const ver = async () => {
    const pestana = window.open('', '_blank')      // se abre ya: después del await el navegador la bloquearía
    const { url, error } = await enlaceSoporte(c.soporte_path)
    if (error || !url) { pestana?.close(); setError(error || 'No se pudo abrir el soporte.'); return }
    if (pestana) pestana.location = url; else window.location.assign(url)
  }
  const adjuntar = async f => {
    if (!f) return
    setSubiendo(true); setError('')
    const e = await subirSoporte(id, f)
    setSubiendo(false)
    if (e) setError(e); else cambio('Soporte guardado')
  }
  // un pago que también cubre otras compras (o dejó anticipo) no se anula con esta: la base lo pide aparte
  const compartido = c?.pagos.find(a => redondear(c.pagos.filter(x => x.egreso.id === a.egreso.id).reduce((t, x) => t + Number(x.valor), 0)) !== Number(a.egreso.valor))
  if (pagando) return <FormEgreso compra={c} onCerrar={() => setPagando(false)} onListo={async t => { await cambio(t); setPagando(false) }} />

  return (
    <>
      <PanelLateral etiqueta="Compra" ancho="sm:w-[560px]" onCerrar={onCerrar} encabezado={c && <><h2 className="text-lg font-semibold text-feisen-texto">{numeroCP(c.numero)} · {pesos(c.total)}</h2><p className="text-sm text-feisen-texto-2">{c.proveedor?.nombre}</p></>}>
        <Aviso mensaje={error} />
        {!c ? !error && <Cargando /> : <>
          {c.estado === 'anulada' && <p className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">Anulada por {c.anulador?.nombre || '—'} el {fechaCorta(c.anulada_at)}: {c.motivo_anulacion}</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className={etiqueta}>Fecha</dt><dd>{fechaCorta(c.fecha)}</dd></div><div><dt className={etiqueta}>Factura</dt><dd>{c.factura || 'Sin número'}</dd></div>
            <div><dt className={etiqueta}>Registrada por</dt><dd>{c.creador?.nombre || '—'}</dd></div>{c.saldo > 0 && <div><dt className={etiqueta}>Se paga antes del</dt><dd className={vencida(c) ? 'text-feisen-rojo' : ''}>{fechaCorta(c.vence)}</dd></div>}
            {c.notas && <div className="col-span-2"><dt className={etiqueta}>Notas</dt><dd>{c.notas}</dd></div>}
          </dl>
          <section><h3 className={etiqueta}>Qué se compró</h3>
            <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">{[...c.conta_compra_lineas].sort((a, b) => a.orden - b.orden).map(l => (
              <li key={l.id} className="py-2 flex justify-between gap-3 text-sm"><span className="min-w-0"><span className="text-feisen-texto">{l.descripcion}</span><span className="block text-xs text-feisen-texto-2">{textoCuenta(l.cuenta)}{Number(l.cantidad) !== 1 ? ` · ${Number(l.cantidad).toLocaleString('es-CO')} × ${pesos(l.precio_unitario)}` : ''}</span></span><span className="tabular-nums shrink-0">{pesos(l.subtotal)}</span></li>))}</ul></section>
          {c.estado === 'contabilizada' && <section><h3 className={etiqueta}>Pagos</h3>
            {c.pagos.map(a => <div key={a.id} className="flex justify-between py-2 text-sm tabular-nums border-b border-feisen-borde-suave"><Link className="text-feisen-azul" to={`/contabilidad/pagos?ver=${a.egreso.id}`}>{numeroCE(a.egreso.numero)} · {fechaCorta(a.egreso.fecha)}</Link><span>{pesos(a.valor)}</span></div>)}
            <div className="flex justify-between py-2 text-sm font-semibold tabular-nums"><span>{c.saldo > 0 ? 'Falta por pagar' : 'Pagada'}</span>{c.saldo > 0 && <span>{pesos(c.saldo)}</span>}</div></section>}
          <section><h3 className={etiqueta}>Soporte</h3>
            <input ref={archivoRef} type="file" accept={TIPOS_SOPORTE} className="hidden" onChange={e => { const f = e.target.files[0]; e.target.value = ''; adjuntar(f) }} />
            <div className="flex flex-wrap items-center gap-2">
              {c.soporte_path ? <button type="button" className={botonSecundario} onClick={ver}><Paperclip size={16} /> Ver soporte</button> : <p className="text-sm text-feisen-texto-2 mr-auto">No tiene foto ni PDF de la factura.</p>}
              {registra && c.estado === 'contabilizada' && <button type="button" className={botonSecundario} disabled={subiendo} onClick={() => archivoRef.current.click()}>{subiendo ? 'Subiendo…' : c.soporte_path ? 'Cambiar' : 'Adjuntar'}</button>}</div></section>
          <div className="flex flex-wrap justify-end gap-2">
            <Link className={`${botonSecundario} mr-auto`} to={`/contabilidad/comprobantes/${c.comprobante_id}`}>Ver asiento</Link>
            {registra && c.estado === 'contabilizada' && <button type="button" className={`${botonSecundario} text-feisen-rojo`} onClick={() => setAnulando(true)}>Anular</button>}
            {registra && c.saldo > 0 && <button type="button" className={botonPrincipal} onClick={() => setPagando(true)}>Pagar</button>}
          </div>
          <Historial documento="compra" id={c.id} version={c} puedeNota={registra} />
        </>}
      </PanelLateral>
      {anulando && <ModalMotivo titulo={`Anular ${numeroCP(c.numero)}`} boton="Anular compra"
        explicacion={compartido ? `El pago ${numeroCE(compartido.egreso.numero)} también tiene dinero de otras compras o de anticipo. Anúlalo primero en Pagos a proveedores y después anula esta compra.` : c.pagos.length ? `También se anulan su asiento y ${c.pagos.length === 1 ? 'su pago' : 'sus pagos'} (${[...new Set(c.pagos.map(a => numeroCE(a.egreso.numero)))].join(', ')}): el dinero vuelve a la caja o al banco de donde salió.` : 'También se anula su asiento.'}
        onAnular={motivo => supabase.rpc('conta_anular_compra', { p_compra: id, p_motivo: motivo, p_anular_pagos: c.pagos.length > 0 })}
        onCerrar={() => setAnulando(false)} onListo={async () => { setAnulando(false); await cambio('Compra anulada') }} />}
    </>
  )
}

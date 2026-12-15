import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight, Plus } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, botonSecundario, etiqueta, fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta } from './comun'
import Historial from './Historial'
import { numeroCE, numeroCP, redondear } from './comunCompras'
import { Etiqueta } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'
import FormEgreso from './FormEgreso'

// ¿Qué se les ha pagado a los proveedores y de dónde salió? Lo que no pagó una compra queda como anticipo.
const PASO = 100
const FILTROS = [
  ['anticipo', 'Con anticipo', e => e.estado === 'contabilizado' && e.disponible > 0],
  ['anulados', 'Anulados', e => e.estado === 'anulado'],
]

export default function Egresos() {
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
  const [nuevo, setNuevo] = useState(false)
  const [aplicando, setAplicando] = useState(null)
  const [anulando, setAnulando] = useState(null)

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_egresos')
      .select('*, proveedor:conta_terceros(nombre), cuenta:conta_cuentas(codigo, nombre), creador:profiles!conta_egresos_creado_por_fkey(nombre), anulador:profiles!conta_egresos_anulado_por_fkey(nombre), conta_egreso_aplicaciones(id, valor, compra:conta_compras(id, numero))')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(e => ({ ...e, disponible: redondear(Number(e.valor) - e.conta_egreso_aplicaciones.reduce((s, a) => s + Number(a.valor), 0)) })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro])

  const lista = useMemo(() => {
    const cumple = FILTROS.find(f => f[0] === filtro)?.[2] || (() => true)
    return filas.filter(e => cumple(e) && coincideBusqueda(`${numeroCE(e.numero)} ${e.proveedor?.nombre || ''} ${e.cuenta?.nombre || ''} ${e.notas || ''}`, busqueda))
  }, [filas, filtro, busqueda])
  const e = filas.find(x => x.id === params.get('ver'))
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Proveedores" titulo="Pagos a proveedores" subtitulo="El dinero que salió de caja o de los bancos y qué compras pagó.">
        {registra && <button type="button" className={botonPrincipal} onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo pago</button>}
      </EncabezadoPagina>
      <Aviso mensaje={error} />
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por número, proveedor, banco o nota  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {filas.length}</Chip>
        {FILTROS.map(([k, n, cumple]) => <Chip key={k} activo={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>{n} · {filas.filter(cumple).length}</Chip>)}
      </div>
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{filas.length ? 'Ningún pago coincide con el filtro.' : 'Todavía no hay pagos. Salen solos al registrar una compra pagada; también puedes hacer uno con «Nuevo pago».'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.slice(0, limite).map(x => (
              <li key={x.id}><button type="button" onClick={() => abrir(x.id)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-feisen-texto truncate">{x.proveedor?.nombre || '—'}</p><p className="text-xs text-feisen-texto-2 truncate">{numeroCE(x.numero)} · {fechaCorta(x.fecha)} · {x.cuenta?.nombre}</p></div>
                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-3 shrink-0">
                  {x.estado === 'anulado' ? <Etiqueta tono="rojo">Anulado</Etiqueta> : x.disponible > 0 && <Etiqueta tono="ambar">Anticipo {pesos(x.disponible)}</Etiqueta>}
                  <span className={`sm:w-36 text-right text-sm font-semibold tabular-nums ${x.estado === 'anulado' ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>{pesos(x.valor)}</span></div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" /></button></li>))}</ul>}
          {lista.length > limite && <button type="button" className="w-full py-3 text-sm font-medium text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}

      {e && !aplicando && (
        <PanelLateral etiqueta="Pago a proveedor" onCerrar={() => abrir(null)} encabezado={<><h2 className="text-lg font-semibold text-feisen-texto">{numeroCE(e.numero)} · {pesos(e.valor)}</h2><p className="text-sm text-feisen-texto-2">{e.proveedor?.nombre}</p></>}>
          {e.estado === 'anulado' && <p className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">Anulado por {e.anulador?.nombre || '—'} el {fechaCorta(e.anulado_at)}: {e.motivo_anulacion}</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className={etiqueta}>Fecha</dt><dd>{fechaCorta(e.fecha)}</dd></div><div><dt className={etiqueta}>Hecho por</dt><dd>{e.creador?.nombre || '—'}</dd></div>
            <div className="col-span-2"><dt className={etiqueta}>Salió de</dt><dd>{textoCuenta(e.cuenta)}</dd></div>{e.notas && <div className="col-span-2"><dt className={etiqueta}>Notas</dt><dd>{e.notas}</dd></div>}
          </dl>
          <section><h3 className={etiqueta}>{e.estado === 'anulado' ? 'Pagaba' : 'Pagó'}</h3>
            {e.conta_egreso_aplicaciones.map(a => <div key={a.id} className="flex justify-between py-2 text-sm tabular-nums border-b border-feisen-borde-suave"><Link className="text-feisen-azul" to={`/contabilidad/compras?ver=${a.compra?.id}`}>{numeroCP(a.compra?.numero)}</Link><span>{pesos(a.valor)}</span></div>)}
            {e.disponible > 0 && <div className="flex justify-between py-2 text-sm tabular-nums font-semibold"><span>Anticipo</span><span>{pesos(e.disponible)}</span></div>}</section>
          <div className="flex flex-wrap justify-between gap-2">
            <Link className={botonSecundario} to={`/contabilidad/comprobantes/${e.comprobante_id}`}>Ver asiento</Link>
            {registra && e.estado === 'contabilizado' && <div className="flex gap-2">
              <button type="button" className={`${botonSecundario} text-feisen-rojo`} onClick={() => setAnulando(e)}>Anular</button>
              {e.disponible > 0 && <button type="button" className={botonPrincipal} onClick={() => setAplicando(e)}>Aplicar anticipo</button>}</div>}
          </div>
          <Historial documento="egreso" id={e.id} version={e} puedeNota={registra} />
        </PanelLateral>
      )}
      {(nuevo || aplicando) && <FormEgreso anticipo={aplicando} onCerrar={() => { setNuevo(false); setAplicando(null) }} onListo={async t => { await cargar(); setNuevo(false); setAplicando(null); avisar(t) }} />}
      {anulando && <ModalMotivo titulo={`Anular ${numeroCE(anulando.numero)}`} boton="Anular pago" explicacion="También se anula su asiento, y las compras que pagaba vuelven a quedar por pagar."
        onAnular={motivo => supabase.rpc('conta_anular_egreso', { p_egreso: anulando.id, p_motivo: motivo })} onCerrar={() => setAnulando(null)} onListo={async () => { await cargar(); setAnulando(null); avisar('Pago anulado') }} />}
      {aviso}
    </div>
  )
}

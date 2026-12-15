import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight, Plus } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, botonSecundario, etiqueta, fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta, useTerceros } from './comun'
import Historial from './Historial'
import { Etiqueta, numeroRC, numeroRM } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'
import FormRecibo from './FormRecibo'

// ¿Qué han pagado los clientes? Lo que no se aplicó a una remisión queda como saldo a favor.
const PASO = 100
const FILTROS = [
  ['favor', 'Con saldo a favor', r => r.estado === 'contabilizado' && r.disponible > 0],
  ['anulados', 'Anulados', r => r.estado === 'anulado'],
]

export default function Recibos() {
  const { registra } = usePermisoConta()
  const { terceros, recargar } = useTerceros()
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
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_recibos')
      .select('*, cliente:conta_terceros(nombre), cuenta:conta_cuentas(codigo, nombre), creador:profiles!ventas_recibos_creado_por_fkey(nombre), anulador:profiles!ventas_recibos_anulado_por_fkey(nombre), ventas_recibo_aplicaciones(id, valor, remision:ventas_remisiones(id, numero))')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(r => ({ ...r, disponible: Math.round((Number(r.valor) - r.ventas_recibo_aplicaciones.reduce((s, a) => s + Number(a.valor), 0)) * 100) / 100 })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setLimite(PASO) }, [busqueda, filtro])

  const lista = useMemo(() => {
    const cumple = FILTROS.find(f => f[0] === filtro)?.[2] || (() => true)
    return filas.filter(r => cumple(r) && coincideBusqueda(`${numeroRC(r.numero)} ${r.numero} ${r.cliente?.nombre || ''} ${r.notas || ''}`, busqueda))
  }, [filas, filtro, busqueda])
  const r = filas.find(x => x.id === params.get('ver'))
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Clientes" titulo="Recibos de caja" subtitulo="Los pagos de los clientes y a qué remisiones se aplicaron.">
        {registra && <button type="button" className={botonPrincipal} onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo recibo</button>}
      </EncabezadoPagina>
      <Aviso mensaje={error} />
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por número, cliente o nota  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {filas.length}</Chip>
        {FILTROS.map(([k, n, cumple]) => <Chip key={k} activo={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>{n} · {filas.filter(cumple).length}</Chip>)}
      </div>
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{filas.length ? 'Ningún recibo coincide con el filtro.' : 'Todavía no hay recibos. Cuando un cliente pague, regístralo con «Nuevo recibo» y baja lo que debe.'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.slice(0, limite).map(x => (
              <li key={x.id}><button type="button" onClick={() => abrir(x.id)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-feisen-texto truncate">{x.cliente?.nombre || '—'}</p><p className="text-xs text-feisen-texto-2 truncate">{numeroRC(x.numero)} · {fechaCorta(x.fecha)} · {x.cuenta?.nombre}</p></div>
                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-3 shrink-0">
                  {x.estado === 'anulado' ? <Etiqueta tono="rojo">Anulado</Etiqueta> : x.disponible > 0 && <Etiqueta tono="ambar">A favor {pesos(x.disponible)}</Etiqueta>}
                  <span className={`sm:w-36 text-right text-sm font-semibold tabular-nums ${x.estado === 'anulado' ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>{pesos(x.valor)}</span></div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" /></button></li>))}</ul>}
          {lista.length > limite && <button type="button" className="w-full py-3 text-sm font-medium text-feisen-azul border-t border-feisen-borde-suave" onClick={() => setLimite(l => l + PASO)}>Ver más ({lista.length - limite})</button>}
        </div>
      )}

      {r && !aplicando && (
        <PanelLateral etiqueta="Recibo de caja" onCerrar={() => abrir(null)} encabezado={<><h2 className="text-lg font-semibold text-feisen-texto">{numeroRC(r.numero)} · {pesos(r.valor)}</h2><p className="text-sm text-feisen-texto-2">{r.cliente?.nombre}</p></>}>
          {r.estado === 'anulado' && <p className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">Anulado por {r.anulador?.nombre || '—'} el {fechaCorta(r.anulado_at)}: {r.motivo_anulacion}</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className={etiqueta}>Fecha</dt><dd>{fechaCorta(r.fecha)}</dd></div><div><dt className={etiqueta}>Hecho por</dt><dd>{r.creador?.nombre || '—'}</dd></div>
            <div className="col-span-2"><dt className={etiqueta}>Entró a</dt><dd>{textoCuenta(r.cuenta)}</dd></div>{r.notas && <div className="col-span-2"><dt className={etiqueta}>Notas</dt><dd>{r.notas}</dd></div>}
          </dl>
          <section><h3 className={etiqueta}>Aplicado a</h3>
            {r.ventas_recibo_aplicaciones.map(a => <div key={a.id} className="flex justify-between py-2 text-sm tabular-nums border-b border-feisen-borde-suave"><span>{numeroRM(a.remision?.numero)}</span><span>{pesos(a.valor)}</span></div>)}
            {r.disponible > 0 && <div className="flex justify-between py-2 text-sm tabular-nums font-semibold"><span>Saldo a favor</span><span>{pesos(r.disponible)}</span></div>}</section>
          <div className="flex flex-wrap justify-between gap-2">
            <Link className={botonSecundario} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>
            {registra && r.estado === 'contabilizado' && <div className="flex gap-2">
              <button type="button" className={`${botonSecundario} text-feisen-rojo`} onClick={() => setAnulando(r)}>Anular</button>
              {r.disponible > 0 && <button type="button" className={botonPrincipal} onClick={() => setAplicando(r)}>Aplicar saldo</button>}</div>}
          </div>
          <Historial documento="recibo" id={r.id} version={r} puedeNota={registra} />
        </PanelLateral>
      )}
      {(nuevo || aplicando) && <FormRecibo terceros={terceros} favor={aplicando} onCerrar={() => { setNuevo(false); setAplicando(null) }} onListo={async t => { await Promise.all([cargar(), recargar()]); setNuevo(false); setAplicando(null); avisar(t) }} />}
      {anulando && <ModalMotivo titulo={`Anular ${numeroRC(anulando.numero)}`} boton="Anular recibo" explicacion="También se anula su asiento, y las remisiones que pagaba vuelven a quedar por cobrar."
        onAnular={motivo => supabase.rpc('ventas_anular_recibo', { p_recibo: anulando.id, p_motivo: motivo })} onCerrar={() => setAnulando(null)} onListo={async () => { await cargar(); setAnulando(null); avisar('Recibo anulado') }} />}
      {aviso}
    </div>
  )
}

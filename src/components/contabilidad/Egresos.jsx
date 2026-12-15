import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { Plus } from '../shared/iconos'
import { botonPrincipal, botonSecundario, etiqueta, fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta } from './comun'
import ListaFina, { botonFino } from './ListaFina'
import Historial from './Historial'
import { numeroCE, numeroCP, redondear } from './comunCompras'
import { sumar } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'
import FormEgreso from './FormEgreso'

// ¿Qué se les ha pagado a los proveedores y de dónde salió? Lo que no pagó una compra queda como anticipo.
const FILTROS = [
  ['anticipo', 'Con anticipo', e => e.estado === 'contabilizado' && e.disponible > 0],
  ['anulados', 'Anulados', e => e.estado === 'anulado'],
]

export default function Egresos() {
  const { registra } = usePermisoConta()
  const [params, setParams] = useSearchParams()
  const [aviso, avisar] = useAviso()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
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

  const e = filas.find(x => x.id === params.get('ver'))
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Proveedores" titulo="Pagos a proveedores" todas="Todos" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número, proveedor o banco"
        accion={registra && <button type="button" className={botonFino} onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo pago</button>}
        buscarEn={x => `${numeroCE(x.numero)} ${x.proveedor?.nombre || ''} ${x.cuenta?.nombre || ''} ${x.notas || ''}`}
        columnas={{ persona: 'Proveedor', detalle: 'Salió de', ultima: 'Anticipo' }} abrir={x => abrir(x.id)}
        resumen={l => { const vivos = l.filter(x => x.estado === 'contabilizado'), libre = sumar(vivos, 'disponible'); return [pesos(sumar(vivos, 'valor')), ...(libre > 0 ? [`en anticipos ${pesos(libre)}`] : [])] }}
        fila={x => ({ numero: numeroCE(x.numero), persona: x.proveedor?.nombre, detalle: x.cuenta?.nombre, valor: x.valor, apagada: x.estado === 'anulado',
          ultima: x.estado === 'anulado' ? { texto: 'Anulado' } : x.disponible > 0 ? { texto: pesos(x.disponible), movil: 'Anticipo' } : { texto: 'Aplicado', tono: 'gris' } })}
        sinCoincidencias="Ningún pago coincide con lo que filtraste."
        vacio="Todavía no hay pagos. Salen solos al registrar una compra pagada; también puedes hacer uno con «Nuevo pago»." />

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

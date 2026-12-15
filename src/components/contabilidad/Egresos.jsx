import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { Plus } from '../shared/iconos'
import { fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta } from './comun'
import ListaFina, { botonFino } from './ListaFina'
import { Acciones, CabezaFina, Datos, NotaAnulado, Renglon, SeccionFina, accionFina, accionPrincipal, accionRoja, enlaceFino } from './DetalleFino'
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
        <PanelLateral etiqueta="Pago a proveedor" onCerrar={() => abrir(null)} encabezado={<CabezaFina tipo="Pago a proveedor" estado={e.estado === 'anulado' && 'Anulado'} tono="rojo" numero={numeroCE(e.numero)} valor={pesos(e.valor)} persona={e.proveedor?.nombre} />}>
          {e.estado === 'anulado' && <NotaAnulado>Anulado por {e.anulador?.nombre || '—'} el {fechaCorta(e.anulado_at)}: {e.motivo_anulacion}</NotaAnulado>}
          <Datos datos={[['Fecha', fechaCorta(e.fecha)], ['Hecho por', e.creador?.nombre || '—'], ['Salió de', textoCuenta(e.cuenta), true], e.notas && ['Notas', e.notas, true]]} />
          <SeccionFina titulo={e.estado === 'anulado' ? 'Pagaba' : 'Pagó'}>
            {e.conta_egreso_aplicaciones.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/compras?ver=${a.compra?.id}`}>{numeroCP(a.compra?.numero)}</Link></Renglon>)}
            {e.estado === 'contabilizado' && e.disponible > 0 && <Renglon total valor={pesos(e.disponible)}>Anticipo</Renglon>}
          </SeccionFina>
          <Acciones>
            <Link className={`${accionFina} mr-auto`} to={`/contabilidad/comprobantes/${e.comprobante_id}`}>Ver asiento</Link>
            {registra && e.estado === 'contabilizado' && <button type="button" className={accionRoja} onClick={() => setAnulando(e)}>Anular</button>}
            {registra && e.estado === 'contabilizado' && e.disponible > 0 && <button type="button" className={accionPrincipal} onClick={() => setAplicando(e)}>Aplicar anticipo</button>}
          </Acciones>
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

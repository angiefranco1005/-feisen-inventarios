import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { Plus } from '../shared/iconos'
import { fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta, useTerceros } from './comun'
import ListaFina, { botonFino } from './ListaFina'
import { Acciones, CabezaFina, Datos, NotaAnulado, Renglon, SeccionFina, accionFina, accionPrincipal, accionRoja, enlaceFino } from './DetalleFino'
import Historial from './Historial'
import { sumar, numeroRC, numeroRM } from '../ventas/comun'
import ModalMotivo from '../ventas/ModalMotivo'
import FormRecibo from './FormRecibo'

// ¿Qué han pagado los clientes? Lo que no se aplicó a una remisión queda como saldo a favor.
const FILTROS = [
  ['favor', 'Con saldo a favor', r => r.estado === 'contabilizado' && r.disponible > 0],
  ['anulados', 'Anulados', r => r.estado === 'anulado'],
]

export default function Recibos() {
  const { registra } = usePermisoConta()
  const { terceros, recargar } = useTerceros()
  const [params, setParams] = useSearchParams()
  const [aviso, avisar] = useAviso()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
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

  const r = filas.find(x => x.id === params.get('ver'))
  const abrir = id => setParams(id ? { ver: id } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Clientes" titulo="Recibos de caja" todas="Todos" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número, cliente o nota"
        accion={registra && <button type="button" className={botonFino} onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo recibo</button>}
        buscarEn={x => `${numeroRC(x.numero)} ${x.numero} ${x.cliente?.nombre || ''} ${x.notas || ''}`}
        columnas={{ persona: 'Cliente', detalle: 'Entró a', ultima: 'Saldo a favor' }} abrir={x => abrir(x.id)}
        resumen={l => { const vivos = l.filter(x => x.estado === 'contabilizado'), libre = sumar(vivos, 'disponible'); return [pesos(sumar(vivos, 'valor')), ...(libre > 0 ? [`saldo a favor ${pesos(libre)}`] : [])] }}
        fila={x => ({ numero: numeroRC(x.numero), persona: x.cliente?.nombre, detalle: x.cuenta?.nombre, valor: x.valor, apagada: x.estado === 'anulado',
          ultima: x.estado === 'anulado' ? { texto: 'Anulado' } : x.disponible > 0 ? { texto: pesos(x.disponible), movil: 'A favor' } : { texto: 'Aplicado', tono: 'gris' } })}
        sinCoincidencias="Ningún recibo coincide con lo que filtraste."
        vacio="Todavía no hay recibos. Cuando un cliente pague, regístralo con «Nuevo recibo» y baja lo que debe." />

      {r && !aplicando && (
        <PanelLateral etiqueta="Recibo de caja" onCerrar={() => abrir(null)} encabezado={<CabezaFina tipo="Recibo de caja" estado={r.estado === 'anulado' && 'Anulado'} tono="rojo" numero={numeroRC(r.numero)} valor={pesos(r.valor)} persona={r.cliente?.nombre} />}>
          {r.estado === 'anulado' && <NotaAnulado>Anulado por {r.anulador?.nombre || '—'} el {fechaCorta(r.anulado_at)}: {r.motivo_anulacion}</NotaAnulado>}
          <Datos datos={[['Fecha', fechaCorta(r.fecha)], ['Hecho por', r.creador?.nombre || '—'], ['Entró a', textoCuenta(r.cuenta), true], r.notas && ['Notas', r.notas, true]]} />
          <SeccionFina titulo="Aplicado a">
            {r.ventas_recibo_aplicaciones.map(a => <Renglon key={a.id} valor={pesos(a.valor)}><Link className={enlaceFino} to={`/contabilidad/remisiones?ver=${a.remision?.id}`}>{numeroRM(a.remision?.numero)}</Link></Renglon>)}
            {r.estado === 'contabilizado' && r.disponible > 0 && <Renglon total valor={pesos(r.disponible)}>Saldo a favor</Renglon>}
          </SeccionFina>
          <Acciones>
            <Link className={`${accionFina} mr-auto`} to={`/contabilidad/comprobantes/${r.comprobante_id}`}>Ver asiento</Link>
            {registra && r.estado === 'contabilizado' && <button type="button" className={accionRoja} onClick={() => setAnulando(r)}>Anular</button>}
            {registra && r.estado === 'contabilizado' && r.disponible > 0 && <button type="button" className={accionPrincipal} onClick={() => setAplicando(r)}>Aplicar saldo</button>}
          </Acciones>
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

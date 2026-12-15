import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, useAviso } from '../shared/ui'
import { Plus } from '../shared/iconos'
import { botonPrincipal, botonSecundario, etiqueta, fechaCorta, mensajeError, pesos, textoCuenta, usePermisoConta, useTerceros } from './comun'
import ListaFina, { botonFino } from './ListaFina'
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

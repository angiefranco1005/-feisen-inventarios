import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { Plus } from '../shared/iconos'
import { Cargando, Error as Aviso, Selector, campo, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCuentas, useTerceros } from './comun'
import { DE_DINERO, opcionesCuenta } from './comunCompras'
import { accionFina, accionPrincipal, rotulo } from './DetalleFino'
import Reparto, { cuentasReparto, repartir } from './Reparto'
import VentanaRegistro, { Campo, Registrado } from './VentanaRegistro'
import { numeroRC, numeroRM } from '../ventas/comun'
import { esDelErp, useClientes } from '../ventas/clientes'

// Recibo de caja nuevo (?cliente=id, opcional), o ?favor=id: aplicar un saldo a favor que ya se había recibido.
export default function NuevoRecibo() {
  const [params, setParams] = useSearchParams()
  const favorId = params.get('favor'), clienteId = params.get('cliente')
  const [favor, setFavor] = useState(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState(null)          // { id, titulo, detalle }
  useEffect(() => {
    if (!favorId) { setFavor(null); return }
    let vivo = true
    supabase.from('ventas_saldos_a_favor').select('*').eq('id', favorId).gt('disponible', 0).maybeSingle()
      .then(({ data, error }) => { if (!vivo) return; setFavor(data); setError(error ? mensajeError(error) : data ? '' : 'Ese recibo ya no tiene saldo a favor por aplicar.') })
    return () => { vivo = false }
  }, [favorId])

  return (
    <VentanaRegistro volver="/contabilidad/recibos" lista="Recibos de caja" titulo={favorId ? 'Aplicar saldo a favor' : 'Nuevo recibo de caja'}
      detalle={!hecho && (favor ? `${numeroRC(favor.numero)} · disponible ${pesos(favor.disponible)}` : !favorId && 'Queda contabilizado de una vez: entra el dinero y baja lo que debe el cliente.')}>
      {hecho ? (
        <Registrado titulo={hecho.titulo} detalle={hecho.detalle}>
          <Link className={accionFina} to={`/contabilidad/recibos?ver=${hecho.id}`}>Ver recibo</Link>
          <button type="button" className={accionPrincipal} onClick={() => { setParams({}, { replace: true }); setHecho(null) }}><Plus size={16} /> Registrar otro</button>
        </Registrado>
      ) : favorId && !favor ? (error ? <Aviso mensaje={error} /> : <Cargando />)
        : <Formulario key={favorId || clienteId || ''} favor={favor} clienteInicial={clienteId} alGuardar={setHecho} />}
    </VentanaRegistro>
  )
}

function Formulario({ favor, clienteInicial, alGuardar }) {
  const { cuentas } = useCuentas()
  const { terceros, error: errorTerceros } = useTerceros()
  const [tercero, setTercero] = useState(favor?.tercero_id || clienteInicial)
  const [fecha, setFecha] = useState(hoy())
  const [cuenta, setCuenta] = useState(null)
  const [valor, setValor] = useState('')
  const [notas, setNotas] = useState('')
  const [pendientes, setPendientes] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [aplicado, setAplicado] = useState({})
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const repartoRecuperado = useRef(null) // se aplica cuando lleguen las remisiones pendientes
  const valorActual = useRef(0)
  valorActual.current = favor ? Number(favor.disponible) : leerPesos(valor)

  const borrador = useBorrador({
    clave: favor ? null : `recibo-nuevo:${clienteInicial || ''}`, datos: { tercero, fecha, cuenta, valor, notas, aplicado },
    hayDatos: !!(valor || notas.trim() || cuenta || tercero !== clienteInicial),
    alRecuperar: d => {
      if (d.tercero && d.tercero !== tercero) { repartoRecuperado.current = d.aplicado; setTercero(d.tercero) } else if (pendientes.length) setAplicado(d.aplicado)
      else if (d.tercero) repartoRecuperado.current = d.aplicado
      setFecha(d.fecha); setCuenta(d.cuenta); setValor(d.valor); setNotas(d.notas)
    },
    alDescartar: () => { repartoRecuperado.current = null; setTercero(clienteInicial); setFecha(hoy()); setCuenta(null); setValor(''); setNotas(''); setAplicado({}) },
  })

  useEffect(() => {
    setPendientes([]); setAplicado({}); setBuscando(false)
    if (!tercero || esDelErp(tercero)) { repartoRecuperado.current = null; return } // el que viene de la lista del ERP todavía no tiene remisiones
    let vivo = true
    setBuscando(true)
    supabase.from('ventas_cartera').select('*').eq('tercero_id', tercero).gt('saldo', 0).order('vence').order('numero').then(({ data, error }) => {
      if (!vivo) return
      setBuscando(false)
      if (error) { setError(mensajeError(error)); return }
      setPendientes(data)
      const previo = repartoRecuperado.current
      repartoRecuperado.current = null
      setAplicado(previo ? Object.fromEntries(data.map(p => [p.id, previo[p.id] ?? ''])) : repartir(valorActual.current, data)) // pudo escribirse el valor mientras llegaban
    })
    return () => { vivo = false }
    // al cambiar el valor se reparte en el propio campo
  }, [tercero]) // eslint-disable-line react-hooks/exhaustive-deps

  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const { opciones: clientes, asegurar, cargando: cargandoClientes, error: errorClientes } = useClientes(terceros, tercero)
  const entra = valorActual.current
  const { suma, sobra, pasada } = cuentasReparto(entra, pendientes, aplicado)
  const nombre = clientes.find(c => c.id === tercero)?.texto || terceros.find(t => t.id === tercero)?.nombre || ''
  const falta = !tercero ? 'Escoge el cliente.' : entra <= 0 ? 'Escribe cuánto se recibió.' : buscando ? 'Un momento…' : pasada ? `A la ${numeroRM(pasada.numero)} le pusiste más de lo que debe.` : sobra < 0 ? `Estás aplicando ${pesos(-sobra)} de más.`
    : favor ? (suma > 0 ? '' : 'Escribe a qué remisión se aplica.') : !fecha ? 'Escribe la fecha.' : !cuenta ? 'Escoge a dónde entró el dinero.' : ''
  const queda = sobra > 0 ? `Quedan ${pesos(sobra)} como saldo a favor.` : 'Se aplica completo.'

  const guardar = async () => {
    setTrabajando(true); setError('')
    const p_aplicaciones = pendientes.map(p => ({ remision_id: p.id, valor: leerPesos(aplicado[p.id]) })).filter(a => a.valor > 0)
    if (!favor) borrador.idParaGuardar() // si se cierra la ventana aquí, al volver se pide revisar que no haya quedado
    let p_tercero
    try { p_tercero = (await asegurar(tercero)).id } catch (e) { setTrabajando(false); setError(mensajeError(e)); return }
    const { data: id, error } = favor
      ? await supabase.rpc('ventas_aplicar_recibo', { p_recibo: favor.id, p_aplicaciones })
      : await supabase.rpc('ventas_registrar_recibo', { p_tercero, p_fecha: fecha, p_cuenta: cuenta, p_valor: entra, p_aplicaciones, p_notas: notas })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    borrador.borrar()
    if (favor) { alGuardar({ id: favor.id, titulo: 'Saldo a favor aplicado', detalle: `${nombre} · ${pesos(suma)} de ${numeroRC(favor.numero)}. ${queda}` }); return }
    const { data } = await supabase.from('ventas_recibos').select('numero').eq('id', id).maybeSingle()
    alGuardar({ id, titulo: `${data ? numeroRC(data.numero) : 'Recibo de caja'} contabilizado`, detalle: `${nombre} · ${pesos(entra)}. ${queda}` })
  }

  return <>
    <AvisoBorrador borrador={borrador} />
    {favor ? <p className="text-[13px] text-feisen-texto">{nombre}</p> : <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_170px] gap-4">
      <div className="col-span-2 lg:col-span-1 min-w-0"><span className={`${rotulo} mb-1`}>Cliente</span><Selector opciones={clientes} valor={tercero} onCambiar={setTercero} placeholder="Buscar por nombre o NIT…" vacio={cargandoClientes ? 'Cargando clientes…' : 'No hay un cliente con ese nombre'} /></div>
      <Campo titulo="Valor recibido"><input className={`${campo} text-right tabular-nums`} inputMode="decimal" placeholder="0" value={valor}
        onChange={e => { setValor(e.target.value); setAplicado(repartir(leerPesos(e.target.value), pendientes)) }} onBlur={e => setValor(formatoEntrada(leerPesos(e.target.value)))} /></Campo>
      <Campo titulo="Fecha"><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
      <div className="col-span-2 lg:col-span-1 min-w-0"><span className={`${rotulo} mb-1`}>Entró a</span><Selector opciones={dinero} valor={cuenta} onCambiar={setCuenta} placeholder="Efectivo o banco…" vacio="No está: créalo en Plan de cuentas" /></div>
      <Campo titulo="Notas" className="col-span-2"><input className={campo} value={notas} placeholder="Número de consignación, cheque…" onChange={e => setNotas(e.target.value)} /></Campo>
    </div>}
    {tercero && <Reparto titulo="A qué remisiones se aplica" numero={numeroRM} pendientes={pendientes} aplicado={aplicado} onCambiar={setAplicado} valor={entra} cargando={buscando}
      vacio={`El cliente no debe ninguna remisión.${favor ? '' : ' El pago queda como saldo a favor.'}`} />}
    <Aviso mensaje={error || errorTerceros || errorClientes} />
    <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-3 pt-4 border-t border-feisen-borde-suave">
      <p className={`mr-auto text-[13px] tabular-nums ${pasada || sobra < 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta || queda}</p>
      <button type="button" className={accionPrincipal} disabled={!!falta || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : favor ? 'Aplicar' : 'Registrar recibo'}</button>
    </div>
  </>
}

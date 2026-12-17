import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { Cargando, Error as Aviso, Selector, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCuentas, useTerceros } from './comun'
import { DE_DINERO, opcionesCuenta } from './comunCompras'
import Reparto, { cuentasReparto, repartir, sumaDe } from './Reparto'
import { Campo } from './VentanaRegistro'
import FormatoDocumento, { Persona, Resumen, Tarjeta, alRegistrar, botonAncho, useProximo } from './FormatoDocumento'
import { numeroRC, numeroRM } from '../ventas/comun'
import { esDelErp, useClientes } from '../ventas/clientes'

// Recibo de caja nuevo (?cliente=id, opcional; con &remision=id llega esa remisión marcada), o ?favor=id: aplicar un saldo a favor que ya se había recibido.
export default function NuevoRecibo() {
  const [params] = useSearchParams()
  const favorId = params.get('favor'), clienteId = params.get('cliente'), remisionId = params.get('remision')
  const [favor, setFavor] = useState(null)
  const [error, setError] = useState('')
  const [proximo] = useProximo('RC')
  useEffect(() => {
    if (!favorId) { setFavor(null); return }
    let vivo = true
    supabase.from('ventas_saldos_a_favor').select('*').eq('id', favorId).gt('disponible', 0).maybeSingle()
      .then(({ data, error }) => { if (!vivo) return; setFavor(data); setError(error ? mensajeError(error) : data ? '' : 'Ese recibo ya no tiene saldo a favor por aplicar.') })
    return () => { vivo = false }
  }, [favorId])

  const formato = { volver: '/contabilidad/recibos', lista: 'Recibos de caja',
    ...(favorId ? { sobre: 'Aplicar saldo a favor', numero: favor ? numeroRC(favor.numero) : 'Aplicar saldo a favor' } : { nuevo: { tipo: 'Recibo de caja nuevo', probable: proximo && numeroRC(proximo) } }) }
  if (favorId && !favor) return <FormatoDocumento {...formato}>{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>
  return <Formulario key={favorId || `${clienteId || ''}:${remisionId || ''}`} favor={favor} clienteInicial={clienteId} remisionInicial={remisionId} formato={formato} />
}

function Formulario({ favor, clienteInicial, remisionInicial, formato }) {
  const navigate = useNavigate()
  const { perfil } = useAuth()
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
  const valorSigue = useRef(true)       // mientras no se escriba el valor, sigue a lo que se marque
  const propuesto = useRef('')          // el valor que se llenó solo desde la remisión
  valorActual.current = favor ? Number(favor.disponible) : leerPesos(valor)

  const borrador = useBorrador({
    clave: favor ? null : `recibo-nuevo:${clienteInicial || ''}${remisionInicial ? `:${remisionInicial}` : ''}`, datos: { tercero, fecha, cuenta, valor, notas, aplicado },
    hayDatos: !!((valor && valor !== propuesto.current) || notas.trim() || cuenta || tercero !== clienteInicial),
    alRecuperar: d => {
      if (d.tercero && d.tercero !== tercero) { repartoRecuperado.current = d.aplicado; setTercero(d.tercero) } else if (pendientes.length) setAplicado(d.aplicado)
      else if (d.tercero) repartoRecuperado.current = d.aplicado
      setFecha(d.fecha); setCuenta(d.cuenta); setValor(d.valor); setNotas(d.notas)
      valorSigue.current = leerPesos(d.valor) === sumaDe(d.aplicado || {})
    },
    alDescartar: () => { repartoRecuperado.current = null; valorSigue.current = true; propuesto.current = ''; setTercero(clienteInicial); setFecha(hoy()); setCuenta(null); setValor(''); setNotas(''); setAplicado({}) },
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
      const desde = remisionInicial && data.find(p => p.id === remisionInicial) // la remisión desde la que se abrió va primero y marcada
      const orden = desde ? [desde, ...data.filter(p => p !== desde)] : data
      setPendientes(orden)
      const previo = repartoRecuperado.current
      repartoRecuperado.current = null
      if (previo) { setAplicado(Object.fromEntries(orden.map(p => [p.id, previo[p.id] ?? '']))); return }
      if (desde && !favor && !valorActual.current) {
        propuesto.current = formatoEntrada(Number(desde.saldo))
        setValor(propuesto.current); setAplicado(repartir(Number(desde.saldo), orden)); return
      }
      setAplicado(repartir(valorActual.current, orden)) // pudo escribirse el valor mientras llegaban
    })
    return () => { vivo = false }
    // al cambiar el valor se reparte en el propio campo
  }, [tercero]) // eslint-disable-line react-hooks/exhaustive-deps

  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const { opciones: clientes, asegurar, cargando: cargandoClientes, error: errorClientes } = useClientes(terceros, tercero)
  const entra = valorActual.current
  const { suma, sobra, pasada } = cuentasReparto(entra, pendientes, aplicado)
  const ficha = terceros.find(t => t.id === tercero)
  const nombre = ficha?.nombre || clientes.find(c => c.id === tercero)?.texto || ''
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
    if (favor) { navigate(`/contabilidad/recibos/${favor.id}`, alRegistrar(`aplicado: ${pesos(suma)}. ${queda}`)); return }
    const { data } = await supabase.from('ventas_recibos').select('numero').eq('id', id).maybeSingle()
    navigate(`/contabilidad/recibos/${id}`, alRegistrar(`quedó contabilizado. ${queda}`, { probable: data && formato.nuevo.probable, otra: ['Registrar otro', '/contabilidad/recibos/nuevo'] }))
  }

  const sinAplicar = Math.max(sobra, 0)
  const alRepartir = (nuevo, aMano) => {
    setAplicado(nuevo)
    if (aMano && !favor && valorSigue.current) { const s = sumaDe(nuevo); setValor(s > 0 ? formatoEntrada(s) : '') }
  }
  return (
    <FormatoDocumento {...formato} persona={nombre} antes={<AvisoBorrador borrador={borrador} />}
      etapas={[['Recibido', favor ? fechaCorta(favor.fecha) : 'Al registrar', !!favor], ['Aplicado', suma <= 0 ? 'Pendiente' : sinAplicar > 0 ? 'En parte' : 'Completo', false]]} lateral={
        <Resumen titulo={favor ? 'Disponible' : 'Valor recibido'} valor={entra} datos={[!favor && ['Registra', perfil?.nombre || '—'], ['Se aplica', pesos(suma)], sinAplicar > 0 && ['Saldo a favor', pesos(sinAplicar)]]}>
          <Aviso mensaje={error || errorTerceros || errorClientes} />
          <p className={`text-xs ${pasada || sobra < 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta || queda}</p>
          <button type="button" className={botonAncho} disabled={!!falta || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : favor ? 'Aplicar' : 'Registrar recibo'}</button>
          {!favor && <p className="text-xs text-feisen-texto-2">Queda contabilizado de una vez: entra el dinero y baja lo que debe el cliente.</p>}
        </Resumen>}>
      <Tarjeta className="space-y-4">
        <Persona titulo="Cliente" nombre={nombre} tercero={ficha}>{!favor && <Selector opciones={clientes} valor={tercero} onCambiar={setTercero} placeholder="Buscar por nombre o NIT…" vacio={cargandoClientes ? 'Cargando clientes…' : 'No hay un cliente con ese nombre'} />}</Persona>
        {!favor && <div className="grid grid-cols-2 gap-3 pt-4 border-t border-feisen-borde-suave">
          <Campo titulo="Valor recibido"><input className={`${campo} text-right tabular-nums`} inputMode="decimal" placeholder="0" value={valor}
            onChange={e => { valorSigue.current = !leerPesos(e.target.value); setValor(e.target.value); setAplicado(repartir(leerPesos(e.target.value), pendientes)) }} onBlur={e => setValor(formatoEntrada(leerPesos(e.target.value)))} /></Campo>
          <Campo titulo="Fecha"><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
          <div className="col-span-2 min-w-0"><span className={etiqueta}>Entró a</span><Selector opciones={dinero} valor={cuenta} onCambiar={setCuenta} placeholder="Efectivo o banco…" vacio="No está: créalo en Plan de cuentas" /></div>
          <Campo titulo="Notas" className="col-span-2"><input className={campo} value={notas} placeholder="Número de consignación, cheque…" onChange={e => setNotas(e.target.value)} /></Campo>
        </div>}
      </Tarjeta>
      {tercero && <Reparto titulo="A qué remisiones se aplica" numero={numeroRM} pendientes={pendientes} aplicado={aplicado} onCambiar={alRepartir} valor={entra} tope={favor || !valorSigue.current ? entra : null} cargando={buscando}
        vacio={`El cliente no debe ninguna remisión.${favor ? '' : ' El pago queda como saldo a favor.'}`} />}
    </FormatoDocumento>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useBorradorForm } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { Plus } from '../shared/iconos'
import { Cargando, Error as Aviso, Selector, campo, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCuentas } from './comun'
import { DE_DINERO, datosProveedor, idTercero, numeroCE, numeroCP, opcionesCuenta, useProveedores } from './comunCompras'
import { accionFina, accionPrincipal, rotulo } from './DetalleFino'
import Reparto, { cuentasReparto, repartir } from './Reparto'
import VentanaRegistro, { Campo, Registrado } from './VentanaRegistro'

// Pago nuevo a un proveedor (?proveedor=id o ?compra=id, la que se quiere pagar), o ?anticipo=id: aplicar uno ya pagado.
export default function NuevoPago() {
  const [params, setParams] = useSearchParams()
  const anticipoId = params.get('anticipo'), compraId = params.get('compra'), proveedorId = params.get('proveedor')
  const buscado = anticipoId || compraId
  const [doc, setDoc] = useState(null)              // el anticipo o la compra
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState(null)          // { id, titulo, detalle }
  useEffect(() => {
    setDoc(null)
    if (!buscado) return
    let vivo = true
    supabase.from(anticipoId ? 'conta_anticipos' : 'conta_por_pagar').select('*').eq('id', buscado).gt(anticipoId ? 'disponible' : 'saldo', 0).maybeSingle()
      .then(({ data, error }) => { if (!vivo) return; setDoc(data); setError(error ? mensajeError(error) : data ? '' : anticipoId ? 'Ese anticipo ya se aplicó completo.' : 'Esa compra ya no debe nada.') })
    return () => { vivo = false }
  }, [anticipoId, buscado])
  const listo = !buscado || doc?.id === buscado
  const anticipo = anticipoId ? doc : null

  return (
    <VentanaRegistro volver="/contabilidad/pagos" lista="Pagos a proveedores" titulo={anticipoId ? 'Aplicar anticipo' : 'Pagar a un proveedor'}
      detalle={!hecho && (anticipo ? `${numeroCE(anticipo.numero)} · disponible ${pesos(anticipo.disponible)}` : !anticipoId && 'Queda contabilizado de una vez: sale el dinero y baja lo que se le debe.')}>
      {hecho ? (
        <Registrado titulo={hecho.titulo} detalle={hecho.detalle}>
          <Link className={accionFina} to={`/contabilidad/pagos?ver=${hecho.id}`}>Ver pago</Link>
          <button type="button" className={accionPrincipal} onClick={() => { setParams({}, { replace: true }); setHecho(null) }}><Plus size={16} /> Registrar otro</button>
        </Registrado>
      ) : !listo ? (error ? <Aviso mensaje={error} /> : <Cargando />)
        : <Formulario key={buscado || proveedorId || ''} anticipo={anticipo} compra={compraId ? doc : null} proveedorInicial={proveedorId} alGuardar={setHecho} />}
    </VentanaRegistro>
  )
}

function Formulario({ anticipo, compra, proveedorInicial, alGuardar }) {
  const { cuentas } = useCuentas()
  const { opciones: proveedores, error: errorProveedores } = useProveedores()
  const fijo = anticipo?.tercero_id || compra?.tercero_id || proveedorInicial
  const [proveedor, setProveedor] = useState(fijo ? `t:${fijo}` : null)
  const [fecha, setFecha] = useState(hoy())
  const [cuenta, setCuenta] = useState(null)
  const [valor, setValor] = useState(compra ? formatoEntrada(compra.saldo) : '')
  const [notas, setNotas] = useState('')
  const [pendientes, setPendientes] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [aplicado, setAplicado] = useState({})
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const tercero = idTercero(proveedor)
  const valorActual = useRef(0)
  valorActual.current = anticipo ? Number(anticipo.disponible) : leerPesos(valor)
  const repartoRecuperado = useRef(null) // se aplica cuando lleguen las compras pendientes
  const inicial = useRef({ proveedor, valor }).current
  const borrador = useBorradorForm({
    clave: anticipo ? null : `pago-proveedor:${compra?.id || fijo || ''}`, form: { proveedor, fecha, cuenta, valor, notas, aplicado },
    hayDatos: !!(valor !== inicial.valor || notas.trim() || cuenta || proveedor !== inicial.proveedor),
    setForm: (d, descartado) => {
      if (pendientes.length && d.proveedor === proveedor) setAplicado(descartado ? repartir(leerPesos(d.valor), pendientes) : d.aplicado)
      else repartoRecuperado.current = !descartado && d.proveedor ? d.aplicado : null
      setProveedor(d.proveedor); setFecha(d.fecha); setCuenta(d.cuenta); setValor(d.valor); setNotas(d.notas)
    },
  })

  useEffect(() => {
    setPendientes([]); setAplicado({}); setBuscando(false)
    if (!tercero) return
    let vivo = true
    setBuscando(true)
    supabase.from('conta_por_pagar').select('*').eq('tercero_id', tercero).gt('saldo', 0).order('vence').order('numero').then(({ data, error }) => {
      if (!vivo) return
      setBuscando(false)
      if (error) { setError(mensajeError(error)); return }
      const orden = compra ? [...data.filter(p => p.id === compra.id), ...data.filter(p => p.id !== compra.id)] : data
      setPendientes(orden)
      const previo = repartoRecuperado.current
      repartoRecuperado.current = null
      setAplicado(previo ? Object.fromEntries(orden.map(p => [p.id, previo[p.id] ?? ''])) : repartir(valorActual.current, orden)) // pudo escribirse el valor mientras llegaban
    })
    return () => { vivo = false }
    // al cambiar el valor se reparte en el propio campo
  }, [tercero]) // eslint-disable-line react-hooks/exhaustive-deps

  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const sale = valorActual.current
  const { suma, sobra, pasada } = cuentasReparto(sale, pendientes, aplicado)
  const nombre = proveedores.find(p => p.id === proveedor)?.nombre || ''
  const falta = !proveedor ? 'Escoge el proveedor.' : sale <= 0 ? 'Escribe cuánto se pagó.' : buscando ? 'Un momento…' : pasada ? `A la ${numeroCP(pasada.numero)} le pusiste más de lo que se debe.` : sobra < 0 ? `Estás aplicando ${pesos(-sobra)} de más.`
    : anticipo ? (suma > 0 ? '' : 'Escribe a qué compra se aplica.') : !fecha ? 'Escribe la fecha.' : !cuenta ? 'Escoge de dónde salió el dinero.' : ''
  const queda = sobra > 0 ? `Quedan ${pesos(sobra)} como anticipo.` : 'Se aplica completo.'

  const guardar = async () => {
    setTrabajando(true); setError('')
    const p_aplicaciones = pendientes.map(p => ({ compra_id: p.id, valor: leerPesos(aplicado[p.id]) })).filter(a => a.valor > 0)
    if (!anticipo) borrador.idParaGuardar() // si se cierra la ventana aquí, al volver se pide revisar que no haya quedado
    const { data: id, error } = anticipo
      ? await supabase.rpc('conta_aplicar_egreso', { p_egreso: anticipo.id, p_aplicaciones })
      : await supabase.rpc('conta_registrar_egreso', { p_datos: { ...datosProveedor(proveedor), fecha, cuenta_id: cuenta, valor: sale, notas }, p_aplicaciones })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    borrador.borrar()
    if (anticipo) { alGuardar({ id: anticipo.id, titulo: 'Anticipo aplicado', detalle: `${nombre} · ${pesos(suma)} de ${numeroCE(anticipo.numero)}. ${queda}` }); return }
    const { data } = await supabase.from('conta_egresos').select('numero').eq('id', id).maybeSingle()
    alGuardar({ id, titulo: `${data ? numeroCE(data.numero) : 'Pago'} contabilizado`, detalle: `${nombre} · ${pesos(sale)}. ${queda}` })
  }

  return <>
    <AvisoBorrador borrador={borrador} />
    {anticipo ? <p className="text-[13px] text-feisen-texto">{nombre}</p> : <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_170px] gap-4">
      <div className="col-span-2 lg:col-span-1 min-w-0"><span className={`${rotulo} mb-1`}>Proveedor</span><Selector opciones={proveedores} valor={proveedor} onCambiar={setProveedor} placeholder="Buscar por nombre o NIT…" vacio="No hay un proveedor con ese nombre" /></div>
      <Campo titulo="Valor pagado"><input className={`${campo} text-right tabular-nums`} inputMode="decimal" placeholder="0" value={valor}
        onChange={e => { setValor(e.target.value); setAplicado(repartir(leerPesos(e.target.value), pendientes)) }} onBlur={e => setValor(formatoEntrada(leerPesos(e.target.value)))} /></Campo>
      <Campo titulo="Fecha"><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
      <div className="col-span-2 lg:col-span-1 min-w-0"><span className={`${rotulo} mb-1`}>Salió de</span><Selector opciones={dinero} valor={cuenta} onCambiar={setCuenta} placeholder="Efectivo o banco…" vacio="No está: créalo en Plan de cuentas" /></div>
      <Campo titulo="Notas" className="col-span-2"><input className={campo} value={notas} placeholder="Número de transferencia, cheque…" onChange={e => setNotas(e.target.value)} /></Campo>
    </div>}
    {proveedor && <Reparto titulo="A qué compras se aplica" numero={numeroCP} pendientes={pendientes} aplicado={aplicado} onCambiar={setAplicado} valor={sale} cargando={buscando}
      vacio={`No hay compras por pagar a este proveedor.${anticipo ? '' : ' El pago queda como anticipo.'}`} />}
    <Aviso mensaje={error || errorProveedores} />
    <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-3 pt-4 border-t border-feisen-borde-suave">
      <p className={`mr-auto text-[13px] tabular-nums ${pasada || sobra < 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta || queda}</p>
      <button type="button" className={accionPrincipal} disabled={!!falta || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : anticipo ? 'Aplicar' : 'Registrar pago'}</button>
    </div>
  </>
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useBorradorForm } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { PanelLateral } from '../shared/ui'
import { Error as Aviso, Selector, botonPrincipal, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCuentas } from './comun'
import { DE_DINERO, datosProveedor, idTercero, numeroCE, numeroCP, opcionesCuenta, redondear, useProveedores } from './comunCompras'

// Reparte un valor entre las compras pendientes, de la que vence primero a la última
const repartir = (valor, pendientes) => {
  let quedan = valor
  return Object.fromEntries(pendientes.map(p => {
    const v = Math.max(redondear(Math.min(quedan, Number(p.saldo))), 0)
    quedan = redondear(quedan - v)
    return [p.id, formatoEntrada(v)]
  }))
}

// Pago nuevo a un proveedor (`compra` = la que se quiere pagar, opcional), o `anticipo` = aplicar uno ya pagado.
export default function FormEgreso({ terceroInicial = null, compra = null, anticipo = null, onCerrar, onListo }) {
  const { cuentas } = useCuentas()
  const { opciones: proveedores, error: errorProveedores } = useProveedores()
  const fijo = anticipo?.tercero_id || compra?.tercero_id || terceroInicial
  const [proveedor, setProveedor] = useState(fijo ? `t:${fijo}` : null)
  const [fecha, setFecha] = useState(hoy())
  const [cuenta, setCuenta] = useState(null)
  const [valor, setValor] = useState(compra ? formatoEntrada(compra.saldo) : '')
  const [notas, setNotas] = useState('')
  const [pendientes, setPendientes] = useState([])
  const [aplicado, setAplicado] = useState({})
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const tercero = idTercero(proveedor)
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
    setPendientes([]); setAplicado({})
    if (!tercero) return
    let vivo = true
    supabase.from('conta_por_pagar').select('*').eq('tercero_id', tercero).gt('saldo', 0).order('vence').order('numero').then(({ data, error }) => {
      if (!vivo) return
      if (error) { setError(mensajeError(error)); return }
      const orden = compra ? [...data.filter(p => p.id === compra.id), ...data.filter(p => p.id !== compra.id)] : data
      setPendientes(orden)
      const previo = repartoRecuperado.current
      repartoRecuperado.current = null
      setAplicado(previo ? Object.fromEntries(orden.map(p => [p.id, previo[p.id] ?? ''])) : repartir(anticipo ? Number(anticipo.disponible) : leerPesos(valor), orden))
    })
    return () => { vivo = false }
    // al cambiar el valor se reparte en el propio campo
  }, [tercero]) // eslint-disable-line react-hooks/exhaustive-deps

  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const sale = anticipo ? Number(anticipo.disponible) : leerPesos(valor)
  const suma = redondear(pendientes.reduce((s, p) => s + leerPesos(aplicado[p.id]), 0))
  const sobra = redondear(sale - suma)
  const pasada = pendientes.some(p => leerPesos(aplicado[p.id]) > Number(p.saldo) + 0.001)
  const listo = proveedor && sale > 0 && sobra >= 0 && !pasada && (anticipo ? suma > 0 : cuenta && fecha)

  const guardar = async () => {
    setTrabajando(true); setError('')
    const p_aplicaciones = pendientes.map(p => ({ compra_id: p.id, valor: leerPesos(aplicado[p.id]) })).filter(a => a.valor > 0)
    if (!anticipo) borrador.idParaGuardar() // si se cierra la app aquí, al volver se pide revisar que no haya quedado
    const { error } = anticipo
      ? await supabase.rpc('conta_aplicar_egreso', { p_egreso: anticipo.id, p_aplicaciones })
      : await supabase.rpc('conta_registrar_egreso', { p_datos: { ...datosProveedor(proveedor), fecha, cuenta_id: cuenta, valor: sale, notas }, p_aplicaciones })
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    borrador.borrar()
    onListo(anticipo ? 'Anticipo aplicado' : 'Pago contabilizado')
  }

  return (
    <PanelLateral etiqueta="Pago a proveedor" ancho="sm:w-[560px]" onCerrar={onCerrar} encabezado={<>
      <h2 className="text-lg font-semibold text-feisen-texto">{anticipo ? 'Aplicar anticipo' : 'Pagar a un proveedor'}</h2>
      {anticipo && <p className="text-sm text-feisen-texto-2">{numeroCE(anticipo.numero)} · {proveedores.find(p => p.id === proveedor)?.nombre} · disponible {pesos(anticipo.disponible)}</p>}
    </>}>
      <AvisoBorrador borrador={borrador} />
      {!anticipo && <div className="space-y-3">
        <div><span className={etiqueta}>Proveedor</span><Selector opciones={proveedores} valor={proveedor} onCambiar={setProveedor} placeholder="Buscar por nombre o NIT…" vacio="No hay un proveedor con ese nombre" /></div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Valor pagado</span><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={valor}
            onChange={e => { setValor(e.target.value); setAplicado(repartir(leerPesos(e.target.value), pendientes)) }} onBlur={e => setValor(formatoEntrada(leerPesos(e.target.value)))} /></label>
          <label className="block"><span className={etiqueta}>Fecha</span><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></label>
        </div>
        <div><span className={etiqueta}>Salió de</span><Selector opciones={dinero} valor={cuenta} onCambiar={setCuenta} placeholder="Efectivo o banco…" vacio="No está: créalo en Plan de cuentas" /></div>
        <label className="block"><span className={etiqueta}>Notas</span><input className={campo} value={notas} placeholder="Número de transferencia, cheque…" onChange={e => setNotas(e.target.value)} /></label>
      </div>}
      {proveedor && <section>
        <h3 className={etiqueta}>A qué compras se aplica</h3>
        {pendientes.length === 0 ? <p className="text-sm text-feisen-texto-2 py-2">No hay compras por pagar a este proveedor.{anticipo ? '' : ' El pago queda como anticipo.'}</p> : (
          <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">{pendientes.map(p => (
            <li key={p.id} className="py-2 flex items-center gap-3">
              <div className="flex-1 min-w-0 text-sm"><p className="text-feisen-texto">{numeroCP(p.numero)} · se deben {pesos(p.saldo)}</p>
                <p className={`text-xs ${p.vence < hoy() ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{p.factura ? `Factura ${p.factura} · ` : ''}{p.vence < hoy() ? 'venció' : 'vence'} el {fechaCorta(p.vence)}</p></div>
              <input aria-label={`Valor para ${numeroCP(p.numero)}`} className={`${campo} !w-36 text-right tabular-nums ${leerPesos(aplicado[p.id]) > Number(p.saldo) ? '!border-feisen-rojo' : ''}`} inputMode="decimal" placeholder="0" value={aplicado[p.id] || ''}
                onChange={e => setAplicado(a => ({ ...a, [p.id]: e.target.value }))} onBlur={e => setAplicado(a => ({ ...a, [p.id]: formatoEntrada(leerPesos(e.target.value)) }))} />
            </li>))}</ul>)}
        {sale > 0 && <p className={`text-sm pt-2 ${sobra < 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{sobra < 0 ? `Estás aplicando ${pesos(-sobra)} de más.` : sobra > 0 ? `Quedan ${pesos(sobra)} como anticipo.` : 'Se aplica completo.'}</p>}
      </section>}
      <Aviso mensaje={error || errorProveedores} />
      <div className="flex justify-end"><button type="button" className={botonPrincipal} disabled={!listo || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : anticipo ? 'Aplicar' : 'Registrar pago'}</button></div>
    </PanelLateral>
  )
}

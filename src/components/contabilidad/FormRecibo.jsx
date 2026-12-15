import { useEffect, useMemo, useRef, useState } from 'react'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { PanelLateral } from '../shared/ui'
import { Error as Aviso, Selector, botonPrincipal, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos, textoCuenta, useCuentas } from './comun'
import { numeroRC, numeroRM } from '../ventas/comun'
import { esDelErp, useClientes } from '../ventas/clientes'

// Reparte un valor entre las remisiones pendientes, de la más vieja a la más nueva
const repartir = (valor, pendientes) => {
  let queda = valor
  const r = {}
  for (const p of pendientes) {
    const v = Math.round(Math.min(queda, Number(p.saldo)) * 100) / 100
    r[p.id] = v > 0 ? formatoEntrada(v) : ''
    queda = Math.round((queda - Math.max(v, 0)) * 100) / 100
  }
  return r
}

// Dos usos: recibo nuevo (entra dinero), o `favor` = aplicar un saldo a favor que ya se había recibido.
export default function FormRecibo({ terceros, terceroInicial = null, favor = null, onCerrar, onListo }) {
  const { cuentas } = useCuentas()
  const [tercero, setTercero] = useState(favor?.tercero_id || terceroInicial)
  const [fecha, setFecha] = useState(hoy())
  const [cuenta, setCuenta] = useState(null)
  const [valor, setValor] = useState('')
  const [notas, setNotas] = useState('')
  const [pendientes, setPendientes] = useState([])
  const [aplicado, setAplicado] = useState({})
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const repartoRecuperado = useRef(null) // se aplica cuando lleguen las remisiones pendientes

  const borrador = useBorrador({
    clave: favor ? null : `recibo-nuevo:${terceroInicial || ''}`, datos: { tercero, fecha, cuenta, valor, notas, aplicado },
    hayDatos: !!(valor || notas.trim() || cuenta || tercero !== terceroInicial),
    alRecuperar: d => {
      if (d.tercero && d.tercero !== tercero) { repartoRecuperado.current = d.aplicado; setTercero(d.tercero) } else if (pendientes.length) setAplicado(d.aplicado)
      else if (d.tercero) repartoRecuperado.current = d.aplicado
      setFecha(d.fecha); setCuenta(d.cuenta); setValor(d.valor); setNotas(d.notas)
    },
    alDescartar: () => { repartoRecuperado.current = null; setTercero(terceroInicial); setFecha(hoy()); setCuenta(null); setValor(''); setNotas(''); setAplicado({}) },
  })

  useEffect(() => {
    setPendientes([]); setAplicado({})
    if (!tercero || esDelErp(tercero)) { repartoRecuperado.current = null; return } // el que viene de la lista del ERP todavía no tiene remisiones
    let vivo = true
    supabase.from('ventas_cartera').select('*').eq('tercero_id', tercero).gt('saldo', 0).order('vence').order('numero').then(({ data, error }) => {
      if (!vivo) return
      if (error) { setError(mensajeError(error)); return }
      setPendientes(data)
      const previo = repartoRecuperado.current
      repartoRecuperado.current = null
      setAplicado(previo ? Object.fromEntries(data.map(p => [p.id, previo[p.id] ?? ''])) : repartir(favor ? Number(favor.disponible) : leerPesos(valor), data))
    })
    return () => { vivo = false }
    // al cambiar el valor se reparte en el propio campo
  }, [tercero]) // eslint-disable-line react-hooks/exhaustive-deps

  const bancos = useMemo(() => cuentas.filter(c => c.codigo.startsWith('11') && c.acepta_movimiento && c.activa)
    .map(c => ({ id: c.id, texto: textoCuenta(c), detalle: [c.banco, c.numero_cuenta_banco].filter(Boolean).join(' · ') || undefined })), [cuentas])
  const { opciones: clientes, asegurar, cargando: cargandoClientes, error: errorClientes } = useClientes(terceros, tercero)
  const entra = favor ? Number(favor.disponible) : leerPesos(valor)
  const suma = Math.round(pendientes.reduce((s, p) => s + leerPesos(aplicado[p.id]), 0) * 100) / 100
  const sobra = Math.round((entra - suma) * 100) / 100
  const pasada = pendientes.find(p => leerPesos(aplicado[p.id]) > Number(p.saldo) + 0.001)
  const listo = tercero && entra > 0 && sobra >= 0 && !pasada && (favor ? suma > 0 : cuenta && fecha)

  const guardar = async () => {
    setTrabajando(true); setError('')
    const p_aplicaciones = pendientes.map(p => ({ remision_id: p.id, valor: leerPesos(aplicado[p.id]) })).filter(a => a.valor > 0)
    if (!favor) borrador.idParaGuardar() // si se cierra la app aquí, al volver se pide revisar que no haya quedado
    let p_tercero
    try { p_tercero = (await asegurar(tercero)).id } catch (e) { setTrabajando(false); setError(mensajeError(e)); return }
    const { error } = favor
      ? await supabase.rpc('ventas_aplicar_recibo', { p_recibo: favor.id, p_aplicaciones })
      : await supabase.rpc('ventas_registrar_recibo', { p_tercero, p_fecha: fecha, p_cuenta: cuenta, p_valor: entra, p_aplicaciones, p_notas: notas })
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    borrador.borrar()
    onListo(favor ? 'Saldo a favor aplicado' : 'Recibo de caja contabilizado')
  }

  return (
    <PanelLateral etiqueta="Recibo de caja" ancho="sm:w-[560px]" onCerrar={onCerrar} encabezado={<>
      <h2 className="text-lg font-semibold text-feisen-texto">{favor ? 'Aplicar saldo a favor' : 'Nuevo recibo de caja'}</h2>
      {favor && <p className="text-sm text-feisen-texto-2">{numeroRC(favor.numero)} · {terceros.find(t => t.id === favor.tercero_id)?.nombre} · disponible {pesos(favor.disponible)}</p>}
    </>}>
      <AvisoBorrador borrador={borrador} />
      {!favor && <div className="space-y-3">
        <div><span className={etiqueta}>Cliente</span><Selector opciones={clientes} valor={tercero} onCambiar={setTercero} placeholder="Buscar cliente…" vacio={cargandoClientes ? 'Cargando clientes…' : 'No hay un cliente con ese nombre'} /></div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Valor recibido</span><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={valor}
            onChange={e => { setValor(e.target.value); setAplicado(repartir(leerPesos(e.target.value), pendientes)) }} onBlur={e => setValor(formatoEntrada(leerPesos(e.target.value)))} /></label>
          <label className="block"><span className={etiqueta}>Fecha</span><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></label>
        </div>
        <div><span className={etiqueta}>Entró a</span><Selector opciones={bancos} valor={cuenta} onCambiar={setCuenta} placeholder="Efectivo o banco…" vacio="No está: créalo en Plan de cuentas" /></div>
        <label className="block"><span className={etiqueta}>Notas</span><input className={campo} value={notas} placeholder="Número de consignación, cheque…" onChange={e => setNotas(e.target.value)} /></label>
      </div>}
      {tercero && <section>
        <h3 className={etiqueta}>A qué remisiones se aplica</h3>
        {pendientes.length === 0 ? <p className="text-sm text-feisen-texto-2 py-2">El cliente no debe ninguna remisión.{favor ? '' : ' El pago queda como saldo a favor.'}</p> : (
          <ul className="divide-y divide-feisen-borde-suave border-y border-feisen-borde-suave">{pendientes.map(p => (
            <li key={p.id} className="py-2 flex items-center gap-3">
              <div className="flex-1 min-w-0 text-sm"><p className="text-feisen-texto">{numeroRM(p.numero)} · debe {pesos(p.saldo)}</p>
                <p className={`text-xs ${p.vence < hoy() ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{p.vence < hoy() ? 'Venció' : 'Vence'} el {fechaCorta(p.vence)}</p></div>
              <input aria-label={`Valor para ${numeroRM(p.numero)}`} className={`${campo} !w-36 text-right tabular-nums ${leerPesos(aplicado[p.id]) > Number(p.saldo) ? '!border-feisen-rojo' : ''}`} inputMode="decimal" placeholder="0" value={aplicado[p.id] || ''}
                onChange={e => setAplicado(a => ({ ...a, [p.id]: e.target.value }))} onBlur={e => setAplicado(a => ({ ...a, [p.id]: formatoEntrada(leerPesos(e.target.value)) }))} />
            </li>))}</ul>)}
        {entra > 0 && <p className={`text-sm pt-2 ${sobra < 0 ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{sobra < 0 ? `Estás aplicando ${pesos(-sobra)} de más.` : sobra > 0 ? `Quedan ${pesos(sobra)} como saldo a favor.` : 'Se aplica completo.'}</p>}
      </section>}
      <Aviso mensaje={error || errorClientes} />
      <div className="flex justify-end"><button type="button" className={botonPrincipal} disabled={!listo || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : favor ? 'Aplicar' : 'Registrar recibo'}</button></div>
    </PanelLateral>
  )
}

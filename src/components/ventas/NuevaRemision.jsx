import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useBorradorForm } from '../../hooks/useBorrador'
import { fetchAllPages } from '../../utils/fetchAllPages'
import AvisoBorrador from '../shared/AvisoBorrador'
import { FileDown } from '../shared/iconos'
import { Cargando, Error as Aviso, Selector, campo, fechaCorta, hoy, mensajeError, pesos } from '../contabilidad/comun'
import { accionFina, accionPrincipal, rotulo } from '../contabilidad/DetalleFino'
import VentanaRegistro, { Campo, Registrado } from '../contabilidad/VentanaRegistro'
import { leerCantidad, numeroCT, numeroRM, subtotalLinea, sumarDias, textoCantidad } from './comun'
import { esFlete, listoPorLinea } from './AprobarConOF'
import { CAMPOS_REMISION } from './Remisiones'
import { descargarRemision } from './descargarPDF'
import { formatoOF } from '../of/shared/formatters'

// ¿Qué sale hoy? Se escoge la cotización aprobada que tiene algo por entregar y cuánto sale de cada producto.
// Se abre desde Remisiones o desde la cotización (?cotizacion=id).
const redondo = n => Math.round(n * 100) / 100
const conFaltantes = c => {
  const salio = {}
  for (const r of c.ventas_remisiones) if (r.estado === 'contabilizada') for (const l of r.ventas_remision_lineas) salio[l.cotizacion_linea_id] = (salio[l.cotizacion_linea_id] || 0) + Number(l.cantidad)
  const lineas = [...c.ventas_cotizacion_lineas].sort((a, b) => a.orden - b.orden).map(l => ({
    ...l, cantidad: Number(l.cantidad), precio: Number(l.precio_unitario), descuento: Number(l.descuento), producto: l.of_producto?.nombre,
    despachado: salio[l.id] || 0, falta: redondo(Number(l.cantidad) - (salio[l.id] || 0)),
  }))
  return { ...c, lineas, pendiente: lineas.reduce((s, l) => s + subtotalLinea(Math.max(0, l.falta), l.precio, l.descuento), 0) }
}

export default function NuevaRemision() {
  const [params, setParams] = useSearchParams()
  const id = params.get('cotizacion')
  const [cots, setCots] = useState(null)
  const [orden, setOrden] = useState(undefined)     // undefined = todavía no se sabe; null = no tiene OF
  const [error, setError] = useState('')
  const [hecha, setHecha] = useState(null)          // { id, numero }
  const [bajando, setBajando] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_cotizaciones')
      .select('id, numero, fecha, cliente:conta_terceros(nombre, numero_documento), ventas_cotizacion_lineas(*, of_producto:of_productos(nombre)), ventas_remisiones(estado, ventas_remision_lineas(cotizacion_linea_id, cantidad))')
      .eq('estado', 'aprobada').is('motivo_cierre', null).order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setCots((data || []).map(conFaltantes).filter(c => c.lineas.some(l => l.falta > 0)))
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    setOrden(undefined)
    if (!id) return
    let vivo = true
    supabase.from('ordenes_fabricacion').select('*, items_of(*)').eq('cotizacion_id', id).eq('cancelada', false).maybeSingle()
      .then(({ data, error }) => { if (!vivo) return; if (error) setError(mensajeError(error)); else setOrden(data) })
    return () => { vivo = false }
  }, [id])

  const cot = cots?.find(c => c.id === id)
  const escoger = v => { setError(''); setParams(v ? { cotizacion: v } : {}, { replace: true }) }
  const pdf = async () => {
    setBajando(true); setError('')
    try {
      const { data, error } = await supabase.from('ventas_remisiones').select(CAMPOS_REMISION).eq('id', hecha.id).single()
      if (error) throw error
      await descargarRemision(data)
    } catch (e) { setError(mensajeError(e)) }
    setBajando(false)
  }

  return (
    <VentanaRegistro volver="/contabilidad/remisiones" lista="Remisiones" titulo="Nueva remisión" detalle={!hecha && 'Queda contabilizada de una vez: le suma la deuda al cliente y registra la venta.'}>
      <Aviso mensaje={error} />
      {hecha ? (
        <Registrado titulo={`${hecha.numero ? numeroRM(hecha.numero) : 'Remisión'} contabilizada`} detalle={hecha.detalle}>
          <button type="button" className={accionFina} onClick={() => { setHecha(null); escoger(null); setCots(null); cargar() }}>Hacer otra</button>
          <Link className={accionFina} to={`/contabilidad/remisiones?ver=${hecha.id}`}>Ver remisión</Link>
          <button type="button" className={accionPrincipal} disabled={bajando} onClick={pdf}><FileDown size={16} /> {bajando ? 'Un momento…' : 'Descargar PDF'}</button>
        </Registrado>
      ) : !cots ? <Cargando /> : cots.length === 0 && !error ? (
        <p className="py-10 text-center text-sm text-feisen-texto-2">No hay nada por despachar. La remisión sale de una <Link className="text-feisen-azul" to="/ventas/cotizaciones">cotización</Link> aprobada: aprueba una y vuelve aquí.</p>
      ) : <>
        <div className="max-w-xl"><span className={`${rotulo} mb-1`}>Cotización aprobada</span>
          <Selector valor={cot ? id : null} onCambiar={escoger} placeholder="Buscar por cliente o número…" vacio="No hay una cotización aprobada con ese nombre y algo por despachar"
            opciones={cots.map(c => ({ id: c.id, texto: `${numeroCT(c.numero)} · ${c.cliente?.nombre || '—'}`, detalle: `${fechaCorta(c.fecha)} · por despachar ${pesos(c.pendiente)}` }))} /></div>
        {id && !cot && !error && <p className="text-[13px] text-amber-700">Esa cotización no tiene nada por despachar. Escoge otra.</p>}
        {cot && (orden === undefined ? !error && <Cargando /> : <FormRemision key={id} cot={cot} orden={orden} alHacer={setHecha} />)}
      </>}
    </VentanaRegistro>
  )
}

const COLUMNAS = 'lg:grid-cols-[minmax(0,1fr)_70px_70px_70px_100px_90px_120px]'

function FormRemision({ cot, orden, alHacer }) {
  const lineas = cot.lineas.filter(l => l.falta > 0)
  const listo = listoPorLinea(cot.lineas, orden)    // unidades hechas en la OF que no han salido; null si no hay OF
  const [fecha, setFecha] = useState(hoy())
  const [plazo, setPlazo] = useState('0')
  const [notas, setNotas] = useState('')
  const [cant, setCant] = useState(() => Object.fromEntries(lineas.map(l => [l.id, listo?.[l.id] ? textoCantidad(listo[l.id]) : ''])))
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const borrador = useBorradorForm({
    clave: `remision:${cot.id}`, form: { fecha, plazo, notas, cant }, base: JSON.stringify(lineas.map(l => [l.id, l.falta, listo?.[l.id]])),
    setForm: d => { setFecha(d.fecha); setPlazo(d.plazo); setNotas(d.notas); setCant(c => Object.fromEntries(Object.keys(c).map(k => [k, d.cant[k] ?? c[k]]))) },
  })
  const sale = l => leerCantidad(cant[l.id])
  const valor = l => subtotalLinea(sale(l), l.precio, l.descuento)
  const total = lineas.reduce((s, l) => s + valor(l), 0)
  const pasada = lineas.find(l => sale(l) > l.falta)
  // Más de lo que la planta tiene hecho: se avisa, no se bloquea (pudo faltar registrar la fabricación)
  const sinHacer = l => !!listo && !esFlete(l.producto) && sale(l) > listo[l.id] && sale(l) <= l.falta
  const quedan = lineas.filter(l => l.falta > sale(l))
  const dias = Math.max(0, parseInt(plazo, 10) || 0)
  const vence = fecha ? sumarDias(fecha, dias) : ''
  const entrega = quedan.length ? `Entrega parcial. Queda pendiente: ${quedan.map(l => `${textoCantidad(l.falta - sale(l))} × ${l.producto || l.descripcion}`).join(', ')}.` : 'Con esta remisión el pedido queda completo.'
  const falta = !fecha ? 'Escribe la fecha.' : pasada ? `De ${pasada.producto || pasada.descripcion} solo faltan ${textoCantidad(pasada.falta)}.` : total <= 0 ? 'Escribe cuánto sale hoy.' : ''

  const hacer = async () => {
    setTrabajando(true); setError('')
    borrador.idParaGuardar() // si se cierra la ventana aquí, al volver se pide revisar que no haya quedado
    const { data: id, error } = await supabase.rpc('ventas_remisionar', {
      p_cotizacion: cot.id, p_fecha: fecha, p_vence: vence, p_notas: notas,
      p_lineas: lineas.map(l => ({ linea_id: l.id, cantidad: sale(l) })).filter(l => l.cantidad > 0),
    })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    borrador.borrar()
    const { data } = await supabase.from('ventas_remisiones').select('numero').eq('id', id).maybeSingle()
    alHacer({ id, numero: data?.numero, detalle: `${cot.cliente?.nombre || ''} · ${pesos(total)}. ${entrega}` })
  }

  const num = 'hidden lg:block text-right tabular-nums text-feisen-texto-2'
  return <>
    <AvisoBorrador borrador={borrador} />
    <div className="grid grid-cols-2 sm:grid-cols-[180px_140px] gap-4">
      <Campo titulo="Fecha"><input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
      <Campo titulo="Plazo (días)" ayuda={dias ? `Vence el ${fechaCorta(vence)}` : 'De contado'}><input className={campo} inputMode="numeric" value={plazo} onFocus={e => e.target.select()} onChange={e => setPlazo(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Campo>
    </div>

    <section>
      <div className={`grid grid-cols-[minmax(0,1fr)_auto] ${COLUMNAS} gap-x-4 items-end pb-2 border-b border-feisen-borde-suave`}>
        <span className={rotulo}>Producto</span>
        {['Pedido', 'Ya salió', 'Falta'].map(t => <span key={t} className={`${rotulo} !hidden lg:!block text-right`}>{t}</span>)}
        <span className={`${rotulo} !hidden lg:!block text-right`}>{listo && 'Hechas sin salir'}</span>
        <span className={`${rotulo} text-right`}>Sale hoy</span>
        <span className={`${rotulo} !hidden lg:!block text-right`}>Valor</span>
      </div>
      <ul className="divide-y divide-feisen-borde-suave text-[13px] text-feisen-texto">{lineas.map(l => (
        <li key={l.id} className={`grid grid-cols-[minmax(0,1fr)_88px] ${COLUMNAS} gap-x-4 items-center py-3`}>
          <div className="min-w-0"><p className="break-words">{l.descripcion}</p>
            <p className="lg:hidden mt-0.5 text-xs text-feisen-texto-2 tabular-nums">Faltan {textoCantidad(l.falta)} de {textoCantidad(l.cantidad)}{listo && !esFlete(l.producto) && ` · hechas sin salir: ${textoCantidad(listo[l.id])}`}</p>
            {sinHacer(l) && <p className="mt-0.5 text-xs text-amber-700">La {formatoOF(orden.numero)} no tiene tantas hechas. Revisa antes de cobrarlas.</p>}</div>
          <span className={num}>{textoCantidad(l.cantidad)}</span><span className={num}>{textoCantidad(l.despachado)}</span><span className={num}>{textoCantidad(l.falta)}</span>
          <span className={num}>{listo && !esFlete(l.producto) ? textoCantidad(listo[l.id]) : ''}</span>
          <input aria-label={`Cantidad que sale de ${l.descripcion}`} className={`${campo} text-right tabular-nums ${sale(l) > l.falta ? '!border-feisen-rojo' : ''}`} inputMode="decimal" placeholder="0" value={cant[l.id]} onFocus={e => e.target.select()} onChange={e => setCant(c => ({ ...c, [l.id]: e.target.value }))} />
          <span className={`${num} !text-feisen-texto`}>{pesos(valor(l))}</span>
        </li>))}</ul>
      <div className="flex items-baseline justify-between gap-4 pt-3 border-t border-feisen-borde">
        <button type="button" className={`${accionFina} !text-feisen-azul`} onClick={() => setCant(Object.fromEntries(lineas.map(l => [l.id, textoCantidad(l.falta)])))}>Sale todo lo que falta</button>
        <p className="tabular-nums text-feisen-texto"><span className="text-[13px] text-feisen-texto-2 mr-3">Total</span><span className="text-xl font-normal tracking-tight">{pesos(total)}</span></p>
      </div>
    </section>

    <Campo titulo="Notas"><textarea rows={2} className={campo} value={notas} placeholder="Referencias, color, orden de compra… (salen en el PDF)" onChange={e => setNotas(e.target.value)} /></Campo>
    <Aviso mensaje={error} />
    <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-3 pt-4 border-t border-feisen-borde-suave">
      <p className={`mr-auto text-[13px] ${pasada ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta || entrega}</p>
      <button type="button" className={accionPrincipal} disabled={trabajando || !!falta} onClick={hacer}>{trabajando ? 'Contabilizando…' : 'Hacer remisión'}</button>
    </div>
  </>
}

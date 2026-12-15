// Aprobar la cotización y crear su orden de fabricación en el mismo paso (2026-12-15).
// La cotización ya trae cliente, productos y cantidades; aquí solo se completa lo que la planta necesita.
// Las reglas viven en la base: supabase/migraciones/2026-12-15_cotizacion_aprobada_crea_of.sql
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../shared/Modal'
import AvisoBorrador from '../shared/AvisoBorrador'
import { useBorradorForm } from '../../hooks/useBorrador'
import { Cargando, Error as Aviso, botonPrincipal, campo, etiqueta, formatoEntrada, hoy, leerPesos, mensajeError } from '../contabilidad/comun'
import { CENTRO_NOMBRE, TRANSPORTE_NOMBRE, formatoOF } from '../of/shared/formatters'
import { SelectorMotor, cargarMotoresFeisen } from '../of/shared/motoresOF'
import { leerCantidad, numeroCT, subtotalLinea, textoCantidad } from './comun'
import { motorDeBodega } from './motorDeBodega'

export const esFlete = nombre => (nombre || '').trim().toUpperCase() === 'FLETE'
export const ofEmpezada = orden => !!orden && orden.items_of.some(i => Number(i.producido) > 0 || Number(i.entregado) > 0)

// Productos cuya cantidad no es la misma en la cotización y en la OF: ["MEZCLADORA: 3 en la cotización, 1 en la OF"]
export function diferenciasConOF(lineas, orden) {
  if (!orden) return []
  const sumar = (filas, nombre) => filas.reduce((m, f) => ({ ...m, [nombre(f)]: (m[nombre(f)] || 0) + leerCantidad(f.cantidad) }), {})
  const cot = sumar(lineas.filter(l => l.producto && !esFlete(l.producto)), l => l.producto), of = sumar(orden.items_of, i => i.producto)
  return [...new Set([...Object.keys(cot), ...Object.keys(of)])].filter(p => (cot[p] || 0) !== (of[p] || 0))
    .map(p => `${p}: ${textoCantidad(cot[p])} en la cotización, ${textoCantidad(of[p])} en la OF`)
}

const porProducto = (filas, nombre, cant) => filas.reduce((m, f) => ({ ...m, [nombre(f)]: (m[nombre(f)] || 0) + Number(cant(f) || 0) }), {})

// Cuánto de cada línea está hecho en la OF y todavía no ha salido en una remisión: { linea.id: cantidad }. null = no hay OF.
// lineas traen `producto`, `despachado` y `falta`. Si un producto está en dos líneas, se reparte en orden.
export function listoPorLinea(lineas, orden) {
  if (!orden) return null
  const libre = porProducto(orden.items_of, i => i.producto, i => i.producido)
  for (const l of lineas) if (l.producto in libre) libre[l.producto] -= l.despachado
  return Object.fromEntries(lineas.map(l => {
    const n = Math.round(Math.max(0, Math.min(l.falta, libre[l.producto] || 0)) * 100) / 100
    if (l.producto in libre) libre[l.producto] -= n
    return [l.id, n]
  }))
}

// La remisión y la entrega en la OF se registran por separado: aquí se ve si alguna se quedó sin hacer
export function entregasSinCuadrar(lineas, orden, cerrada) {
  if (!orden) return []
  const rem = porProducto(lineas.filter(l => l.producto && !esFlete(l.producto)), l => l.producto, l => l.despachado)
  const ent = porProducto(orden.items_of, i => i.producto, i => i.entregado), pedido = porProducto(orden.items_of, i => i.producto, i => i.cantidad)
  return [...new Set([...Object.keys(rem), ...Object.keys(ent)])].flatMap(p => {
    const r = rem[p] || 0, e = ent[p] || 0
    return [
      r > e && `${p}: falta registrar en la OF la entrega de ${textoCantidad(r - e)}.`,
      e > r && `${p}: la OF dice que ya salieron ${textoCantidad(e - r)} sin remisión.`,
      cerrada && (pedido[p] || 0) > r && `${p}: la OF sigue por ${textoCantidad(pedido[p])} y el pedido se cerró en ${textoCantidad(r)}. Ajústala en Órdenes.`,
    ].filter(Boolean)
  })
}

// lineas: las de la cotización guardada, con `producto` (nombre en el ERP) y `motor` (descripción del motor cotizado)
export default function AprobarConOF({ cotizacion, cliente, lineas, orden, onCerrar, onListo }) {
  const empezada = ofEmpezada(orden)
  const deOF = useMemo(() => lineas.filter(l => l.producto && !esFlete(l.producto)), [lineas])
  const [motores, setMotores] = useState([])
  const [historia, setHistoria] = useState({}) // producto → { centro, colores } según las OF anteriores
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  useEffect(() => {
    if (empezada) { setForm({}); return }
    let vivo = true
    const nombres = [...new Set(deOF.map(l => l.producto))]
    Promise.all([
      cargarMotoresFeisen(),
      supabase.from('items_of').select('producto, color, centro_costo').in('producto', nombres).order('created_at', { ascending: false }).limit(500),
    ]).then(([mot, { data }]) => {
      if (!vivo) return
      const h = {}
      for (const n of nombres) {
        const filas = (data || []).filter(f => f.producto === n)
        const masUsados = k => { const c = {}; filas.forEach(f => { if (f[k] && f[k] !== '-') c[f[k]] = (c[f[k]] || 0) + 1 }); return Object.keys(c).sort((a, b) => c[b] - c[a]) }
        h[n] = { centro: masUsados('centro_costo')[0] || '', colores: masUsados('color').slice(0, 8) }
      }
      const libres = [...(orden?.items_of || [])] // al actualizar una OF, cada línea arranca con lo que ya se le había puesto
      const fletes = lineas.filter(l => esFlete(l.producto)).reduce((s, l) => s + subtotalLinea(leerCantidad(l.cantidad), leerPesos(l.precio), leerCantidad(l.descuento)), 0)
      const f = {
        fecha_promesa: orden?.fecha_promesa || '', transporte: orden?.transporte || '', nombre_transportadora: orden?.nombre_transportadora || '',
        valor_flete: formatoEntrada(orden?.valor_flete ?? (fletes || null)), ciudad: orden?.ciudad || cliente?.ciudad || '',
        direccion: orden ? orden.direccion || '' : cliente?.direccion || '', contacto: orden ? orden.contacto || '' : cliente?.telefono || '', notas: orden?.notas || '',
        lineas: Object.fromEntries(deOF.map(l => {
          const i = libres.findIndex(x => x.producto === l.producto)
          const it = i >= 0 ? libres.splice(i, 1)[0] : null
          const sugerido = l.motor ? motorDeBodega(l.motor, mot) : null
          return [l.id, {
            color: it && it.color !== '-' ? it.color : '', centro_costo: it?.centro_costo || h[l.producto].centro,
            motor: l.motor ? 'feisen' : it && it.motor !== 'feisen' ? it.motor || '' : '', motor_item_id: (l.motor && (it?.motor_item_id || sugerido?.id)) || null,
            detalle: it ? it.detalle || '' : '', hecha: false, hecho: '',
          }]
        })),
      }
      setMotores(mot); setHistoria(h); setForm(f)
    }).catch(e => vivo && setError(mensajeError(e)))
    return () => { vivo = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const titulo = `Aprobar ${numeroCT(cotizacion.numero)}`
  if (!form) return <Modal titulo={titulo} onCerrar={onCerrar}>{error ? <Aviso mensaje={error} /> : <Cargando />}</Modal>
  return <Formulario {...{ titulo, cotizacion, deOF, orden, empezada, motores, historia, form, setForm, error, setError, trabajando, setTrabajando, onCerrar, onListo }} />
}

function Formulario({ titulo, cotizacion, deOF, orden, empezada, motores, historia, form, setForm, error, setError, trabajando, setTrabajando, onCerrar, onListo }) {
  const borrador = useBorradorForm({ clave: empezada ? null : `aprobar-cotizacion:${cotizacion.id}:${cotizacion.updated_at}`, form, setForm }) // si la cotización cambia, sus líneas son otras: arranca de cero
  const poner = cambio => setForm(f => ({ ...f, ...cambio }))
  const ponerLinea = (id, cambio) => setForm(f => ({ ...f, lineas: { ...f.lineas, [id]: { ...f.lineas[id], ...cambio } } }))
  const hecho = l => { const d = form.lineas[l.id]; return !d.hecha ? 0 : leerCantidad(l.cantidad) === 1 ? 1 : leerCantidad(d.hecho) }

  const problemas = []
  if (!empezada) {
    if (!form.fecha_promesa) problemas.push('Escribe la fecha de promesa.')
    else if (form.fecha_promesa < hoy()) problemas.push('La fecha de promesa ya pasó.')
    if (!form.transporte) problemas.push('Escoge el transporte.')
    if (!form.ciudad.trim()) problemas.push('Escribe la ciudad de destino.')
    for (const l of deOF) {
      const d = form.lineas[l.id]
      if (!d.centro_costo) problemas.push(`Escoge el área que fabrica ${l.producto}.`)
      if (!d.motor) problemas.push(`Indica si ${l.producto} lleva motor.`)
      if (d.motor === 'feisen' && !d.motor_item_id) problemas.push(`Elige cuál motor lleva ${l.producto}.`)
      if (d.hecha && (hecho(l) <= 0 || hecho(l) > leerCantidad(l.cantidad))) problemas.push(`${l.producto}: las ya hechas van de 1 a ${l.cantidad}.`)
    }
  }

  const aprobar = async () => {
    setTrabajando(true); setError('')
    const { lineas: ls, valor_flete, ...cab } = form
    const { data, error } = await supabase.rpc('ventas_aprobar_con_of', {
      p_cotizacion: cotizacion.id,
      p_of: empezada ? {} : { ...cab, nombre_transportadora: cab.transporte === 'transportadora' ? cab.nombre_transportadora : '', valor_flete: cab.transporte === 'propio_cliente' ? '' : leerPesos(valor_flete) || '' },
      p_lineas: empezada ? [] : deOF.map(l => {
        const d = ls[l.id]
        return { linea_id: l.id, color: d.color, centro_costo: d.centro_costo, motor: d.motor, motor_item_id: d.motor === 'feisen' ? d.motor_item_id : null, detalle: d.detalle, hecho: hecho(l) }
      }),
    })
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    borrador.borrar()
    onListo(data)
  }
  const pie = texto => <>
    <Aviso mensaje={error} />
    {problemas.length > 0 && <p className="text-xs text-amber-700">{problemas[0]}{problemas.length > 1 ? ` (y ${problemas.length - 1} más)` : ''}</p>}
    <button type="button" className={`${botonPrincipal} w-full justify-center min-h-[44px]`} disabled={trabajando || problemas.length > 0} onClick={aprobar}>{trabajando ? 'Un momento…' : texto}</button>
  </>

  if (empezada) return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <div className="space-y-4">
        <p className="text-sm text-feisen-texto">La {formatoOF(orden.numero)} ya tiene productos fabricados o despachados, así que no se cambia sola.</p>
        {diferenciasConOF(deOF, orden).map(d => <p key={d} className="text-sm text-amber-700">{d}</p>)}
        {pie('Aprobar')}
      </div>
    </Modal>
  )
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <div className="space-y-5">
        <AvisoBorrador borrador={borrador} />
        <p className="text-sm text-feisen-texto-2">{orden ? `Actualiza la ${formatoOF(orden.numero)} para que quede igual a la cotización.` : 'Crea la orden de fabricación de una vez. Completa lo que la planta necesita.'}</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Fecha de promesa</span><input type="date" min={hoy()} className={campo} value={form.fecha_promesa} onChange={e => poner({ fecha_promesa: e.target.value })} /></label>
          <label className="block"><span className={etiqueta}>Ciudad de destino</span><input className={campo} value={form.ciudad} onChange={e => poner({ ciudad: e.target.value })} /></label>
          <label className="block sm:col-span-2"><span className={etiqueta}>Transporte</span>
            <select className={campo} value={form.transporte} onChange={e => poner({ transporte: e.target.value })}><option value="" disabled>Escoger…</option>{Object.entries(TRANSPORTE_NOMBRE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          {form.transporte === 'transportadora' && <label className="block"><span className={etiqueta}>Transportadora (opcional)</span><input className={campo} value={form.nombre_transportadora} onChange={e => poner({ nombre_transportadora: e.target.value })} /></label>}
          {form.transporte && form.transporte !== 'propio_cliente' && <label className="block"><span className={etiqueta}>Valor del flete (opcional)</span><input className={`${campo} text-right tabular-nums`} inputMode="numeric" value={form.valor_flete} onChange={e => poner({ valor_flete: e.target.value })} onBlur={e => poner({ valor_flete: formatoEntrada(leerPesos(e.target.value) || null) })} /></label>}
          <label className="block sm:col-span-2"><span className={etiqueta}>Dirección</span><input className={campo} value={form.direccion} onChange={e => poner({ direccion: e.target.value })} /></label>
          <label className="block sm:col-span-2"><span className={etiqueta}>Contacto</span><input className={campo} value={form.contacto} onChange={e => poner({ contacto: e.target.value })} /></label>
        </div>

        {deOF.map(l => {
          const d = form.lineas[l.id], una = leerCantidad(l.cantidad) === 1
          return (
            <section key={l.id} className="border-t border-feisen-borde pt-4 space-y-3">
              <h4 className="text-sm font-semibold text-feisen-texto">{l.producto} <span className="font-normal text-feisen-texto-2 whitespace-nowrap">× {l.cantidad}</span></h4>
              <div className="flex items-center justify-between gap-3 min-h-[44px]">
                <label className="flex items-center gap-2 text-sm text-feisen-texto min-h-[44px] cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 accent-feisen-azul" checked={d.hecha} onChange={e => ponerLinea(l.id, { hecha: e.target.checked, hecho: d.hecho || l.cantidad })} />
                  Ya está hecho
                </label>
                {d.hecha && !una && <label className="flex items-center gap-2 text-sm text-feisen-texto-2"><input aria-label={`Unidades ya hechas de ${l.producto}`} className={`${campo} !w-20 text-right tabular-nums`} inputMode="decimal" value={d.hecho} onFocus={e => e.target.select()} onChange={e => ponerLinea(l.id, { hecho: e.target.value })} /> de {l.cantidad}</label>}
              </div>
              {d.hecha && <p className="text-xs text-feisen-texto-2 !mt-0">Sale en la OF como listo para despacho.</p>}
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block"><span className={etiqueta}>Color</span><input className={campo} list={`colores-${l.id}`} value={d.color} onChange={e => ponerLinea(l.id, { color: e.target.value })} />
                  <datalist id={`colores-${l.id}`}>{(historia[l.producto]?.colores || []).map(c => <option key={c} value={c} />)}</datalist></label>
                <label className="block"><span className={etiqueta}>Área que lo fabrica</span>
                  <select className={campo} value={d.centro_costo} onChange={e => ponerLinea(l.id, { centro_costo: e.target.value })}><option value="" disabled>Escoger…</option>{Object.entries(CENTRO_NOMBRE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              </div>
              <div><span className={etiqueta}>¿Lleva motor?</span>
                {l.motor && <p className="text-xs text-feisen-texto-2 mb-1.5">Cotizado: {l.motor}</p>}
                <SelectorMotor motor={d.motor} setMotor={m => ponerLinea(l.id, { motor: m })} motorItemId={d.motor_item_id} setMotorItemId={id => ponerLinea(l.id, { motor_item_id: id })} motores={motores} cantidad={l.cantidad} />
              </div>
              <label className="block"><span className={etiqueta}>Detalle (opcional)</span><input className={campo} value={d.detalle} placeholder="Ej.: con parrilla adicional" onChange={e => ponerLinea(l.id, { detalle: e.target.value })} /></label>
            </section>
          )
        })}

        <label className="block border-t border-feisen-borde pt-4"><span className={etiqueta}>Notas para la planta (opcional)</span><textarea rows={2} className={campo} value={form.notas} onChange={e => poner({ notas: e.target.value })} /></label>
        {pie(orden ? `Aprobar y actualizar la ${formatoOF(orden.numero)}` : 'Aprobar y crear la OF')}
      </div>
    </Modal>
  )
}

// Alistar despachos (Angie, 19/12/2026, modelo C: "agenda de la semana").
// Para el jefe de planta y los jefes de área: lo que sale cada día según la fecha de entrega de
// la OF, para que dejen fabricado desde el día anterior y no se les pase nada. Un toque en el
// círculo registra como fabricado todo lo que falta (el mismo registro de la ventana "Registrar
// fabricación": of_producciones, y el trigger suma a items_of.producido). Si se toca por error,
// otro toque lo deshace con una reversión. Tocando la cantidad se registra solo una parte.
// Estilo fino de las listas (ver ListaFina): letra 13 px, líneas delgadas, rojo solo en lo atrasado.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { hoyColombia, sumarHabiles, esHabil } from '../../utils/diasHabiles'
import { formatoOF, CENTRO_NOMBRE } from './shared/formatters'
import { useAutoRefrescar } from './shared/useAutoRefrescar'
import { Check } from '../shared/iconos'
import Spinner from '../shared/Spinner'

const DIAS_ADELANTE = 5 // hábiles, además de hoy
const fechaLarga = iso => {
  const t = new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const fechaCorta = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '')
const horaCorta = d => d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
const num = n => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 })

export default function AlistarDespachos() {
  const { perfil, esAdmin, esComercial, esJefeArea, centroCosto } = useAuth()
  const puedeMarcar = esAdmin || esComercial || esJefeArea
  const [items, setItems] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [area, setArea] = useState(null)        // filtro de área para quien ve todas
  const [marcados, setMarcados] = useState({})  // item id → { cantidad, hora }: lo marcado aquí, se puede deshacer
  const [ocupado, setOcupado] = useState(null)  // item id guardándose
  const [parcial, setParcial] = useState(null)  // { id, valor }

  const hoy = hoyColombia()
  const limite = sumarHabiles(DIAS_ADELANTE, hoy)

  useEffect(() => { cargar().finally(() => setCargando(false)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefrescar(() => cargar())

  async function cargar() {
    const { data, error: e } = await fetchAllPages((d, h) => supabase.from('ordenes_fabricacion')
      .select('id, numero, fecha_promesa, items_of(id, producto, color, cantidad, producido, entregado, centro_costo)')
      .eq('cancelada', false).lte('fecha_promesa', limite).order('numero').range(d, h))
    if (e) { setError('No se pudieron cargar las órdenes: ' + e.message); return }
    setError('')
    const filas = []
    for (const o of data || []) {
      for (const it of o.items_of || []) {
        if (esJefeArea && it.centro_costo !== centroCosto) continue
        const falta = Number(it.cantidad) - Number(it.producido)
        if (Number(it.entregado) >= Number(it.cantidad)) continue        // ya despachado
        if (o.fecha_promesa < hoy && falta <= 0) continue                 // atrasado pero ya fabricado: es de despacho
        filas.push({ ...it, falta, fecha: o.fecha_promesa, of: o.numero })
      }
    }
    setItems(filas)
  }

  async function registrar(it, cantidad) {
    if (!(cantidad > 0) || ocupado) return
    setOcupado(it.id); setError('')
    const { error: e } = await supabase.from('of_producciones').insert({ item_id: it.id, fecha: hoy, cantidad, registrado_por: perfil.id })
    setOcupado(null)
    if (e) { setError(`No se pudo registrar ${it.producto}: ${e.message}`); return }
    setItems(xs => xs.map(x => x.id === it.id ? { ...x, producido: Number(x.producido) + cantidad, falta: x.falta - cantidad } : x))
    setMarcados(m => ({ ...m, [it.id]: { cantidad: (m[it.id]?.cantidad || 0) + cantidad, hora: new Date() } }))
  }

  async function deshacer(it) {
    const m = marcados[it.id]
    if (!m || ocupado) return
    setOcupado(it.id); setError('')
    const { error: e } = await supabase.from('of_producciones').insert({
      item_id: it.id, fecha: hoy, cantidad: m.cantidad, tipo: 'reversion', motivo: 'Desmarcado en Alistar despachos', registrado_por: perfil.id,
    })
    setOcupado(null)
    if (e) { setError(`No se pudo deshacer ${it.producto}: ${e.message}`); return }
    setItems(xs => xs.map(x => x.id === it.id ? { ...x, producido: Number(x.producido) - m.cantidad, falta: x.falta + m.cantidad } : x))
    setMarcados(ms => { const n = { ...ms }; delete n[it.id]; return n })
  }

  if (cargando) return <Spinner />

  // Áreas (solo para quien ve todas): pestañas delgadas con lo que falta por fabricar
  const areas = esJefeArea ? [] : [...new Set(items.map(i => i.centro_costo).filter(Boolean))]
  const visibles = items.filter(i => !area || i.centro_costo === area)
  const atrasados = visibles.filter(i => i.fecha < hoy)
  // Hoy y los próximos días hábiles. Una entrega en sábado, domingo o festivo va con el día
  // hábil anterior (hay que tenerla lista antes). Los días sin nada no se muestran, salvo hoy.
  const fechas = [hoy, ...Array.from({ length: DIAS_ADELANTE }, (_, n) => sumarHabiles(n + 1, hoy))]
  const dias = fechas.map(f => ({ fecha: f, filas: [] }))
  for (const i of visibles) {
    if (i.fecha < hoy) continue
    const dia = [...dias].reverse().find(d => d.fecha <= i.fecha)
    dia.filas.push(i)
  }
  const diasVisibles = dias.filter(d => d.filas.length || (d.fecha === hoy && esHabil(hoy)))
  const total = visibles.filter(i => i.fecha >= hoy)
  const listos = total.filter(i => i.falta <= 0).length

  return (
    <div className="max-w-4xl mx-auto pb-24">
      <div className="flex items-center min-h-[36px]"><p className="text-xs text-gray-400">Órdenes de fabricación</p></div>
      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 pt-5 pb-4">
          <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Alistar despachos</h1>
          <p className="text-xs text-feisen-texto-2 tabular-nums">
            {total.length} {total.length === 1 ? 'producto sale' : 'productos salen'} hasta el {fechaCorta(limite)} · {listos} {listos === 1 ? 'listo' : 'listos'}
            {atrasados.length > 0 && <> · <span className="text-feisen-rojo">{atrasados.length} {atrasados.length === 1 ? 'atrasado' : 'atrasados'}</span></>}
            {esJefeArea && CENTRO_NOMBRE[centroCosto] && <> · {CENTRO_NOMBRE[centroCosto]}</>}
          </p>
        </div>

        {areas.length > 1 && (
          <div role="group" aria-label="Área" className="px-4 sm:px-6 flex gap-5 sm:gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-feisen-borde-suave">
            {[[null, 'Todas las áreas'], ...areas.map(a => [a, CENTRO_NOMBRE[a] || a])].map(([k, n]) => (
              <button key={n} type="button" aria-pressed={area === k} onClick={() => setArea(k)}
                className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 ${area === k ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
                {n} <span className="ml-0.5 text-gray-400 tabular-nums">{items.filter(i => (!k || i.centro_costo === k) && i.falta > 0).length}</span>
              </button>
            ))}
          </div>
        )}

        {error && <p className="px-4 sm:px-6 py-2.5 text-[13px] text-feisen-rojo border-t border-feisen-borde-suave">{error}</p>}

        {atrasados.length > 0 && (
          <Dia titulo="Atrasado" rojo filas={atrasados} hoy={hoy} {...{ puedeMarcar, marcados, ocupado, parcial, setParcial, registrar, deshacer }} />
        )}
        {diasVisibles.map(d => (
          <Dia key={d.fecha} titulo={d.fecha === hoy ? 'Hoy' : fechaLarga(d.fecha)} filas={d.filas} hoy={hoy}
            {...{ puedeMarcar, marcados, ocupado, parcial, setParcial, registrar, deshacer }} />
        ))}

        <p className="px-4 sm:px-6 py-3 border-t border-feisen-borde-suave text-[11px] text-feisen-texto-2">
          {puedeMarcar
            ? 'El círculo registra como fabricado todo lo que falta; otro toque lo deshace. Si solo se hizo una parte, toca la cantidad y escribe cuántas.'
            : 'Aquí se ve lo que sale cada día. Lo fabricado lo marcan los jefes de área.'}
        </p>
      </div>
    </div>
  )
}

function Dia({ titulo, rojo, filas, hoy, ...acciones }) {
  const listos = filas.filter(i => i.falta <= 0).length
  return (
    <section className="border-t border-feisen-borde-suave grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)]">
      <div className="px-4 sm:px-6 pt-4 sm:pb-4">
        <p className={`text-[13px] ${rojo ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{titulo}</p>
        {!rojo && filas.length > 0 && (
          <>
            <div className="h-[2px] w-16 mt-2 rounded-full bg-feisen-borde overflow-hidden" aria-hidden="true">
              <div className="h-full bg-feisen-azul transition-[width] duration-500" style={{ width: `${(listos / filas.length) * 100}%` }} />
            </div>
            <p className="text-[11px] text-feisen-texto-2 mt-1 tabular-nums">{listos} de {filas.length}</p>
          </>
        )}
      </div>
      <ul className="px-4 sm:px-0 sm:pr-6 py-1.5 sm:py-2">
        {filas.length === 0
          ? <li className="py-2.5 text-[13px] text-gray-400">Nada sale este día.</li>
          : filas.map(it => <Fila key={it.id} it={it} hoy={hoy} {...acciones} />)}
      </ul>
    </section>
  )
}

function Fila({ it, hoy, puedeMarcar, marcados, ocupado, parcial, setParcial, registrar, deshacer }) {
  const listo = it.falta <= 0
  const marca = marcados[it.id]
  const puedeTocar = puedeMarcar && (listo ? !!marca : true)
  const editando = parcial?.id === it.id
  const input = useRef(null)
  useEffect(() => { if (editando) input.current?.select() }, [editando])

  function confirmarParcial() {
    const v = Number(parcial.valor)
    setParcial(null)
    if (v > 0) registrar(it, Math.min(v, it.falta))
  }

  return (
    <li className="flex items-center gap-3 py-2 min-h-[44px] text-[13px]">
      <button type="button" disabled={!puedeTocar || ocupado === it.id}
        onClick={() => (listo ? deshacer(it) : registrar(it, it.falta))}
        aria-label={listo ? (marca ? `Deshacer fabricado de ${it.producto}` : `${it.producto} ya está fabricado`) : `Marcar fabricado ${it.producto}`}
        title={listo && !marca ? 'Ya está fabricado. Para reversarlo usa Órdenes de fabricación.' : undefined}
        className={`shrink-0 w-[22px] h-[22px] rounded-full grid place-items-center border transition-colors
          ${listo ? 'bg-feisen-azul border-feisen-azul text-white' : 'border-gray-400 hover:border-feisen-azul'}
          ${ocupado === it.id ? 'opacity-50' : ''} ${!puedeTocar ? 'cursor-default' : ''}`}>
        {listo && <Check size={12} weight="bold" />}
      </button>
      <span className={`flex-1 min-w-0 ${listo ? 'text-gray-400 line-through decoration-[0.5px]' : 'text-feisen-texto'}`}>
        {it.producto}{it.color ? <span className={listo ? '' : 'text-feisen-texto-2'}> · {it.color.toLowerCase()}</span> : null}
        {' '}
        {editando ? (
          <span className="whitespace-nowrap text-feisen-texto-2 no-underline">
            × <input ref={input} type="number" inputMode="numeric" min="1" max={it.falta} value={parcial.valor} aria-label="Cuántas se fabricaron"
              onChange={e => setParcial({ id: it.id, valor: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') confirmarParcial(); if (e.key === 'Escape') setParcial(null) }}
              onBlur={confirmarParcial}
              className="w-12 bg-transparent border-0 border-b border-feisen-azul rounded-none px-0.5 py-0 text-base sm:text-[13px] focus:outline-none" /> de {num(it.falta)}
          </span>
        ) : !listo && puedeMarcar ? (
          <button type="button" onClick={() => setParcial({ id: it.id, valor: String(it.falta) })}
            className="text-feisen-texto-2 border-b border-dashed border-gray-300 hover:text-feisen-azul tabular-nums">
            {Number(it.producido) > 0 ? <>faltan {num(it.falta)} de {num(it.cantidad)}</> : <>× {num(it.falta)}</>}
          </button>
        ) : (
          <span className="text-gray-400 tabular-nums">× {num(listo ? it.cantidad : it.falta)}</span>
        )}
        {it.fecha < hoy && <span className="text-feisen-rojo text-xs"> · salía el {fechaCorta(it.fecha)}</span>}
      </span>
      {marca && <span className="hidden sm:inline text-xs text-gray-400 whitespace-nowrap">hoy {horaCorta(marca.hora)}</span>}
      <Link to={`/of/ordenes?of=${it.of}`} className="shrink-0 text-feisen-azul tabular-nums whitespace-nowrap">{formatoOF(it.of)}</Link>
    </li>
  )
}

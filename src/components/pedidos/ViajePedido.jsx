// Línea de etapas de un pedido de materia prima: Pedido → OC → En camino → Recibido, con un
// dibujo que va encima de la línea (carrito, hojas de la OC, camión, chulito). Escogido por
// Angie el 14/12/2026 (opción A del bosquejo).
//
// En la lista el dibujo está quieto. Solo se anima cuando el pedido cambia de etapa mientras
// alguien lo está viendo: generar la OC (hojas con sello y luego arranca el camión), recibir
// una parte (el camión avanza y frena) o recibir todo (llega y se vuelve chulito).
// Para saberlo se recuerda la última etapa vista de cada pedido en esta sesión (`vistas`):
// la lista se vuelve a montar entera cada vez que recarga, así que no sirve un estado local.
import { useLayoutEffect, useRef, useState } from 'react'
import './viajePedido.css'

const vistas = new Map()          // pedido id → clave de la última etapa que se dibujó
const recibidosAhora = new Set()  // pedidos que se vieron llegar a "recibido" en esta sesión

const PARADAS = [0, 1 / 3, 2 / 3, 1]

// Cómo se dibuja cada estado: figura, posición sobre la línea (0 a 1) y si va en gris
export function etapaVisual(p) {
  const recibioAlgo = (p.pedido_items || []).some(it => Number(it.cantidad_recibida) > 0)
  switch (p.estado) {
    case 'en_transito':           return { clave: 'en_transito', fig: 'camion', pos: 0.55, texto: 'En camino' }
    case 'parcialmente_recibido': return { clave: 'parcial', fig: 'camion', pos: 0.84, texto: 'Llegó una parte' }
    case 'recibido':              return { clave: 'recibido', fig: 'chulito', pos: 1, texto: 'Recibido' }
    case 'cerrado':               return recibioAlgo
      ? { clave: 'cerrado', fig: 'camion', pos: 0.84, gris: true, texto: 'Cerrado sin recibir todo' }
      : { clave: 'cerrado', fig: 'carrito', pos: 0, gris: true, texto: 'Cerrado sin comprar' }
    default:                      return { clave: 'pendiente', fig: 'carrito', pos: 0, texto: 'Por comprar' }
  }
}

// El filtro "En curso" saca los recibidos. Si alguien acaba de recibir un pedido completo,
// se deja en la lista hasta que recargue para que alcance a ver el chulito.
export function recienRecibido(p) {
  if (p.estado !== 'recibido') return false
  if (recibidosAhora.has(p.id)) return true
  const antes = vistas.get(p.id)
  if (antes && antes !== 'recibido') { recibidosAhora.add(p.id); return true }
  return false
}

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Pasos de la animación entre dos etapas: [{ fig, pos, ms, mueve }]
function recorrido(de, a) {
  if (a.gris || de.clave === a.clave) return []
  const pasos = []
  if (de.fig === 'carrito' && a.fig !== 'carrito') pasos.push({ fig: 'hojas', pos: PARADAS[1], ms: 1100 })
  if (a.fig === 'camion' || a.fig === 'chulito') {
    const desde = pasos.length ? PARADAS[1] : de.pos
    const hasta = a.fig === 'chulito' ? 1 : a.pos
    if (hasta > desde) pasos.push({ fig: 'camion', pos: hasta, ms: Math.round(700 + 1300 * (hasta - desde)), mueve: true })
  }
  return pasos
}

export default function ViajePedido({ p, atrasado = false }) {
  const v = etapaVisual(p)
  const [s, setS] = useState({ fig: v.fig, pos: v.pos, ms: 0, mueve: false, n: 0 })
  const timers = useRef([])
  const via = useRef(null)
  const ultima = useRef(null)  // última etapa que dibujó esta tarjeta
  const cambio = useRef(null)  // { de, a, hecho }: el cambio de etapa por animar

  useLayoutEffect(() => {
    const antes = ultima.current ?? vistas.get(p.id)
    ultima.current = v.clave
    vistas.set(p.id, v.clave)
    if (antes && antes !== v.clave) cambio.current = { de: antes, a: v.clave, hecho: false }
    timers.current.forEach(clearTimeout)
    timers.current = []
    // Se mira `cambio` y no solo `antes` porque en desarrollo React corre el efecto dos veces
    const c = cambio.current
    const de = c && c.a === v.clave && !c.hecho ? etapaVisual({ ...p, estado: estadoDeClave(c.de) }) : null
    const pasos = de && !sinMovimiento() ? recorrido(de, v) : []
    if (!pasos.length) { setS(x => ({ fig: v.fig, pos: v.pos, ms: 0, mueve: false, n: x.n })); return }
    // Se arranca dibujando la etapa anterior (antes de pintar) y se anima desde ahí
    setS(x => ({ fig: de.fig, pos: de.pos, ms: 0, mueve: false, n: x.n }))
    let t = 40
    for (const paso of pasos) {
      // Leer la posición obliga al navegador a ubicar el punto de partida antes de moverlo
      timers.current.push(setTimeout(() => { via.current?.getBoundingClientRect(); setS(x => ({ ...paso, n: x.n + 1 })) }, t))
      t += paso.ms
    }
    timers.current.push(setTimeout(() => {
      c.hecho = true
      setS(x => ({ fig: v.fig, pos: v.pos, ms: 0, mueve: false, n: v.fig === 'chulito' ? x.n + 1 : x.n }))
    }, t))
    return () => timers.current.forEach(clearTimeout)
  }, [p.id, v.clave]) // eslint-disable-line react-hooks/exhaustive-deps

  const pct = s.pos * 100
  const gris = v.gris
  return (
    <div className="relative h-8 mx-4" role="img" aria-label={`Etapa: ${v.texto}${atrasado ? ', atrasado' : ''}`}>
      <span className="absolute inset-x-0 bottom-[7px] h-[3px] rounded-full bg-feisen-borde" />
      {atrasado && !gris && (
        <span className="absolute right-0 bottom-[7px] h-[3px] rounded-full bg-feisen-rojo/70" style={{ left: `${pct}%` }} />
      )}
      <span className={`vj-fill absolute left-0 bottom-[7px] h-[3px] rounded-full ${gris ? 'bg-gray-300' : 'bg-feisen-azul'}`}
        style={{ width: `${pct}%`, transitionDuration: `${s.ms}ms` }} />
      {PARADAS.map((x, i) => (
        <span key={i} className={`absolute bottom-[4.5px] w-2 h-2 -ml-1 rounded-full border-2 transition-colors duration-300
          ${x <= s.pos + 0.001 ? (gris ? 'bg-gray-300 border-gray-300' : 'bg-feisen-azul border-feisen-azul') : 'bg-white border-feisen-borde'}`}
          style={{ left: `${x * 100}%` }} />
      ))}
      <span ref={via} className={`vj-via absolute bottom-[10px] w-8 h-6 -ml-4 ${s.mueve ? 'vj-mueve' : ''}`}
        style={{ left: `${pct}%`, transitionDuration: `${s.ms}ms` }}>
        <Figura key={`${s.fig}-${s.n}`} fig={s.fig} gris={gris} animar={s.n > 0} />
      </span>
    </div>
  )
}

function estadoDeClave(c) {
  return { en_transito: 'en_transito', parcial: 'parcialmente_recibido', recibido: 'recibido', cerrado: 'cerrado' }[c] || 'pendiente'
}

// Dibujos en una caja de 64×48 (se ven a 32×24)
function Figura({ fig, gris, animar }) {
  const tinta = gris ? 'text-gray-400' : fig === 'carrito' ? 'text-feisen-texto' : 'text-feisen-azul'
  return (
    <svg viewBox="0 0 64 48" className={`w-full h-full overflow-visible ${tinta} ${animar ? 'vj-anim' : ''}`} aria-hidden="true">
      {fig === 'carrito' && (
        <g className="vj-entra">
          <rect className="vj-cae" x="22" y="10" width="10" height="10" rx="1.5" fill={gris ? '#D1D5DB' : '#EF9F27'} stroke={gris ? '#9CA3AF' : '#854F0B'} style={{ animationDelay: '.45s' }} />
          <rect className="vj-cae" x="33" y="12" width="9" height="8" rx="1.5" fill={gris ? '#E5E7EB' : '#FAC775'} stroke={gris ? '#9CA3AF' : '#854F0B'} style={{ animationDelay: '.6s' }} />
          <path d="M6 8h7l5 24h28l5-16H16" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="21" cy="40" r="4" fill="white" stroke="currentColor" strokeWidth="3" />
          <circle cx="43" cy="40" r="4" fill="white" stroke="currentColor" strokeWidth="3" />
        </g>
      )}
      {fig === 'hojas' && (
        <g>
          <rect x="14" y="8" width="28" height="36" rx="2" fill="white" stroke="#9CA3AF" strokeWidth="2" />
          <g className="vj-hoja">
            <rect x="20" y="3" width="28" height="36" rx="2" fill="white" stroke="#1F2937" strokeWidth="2.5" />
            <path d="M25 11h18M25 17h18M25 23h12" stroke="#9CA3AF" strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <g className="vj-sello">
            <rect x="30" y="26" width="24" height="14" rx="2" fill="white" stroke="currentColor" strokeWidth="2.5" />
            <text x="42" y="36.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">OC</text>
          </g>
        </g>
      )}
      {fig === 'camion' && (
        <g>
          <g className="vj-cuerpo">
            <rect x="2" y="8" width="36" height="26" rx="2" fill="currentColor" />
            <path d="M39 15h11l8 9v10H39z" fill="currentColor" />
            <path d="M42 18h7l5 6H42z" fill="white" />
          </g>
          <g className="vj-w"><circle cx="14" cy="37" r="6" fill="#1F2937" /><path d="M14 33v8M10 37h8" stroke="white" strokeWidth="1.6" /></g>
          <g className="vj-w"><circle cx="48" cy="37" r="6" fill="#1F2937" /><path d="M48 33v8M44 37h8" stroke="white" strokeWidth="1.6" /></g>
        </g>
      )}
      {fig === 'chulito' && (
        <g className="vj-pop">
          <circle cx="32" cy="24" r="20" fill="#10B981" />
          <path className="vj-trazo" d="M22 24.5l7 7L43 17.5" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  )
}

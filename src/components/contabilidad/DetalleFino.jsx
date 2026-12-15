// Piezas de los paneles de detalle, en el mismo estilo de ListaFina: letra fina, líneas delgadas, color solo si avisa algo.
// Las usan los paneles de remisión, recibo, compra y pago.
import { botonFino } from './ListaFina'

export const rotulo = 'block text-[11px] text-feisen-texto-2'
// Enlace a otro documento: se ve del tamaño de la letra, pero se toca en 44 px
export const enlaceFino = 'inline-block py-3 -my-3 text-feisen-azul'
export const accionFina = 'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 sm:py-2 text-[13px] text-feisen-texto-2 hover:text-feisen-texto disabled:opacity-50'
export const accionRoja = 'inline-flex items-center min-h-[44px] sm:min-h-0 sm:py-2 text-[13px] text-feisen-rojo hover:underline underline-offset-4'
export const accionPrincipal = botonFino
const TONOS = { rojo: 'text-feisen-rojo', ambar: 'text-amber-700' }

// «Remisión · Por cobrar» / RM-0001 ······ $ 10.605.440 / cliente
export function CabezaFina({ tipo, estado, tono, numero, valor, persona }) {
  return (
    <>
      <p className="text-[11px] text-feisen-texto-2">{tipo}{estado && <> · <span className={TONOS[tono] || ''}>{estado}</span></>}</p>
      <h2 className="mt-0.5 flex items-baseline justify-between gap-3 text-xl font-normal tracking-tight text-feisen-texto tabular-nums"><span>{numero}</span>{valor && <span>{valor}</span>}</h2>
      {persona && <p className="text-[13px] text-feisen-texto-2">{persona}</p>}
    </>
  )
}

export const NotaAnulado = ({ children }) => <p className="border-l border-feisen-rojo pl-3 text-[13px] text-feisen-rojo">{children}</p>

// datos: [título, valor, ancho completo?]; los vacíos (false / null) no salen
export function Datos({ datos }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] text-feisen-texto">
      {datos.filter(Boolean).map(([t, v, ancho]) => <div key={t} className={`min-w-0 break-words ${ancho ? 'col-span-2' : ''}`}><dt className={rotulo}>{t}</dt><dd className="mt-0.5">{v}</dd></div>)}
    </dl>
  )
}

export function SeccionFina({ titulo, children }) {
  return <section><h3 className={`${rotulo} pb-2 border-b border-feisen-borde-suave`}>{titulo}</h3>{children}</section>
}

// Un renglón con su valor a la derecha. `total`: el que cierra la cuenta, un punto más grande.
export function Renglon({ children, detalle, valor, total = false, gris = false }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 border-b border-feisen-borde-suave last:border-b-0 ${total ? 'text-[15px]' : 'text-[13px]'} ${gris ? 'text-feisen-texto-2' : 'text-feisen-texto'}`}>
      <div className="min-w-0 break-words">{children}{detalle && <p className="mt-0.5 text-xs text-feisen-texto-2 tabular-nums">{detalle.replace(/\$ /g, '$\u00a0')}</p>}</div>
      {valor != null && <span className="shrink-0 tabular-nums">{valor}</span>}
    </div>
  )
}

export const Acciones = ({ children }) => <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">{children}</div>

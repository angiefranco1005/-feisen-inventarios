// Piezas de letra fina y líneas delgadas (mismo estilo de ListaFina) para dentro de los documentos contables.
export const rotulo = 'block text-[11px] text-feisen-texto-2'
// Enlace a otro documento: se ve del tamaño de la letra, pero se toca en 44 px
export const enlaceFino = 'inline-block py-3 -my-3 text-feisen-azul'
export const accionFina = 'inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 sm:py-2 text-[13px] text-feisen-texto-2 hover:text-feisen-texto disabled:opacity-50'

// Un renglón con su valor a la derecha. `total`: el que cierra la cuenta, un punto más grande.
export function Renglon({ children, detalle, valor, total = false, gris = false }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 border-b border-feisen-borde-suave last:border-b-0 ${total ? 'text-[15px]' : 'text-[13px]'} ${gris ? 'text-feisen-texto-2' : 'text-feisen-texto'}`}>
      <div className="min-w-0 break-words">{children}{detalle && <p className="mt-0.5 text-xs text-feisen-texto-2 tabular-nums">{detalle.replace(/\$ /g, '$ ')}</p>}</div>
      {valor != null && <span className="shrink-0 tabular-nums">{valor}</span>}
    </div>
  )
}

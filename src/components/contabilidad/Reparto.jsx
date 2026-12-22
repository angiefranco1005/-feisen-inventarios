// A qué documentos se aplica un pago. Lo usan el recibo de caja (remisiones), el pago a proveedor (compras) y el cruce de cuentas (los dos).
import { accionFina, rotulo } from './DetalleFino'
import { Tarjeta } from './FormatoDocumento'
import { campo, fechaCorta, formatoEntrada, hoy, leerPesos, pesos } from './comun'

const redondo = n => Math.round(n * 100) / 100

// Reparte un valor entre los pendientes, en el orden en que vienen (primero el que vence antes)
export function repartir(valor, pendientes) {
  let queda = valor
  return Object.fromEntries(pendientes.map(p => {
    const v = Math.max(redondo(Math.min(queda, Number(p.saldo))), 0)
    queda = redondo(queda - v)
    return [p.id, v > 0 ? formatoEntrada(v) : '']
  }))
}
// { suma, sobra, pasada }: lo aplicado, lo que queda sin aplicar y si a alguno se le puso más de lo que debe
export function cuentasReparto(valor, pendientes, aplicado) {
  const suma = redondo(pendientes.reduce((s, p) => s + leerPesos(aplicado[p.id]), 0))
  return { suma, sobra: redondo(valor - suma), pasada: pendientes.find(p => leerPesos(aplicado[p.id]) > Number(p.saldo) + 0.001) }
}

// Marcar o desmarcar con la casilla. Marcado se aplica lo que debe; con tope (el valor recibido ya escrito, o lo
// disponible de un saldo a favor), solo lo que alcance. Si ya no alcanza nada, igual se pone lo que debe y el aviso lo dice.
// Lo que suma un reparto
export const sumaDe = aplicado => redondo(Object.values(aplicado).reduce((s, v) => s + leerPesos(v), 0))

export function marcar(aplicado, pendientes, ids, marcado, tope) {
  const nuevo = { ...aplicado }
  for (const id of ids) {
    const p = pendientes.find(x => x.id === id)
    if (!marcado) { nuevo[id] = ''; continue }
    const otros = pendientes.reduce((s, x) => s + (x.id === id ? 0 : leerPesos(nuevo[x.id])), 0)
    const alcanza = tope == null ? Number(p.saldo) : Math.min(Number(p.saldo), redondo(tope - otros))
    nuevo[id] = formatoEntrada(alcanza > 0 ? alcanza : Number(p.saldo))
  }
  return nuevo
}

const casilla = 'w-[18px] h-[18px] shrink-0 accent-feisen-azul cursor-pointer'
const COLUMNAS = 'sm:grid-cols-[28px_minmax(0,1fr)_90px_115px_140px]'
// onCambiar(aplicado, aMano): aMano avisa que se marcó o se escribió en la lista (no «Repartir solo»), para que el valor recibido pueda seguirla.
// tope: hasta cuánto alcanza el dinero (null: el valor sigue a lo que se marque).
export default function Reparto({ titulo, numero, pendientes, aplicado, onCambiar, valor, tope = null, cargando, vacio, ayuda = 'Marca lo que se abona. Para abonar solo una parte, cambia el valor de «Se aplica».' }) {
  if (cargando) return <Tarjeta titulo={titulo}><p className="text-[13px] text-feisen-texto-2">Buscando lo que falta por pagar…</p></Tarjeta>
  if (!pendientes.length) return <Tarjeta titulo={titulo}><p className="text-[13px] text-feisen-texto-2">{vacio}</p></Tarjeta>
  const marcados = pendientes.filter(p => leerPesos(aplicado[p.id]) > 0).length
  const todos = marcados === pendientes.length
  const cambiarTodos = () => onCambiar(marcar(aplicado, pendientes, pendientes.map(p => p.id), !todos, tope), true)
  return (
    <Tarjeta titulo={titulo}>
      <p className="-mt-1 mb-3 text-xs text-feisen-texto-2">{ayuda}</p>
      <div className={`grid grid-cols-[28px_minmax(0,1fr)_auto] ${COLUMNAS} gap-x-3 sm:gap-x-4 items-center pb-2 border-b border-feisen-borde-suave`}>
        <input type="checkbox" aria-label={todos ? 'Desmarcar todos' : 'Marcar todos'} className={casilla} checked={todos} ref={el => { if (el) el.indeterminate = marcados > 0 && !todos }} onChange={cambiarTodos} />
        <span className={rotulo}>Documento</span>
        <span className={`${rotulo} !hidden sm:!block`}>Vence</span><span className={`${rotulo} !hidden sm:!block text-right`}>Saldo</span><span className={`${rotulo} text-right`}>Se aplica</span>
      </div>
      <ul className="divide-y divide-feisen-borde-suave text-[13px] text-feisen-texto tabular-nums">{pendientes.map(p => {
        const vencida = p.vence < hoy(), tono = vencida ? 'text-feisen-rojo' : 'text-feisen-texto-2'
        const marcado = leerPesos(aplicado[p.id]) > 0, idCasilla = `abono-${p.id}`
        return (
          <li key={p.id} className={`grid grid-cols-[28px_minmax(0,1fr)_112px] ${COLUMNAS} gap-x-3 sm:gap-x-4 items-center py-1.5 sm:py-2`}>
            <label htmlFor={idCasilla} className="flex items-center min-h-[44px] sm:min-h-0 cursor-pointer">
              <input id={idCasilla} type="checkbox" className={casilla} checked={marcado} onChange={e => onCambiar(marcar(aplicado, pendientes, [p.id], e.target.checked, tope), true)} /></label>
            <label htmlFor={idCasilla} className="min-w-0 cursor-pointer"><p className="break-words">{numero(p.numero, p.odoo_nombre)}{p.factura && <span className="text-feisen-texto-2"> · factura {p.factura}</span>}</p>
              <p className="sm:hidden text-xs text-feisen-texto-2 whitespace-nowrap">Saldo {pesos(p.saldo)}</p><p className={`sm:hidden text-xs whitespace-nowrap ${tono}`}>{vencida ? 'Venció' : 'Vence'} el {fechaCorta(p.vence)}</p></label>
            <span className={`hidden sm:block ${tono}`}>{fechaCorta(p.vence)}</span><span className="hidden sm:block text-right">{pesos(p.saldo)}</span>
            <input aria-label={`Valor para ${numero(p.numero, p.odoo_nombre)}`} className={`${campo} text-right ${leerPesos(aplicado[p.id]) > Number(p.saldo) ? '!border-feisen-rojo' : ''}`} inputMode="decimal" placeholder="0" value={aplicado[p.id] || ''} onFocus={e => e.target.select()}
              onChange={e => onCambiar({ ...aplicado, [p.id]: e.target.value }, true)} onBlur={e => onCambiar({ ...aplicado, [p.id]: formatoEntrada(leerPesos(e.target.value)) }, true)} />
          </li>)
      })}</ul>
      <div className="flex items-baseline justify-between gap-4 pt-3 border-t border-feisen-borde">
        <button type="button" className={`${accionFina} !text-feisen-azul`} disabled={!valor} title={valor ? 'Aplica el valor recibido empezando por lo que vence primero' : 'Escribe primero el valor'} onClick={() => onCambiar(repartir(valor, pendientes))}>Repartir solo</button>
        <p className="tabular-nums text-feisen-texto"><span className="text-[13px] text-feisen-texto-2 mr-3">Aplicado</span><span className="text-sm font-semibold">{pesos(cuentasReparto(valor, pendientes, aplicado).suma)}</span></p>
      </div>
    </Tarjeta>
  )
}

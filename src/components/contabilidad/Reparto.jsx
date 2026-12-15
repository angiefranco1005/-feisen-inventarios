// A qué documentos se aplica un pago. Lo usan el recibo de caja (remisiones) y el pago a proveedor (compras).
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

const COLUMNAS = 'sm:grid-cols-[minmax(0,1fr)_90px_115px_140px]'
export default function Reparto({ titulo, numero, pendientes, aplicado, onCambiar, valor, cargando, vacio }) {
  if (cargando) return <Tarjeta titulo={titulo}><p className="text-[13px] text-feisen-texto-2">Buscando lo que falta por pagar…</p></Tarjeta>
  if (!pendientes.length) return <Tarjeta titulo={titulo}><p className="text-[13px] text-feisen-texto-2">{vacio}</p></Tarjeta>
  return (
    <Tarjeta titulo={titulo}>
      <div className={`grid grid-cols-[minmax(0,1fr)_auto] ${COLUMNAS} gap-x-4 pb-2 border-b border-feisen-borde-suave`}>
        <span className={rotulo}>Documento</span>
        <span className={`${rotulo} !hidden sm:!block`}>Vence</span><span className={`${rotulo} !hidden sm:!block text-right`}>Saldo</span><span className={`${rotulo} text-right`}>Se aplica</span>
      </div>
      <ul className="divide-y divide-feisen-borde-suave text-[13px] text-feisen-texto tabular-nums">{pendientes.map(p => {
        const vencida = p.vence < hoy(), tono = vencida ? 'text-feisen-rojo' : 'text-feisen-texto-2'
        return (
          <li key={p.id} className={`grid grid-cols-[minmax(0,1fr)_140px] ${COLUMNAS} gap-x-4 items-center py-2.5`}>
            <div className="min-w-0"><p className="break-words">{numero(p.numero)}{p.factura && <span className="text-feisen-texto-2"> · factura {p.factura}</span>}</p>
              <p className="sm:hidden text-xs text-feisen-texto-2">Saldo {pesos(p.saldo)}</p><p className={`sm:hidden text-xs ${tono}`}>{vencida ? 'Venció' : 'Vence'} el {fechaCorta(p.vence)}</p></div>
            <span className={`hidden sm:block ${tono}`}>{fechaCorta(p.vence)}</span><span className="hidden sm:block text-right">{pesos(p.saldo)}</span>
            <input aria-label={`Valor para ${numero(p.numero)}`} className={`${campo} text-right ${leerPesos(aplicado[p.id]) > Number(p.saldo) ? '!border-feisen-rojo' : ''}`} inputMode="decimal" placeholder="0" value={aplicado[p.id] || ''} onFocus={e => e.target.select()}
              onChange={e => onCambiar({ ...aplicado, [p.id]: e.target.value })} onBlur={e => onCambiar({ ...aplicado, [p.id]: formatoEntrada(leerPesos(e.target.value)) })} />
          </li>)
      })}</ul>
      <div className="flex items-baseline justify-between gap-4 pt-3 border-t border-feisen-borde">
        <button type="button" className={`${accionFina} !text-feisen-azul`} onClick={() => onCambiar(repartir(valor, pendientes))}>Repartir solo</button>
        <p className="tabular-nums text-feisen-texto"><span className="text-[13px] text-feisen-texto-2 mr-3">Aplicado</span><span className="text-sm font-semibold">{pesos(cuentasReparto(valor, pendientes, aplicado).suma)}</span></p>
      </div>
    </Tarjeta>
  )
}

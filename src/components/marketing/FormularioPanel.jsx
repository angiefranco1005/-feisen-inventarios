import { useState } from 'react'
import { PanelLateral } from '../shared/ui'
import { campo, etiqueta, leerPesos, formatoEntrada } from '../contabilidad/comun'
import { botonFino } from '../contabilidad/ListaFina'
import { enlaceFino } from './comun'

// Panel lateral con un formulario sencillo para gastos, campañas y piezas de contenido.
// campos: [{ k, t (título), tipo: 'texto'|'fecha'|'pesos'|'numero'|'area'|'lista', opciones?, lista? (datalist), req?, ancho? ('mitad') }]
export default function FormularioPanel({ titulo, subtitulo, campos, inicial, onGuardar, onBorrar, onCerrar }) {
  const [v, setV] = useState(() => Object.fromEntries(campos.map(c => [c.k, c.tipo === 'pesos' ? formatoEntrada(inicial?.[c.k]) : inicial?.[c.k] ?? ''])))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const cambiar = (k, x) => setV(s => ({ ...s, [k]: x }))

  async function guardar(e) {
    e.preventDefault()
    const falta = campos.find(c => c.req && !String(v[c.k] ?? '').trim())
    if (falta) { setError(`Falta ${falta.t.toLowerCase()}.`); return }
    const datos = Object.fromEntries(campos.map(c => {
      const x = v[c.k]
      if (c.tipo === 'pesos') return [c.k, leerPesos(x)]
      if (c.tipo === 'numero') return [c.k, x === '' ? null : Number(x)]
      return [c.k, String(x ?? '').trim() || null]
    }))
    setGuardando(true); setError('')
    const msg = await onGuardar(datos)
    setGuardando(false)
    if (msg) setError(msg)
  }

  async function borrar() {
    setGuardando(true)
    const msg = await onBorrar()
    setGuardando(false)
    if (msg) setError(msg)
  }

  return (
    <PanelLateral etiqueta={titulo} onCerrar={onCerrar} ancho="sm:w-[480px]"
      encabezado={<><p className="text-xs text-gray-400">{subtitulo}</p><h2 className="text-lg font-normal text-feisen-texto">{titulo}</h2></>}>
      <form onSubmit={guardar} className="grid grid-cols-2 gap-x-4 gap-y-4">
        {campos.map(c => (
          <label key={c.k} className={c.ancho === 'mitad' ? 'col-span-2 sm:col-span-1' : 'col-span-2'}>
            <span className={etiqueta}>{c.t}{c.req && ' *'}</span>
            {c.tipo === 'area' ? (
              <textarea rows={3} value={v[c.k]} onChange={e => cambiar(c.k, e.target.value)} className={campo} />
            ) : c.tipo === 'lista' ? (
              <select value={v[c.k]} onChange={e => cambiar(c.k, e.target.value)} className={campo}>
                {!c.req && <option value="">—</option>}
                {c.opciones.map(([val, txt]) => <option key={val} value={val}>{txt}</option>)}
              </select>
            ) : (
              <>
                <input type={c.tipo === 'fecha' ? 'date' : c.tipo === 'numero' ? 'number' : 'text'} min={c.tipo === 'numero' ? 0 : undefined}
                  inputMode={c.tipo === 'pesos' ? 'numeric' : undefined} list={c.lista ? `lista-${c.k}` : undefined}
                  value={v[c.k]} onChange={e => cambiar(c.k, e.target.value)}
                  onBlur={c.tipo === 'pesos' ? () => cambiar(c.k, formatoEntrada(leerPesos(v[c.k]))) : undefined}
                  className={`${campo} ${c.tipo === 'pesos' ? 'text-right tabular-nums' : ''}`} />
                {c.lista && <datalist id={`lista-${c.k}`}>{c.lista.map(o => <option key={o} value={o} />)}</datalist>}
              </>
            )}
          </label>
        ))}
        {error && <p className="col-span-2 text-sm text-feisen-rojo">{error}</p>}
        <div className="col-span-2 flex items-center justify-between gap-3 pt-2">
          {onBorrar ? (
            confirmar
              ? <span className="text-[13px] text-feisen-texto-2">¿Borrar? <button type="button" onClick={borrar} disabled={guardando} className="text-feisen-rojo hover:underline ml-1">Sí, borrar</button> · <button type="button" onClick={() => setConfirmar(false)} className={enlaceFino}>No</button></span>
              : <button type="button" onClick={() => setConfirmar(true)} className="text-[13px] text-feisen-texto-2 hover:text-feisen-rojo">Borrar</button>
          ) : <span />}
          <button type="submit" disabled={guardando} className={botonFino}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </PanelLateral>
  )
}

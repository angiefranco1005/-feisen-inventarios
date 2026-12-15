// Formato de evaluación de desempeño de un cargo (pedido de Angie, 2026-12-15).
// Criterios con su peso (suman 100 %). Un criterio se puede subdividir en KPI's,
// cuyos pesos suman 100 % del criterio. Se edita en la ficha del cargo.
import { Plus, X, ListTree, AlertTriangle } from '../../shared/iconos'
import * as E from '../estilos'
import { kpisDe, sumaPesos, pesoEnTotal, erroresFormato, limpiarFormato } from './desempenoCalculo'

const fmtPct = (n) => `${Math.round(Number(n) * 100) / 100}`.replace('.', ',') + ' %'
const criterioVacio = () => ({ criterio: '', peso: '', kpis: [] })
const kpiVacio = () => ({ nombre: '', peso: '', meta: '' })

// Valores al empezar a editar (siempre al menos una fila)
export const inicialFormato = (v) => (Array.isArray(v) && v.length
  ? v.map(c => ({ criterio: c.criterio ?? '', peso: c.peso ?? '', kpis: (c.kpis || []).map(k => ({ nombre: k.nombre ?? '', peso: k.peso ?? '', meta: k.meta ?? '' })) }))
  : [criterioVacio()])

export { limpiarFormato, erroresFormato }

function Total({ valor, etiqueta }) {
  const ok = valor === 100
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${ok ? 'text-green-600' : 'text-amber-600'}`}>
      {etiqueta} {fmtPct(valor)}{!ok && ' (debe ser 100 %)'}
    </span>
  )
}

export function EditorFormato({ valor, onChange }) {
  const filas = Array.isArray(valor) && valor.length ? valor : [criterioVacio()]
  const cambiar = (i, campos) => onChange(filas.map((c, j) => (j === i ? { ...c, ...campos } : c)))
  const quitar = (i) => onChange(filas.length === 1 ? [criterioVacio()] : filas.filter((_, j) => j !== i))
  const total = sumaPesos(filas.filter(c => String(c.criterio).trim()))
  const errores = erroresFormato(filas)

  return (
    <div className="space-y-3">
      <div className="hidden sm:flex gap-2 pr-9">
        <span className={`${E.labelForm} mb-0 flex-1`}>Criterio</span>
        <span className={`${E.labelForm} mb-0 w-28`}>Peso %</span>
      </div>
      {filas.map((c, i) => {
        const kpis = c.kpis || []
        const conKpis = kpis.length > 0
        const totalKpis = sumaPesos(kpis.filter(k => String(k.nombre).trim()))
        const setKpi = (j, campos) => cambiar(i, { kpis: kpis.map((k, n) => (n === j ? { ...k, ...campos } : k)) })
        return (
          <div key={i} className="border border-feisen-borde-suave rounded-lg p-2.5 space-y-2">
            <div className="flex gap-2 items-start">
              <div className="flex-1 flex flex-col sm:flex-row gap-2">
                <input value={c.criterio} placeholder="Ej: Cumplimiento de KPI's, Documentación, Puntualidad"
                  onChange={e => cambiar(i, { criterio: e.target.value })} className={`${E.input} flex-1`} />
                <div className="relative sm:w-28">
                  <input type="number" min="0" max="100" step="any" value={c.peso} placeholder="0"
                    onChange={e => cambiar(i, { peso: e.target.value })} className={`${E.input} pr-7`} />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-feisen-gris-medio">%</span>
                </div>
              </div>
              <button type="button" onClick={() => quitar(i)} title="Quitar criterio"
                className="p-2 text-feisen-gris-medio hover:text-feisen-rojo hover:bg-feisen-rojo-suave rounded-lg flex-shrink-0">
                <X size={15} strokeWidth={1.8} />
              </button>
            </div>

            {conKpis && (
              <div className="ml-3 sm:ml-6 pl-3 border-l-2 border-feisen-borde-suave space-y-2">
                <div className="hidden sm:flex gap-2 pr-9">
                  <span className={`${E.labelForm} mb-0 flex-1`}>KPI</span>
                  <span className={`${E.labelForm} mb-0 w-40`}>Meta (opcional)</span>
                  <span className={`${E.labelForm} mb-0 w-28`}>% del criterio</span>
                </div>
                {kpis.map((k, j) => (
                  <div key={j} className="flex gap-2 items-start">
                    <div className="flex-1 flex flex-col sm:flex-row gap-2">
                      <input value={k.nombre} placeholder="Ej: Piezas moldeadas" onChange={e => setKpi(j, { nombre: e.target.value })} className={`${E.input} flex-1`} />
                      <input value={k.meta} placeholder="Ej: 1.000 piezas/mes" onChange={e => setKpi(j, { meta: e.target.value })} className={`${E.input} sm:w-40`} />
                      <div className="sm:w-28">
                        <div className="relative">
                          <input type="number" min="0" max="100" step="any" value={k.peso} placeholder="0"
                            onChange={e => setKpi(j, { peso: e.target.value })} className={`${E.input} pr-7`} />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-feisen-gris-medio">%</span>
                        </div>
                        {Number(c.peso) > 0 && Number(k.peso) > 0 && (
                          <p className="text-[10px] text-feisen-gris-medio mt-0.5">= {fmtPct(pesoEnTotal(c, k))} del total</p>
                        )}
                      </div>
                    </div>
                    <button type="button" title="Quitar KPI"
                      onClick={() => cambiar(i, { kpis: kpis.filter((_, n) => n !== j) })}
                      className="p-2 text-feisen-gris-medio hover:text-feisen-rojo hover:bg-feisen-rojo-suave rounded-lg flex-shrink-0">
                      <X size={15} strokeWidth={1.8} />
                    </button>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 flex-wrap pr-9">
                  <button type="button" onClick={() => cambiar(i, { kpis: [...kpis, kpiVacio()] })} className={`${E.btnTextoAzul} -ml-2.5`}>
                    <Plus size={14} strokeWidth={1.8} /> Agregar KPI
                  </button>
                  <Total valor={totalKpis} etiqueta="KPI's:" />
                </div>
              </div>
            )}
            {!conKpis && (
              <button type="button" onClick={() => cambiar(i, { kpis: [kpiVacio(), kpiVacio()] })} className={`${E.btnTextoAzul} text-xs`}>
                <ListTree size={14} strokeWidth={1.8} /> Subdividir en KPI's
              </button>
            )}
          </div>
        )
      })}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button type="button" onClick={() => onChange([...filas, criterioVacio()])} className={`${E.btnTextoAzul} -ml-2.5`}>
          <Plus size={14} strokeWidth={1.8} /> Agregar criterio
        </button>
        <Total valor={total} etiqueta="Total:" />
      </div>
      {errores.length > 0 && (
        <div className="border border-amber-200 bg-amber-50 text-amber-800 rounded-lg px-3 py-2 text-xs space-y-0.5">
          {errores.map((e, i) => <p key={i} className="flex gap-1.5"><AlertTriangle size={13} strokeWidth={1.8} className="flex-shrink-0 mt-0.5 text-amber-500" />{e}</p>)}
          <p className="text-amber-700/80 pl-5">No se puede guardar hasta que los pesos sumen 100 %.</p>
        </div>
      )}
    </div>
  )
}

export function VistaFormato({ valor }) {
  const lista = limpiarFormato(valor)
  if (!lista.length) return (
    <p className="text-sm text-feisen-gris-medio/70">Sin formato todavía. Usa Editar para definir los criterios y su peso.</p>
  )
  const total = sumaPesos(lista)
  return (
    <div className="border border-feisen-borde-suave rounded-lg overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-feisen-gris-medio border-b border-feisen-borde-suave">
            <th className="font-medium px-3 py-2">Criterio</th>
            <th className="font-medium px-3 py-2 hidden sm:table-cell">Meta</th>
            <th className="font-medium px-3 py-2 text-right w-28">Peso</th>
            <th className="font-medium px-3 py-2 text-right w-28">Del total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-feisen-borde-suave">
          {lista.flatMap((c, i) => [
            <tr key={`c${i}`}>
              <td className="px-3 py-2 text-feisen-texto font-medium">{c.criterio}{c.kpis && <span className="font-normal text-xs text-feisen-gris-medio"> · {c.kpis.length} KPI's</span>}</td>
              <td className="px-3 py-2 hidden sm:table-cell" />
              <td className="px-3 py-2 text-right text-feisen-texto-2">{fmtPct(c.peso)}</td>
              <td className="px-3 py-2 text-right text-feisen-texto">{fmtPct(c.peso)}</td>
            </tr>,
            ...(c.kpis || []).map((k, j) => (
              <tr key={`k${i}-${j}`} className="bg-feisen-fondo/40">
                <td className="pl-7 pr-3 py-1.5 text-feisen-texto-2">↳ {k.nombre}</td>
                <td className="px-3 py-1.5 text-feisen-texto-2 hidden sm:table-cell">{k.meta || '—'}</td>
                <td className="px-3 py-1.5 text-right text-feisen-gris-medio text-xs">{fmtPct(k.peso)} del criterio</td>
                <td className="px-3 py-1.5 text-right text-feisen-texto-2">{fmtPct(pesoEnTotal(c, k))}</td>
              </tr>
            )),
          ])}
        </tbody>
        <tfoot>
          <tr className="border-t border-feisen-borde-suave">
            <td className="px-3 py-2 text-xs text-feisen-gris-medio text-right" colSpan={3}>Total</td>
            <td className={`px-3 py-2 text-right font-medium ${total === 100 ? 'text-green-600' : 'text-amber-600'}`}>{fmtPct(total)}</td>
          </tr>
        </tfoot>
      </table>
      {erroresFormato(valor).length > 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 px-3 py-2 border-t border-amber-200">{erroresFormato(valor)[0]}</p>
      )}
    </div>
  )
}

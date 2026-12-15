import { nombreCompleto, iniciales } from '../catalogosRRHH'
import { CUADRANTES, COLOR_CUADRANTE, nivelDesempeno, etiquetaDe } from './desempenoCalculo'

const fmt = (v) => Number(v).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
const nombreCorto = (e) => [e?.nombres?.split(' ')[0], e?.apellidos?.split(' ')[0]].filter(Boolean).join(' ') || 'Sin nombre'

export function AvatarPersona({ e, fotos, tam = 'w-8 h-8 text-xs' }) {
  return e && fotos?.[e.foto_path]
    ? <img src={fotos[e.foto_path]} alt="" title={nombreCompleto(e)} className={`${tam} rounded-full object-cover flex-shrink-0`} />
    : <span title={nombreCompleto(e)} className={`${tam} rounded-full bg-feisen-fondo border border-feisen-borde-suave flex items-center justify-center font-semibold text-feisen-texto-2 flex-shrink-0`}>{e ? iniciales(e) : '?'}</span>
}

// Matriz de talento 9-box: desempeño (resultado final) contra potencial.
// filas: [{ id, emp, final, potencial, escala }]. La usan la matriz general y la de cada evaluación grupal.
export default function MatrizTalento({ filas, fotos, onAbrir }) {
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex flex-col justify-around text-[10px] sm:text-[11px] text-feisen-gris-medio w-11 sm:w-14 flex-shrink-0 text-right sm:pr-1">
          <span>Potencial alto</span><span>Medio</span><span>Bajo</span>
        </div>
        <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5">
          {['alto', 'medio', 'bajo'].map(pot => ['bajo', 'medio', 'alto'].map(des => {
            const personas = filas.filter(f => f.potencial === pot && nivelDesempeno(f.final, f.escala) === des)
            return (
              <div key={pot + des} className={`${COLOR_CUADRANTE[pot][des]} rounded-lg p-1.5 sm:p-2.5 min-h-[7rem] min-w-0`}>
                <p className="text-[10px] sm:text-xs font-semibold text-feisen-texto">{CUADRANTES[pot][des]} <span className="font-normal text-feisen-gris-medio">({personas.length})</span></p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {personas.map(f => (
                    <button key={f.id} onClick={() => onAbrir(f)} title={`${nombreCompleto(f.emp)} · ${fmt(f.final)} · ${etiquetaDe(f.final, f.escala)}`}
                      aria-label={`${nombreCompleto(f.emp)}, resultado ${fmt(f.final)}`}
                      className="inline-flex items-center gap-1.5 max-w-full rounded-full bg-white/80 p-0.5 sm:pr-2.5 hover:ring-2 hover:ring-feisen-azul">
                      <AvatarPersona e={f.emp} fotos={fotos} tam="w-6 h-6 text-[10px]" />
                      <span className="hidden sm:inline text-xs text-feisen-texto truncate">{nombreCorto(f.emp)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          }))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5 ml-[3.25rem] sm:ml-16 mt-1.5 text-[11px] text-feisen-gris-medio text-center">
        <span>Desempeño bajo</span><span>Medio</span><span>Alto</span>
      </div>
    </div>
  )
}

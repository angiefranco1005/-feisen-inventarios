import { useState } from 'react'
import { AlertTriangle } from '../../shared/iconos'
import * as E from '../estilos'
import { AREAS, formatoFecha, nombreCompleto } from '../catalogosRRHH'
import { matrizGeneral } from './desempenoCalculo'
import MatrizTalento, { AvatarPersona } from './MatrizTalento'

// Matriz de talento de toda la empresa: cada persona activa con su última evaluación completa,
// sea grupal o individual. Debajo, quiénes no aparecen y por qué.
export default function MatrizGeneral({ evals, empleados, fotos, onAbrir, onFicha }) {
  const [area, setArea] = useState('')
  const { ubicadas, sinProyeccion, sinEvaluar } = matrizGeneral(evals, empleados.filter(e => !area || e.area === area))
  const total = ubicadas.length + sinProyeccion.length + sinEvaluar.length

  const Persona = ({ e, detalle, onClick }) => (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-5 py-2 hover:bg-feisen-fondo text-left">
      <AvatarPersona e={e} fotos={fotos} />
      <span className="min-w-0">
        <span className="block text-sm text-feisen-texto truncate">{nombreCompleto(e)}</span>
        <span className="block text-xs text-feisen-gris-medio truncate">{detalle}</span>
      </span>
    </button>
  )

  return (
    <div className="space-y-4">
      <div className={`${E.tarjeta} p-4 sm:p-5`}>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-start justify-between mb-4">
          <div>
            <p className="text-sm font-medium text-feisen-texto">{ubicadas.length} de {total} persona{total === 1 ? '' : 's'} en la matriz</p>
            <p className="text-xs text-feisen-gris-medio">Se usa la última evaluación completa de cada persona, grupal o individual.</p>
          </div>
          <select value={area} onChange={e => setArea(e.target.value)} aria-label="Área" className={`${E.input} sm:w-52`}>
            <option value="">Todas las áreas</option>
            {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <MatrizTalento filas={ubicadas} fotos={fotos} onAbrir={onAbrir} />
      </div>

      {(sinProyeccion.length > 0 || sinEvaluar.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {sinProyeccion.length > 0 && (
            <div className={`${E.tarjeta} overflow-hidden`}>
              <div className={E.cabTarjeta}><h2 className={E.tituloTarj}><AlertTriangle {...E.ICONO} className={E.iconoTitulo} /> Les falta la Proyección ({sinProyeccion.length})</h2></div>
              <div className="divide-y divide-feisen-borde-suave">
                {sinProyeccion.map(f => <Persona key={f.id} e={f.emp} onClick={() => onAbrir(f)} detalle={`Evaluación del ${formatoFecha(f.fecha)}: responde las tres preguntas`} />)}
              </div>
            </div>
          )}
          {sinEvaluar.length > 0 && (
            <div className={`${E.tarjeta} overflow-hidden`}>
              <div className={E.cabTarjeta}><h2 className={E.tituloTarj}>Sin evaluación completa ({sinEvaluar.length})</h2></div>
              <div className="divide-y divide-feisen-borde-suave">
                {sinEvaluar.map(e => <Persona key={e.id} e={e} onClick={() => onFicha(e)} detalle={[e.cargo, e.area].filter(Boolean).join(' · ') || 'Sin cargo'} />)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Inventarios › Informes (19/12/2026, opción B que escogió Angie): los cuatro informes de inventario en una
// sola pantalla con pestañas. Cada pestaña es la pantalla de siempre (con sus filtros y su Excel); aquí solo
// se les quita el título, porque lo da la pestaña. Las rutas viejas (/reportes/corte…) llevan a su pestaña.
import { useSearchParams, Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import InventarioFisico from './InventarioFisico'
import InformeKardex from './InformeKardex'
import CorteInventario from './CorteInventario'
import InformeTransferenciasInternas from './InformeTransferenciasInternas'

// ruta: la pantalla de antes; manda en los permisos (Configuración › Permisos sigue igual)
export const PESTANAS_INFORMES = [
  { clave: 'fisico',         nombre: 'Inventario físico',       ruta: '/reportes/inventario-fisico',       Pantalla: InventarioFisico },
  { clave: 'kardex',         nombre: 'Kardex',                  ruta: '/reportes/kardex',                  Pantalla: InformeKardex },
  { clave: 'corte',          nombre: 'Corte de inventario',     ruta: '/reportes/corte',                   Pantalla: CorteInventario },
  { clave: 'transferencias', nombre: 'Transferencias internas', ruta: '/reportes/transferencias-internas', Pantalla: InformeTransferenciasInternas },
]

// Para las rutas viejas: si la persona puede abrir Informes, va a la pestaña; si no, ve la pantalla sola
export function IrAInforme({ clave }) {
  const { puedeRuta } = useAuth()
  const p = PESTANAS_INFORMES.find(x => x.clave === clave)
  return puedeRuta('/reportes') ? <Navigate to={`/reportes?ver=${clave}`} replace /> : <p.Pantalla />
}

export default function Informes() {
  const { puedeRuta } = useAuth()
  const [params, setParams] = useSearchParams()
  const pestanas = PESTANAS_INFORMES.filter(p => puedeRuta(p.ruta))
  const activa = pestanas.find(p => p.clave === params.get('ver')) || pestanas[0]
  if (!activa) return <p className="py-14 text-center text-[13px] text-feisen-texto-2">No tienes informes de inventario habilitados.</p>
  const { Pantalla } = activa

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <p className="text-xs text-feisen-texto-2">Inventarios</p>
        <h1 className="text-xl font-normal tracking-tight text-feisen-texto">Informes</h1>
      </div>
      <div role="tablist" aria-label="Informes" className="flex gap-6 overflow-x-auto [scrollbar-width:none] border-b border-feisen-borde-suave -mx-4 px-4 sm:mx-0 sm:px-0">
        {pestanas.map(p => (
          <button key={p.clave} type="button" role="tab" aria-selected={p === activa}
            onClick={() => setParams({ ver: p.clave }, { replace: true })}
            className={`shrink-0 min-h-[44px] sm:min-h-0 sm:pb-2.5 text-[13px] border-b-2 whitespace-nowrap ${p === activa ? 'border-feisen-azul text-feisen-azul' : 'border-transparent text-feisen-texto-2 hover:text-feisen-texto'}`}>
            {p.nombre}
          </button>
        ))}
      </div>
      {/* Cada pantalla trae su propio ancho centrado; aquí va pegada a las pestañas */}
      <div role="tabpanel" className="[&>div]:max-w-none [&>div]:mx-0"><Pantalla key={activa.clave} enInformes /></div>
    </div>
  )
}

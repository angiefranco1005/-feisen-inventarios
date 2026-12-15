import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { borradoresCon } from '../../hooks/useBorrador'
import { AlertTriangle, CheckCircle, History } from './iconos'

// "hoy 3:42 p. m.", "ayer 8:10 a. m.", "12 dic 8:10 a. m."
function cuandoFue(ms) {
  const f = new Date(ms)
  const dia = d => d.toLocaleDateString('en-CA')
  const hora = f.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
  if (dia(f) === dia(new Date())) return `hoy ${hora}`
  if (dia(f) === dia(new Date(Date.now() - 86400000))) return `ayer ${hora}`
  return `${f.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} ${hora}`
}

const boton = 'min-h-[44px] px-3 rounded-lg text-sm font-semibold transition-colors'

// Aviso de que se recuperó un borrador (hooks/useBorrador.js), con opción de descartarlo.
export default function AvisoBorrador({ borrador }) {
  const { recuperado, fallo, descartar, descartable, cerrarAviso } = borrador
  const [confirmar, setConfirmar] = useState(false)
  useEffect(() => { if (!recuperado) setConfirmar(false) }, [recuperado])

  if (recuperado?.guardado) {
    return (
      <div role="status" className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl pl-4 pr-2 py-2 text-sm text-green-700">
        <CheckCircle size={18} className="shrink-0" />
        <p className="flex-1 min-w-0">Lo que estabas registrando <b>sí alcanzó a guardarse</b>. No lo repitas.</p>
        <button type="button" onClick={cerrarAviso} className={`${boton} hover:bg-white`}>Entendido</button>
      </div>
    )
  }
  if (!recuperado) {
    return fallo ? (
      <div role="status" className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
        <p>Este equipo no está dejando guardar el borrador. Termina y guarda antes de salir de esta pantalla.</p>
      </div>
    ) : null
  }

  const { cuando, faltantes, avisos, dudoso } = recuperado
  return (
    <div role="status" className="bg-feisen-azul-suave border border-blue-200 rounded-xl px-4 pt-3 pb-2 text-sm text-feisen-texto">
      <div className="flex items-start gap-3">
        <History size={18} className="shrink-0 mt-0.5 text-feisen-azul" />
        <div className="flex-1 min-w-0 space-y-1">
          <p className="font-semibold">Recuperamos lo que llevabas</p>
          <p className="text-feisen-texto-2">Borrador de {cuandoFue(cuando)} · todavía no está guardado.</p>
          {faltantes.length > 0 && <p className="text-amber-800 font-medium">Hay que agregar de nuevo: {faltantes.join(', ')}.</p>}
          {dudoso && <p className="text-amber-800 font-medium">La app se cerró mientras se guardaba. Antes de guardar otra vez, revisa que no haya quedado registrado.</p>}
          {avisos.map((a, i) => <p key={i} className="text-amber-800 font-medium">{a}</p>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1 mt-1">
        {confirmar ? <>
          <span className="mr-auto pl-[30px] text-feisen-texto-2">¿Borrar lo digitado?</span>
          <button type="button" onClick={() => setConfirmar(false)} className={`${boton} text-feisen-texto-2 hover:bg-white`}>No</button>
          <button type="button" onClick={descartar} className={`${boton} text-feisen-rojo hover:bg-white`}>Sí, borrar</button>
        </> : <>
          {descartable && <button type="button" onClick={() => setConfirmar(true)} className={`${boton} text-feisen-texto-2 hover:bg-white`}>Descartar</button>}
          <button type="button" onClick={cerrarAviso} className={`${boton} text-feisen-azul hover:bg-white`}>Seguir</button>
        </>}
      </div>
    </div>
  )
}

// En las listas cuyo formulario se abre en una ventana o panel: avisa qué quedó a medias y lo abre.
// `prefijo`: 'nc-nueva' o, si hay uno por registro, 'recogida:'. `texto(clave)` devuelve qué es, o null
// si ese ya no aplica. `abierto`: si hay un formulario abierto (para volver a mirar cuando se cierra).
export function RetomarBorrador({ prefijo, texto, abierto, onAbrir }) {
  const { perfil } = useAuth()
  const [lista, setLista] = useState([])
  useEffect(() => { setLista(abierto ? [] : borradoresCon(perfil?.id, prefijo)) }, [abierto, prefijo, perfil?.id])
  return lista.map(b => ({ ...b, que: texto(b.clave) })).filter(b => b.que).slice(0, 3).map(b => (
    <div key={b.clave} role="status" className="flex items-center gap-3 bg-feisen-azul-suave border border-blue-200 rounded-xl pl-4 pr-2 py-2 text-sm text-feisen-texto">
      <History size={18} className="shrink-0 text-feisen-azul" />
      <p className="flex-1 min-w-0"><b>{b.que}</b> <span className="text-feisen-texto-2">· {cuandoFue(b.cuando)}</span></p>
      <button type="button" onClick={() => onAbrir(b.clave)} className={`${boton} text-feisen-azul hover:bg-white`}>Retomar</button>
    </div>
  ))
}

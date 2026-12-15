import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBorradorForm } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import Modal from '../shared/Modal'
import Alerta from '../shared/Alerta'
import { FORMATO_ACTA, fechaCorta, leerActa, renglones } from './comun'
import { Etiqueta, btnAzul, btnBorde, campo } from './piezas'

// Pega el acta que redactó Claude, muestra lo que se entendió y la pasa al borrador.
export default function ModalPegarActa({ reunion, personas, tieneTexto, tareas, onCerrar, onAplicado }) {
  const [texto, setTexto] = useState('')
  const [leida, setLeida] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const borrador = useBorradorForm({ clave: `reunion-pegar:${reunion.id}`, form: texto, setForm: setTexto })

  function revisar() {
    const r = leerActa(texto, personas)
    if (!r) { setError('No encontré las secciones RESUMEN, DECISIONES, TEMAS ABIERTOS o TAREAS. Revisa que el texto las traiga como títulos.'); return }
    setError(''); setLeida(r)
  }
  async function aplicar() {
    setGuardando(true); setError('')
    try {
      const textos = Object.fromEntries(['resumen', 'decisiones', 'abiertos'].filter(k => leida[k]).map(k => [k, leida[k]]))
      if (Object.keys(textos).length) {
        const { error: e1 } = await supabase.from('reuniones').update(textos).eq('id', reunion.id)
        if (e1) throw e1
      }
      if (nuevas.length) {
        const { error: e2 } = await supabase.from('reunion_tareas').insert(nuevas.map(({ leido, ...t }) => ({ ...t, reunion_id: reunion.id })))
        if (e2) throw e2
      }
      borrador.borrar(); onAplicado(nuevas.length)
    } catch (e) { setError('No se pudo pasar al acta: ' + e.message); setGuardando(false) }
  }
  // Si se pega dos veces, las tareas que ya están no se repiten
  const nuevas = (leida?.tareas || []).filter(t => !tareas.some(x => x.titulo === t.titulo))
  const repetidas = (leida?.tareas.length || 0) - nuevas.length

  return (
    <Modal titulo="Pegar acta redactada" onCerrar={onCerrar}>
      {!leida ? (
        <div className="space-y-4">
          <AvisoBorrador borrador={borrador} />
          <label className="block"><Etiqueta>Texto que te entregó Claude</Etiqueta>
            <textarea autoFocus rows={12} value={texto} onChange={e => setTexto(e.target.value)} placeholder={FORMATO_ACTA} className={`${campo} py-2.5`} /></label>
          <Alerta tipo="error" mensaje={error} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCerrar} className={btnBorde}>Cancelar</button>
            <button type="button" onClick={revisar} disabled={!texto.trim()} className={btnAzul}>Revisar</button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-sm text-feisen-texto">
          <p>{leida.resumen ? 'Resumen' : 'Sin resumen'} · Decisiones: {renglones(leida.decisiones).length} · Temas abiertos: {renglones(leida.abiertos).length} · Tareas nuevas: {nuevas.length}</p>
          {nuevas.length > 0 && (
            <ul className="border border-feisen-borde rounded-lg divide-y divide-feisen-borde-suave">
              {nuevas.map((t, i) => (
                <li key={i} className="px-3 py-2.5">
                  <p className="font-medium break-words">{t.titulo}</p>
                  <p className="text-xs text-feisen-texto-2 mt-0.5">
                    {t.responsable || <span className="text-amber-700 font-medium">Responsable por confirmar (decía «{t.leido}»)</span>} · {t.vence ? fechaCorta(t.vence) : <span className="text-amber-700 font-medium">Fecha por confirmar</span>}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {repetidas > 0 && <p className="text-feisen-texto-2">{repetidas} ya estaban en el acta y no se repiten.</p>}
          {leida.sueltas.length > 0 && <Alerta tipo="alerta" mensaje={`Estas tareas no traían el formato y hay que agregarlas a mano: ${leida.sueltas.join(' / ')}`} />}
          {tieneTexto && <Alerta tipo="alerta" mensaje="Los textos que ya tiene el acta se reemplazan por estos. Las tareas que ya agregaste se conservan." />}
          <Alerta tipo="error" mensaje={error} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLeida(null)} className={btnBorde}>Volver</button>
            <button type="button" onClick={aplicar} disabled={guardando} className={btnAzul}>{guardando ? 'Pasando…' : 'Pasar al acta'}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

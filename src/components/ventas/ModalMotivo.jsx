import { useState } from 'react'
import Modal from '../shared/Modal'
import { Error as Aviso, botonPrincipal, botonSecundario, campo, etiqueta, mensajeError } from '../contabilidad/comun'

// Anular algo (remisión o recibo) pidiendo el porqué. `onAnular(motivo)` devuelve { error }.
export default function ModalMotivo({ titulo, explicacion, boton, onAnular, onCerrar, onListo }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const anular = async () => {
    if (!motivo.trim()) { setError('Escribe por qué se anula.'); return }
    setTrabajando(true); setError('')
    const { error } = await onAnular(motivo.trim())
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    onListo()
  }
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <div className="space-y-3">
        <p className="text-sm text-feisen-texto-2">{explicacion}</p>
        <label className="block"><span className={etiqueta}>Motivo</span>
          <textarea className={campo} rows={3} value={motivo} autoFocus onChange={e => setMotivo(e.target.value)} /></label>
        <Aviso mensaje={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={onCerrar}>Cancelar</button>
          <button type="button" className={`${botonPrincipal} !bg-feisen-rojo`} disabled={trabajando} onClick={anular}>{trabajando ? 'Anulando…' : boton}</button>
        </div>
      </div>
    </Modal>
  )
}

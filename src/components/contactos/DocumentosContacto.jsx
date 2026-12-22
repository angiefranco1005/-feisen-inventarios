// RUT y certificación bancaria de un cliente o proveedor. Responde: ¿tenemos sus papeles al día?
// Archivos privados (bucket 'contactos'); los ve y los sube quien ve y edita ese contacto como cliente o proveedor.
// Reglas en la base: supabase/migraciones/2026-12-22_contactos_documentos.sql.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Tarjeta } from '../contabilidad/FormatoDocumento'
import { fechaBreve } from '../contabilidad/ListaFina'
import { Error as Aviso, mensajeError } from '../contabilidad/comun'
import { TIPOS_SOPORTE, problemaSoporte, reducir } from '../contabilidad/comunCompras'

const BUCKET = 'contactos'
const TIPOS = [['rut', 'RUT'], ['banco', 'Certificación bancaria']]
const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }
const accion = 'min-h-[44px] sm:min-h-0 text-feisen-azul hover:underline underline-offset-4 disabled:opacity-50'

export default function DocumentosContacto({ contactoId, edita }) {
  const [docs, setDocs] = useState(null)   // { rut: {...}, banco: {...} }
  const [error, setError] = useState('')
  const [subiendo, setSubiendo] = useState(null)
  const archivoRef = useRef(null)
  const tipoRef = useRef(null)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('contacto_documentos').select('tipo, path, nombre, subido_at, persona:profiles(nombre)').eq('contacto_id', contactoId)
    if (error) { setError(mensajeError(error)); return }
    setDocs(Object.fromEntries((data || []).map(d => [d.tipo, d])))
  }, [contactoId])
  useEffect(() => { cargar() }, [cargar])

  const ver = async path => {
    setError('')
    const pestana = window.open('', '_blank')   // se abre ya: después del await el navegador la bloquearía
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60)   // el enlace vence al minuto
    if (error || !data?.signedUrl) { pestana?.close(); setError('No se pudo abrir el documento. Intenta otra vez.'); return }
    if (pestana) pestana.location = data.signedUrl; else window.location.assign(data.signedUrl)
  }

  const subir = async archivo => {
    const tipo = tipoRef.current
    if (!archivo || subiendo) return
    const problema = problemaSoporte(archivo).replace('El soporte', 'El documento')
    setError(problema)
    if (problema) return
    setSubiendo(tipo)
    try {
      const cuerpo = await reducir(archivo)
      const path = `${contactoId}/${tipo}/${Date.now()}.${EXT[cuerpo.type]}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, cuerpo, { contentType: cuerpo.type })
      if (error) throw error
      const r = await supabase.rpc('contacto_documento_guardar', { p_contacto: contactoId, p_tipo: tipo, p_path: path, p_nombre: archivo.name })
      if (r.error) { await supabase.storage.from(BUCKET).remove([path]); throw r.error }
      if (r.data) await supabase.storage.from(BUCKET).remove([r.data])   // el anterior
      await cargar()
    } catch (e) { setError(mensajeError(e)) } finally { setSubiendo(null) }
  }

  const faltan = docs ? TIPOS.filter(([k]) => !docs[k]).length : 0
  return (
    <Tarjeta titulo="Documentos" derecha={!docs ? null : faltan ? <span className="text-amber-700">{faltan === 1 ? 'falta 1' : `faltan ${faltan}`}</span> : 'completos'}>
      {docs && <ul className="-my-2 divide-y divide-feisen-borde-suave text-[13px]">
        {TIPOS.map(([k, nombre]) => {
          const d = docs[k]
          return (
            <li key={k} className="py-2 flex flex-wrap items-center justify-between gap-x-6">
              <div className="min-w-0">
                <p className="text-feisen-texto">{nombre}</p>
                {d ? <p className="text-xs text-feisen-texto-2">Subido el {fechaBreve(new Date(d.subido_at).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), true)}{d.persona?.nombre && ` por ${d.persona.nombre}`}</p>
                  : <p className="text-xs text-amber-700">Falta</p>}
              </div>
              <div className="flex gap-5">
                {d && <button type="button" className={accion} aria-label={`Ver ${nombre}`} onClick={() => ver(d.path)}>Ver</button>}
                {edita && <button type="button" className={accion} disabled={!!subiendo} aria-label={`${d ? 'Reemplazar' : 'Adjuntar'} ${nombre}`}
                  onClick={() => { tipoRef.current = k; archivoRef.current.click() }}>{subiendo === k ? 'Subiendo…' : d ? 'Reemplazar' : 'Adjuntar'}</button>}
              </div>
            </li>
          )
        })}
      </ul>}
      {edita && docs && faltan > 0 && <p className="mt-3 pt-3 border-t border-feisen-borde-suave text-xs text-feisen-texto-2">PDF de hasta 10 MB o foto.</p>}
      {error && <div className="mt-3"><Aviso mensaje={error} /></div>}
      <input ref={archivoRef} type="file" accept={TIPOS_SOPORTE} className="hidden" onChange={e => { const f = e.target.files[0]; e.target.value = ''; subir(f) }} />
    </Tarjeta>
  )
}

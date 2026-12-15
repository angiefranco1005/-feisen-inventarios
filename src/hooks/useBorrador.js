import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { marcarPendiente, quitarPendiente, nadaTocado } from '../lib/actualizacion'

// ── BORRADOR AUTOMÁTICO ──────────────────────────────────────────────────────
// Guarda en el dispositivo lo que se va digitando, separado por usuario y por formulario, y lo
// devuelve al volver (recarga, versión nueva, celular que cerró la app, salir de la pantalla).
//
//   const borrador = useBorrador({
//     clave: 'moldeo-nueva',            // una por formulario; al editar, con el id: `pedido-editar:${id}`
//     datos: { fecha, piezas },         // lo digitado (texto, números, listas; nada de archivos)
//     hayDatos: piezas.length > 0,      // ¿hay algo que valga la pena guardar?
//     listo: !cargando,                 // recupera cuando ya cargaron los catálogos
//     alRecuperar: d => {…},            // poner los datos en la pantalla; puede devolver avisos [texto]
//     alDescartar: limpiar,             // dejar el formulario en blanco
//     sinGuardar: [firma && 'la firma'],// lo que NO se puede conservar; se avisa al recuperar
//     base: registro.updated_at,        // al editar: si cambió desde el borrador, se avisa
//     yaGuardado: id => existe(id),     // ¿el registro con ese id ya está COMPLETO en la base?
//     descartable: !pendiente,          // false si ya se guardó una parte y falta terminarla
//   })
//   <AvisoBorrador borrador={borrador} />
//
// Al guardar: insertar con `id: borrador.idParaGuardar()` y, SOLO si quedó guardado, borrador.borrar().
// Ese id no cambia entre reintentos: si la app se cerró a mitad del guardado (o se perdió la
// respuesta, ver yaQuedo y esYaGuardado), el registro no se puede duplicar y al volver el borrador se quita solo.
//
// No se guardan existencias: el formulario las vuelve a consultar al recuperar y al guardar.
// ─────────────────────────────────────────────────────────────────────────────

const PREFIJO = 'feisen_borrador:'
const VERSION = 1
const DIAS_VIGENCIA = 15
const ESPERA = 400

export const nuevoId = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'
  .replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16))

const vencido = b => b?.v !== VERSION || Date.now() - b.cuando > DIAS_VIGENCIA * 86400000

function leer(llave) {
  try {
    const b = JSON.parse(localStorage.getItem(llave))
    return b && !vencido(b) ? b : null
  } catch { return null }
}
function quitar(llave) { try { localStorage.removeItem(llave) } catch { /* nada */ } }

export const llaveBorrador = (usuarioId, clave) => usuarioId && clave ? `${PREFIJO}${usuarioId}:${clave}` : null
export const leerBorrador = (usuarioId, clave) => { const l = llaveBorrador(usuarioId, clave); return l ? leer(l) : null }

// Claves de este usuario que empiezan por `prefijo` (ej: 'recogida:'), la más reciente primero
export function borradoresCon(usuarioId, prefijo) {
  const ini = llaveBorrador(usuarioId, prefijo)
  if (!ini) return []
  try {
    return Object.keys(localStorage).filter(k => k.startsWith(ini)).map(k => ({ clave: k.slice(llaveBorrador(usuarioId, ' ').length - 1), cuando: leer(k)?.cuando }))
      .filter(b => b.cuando).sort((a, b) => b.cuando - a.cuando)
  } catch { return [] }
}

export function limpiarBorradoresViejos() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIJO) && !leer(k)) localStorage.removeItem(k)
  } catch { /* sin almacenamiento */ }
}

// El id ya existe en la base, o el candado de movimientos repetidos (60 s) lo frenó: un intento
// anterior sí alcanzó a guardar
export const esYaGuardado = error => !!error && ((error.code === '23505' && /_pkey/.test(error.message || ''))
  || /ya se había guardado hace unos segundos/.test(error.message || ''))

export function useBorrador({ clave, datos, hayDatos, alRecuperar, alDescartar, listo = true, sinGuardar = [], base = null, yaGuardado, descartable = true }) {
  const { perfil } = useAuth()
  const llave = llaveBorrador(perfil?.id, clave)
  const idForm = useId()
  const [recuperado, setRecuperado] = useState(null) // { cuando, faltantes, avisos, dudoso } | { guardado: true }
  const [fallo, setFallo] = useState(false)          // el dispositivo no deja guardar

  const faltantes = sinGuardar.filter(Boolean)
  const textoFaltantes = faltantes.join('|')
  const texto = JSON.stringify(datos)
  const r = useRef({ revisada: null, lista: null, porEscribir: null, timer: null, id: nuevoId(), intento: false, suspendido: false, esperando: false, escrito: null }).current
  const actual = useRef({})
  actual.current = { alRecuperar, alDescartar, yaGuardado, base, llave, texto, textoFaltantes }

  const escribir = useCallback(() => {
    clearTimeout(r.timer)
    const p = r.porEscribir
    r.porEscribir = null
    if (!p) return
    try { localStorage.setItem(p.llave, JSON.stringify({ ...p.borrador, id: r.id, intento: r.intento })); r.escrito = p.firma; setFallo(false) }
    catch { setFallo(true) }
  }, [r])

  const preparar = useCallback(() => {
    const a = actual.current
    r.porEscribir = { llave: a.llave, firma: a.texto + a.textoFaltantes,
      borrador: { v: VERSION, cuando: Date.now(), base: a.base, faltantes: a.textoFaltantes ? a.textoFaltantes.split('|') : [], datos: JSON.parse(a.texto) } }
  }, [r])

  // 1. Recuperar, una sola vez por formulario
  useEffect(() => {
    if (r.revisada && r.revisada !== llave) { escribir(); r.revisada = null; r.lista = null; setRecuperado(null) }
    if (!llave || !listo || r.revisada === llave) return
    r.revisada = llave
    Object.assign(r, { id: nuevoId(), intento: false, suspendido: false, esperando: false, escrito: null })
    const b = leer(llave)
    if (!b) { r.lista = llave; return }
    ;(async () => {
      let dudoso = false
      if (b.intento) {
        // Se cerró la app durante un guardado: ¿alcanzó a quedar?
        try { if (await actual.current.yaGuardado?.(b.id)) { quitar(llave); r.lista = llave; setRecuperado({ guardado: true }); return } dudoso = !actual.current.yaGuardado }
        catch { dudoso = true }
      }
      if (r.revisada !== llave) return
      r.id = b.id || r.id
      r.intento = !!b.intento
      r.esperando = true // los datos tardan un instante en llegar a la pantalla: no borrar el borrador mientras tanto
      r.lista = llave
      let avisos = []
      try { avisos = await actual.current.alRecuperar?.(b.datos) || [] }
      catch { avisos = ['Una parte no se pudo recuperar; revisa antes de guardar.'] }
      if (b.base != null && actual.current.base != null && b.base !== actual.current.base) avisos = ['Este registro cambió después de tu borrador: revisa que no estés deshaciendo lo de otra persona.', ...avisos]
      setRecuperado({ cuando: b.cuando, faltantes: b.faltantes || [], avisos, dudoso })
    })()
  }, [llave, listo, r, escribir])

  // 2. Guardar mientras se digita
  useEffect(() => {
    if (!llave || r.lista !== llave) return
    if (r.suspendido) { if (!hayDatos) r.suspendido = false; return }
    if (!hayDatos) {
      if (r.esperando) return
      clearTimeout(r.timer); r.porEscribir = null; r.escrito = null
      quitar(llave)
      setRecuperado(p => p?.guardado ? p : null)
      if (r.intento) { r.intento = false; r.id = nuevoId() }
      return
    }
    r.esperando = false
    if (r.escrito === texto + textoFaltantes) return
    preparar()
    clearTimeout(r.timer)
    r.timer = setTimeout(escribir, ESPERA)
  }, [llave, listo, texto, hayDatos, textoFaltantes, r, escribir, preparar])

  // 3. Al salir (recarga, app en segundo plano, cambio de pantalla) se guarda sin esperar
  useEffect(() => {
    const alOcultar = () => { if (document.visibilityState === 'hidden') escribir() }
    window.addEventListener('pagehide', escribir)
    document.addEventListener('visibilitychange', alOcultar)
    return () => { window.removeEventListener('pagehide', escribir); document.removeEventListener('visibilitychange', alOcultar); escribir() }
  }, [escribir])

  // 4. Mientras haya algo digitado, la app no se actualiza sola
  useEffect(() => {
    if (!llave || !hayDatos) return
    marcarPendiente(idForm, !textoFaltantes && !fallo)
    return () => quitarPendiente(idForm)
  }, [llave, hayDatos, textoFaltantes, fallo, idForm])

  // Solo después de guardar con éxito. Queda quieto hasta que el formulario se limpie.
  const borrar = useCallback(() => {
    clearTimeout(r.timer)
    Object.assign(r, { porEscribir: null, escrito: null, intento: false, id: nuevoId(), suspendido: true, esperando: false })
    if (actual.current.llave) quitar(actual.current.llave)
    quitarPendiente(idForm)
    nadaTocado()
    setRecuperado(null)
  }, [r, idForm])

  const idParaGuardar = useCallback(() => {
    r.intento = true
    if (actual.current.llave && r.lista === actual.current.llave) { preparar(); escribir() }
    return r.id
  }, [r, preparar, escribir])

  // El registro con el id anterior quedó anulado: se sigue con uno nuevo
  const otroId = useCallback(() => { r.id = nuevoId(); return idParaGuardar() }, [r, idParaGuardar])

  // Al reintentar: ¿el intento anterior sí quedó y solo se perdió la respuesta?
  const yaQuedo = useCallback(async () => {
    if (!r.intento || !actual.current.yaGuardado) return false
    try { return !!(await actual.current.yaGuardado(r.id)) } catch { return false }
  }, [r])

  const descartar = useCallback(() => { borrar(); actual.current.alDescartar?.() }, [borrar])
  const cerrarAviso = useCallback(() => setRecuperado(null), [])

  return { recuperado, fallo: fallo && hayDatos, borrar, descartar, descartable, cerrarAviso, idParaGuardar, otroId, yaQuedo }
}

// Versión corta para formularios con un solo estado. Se guarda cuando `form` es distinto de como se
// abrió; al recuperar o descartar usa `setForm`. Si el formulario es una ventana de la misma pantalla,
// `clave` es null mientras está cerrada (y `form` se llena en el mismo momento en que se abre).
//   tabla: 'cargos'   al crear: con insert({ id: borrador.idParaGuardar(), … }) sabe si ya quedó
//   editando: true    al editar: avisa si el registro cambió después del borrador
export function useBorradorForm({ clave, form, setForm, listo = true, editando = false, tabla, ...resto }) {
  const r = useRef({ clave: null, original: null }).current
  if (!clave || !listo) r.clave = null
  else if (r.clave !== clave) { r.clave = clave; r.original = JSON.stringify(form) }
  const b = useBorrador({
    clave, listo, datos: form, hayDatos: r.clave != null && JSON.stringify(form) !== r.original,
    base: editando ? r.original : null,
    alRecuperar: d => setForm(Array.isArray(d) || d === null || typeof d !== 'object' ? d : { ...JSON.parse(r.original), ...d }),
    alDescartar: () => setForm(JSON.parse(r.original), true),
    yaGuardado: tabla && (async id => {
      const { data, error } = await supabase.from(tabla).select('id').eq('id', id).maybeSingle()
      if (error) throw error
      return !!data
    }),
    ...resto,
  })
  // Después de guardar, lo que hay en pantalla es el nuevo punto de partida (páginas que siguen abiertas)
  const { borrar } = b
  return { ...b, borrar: useCallback(() => { r.clave = null; borrar() }, [r, borrar]) }
}

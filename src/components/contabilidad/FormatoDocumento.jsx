// El formato de la cotización (Angie, 15/12/2026) para los demás documentos: franja con el número y en qué va,
// tarjetas a la izquierda y, a la derecha, el total con lo que se puede hacer y el historial.
// Lo usan cotización (solo la franja), remisión, compra, recibo de caja y pago, tanto al registrar como ya hechos.
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { ArrowLeft, Check, Mail, MapPin, Phone, User } from '../shared/iconos'
import { botonPrincipal, botonSecundario, etiqueta, fechaCorta, mensajeError, pesos } from './comun'
import { iniciales } from './Historial'
import { useAlVolver } from './VentanaRegistro'

export const tarjeta = 'bg-white border border-feisen-borde rounded-xl'
const ancho = 'w-full justify-center min-h-[44px]'
export const botonAncho = `${botonPrincipal} ${ancho}`
export const botonAnchoSecundario = `${botonSecundario} ${ancho}`

// Número que le tocaría al próximo documento de ese tipo (RM, CP, RC, CE). Es probable, no reservado: el definitivo lo
// pone la base al registrar, y si otra persona registra primero se lo lleva. Devuelve [número o null, volver a leerlo].
export function useProximo(tipo) {
  const [numero, setNumero] = useState(null)
  const leer = useCallback(async () => {
    const { data } = await supabase.from('conta_tipos_comprobante').select('siguiente').eq('codigo', tipo).maybeSingle()
    setNumero(data?.siguiente || null)
  }, [tipo])
  useEffect(() => { leer() }, [leer])
  useAlVolver(leer)
  return [numero, leer]
}

// En qué va: [nombre, detalle, hecha]
function Etapas({ etapas }) {
  return (
    <ol className="grid gap-1.5 mt-4" style={{ gridTemplateColumns: `repeat(${etapas.length}, minmax(0, 1fr))` }}>
      {etapas.map(([nombre, detalle, hecha]) => (
        <li key={nombre} className={`border-t-[3px] pt-1.5 text-[11px] sm:text-xs leading-tight ${hecha ? 'border-white text-white' : 'border-white/30 text-white/75'}`}>
          <span className="font-medium flex items-center gap-1">{hecha && <Check size={12} className="shrink-0 hidden sm:block" />}{nombre}</span><span>{detalle}</span>
        </li>))}
    </ol>
  )
}

// Tira azul y roja del membrete de FC + franja con el número, la persona y en qué va
export function Franja({ sobre, estado, numero, persona, etapas }) {
  return (
    <header className="rounded-xl overflow-hidden bg-white border border-feisen-borde">
      <div aria-hidden="true" className="flex h-1.5 mb-1"><span className="flex-[3] bg-feisen-azul" /><span className="flex-1 bg-feisen-rojo" /></div>
      <div className="bg-feisen-azul text-white px-4 sm:px-5 py-4">
        <div className="flex items-center justify-between gap-3"><p className="text-xs text-white/75">{sobre}</p>{estado}</div>
        <h1 className="text-xl sm:text-2xl font-semibold mt-0.5 break-words">{numero}{persona && <span className="font-medium"> · {persona}</span>}</h1>
        {etapas && <Etapas etapas={etapas} />}
      </div>
    </header>
  )
}

// `nuevo`: { tipo: 'Remisión nueva', probable: 'RM-0002' | null } mientras no se ha registrado; si no, `sobre` y `numero`.
// La letra de los campos baja a 13 px en computador; en celular sigue en 16 (con menos, el iPhone hace zoom).
export default function FormatoDocumento({ volver, lista, nuevo, sobre, numero, persona, estado, etapas, antes, lateral, children }) {
  const titulo = nuevo ? nuevo.tipo : numero
  useEffect(() => {
    const previo = document.title
    document.title = titulo || lista
    return () => { document.title = previo }
  }, [titulo, lista])
  return (
    <div className="space-y-4 pb-4">
      <Link to={volver} className="text-xs text-gray-400 inline-flex items-center gap-1 py-3 -my-3 hover:text-feisen-texto"><ArrowLeft size={12} /> {lista}</Link>
      <Franja estado={estado} persona={persona} etapas={etapas}
        sobre={nuevo ? `${nuevo.tipo}${nuevo.probable ? ' · número probable, queda fijo al registrar' : ''}` : sobre} numero={nuevo ? nuevo.probable || nuevo.tipo : numero} />
      {antes}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start sm:[&_input]:!text-[13px] sm:[&_textarea]:!text-[13px]">
        <div className="space-y-4 min-w-0">{children}</div>
        <aside className="space-y-4 min-w-0">{lateral}</aside>
      </div>
    </div>
  )
}

export function Tarjeta({ titulo, derecha, className = '', children }) {
  return (
    <section className={tarjeta}>
      {titulo && <h2 className="px-4 py-3 text-sm font-semibold text-feisen-texto border-b border-feisen-borde-suave flex items-baseline justify-between gap-3"><span>{titulo}</span>{derecha && <span className="font-normal text-xs text-feisen-texto-2">{derecha}</span>}</h2>}
      <div className={`p-4 ${className}`}>{children}</div>
    </section>
  )
}

// Cliente o proveedor con sus datos. `children`: el buscador mientras se está registrando.
export function Persona({ titulo, nombre, tercero, children }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full bg-feisen-azul-suave text-feisen-azul font-semibold text-sm hidden sm:grid place-items-center">{nombre ? iniciales(nombre) : <User size={20} />}</span>
      <div className="flex-1 min-w-0">
        <span className={etiqueta}>{titulo}</span>
        {children || <p className="font-semibold text-feisen-texto break-words">{nombre || '—'}</p>}
        {tercero && <p className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-feisen-texto-2">
          {tercero.numero_documento && <span>{tercero.tipo_documento || 'NIT'} {tercero.numero_documento}{tercero.dv ? `-${tercero.dv}` : ''}</span>}
          {(tercero.ciudad || tercero.direccion) && <span className="inline-flex items-center gap-1 min-w-0"><MapPin size={13} className="shrink-0" />{[tercero.direccion, tercero.ciudad].filter(Boolean).join(', ')}</span>}
          {tercero.telefono && <span className="inline-flex items-center gap-1"><Phone size={13} className="shrink-0" />{tercero.telefono}</span>}
          {tercero.email && <span className="inline-flex items-center gap-1 min-w-0 break-all"><Mail size={13} className="shrink-0" />{tercero.email}</span>}
        </p>}
      </div>
    </div>
  )
}

// El valor grande, lo que se puede hacer y los datos. datos: [título, valor]; los vacíos (false / null) no salen.
export function Resumen({ titulo = 'Total', valor, datos = [], children }) {
  return (
    <section className={`${tarjeta} p-4`}>
      <p className={etiqueta}>{titulo}</p>
      <p className="text-[28px] leading-tight font-semibold tabular-nums text-feisen-azul break-words">{pesos(valor)}</p>
      <div className="space-y-2 mt-4">{children}</div>
      <dl className="mt-4 pt-3 border-t border-feisen-borde-suave text-sm">
        {datos.filter(Boolean).map(([t, v]) => <div key={t} className="flex justify-between gap-3 py-1.5"><dt className="text-feisen-texto-2 shrink-0">{t}</dt><dd className="text-feisen-texto text-right min-w-0 break-words tabular-nums">{v}</dd></div>)}
      </dl>
    </section>
  )
}

// Al registrar se llega a la página del documento con esto en la navegación: { texto, problema, probable, otra: [texto, ruta] }
export const alRegistrar = (texto, resto) => ({ replace: true, state: { recien: { texto, ...resto } } })
export function RecienRegistrado({ numero }) {
  const r = useLocation().state?.recien
  if (!r) return null
  return (
    <div role="status" className={`${tarjeta} px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-x-4`}>
      <p className="text-feisen-texto min-w-0"><Check size={15} className="inline mr-1.5 text-green-700" />{numero} {r.texto}{r.probable && r.probable !== numero && <span className="text-feisen-texto-2"> Alguien registró otro antes y por eso no quedó como {r.probable}.</span>}
        {r.problema && <span className="block text-feisen-rojo">{r.problema}</span>}</p>
      {r.otra && <Link to={r.otra[1]} className="shrink-0 py-2.5 text-[13px] font-medium text-feisen-azul">{r.otra[0]}</Link>}
    </div>
  )
}

// Un documento ya hecho: lo lee por id, lo vuelve a leer al regresar a la ventana y avisa si no existe.
// consulta: id => consulta de supabase · armar: fila => documento. Devuelve { doc, error, setError, recargar }.
export const CAMPOS_PERSONA = 'nombre, tipo_documento, numero_documento, dv, direccion, ciudad, telefono, email'
export function useDocumento(id, consulta, armar = d => d) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState('')
  const recargar = useCallback(async () => {
    const { data, error } = await consulta(id)
    if (error || !data) { setError(error && error.code !== '22P02' ? mensajeError(error) : 'Este documento no existe o no lo puedes ver.'); return } // 22P02: el enlace no trae un id
    setError(''); setDoc(armar(data))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDoc(null); recargar() }, [recargar])
  useAlVolver(recargar)
  return { doc, error, setError, recargar }
}
export const Anulado = ({ por, fecha, motivo }) => <p className={`${tarjeta} !border-feisen-rojo px-4 py-3 text-sm text-feisen-rojo`}>Anulado por {por || '—'} el {fechaCorta(fecha)}: {motivo}</p>
export const TarjetaNotas = ({ texto }) => texto ? <Tarjeta><span className={etiqueta}>Notas</span><p className="text-sm text-feisen-texto whitespace-pre-wrap break-words">{texto}</p></Tarjeta> : null

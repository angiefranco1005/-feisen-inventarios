import { useMemo, useRef, useState } from 'react'
import { useBorradorForm, esYaGuardado } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { NotaOdoo, useVieneDeOdoo } from '../contactos/desdeOdoo'
import { coincideBusqueda } from '../../utils/busqueda'
import { EncabezadoPagina, PanelLateral, useAviso, useAtajoBuscar } from '../shared/ui'
import { ChevronRight, Plus } from '../shared/iconos'
import {
  Buscador, Cargando, Chip, Error, botonPrincipal, campo, etiqueta, mensajeError,
  usePermisoConta, useTerceros,
} from './comun'

// Terceros de la contabilidad de FC: clientes, proveedores, trabajadores y otros. Responde:
// ¿a quién le pongo este movimiento? Registra y Todo crean y editan; Ve solo consulta.
const TIPOS_DOC = [['NIT', 'NIT'], ['CC', 'Cédula'], ['CE', 'Cédula de extranjería'], ['PAS', 'Pasaporte'], ['TI', 'Tarjeta de identidad'], ['OTRO', 'Otro']]
const ROLES = [['es_cliente', 'Cliente', 'Clientes'], ['es_proveedor', 'Proveedor', 'Proveedores'], ['es_empleado', 'Trabajador', 'Trabajadores']]

export default function Terceros() {
  const { terceros, cargando, error, recargar } = useTerceros()
  const { registra } = usePermisoConta()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [busqueda, setBusqueda] = useState('')
  const [rol, setRol] = useState(null)
  const [abierto, setAbierto] = useState(null)

  const activos = terceros.filter(t => t.activo)
  const lista = useMemo(() => terceros.filter(t =>
    (rol === 'inactivos' ? !t.activo : t.activo && (!rol || t[rol]))
    && coincideBusqueda(`${t.nombre} ${t.numero_documento || ''} ${t.ciudad || ''}`, busqueda)
  ), [terceros, rol, busqueda])

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad" titulo="Terceros"
        subtitulo="Clientes, proveedores y trabajadores a los que se les cargan los movimientos.">
        {registra && <button type="button" className={botonPrincipal} onClick={() => setAbierto({ nuevo: true })}><Plus size={16} /> Nuevo tercero</button>}
      </EncabezadoPagina>
      <Error mensaje={error} />

      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por nombre o documento  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!rol} onClick={() => setRol(null)}>Todos · {activos.length}</Chip>
        {ROLES.map(([k, , plural]) => <Chip key={k} activo={rol === k} onClick={() => setRol(rol === k ? null : k)}>{plural} · {activos.filter(t => t[k]).length}</Chip>)}
        {terceros.length > activos.length && <Chip activo={rol === 'inactivos'} onClick={() => setRol(rol === 'inactivos' ? null : 'inactivos')}>Inactivos · {terceros.length - activos.length}</Chip>}
      </div>

      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">
              {terceros.length === 0 ? 'Todavía no hay terceros. Crea el primero con «Nuevo tercero»; también se pueden crear desde un comprobante.' : 'Ningún tercero coincide con el filtro.'}
            </p>
          ) : (
            <ul className="divide-y divide-feisen-borde-suave">
              {lista.map(t => (
                <li key={t.id}>
                  <button type="button" onClick={() => setAbierto(t)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-feisen-fondo">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-feisen-texto truncate">{t.nombre}</p>
                      <p className="text-xs text-feisen-texto-2 truncate">{t.numero_documento ? `${t.tipo_documento} ${t.numero_documento}${t.dv ? `-${t.dv}` : ''}` : 'Sin documento'}{t.ciudad ? ` · ${t.ciudad}` : ''}</p>
                    </div>
                    <div className="hidden sm:flex gap-1">
                      {ROLES.filter(([k]) => t[k]).map(([k, n]) => <span key={k} className="rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-fondo text-feisen-texto-2">{n}</span>)}
                    </div>
                    <ChevronRight size={16} className="text-gray-300 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {abierto && (
        <PanelLateral etiqueta="Tercero" onCerrar={() => setAbierto(null)} encabezado={
          <h2 className="text-lg font-semibold text-feisen-texto">{abierto.nuevo ? 'Nuevo tercero' : abierto.nombre}</h2>
        }>
          <FormTercero tercero={abierto.nuevo ? null : abierto} soloLectura={!registra}
            onGuardado={async t => { await recargar(); setAbierto(null); avisar(`Tercero ${t.nombre} guardado`) }} />
        </PanelLateral>
      )}
      {aviso}
    </div>
  )
}

// Formulario de tercero. Se usa aquí y desde un comprobante (crear sin salir de la nota).
// `inicial`: valores sugeridos para uno nuevo (p. ej. el nombre que se estaba buscando).
export function FormTercero({ tercero, inicial = {}, soloLectura = false, onGuardado }) {
  const base = tercero || { tipo_documento: 'NIT', activo: true, ...inicial }
  const [f, setF] = useState({
    tipo_documento: base.tipo_documento || 'NIT', numero_documento: base.numero_documento || '', dv: base.dv || '',
    nombre: base.nombre || '', es_cliente: !!base.es_cliente, es_proveedor: !!base.es_proveedor, es_empleado: !!base.es_empleado,
    direccion: base.direccion || '', ciudad: base.ciudad || '', telefono: base.telefono || '', email: base.email || '',
    activo: base.activo !== false,
  })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const deOdoo = useVieneDeOdoo(tercero)
  const cerrado = soloLectura || deOdoo // lo que viene de Odoo Feisen se corrige allá
  const [repetido, setRepetido] = useState(null) // ya hay un contacto con ese documento
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))
  const borrador = useBorradorForm({
    clave: soloLectura ? null : tercero ? `tercero-editar:${tercero.id}` : `tercero-nuevo:${Object.keys(inicial).join('-')}`,
    editando: !!tercero, tabla: 'conta_terceros', form: f, setForm: setF,
  })

  const guardar = async () => {
    if (!f.nombre.trim()) { setError('Escribe el nombre.'); return }
    const numero = f.numero_documento.replace(/\D/g, '')
    // Contactos (19-dic-2026): nadie nuevo sin NIT o cédula, y nada de repetidos
    if (!tercero && !numero) { setError('Escribe el NIT o la cédula. Sin documento no se le puede facturar ni pagar.'); return }
    setRepetido(null)
    if (numero) {
      const { data: otros } = await supabase.from('conta_terceros').select('*').eq('numero_documento', numero).neq('id', tercero?.id || '00000000-0000-0000-0000-000000000000').limit(1)
      if (otros?.length) { setRepetido(otros[0]); return }
    }
    setGuardando(true); setError('')
    const fila = {
      ...f, nombre: f.nombre.trim().toUpperCase(), numero_documento: f.numero_documento.replace(/\D/g, '') || null, dv: f.dv.trim() || null,
      direccion: f.direccion.trim() || null, ciudad: f.ciudad.trim() || null, telefono: f.telefono.trim() || null, email: f.email.trim() || null,
    }
    let r
    if (tercero) r = await supabase.from('conta_terceros').update(fila).eq('id', tercero.id).select().single()
    else {
      // Contactos (paso 3): se crea en la base sin repetir el documento, aunque ya exista en otra área
      const c = await supabase.rpc('contacto_crear', { p_tipo: fila.tipo_documento, p_numero: fila.numero_documento, p_dv: fila.dv, p_nombre: fila.nombre,
        p_cliente: fila.es_cliente, p_proveedor: fila.es_proveedor, p_datos: { direccion: fila.direccion, ciudad: fila.ciudad, telefono: fila.telefono, email: fila.email } })
      r = c.error ? c : await supabase.from('conta_terceros').select().eq('id', c.data[0].id).single()
    }
    setGuardando(false)
    if (r.error) { setError(mensajeError(r.error)); return }
    borrador.borrar()
    onGuardado(r.data)
  }

  // Usa el contacto que ya existe, con las marcas pedidas (p. ej. cliente desde una cotización)
  const usarRepetido = async () => {
    const marcas = Object.fromEntries(['es_cliente', 'es_proveedor'].filter(k => f[k] && !repetido[k]).map(k => [k, true]))
    let fila = repetido
    if (Object.keys(marcas).length) {
      setGuardando(true)
      const r = await supabase.from('conta_terceros').update(marcas).eq('id', repetido.id).select().single()
      setGuardando(false)
      if (r.error) { setError(mensajeError(r.error)); return }
      fila = r.data
    }
    borrador.borrar()
    onGuardado(fila)
  }

  return (
    <div className="space-y-3">
      <AvisoBorrador borrador={borrador} />
      {deOdoo && <NotaOdoo />}
      <label className="block"><span className={etiqueta}>Nombre o razón social</span>
        <input className={campo} value={f.nombre} disabled={cerrado} autoFocus={!tercero} onChange={e => cambiar('nombre', e.target.value)} /></label>
      <div className="grid grid-cols-[1fr_1.4fr_64px] gap-2">
        <label className="block"><span className={etiqueta}>Documento</span>
          <select className={campo} value={f.tipo_documento} disabled={cerrado} onChange={e => cambiar('tipo_documento', e.target.value)}>
            {TIPOS_DOC.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select></label>
        <label className="block"><span className={etiqueta}>Número</span>
          <input className={campo} inputMode="numeric" value={f.numero_documento} disabled={cerrado} onChange={e => cambiar('numero_documento', e.target.value)} /></label>
        <label className="block"><span className={etiqueta}>DV</span>
          <input className={campo} inputMode="numeric" maxLength={1} value={f.dv} disabled={cerrado || f.tipo_documento !== 'NIT'} onChange={e => cambiar('dv', e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      <div className="flex flex-wrap gap-4 py-1">
        {ROLES.map(([k, n]) => (
          <label key={k} className="flex items-center gap-2 text-sm text-feisen-texto">
            <input type="checkbox" className="w-4 h-4" checked={f[k]} disabled={soloLectura} onChange={e => cambiar(k, e.target.checked)} /> {n}
          </label>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className={etiqueta}>Ciudad</span><input className={campo} value={f.ciudad} disabled={cerrado} onChange={e => cambiar('ciudad', e.target.value)} /></label>
        <label className="block"><span className={etiqueta}>Teléfono</span><input className={campo} value={f.telefono} disabled={cerrado} onChange={e => cambiar('telefono', e.target.value)} /></label>
        <label className="block sm:col-span-2"><span className={etiqueta}>Dirección</span><input className={campo} value={f.direccion} disabled={cerrado} onChange={e => cambiar('direccion', e.target.value)} /></label>
        <label className="block sm:col-span-2"><span className={etiqueta}>Correo</span><input className={campo} type="email" value={f.email} disabled={cerrado} onChange={e => cambiar('email', e.target.value)} /></label>
      </div>
      {tercero && (
        <label className="flex items-center gap-2 text-sm text-feisen-texto">
          <input type="checkbox" className="w-4 h-4" checked={f.activo} disabled={soloLectura} onChange={e => cambiar('activo', e.target.checked)} /> Activo
        </label>
      )}
      {repetido && <div className="text-sm text-feisen-texto bg-feisen-azul-suave rounded-lg px-3 py-2">
        Ya existe en Contactos con ese documento: <strong className="font-semibold">{repetido.nombre}</strong>.{' '}
        {!tercero && <button type="button" disabled={guardando} onClick={usarRepetido} className="text-feisen-azul underline underline-offset-4">Usar ese contacto</button>}
      </div>}
      <Error mensaje={error} />
      {!soloLectura && (
        <div className="flex justify-end gap-2">
          <button type="button" className={botonPrincipal} disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : tercero ? 'Guardar cambios' : 'Crear tercero'}</button>
        </div>
      )}
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useBorradorForm, esYaGuardado } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import Modal from '../shared/Modal'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { Download, Percent, Plus, Upload } from '../shared/iconos'
import {
  Buscador, Cargando, Chip, Error as Aviso, Selector, botonPrincipal, botonSecundario, campo, etiqueta, fechaCorta, formatoEntrada,
  leerPesos, mensajeError, pesos,
} from '../contabilidad/comun'
import { Etiqueta, NIVELES, leerPrecio, usePermisoVentas, usePrecios, useProductosErp } from './comun'
import { descargarPrecios, leerExcelPrecios } from './excelPrecios'

// Lista de precios de ventas: ¿a cómo se vende esto? Responde con los 4 niveles de cada producto.
// Primero lo que hay que arreglar: precios que no están unidos a un producto del ERP (no se pueden cotizar).
const PASO = 100
const tienePrecio = p => NIVELES.some(({ n }) => p[`precio_${n}`])
const FILTROS = [
  ['revisar', 'Sin producto del ERP', p => p.activo && p.tipo === 'producto' && !p.of_producto_id && tienePrecio(p)],
  ['sinprecio', 'Sin ningún precio', p => p.activo && !tienePrecio(p)],
  ['motores', 'Motores', p => p.activo && p.tipo === 'motor'],
  ['inactivos', 'Inactivos', p => !p.activo],
]

export default function ListaPrecios() {
  const { precios, cargando, error, recargar } = usePrecios()
  const { todo } = usePermisoVentas()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null), archivoRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [categoria, setCategoria] = useState('')
  const [limite, setLimite] = useState(PASO)
  const [abierto, setAbierto] = useState(null)
  const [aumentando, setAumentando] = useState(false)
  const [subida, setSubida] = useState(null)

  const activos = precios.filter(p => p.activo)
  const categorias = useMemo(() => {
    const m = new Map()
    for (const p of precios) if (p.activo && p.categoria) m.set(p.categoria, (m.get(p.categoria) || 0) + 1)
    return [...m].sort((a, b) => a[0].localeCompare(b[0], 'es'))
  }, [precios])
  const lista = useMemo(() => {
    const cumple = FILTROS.find(f => f[0] === filtro)?.[2] || (p => p.activo)
    return precios.filter(p => cumple(p) && (!categoria || p.categoria === categoria)
      && coincideBusqueda(`${p.descripcion} ${p.codigo || ''} ${p.sku || ''} ${p.categoria || ''} ${p.producto?.nombre || ''}`, busqueda))
  }, [precios, filtro, categoria, busqueda])
  useEffect(() => { setLimite(PASO) }, [filtro, categoria, busqueda])

  const alElegirArchivo = async e => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (archivo) setSubida(await leerExcelPrecios(archivo, precios))
  }

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Ventas" titulo="Lista de precios" subtitulo="De aquí salen los precios de las cotizaciones." />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={botonSecundario} disabled={cargando} onClick={() => descargarPrecios(activos)}><Download size={16} /> Descargar Excel</button>
        {todo && <>
          <button type="button" className={botonSecundario} disabled={cargando} onClick={() => archivoRef.current?.click()}><Upload size={16} /> Subir Excel</button>
          <input ref={archivoRef} type="file" accept=".xlsx,.xls" className="hidden" aria-label="Subir Excel de precios" onChange={alElegirArchivo} />
          <button type="button" className={botonSecundario} disabled={cargando || !lista.length} onClick={() => setAumentando(true)}><Percent size={16} /> Subir o bajar %</button>
          <button type="button" className={botonPrincipal} onClick={() => setAbierto({ nuevo: true })}><Plus size={16} /> Nuevo precio</button>
        </>}
      </div>
      <Aviso mensaje={error} />

      <div className="flex flex-wrap gap-2">
        <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por nombre o código  ( / )" />
        <select aria-label="Categoría" className={`${campo} !w-full sm:!w-72`} value={categoria} onChange={e => setCategoria(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categorias.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {activos.length}</Chip>
        {FILTROS.map(([k, nombre, cumple]) => {
          const n = precios.filter(cumple).length
          return n > 0 && <Chip key={k} activo={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>{nombre} · {n}</Chip>
        })}
      </div>
      {filtro === 'revisar' && (
        <p className="rounded-lg bg-amber-50 text-amber-700 text-sm px-4 py-3">
          Tienen precio, pero no se pueden cotizar hasta decir a qué producto del ERP corresponden. Abre cada uno para unirlo o para crear el producto.
        </p>
      )}

      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_repeat(4,120px)] gap-3 px-4 py-2 text-xs font-medium uppercase tracking-wide text-feisen-texto-2 border-b border-feisen-borde-suave">
            <span>Producto</span>{NIVELES.map(({ n, nombre }) => <span key={n} className="text-right">{n} · {nombre}</span>)}
          </div>
          {lista.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{precios.length ? 'Ningún precio coincide con el filtro.' : 'La lista está vacía. Agrega un precio o sube el Excel.'}</p>
          ) : (
            <ul className="divide-y divide-feisen-borde-suave">
              {lista.slice(0, limite).map(p => (
                <li key={p.id}>
                  <button type="button" onClick={() => setAbierto(p)} className="w-full text-left px-4 py-3 hover:bg-feisen-fondo lg:grid grid-cols-[minmax(0,1fr)_repeat(4,120px)] gap-3 items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-feisen-texto lg:truncate">{p.descripcion}</p>
                      <p className="text-xs text-feisen-texto-2 truncate">
                        {[p.codigo, p.categoria].filter(Boolean).join(' · ')}
                        {p.tipo === 'producto' && !p.of_producto_id && <span className="text-amber-700">{p.codigo || p.categoria ? ' · ' : ''}Sin producto del ERP</span>}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-2 lg:mt-0 lg:contents">
                      {NIVELES.map(({ n, nombre }) => (
                        <span key={n} className="flex justify-between lg:block lg:text-right text-sm tabular-nums text-feisen-texto">
                          <span className="lg:hidden text-feisen-texto-2">{nombre}</span>
                          {p[`precio_${n}`] ? pesos(p[`precio_${n}`]) : <span className="text-gray-400">—</span>}
                        </span>
                      ))}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lista.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-feisen-borde-suave text-xs text-feisen-texto-2">
              <span>Mostrando {Math.min(limite, lista.length)} de {lista.length}</span>
              {lista.length > limite && <button type="button" className="text-sm font-medium text-feisen-azul py-1" onClick={() => setLimite(l => l + PASO)}>Ver más</button>}
            </div>
          )}
        </div>
      )}

      {abierto && <DetallePrecio precio={abierto.nuevo ? null : abierto} precios={precios} editable={todo} onCerrar={() => setAbierto(null)}
        onGuardado={async texto => { await recargar(); setAbierto(null); avisar(texto) }} />}
      {aumentando && <ModalPorcentaje filas={lista} onCerrar={() => setAumentando(false)} onListo={async texto => { await recargar(); setAumentando(false); avisar(texto) }} />}
      {subida && <ModalSubida subida={subida} onCerrar={() => setSubida(null)} onListo={async texto => { await recargar(); setSubida(null); avisar(texto) }} />}
      {aviso}
    </div>
  )
}

function DetallePrecio({ precio, precios, editable, onCerrar, onGuardado }) {
  const { productos, recargarProductos } = useProductosErp()
  const [f, setF] = useState({
    tipo: precio?.tipo || 'producto', codigo: precio?.codigo || '', sku: precio?.sku || '', categoria: precio?.categoria || '', descripcion: precio?.descripcion || '',
    of_producto_id: precio?.of_producto_id || null, no_operacional: !!precio?.no_operacional, activo: precio?.activo !== false,
    ...Object.fromEntries(NIVELES.map(({ n }) => [`precio_${n}`, formatoEntrada(precio?.[`precio_${n}`])])),
  })
  const [historial, setHistorial] = useState([])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))
  const borrador = useBorradorForm({
    clave: !editable ? null : precio ? `precio-editar:${precio.id}` : 'precio-nuevo', editando: !!precio, tabla: 'ventas_precios', form: f, setForm: setF,
  })

  useEffect(() => {
    if (!precio) return
    let vivo = true
    supabase.from('ventas_precios_historial').select('*, usuario:profiles(nombre)').eq('precio_id', precio.id).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => vivo && setHistorial(data || []))
    return () => { vivo = false }
  }, [precio])

  // Un producto del ERP solo puede tener un precio: los ya unidos no se ofrecen
  const opciones = useMemo(() => {
    const ocupados = new Set(precios.filter(p => p.of_producto_id && p.id !== precio?.id).map(p => p.of_producto_id))
    return productos.filter(p => !ocupados.has(p.id)).map(p => ({ id: p.id, texto: p.nombre }))
  }, [productos, precios, precio])

  const crearProducto = async () => {
    const nombre = f.descripcion.trim().toUpperCase()
    if (!nombre) { setError('Escribe primero la descripción.'); return }
    const igual = productos.find(p => p.nombre.trim().toUpperCase() === nombre)
    if (igual) {
      if (opciones.some(o => o.id === igual.id)) { cambiar('of_producto_id', igual.id); setError('') } else setError('Ese producto ya existe y ya tiene otro precio en la lista.')
      return
    }
    if (!window.confirm(`Se crea en el ERP el producto:\n\n${nombre}\n\n¿Seguir?`)) return
    const { data: sesion } = await supabase.auth.getUser()
    const { data, error } = await supabase.from('of_productos').insert({ nombre, creado_por: sesion.user.id }).select('id').single()
    if (error) { setError(mensajeError(error)); return }
    await recargarProductos()
    cambiar('of_producto_id', data.id); setError('')
  }

  const guardar = async () => {
    if (!f.descripcion.trim()) { setError('Escribe la descripción.'); return }
    setGuardando(true); setError('')
    const fila = {
      tipo: f.tipo, codigo: f.codigo.trim() || null, sku: f.sku.trim() || null, categoria: f.categoria.trim() || null, descripcion: f.descripcion.trim(),
      of_producto_id: f.tipo === 'motor' ? null : f.of_producto_id, no_operacional: f.no_operacional, activo: f.activo,
      ...Object.fromEntries(NIVELES.map(({ n }) => [`precio_${n}`, leerPrecio(f[`precio_${n}`])])),
    }
    const { error } = precio ? await supabase.from('ventas_precios').update(fila).eq('id', precio.id).select('id').single() : await supabase.from('ventas_precios').insert({ ...fila, id: borrador.idParaGuardar() })
    setGuardando(false)
    if (error && !esYaGuardado(error)) { setError(/ventas_precios_producto_uq/.test(error.message) ? 'Ese producto ya tiene otro precio en la lista.' : mensajeError(error)); return }
    borrador.borrar()
    onGuardado(precio ? 'Precio guardado' : 'Precio agregado')
  }

  return (
    <PanelLateral etiqueta="Precio" onCerrar={onCerrar} encabezado={<>
      <h2 className="text-lg font-semibold text-feisen-texto">{precio ? precio.descripcion : 'Nuevo precio'}</h2>
      {precio && <p className="text-xs text-feisen-texto-2">{precio.tipo === 'motor' ? 'Motor' : 'Producto'}{precio.codigo ? ` · ${precio.codigo}` : ''}</p>}
    </>}>
      <div className="space-y-4">
        <AvisoBorrador borrador={borrador} />
        <div className="grid grid-cols-2 gap-3">
          {NIVELES.map(({ n, nombre }) => (
            <label key={n} className="block"><span className={etiqueta}>{n} · {nombre}</span>
              <input className={`${campo} text-right tabular-nums`} inputMode="decimal" placeholder="Sin precio" disabled={!editable} value={f[`precio_${n}`]}
                onChange={e => cambiar(`precio_${n}`, e.target.value)} onBlur={e => cambiar(`precio_${n}`, formatoEntrada(leerPesos(e.target.value)))} /></label>
          ))}
        </div>
        {f.tipo === 'producto' && (
          <div>
            <span className={etiqueta}>Producto del ERP</span>
            {editable
              ? <Selector opciones={opciones} valor={f.of_producto_id} onCambiar={v => cambiar('of_producto_id', v)} placeholder="Buscar producto…" vacio="No aparece: no existe o ya tiene precio" />
              : <p className="text-sm text-feisen-texto">{precio?.producto?.nombre || 'Sin unir'}</p>}
            {editable && !f.of_producto_id && (
              <p className="text-xs text-feisen-texto-2 mt-1">Sin esto no se puede cotizar. <button type="button" className="font-medium text-feisen-azul py-1" onClick={crearProducto}>No existe: crearlo en el ERP</button></p>
            )}
          </div>
        )}
        <label className="block"><span className={etiqueta}>Descripción</span>
          <textarea rows={2} className={campo} disabled={!editable} value={f.descripcion} onChange={e => cambiar('descripcion', e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Código</span><input className={campo} disabled={!editable} value={f.codigo} onChange={e => cambiar('codigo', e.target.value)} /></label>
          <label className="block"><span className={etiqueta}>SKU</span><input className={campo} disabled={!editable} value={f.sku} onChange={e => cambiar('sku', e.target.value)} /></label>
          <label className="block"><span className={etiqueta}>Categoría</span><input className={campo} disabled={!editable} value={f.categoria} onChange={e => cambiar('categoria', e.target.value)} /></label>
          <label className="block"><span className={etiqueta}>Tipo</span>
            <select className={campo} disabled={!editable || !!precio} value={f.tipo} onChange={e => cambiar('tipo', e.target.value)}><option value="producto">Producto</option><option value="motor">Motor</option></select></label>
        </div>
        <label className="flex items-start gap-2 text-sm text-feisen-texto py-1">
          <input type="checkbox" className="w-4 h-4 mt-0.5" disabled={!editable} checked={f.no_operacional} onChange={e => cambiar('no_operacional', e.target.checked)} />
          <span>Ingreso no operacional <span className="text-feisen-texto-2">(chatarra, viruta: va a la cuenta 425502)</span></span>
        </label>
        {precio && <label className="flex items-center gap-2 text-sm text-feisen-texto py-1">
          <input type="checkbox" className="w-4 h-4" disabled={!editable} checked={f.activo} onChange={e => cambiar('activo', e.target.checked)} /> Activo</label>}
        <Aviso mensaje={error} />
        {editable && <div className="flex justify-end"><button type="button" className={botonPrincipal} disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button></div>}
      </div>
      {historial.length > 0 && (
        <section>
          <h3 className={etiqueta}>Últimos cambios de precio</h3>
          <ul className="divide-y divide-feisen-borde-suave text-sm">
            {historial.map(h => (
              <li key={h.id} className="py-2 flex justify-between gap-3">
                <span className="text-feisen-texto-2">{fechaCorta(h.created_at)} · nivel {h.nivel}{h.usuario?.nombre ? ` · ${h.usuario.nombre}` : ''}</span>
                <span className="tabular-nums text-feisen-texto text-right">{h.anterior ? pesos(h.anterior) : 'sin precio'} → {h.nuevo ? pesos(h.nuevo) : 'sin precio'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PanelLateral>
  )
}

// Cambia varios precios en una sola orden: o quedan todos o ninguno. `descripcion` y `tipo` van porque
// la base los exige en un upsert; no cambian.
const guardarVarios = filas => supabase.from('ventas_precios').upsert(filas.map(({ p, valores }) => ({ id: p.id, tipo: p.tipo, descripcion: p.descripcion, ...valores })))

function ModalPorcentaje({ filas, onCerrar, onListo }) {
  const [texto, setTexto] = useState('')
  const [niveles, setNiveles] = useState([1, 2, 3, 4])
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const pct = parseFloat(texto.replace(',', '.'))
  const valido = Number.isFinite(pct) && pct !== 0 && pct > -100 && pct <= 200 && niveles.length > 0
  const nuevo = v => Math.max(100, Math.round(Number(v) * (1 + pct / 100) / 100) * 100)
  const cambios = !valido ? [] : filas.map(p => ({
    p,
    valores: Object.fromEntries(NIVELES.map(({ n }) => [`precio_${n}`, niveles.includes(n) && p[`precio_${n}`] ? nuevo(p[`precio_${n}`]) : p[`precio_${n}`]])),
  })).filter(c => niveles.some(n => c.p[`precio_${n}`]))
  const ejemplo = cambios[0] && niveles.find(n => cambios[0].p[`precio_${n}`])

  const aplicar = async () => {
    setTrabajando(true); setError('')
    const { error } = await guardarVarios(cambios)
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    onListo(`Precios actualizados en ${cambios.length} productos`)
  }
  return (
    <Modal titulo="Subir o bajar precios" onCerrar={onCerrar}>
      <div className="space-y-4">
        <p className="text-sm text-feisen-texto-2">Se aplica a los {filas.length} que tienes filtrados en la lista. El resultado se redondea a $ 100.</p>
        <label className="block"><span className={etiqueta}>Porcentaje</span>
          <input className={campo} inputMode="text" autoFocus placeholder="Ej.: 8 para subir, -5 para bajar" value={texto} onChange={e => setTexto(e.target.value)} /></label>
        <div><span className={etiqueta}>Niveles</span>
          <div className="flex flex-wrap gap-2">{NIVELES.map(({ n, nombre }) => (
            <Chip key={n} activo={niveles.includes(n)} onClick={() => setNiveles(x => x.includes(n) ? x.filter(y => y !== n) : [...x, n])}>{n} · {nombre}</Chip>))}</div></div>
        {ejemplo && <p className="text-sm text-feisen-texto">Cambian {cambios.length} productos. Ejemplo: {cambios[0].p.descripcion} pasa de {pesos(cambios[0].p[`precio_${ejemplo}`])} a <b>{pesos(cambios[0].valores[`precio_${ejemplo}`])}</b>.</p>}
        <Aviso mensaje={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={onCerrar}>Cancelar</button>
          <button type="button" className={botonPrincipal} disabled={!cambios.length || trabajando} onClick={aplicar}>{trabajando ? 'Guardando…' : 'Aplicar'}</button>
        </div>
      </div>
    </Modal>
  )
}

function ModalSubida({ subida, onCerrar, onListo }) {
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  if (subida.error) return <Modal titulo="Subir Excel" onCerrar={onCerrar}><Aviso mensaje={subida.error} /></Modal>
  const { cambios, nuevos, problemas } = subida
  const quitados = cambios.reduce((s, c) => s + c.difs.filter(d => !d.despues).length, 0)

  const aplicar = async () => {
    setTrabajando(true); setError('')
    let r = { error: null }
    if (cambios.length) r = await guardarVarios(cambios.map(c => ({ p: c.precio, valores: c.valores })))
    if (!r.error && nuevos.length) {
      r = await supabase.from('ventas_precios').insert(nuevos)
      if (r.error && cambios.length) r = { error: { message: `Los precios cambiados sí quedaron, pero los nuevos no: ${mensajeError(r.error)}` } }
    }
    setTrabajando(false)
    if (r.error) { setError(mensajeError(r.error)); return }
    onListo(`Lista actualizada: ${cambios.length} cambiados, ${nuevos.length} nuevos`)
  }
  return (
    <Modal titulo="Revisa antes de guardar" onCerrar={onCerrar}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Etiqueta tono="azul">Cambian · {cambios.length}</Etiqueta><Etiqueta>Nuevos · {nuevos.length}</Etiqueta>
          {quitados > 0 && <Etiqueta tono="ambar">Precios que se borran · {quitados}</Etiqueta>}
          {problemas.length > 0 && <Etiqueta tono="rojo">No se toman · {problemas.length}</Etiqueta>}
        </div>
        {problemas.length > 0 && <ul className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3 space-y-1 max-h-40 overflow-y-auto">{problemas.map(p => <li key={p}>{p}</li>)}</ul>}
        {cambios.length + nuevos.length === 0 && <p className="text-sm text-feisen-texto-2">El archivo tiene los mismos precios que el ERP: no hay nada que guardar.</p>}
        {cambios.length > 0 && (
          <ul className="divide-y divide-feisen-borde-suave max-h-72 overflow-y-auto">
            {cambios.map(c => (
              <li key={c.precio.id} className="py-2 text-sm"><p className="text-feisen-texto">{c.precio.descripcion}</p>
                {c.difs.map(d => <p key={d.nivel} className="text-xs tabular-nums text-feisen-texto-2">Nivel {d.nivel}: {d.antes ? pesos(d.antes) : 'sin precio'} → <span className={d.despues ? 'text-feisen-texto' : 'text-amber-700'}>{d.despues ? pesos(d.despues) : 'sin precio'}</span></p>)}
              </li>
            ))}
          </ul>
        )}
        {nuevos.length > 0 && <div><span className={etiqueta}>Nuevos</span><ul className="text-sm text-feisen-texto max-h-40 overflow-y-auto">{nuevos.map(n => <li key={n.tipo + n.descripcion}>{n.descripcion}</li>)}</ul></div>}
        <Aviso mensaje={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={onCerrar}>Cancelar</button>
          {cambios.length + nuevos.length > 0 && <button type="button" className={botonPrincipal} disabled={trabajando} onClick={aplicar}>{trabajando ? 'Guardando…' : 'Guardar cambios'}</button>}
        </div>
      </div>
    </Modal>
  )
}

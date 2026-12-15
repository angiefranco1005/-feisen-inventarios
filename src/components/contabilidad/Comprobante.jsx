import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useBorradorForm, esYaGuardado } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import Modal from '../shared/Modal'
import { useAviso } from '../shared/ui'
import { ArrowLeft, Plus, Trash2, UserPlus } from '../shared/iconos'
import {
  Cargando, Error, EstadoComprobante, Selector, SelectorCentro, botonPrincipal, botonSecundario, campo, etiqueta, fechaCorta, hoy,
  formatoEntrada, leerPesos, mensajeError, numeroComprobante, pesos, textoCuenta, textoTercero, useCentros, useCuentas, usePermisoConta, useTerceros,
} from './comun'
import Historial from './Historial'
import { FormTercero } from './Terceros'
import { DetalleRemision } from '../ventas/Remisiones'

// Un comprobante: se arma en borrador (se puede guardar a medias), y al contabilizarlo la base
// revisa partida doble, terceros obligatorios, cuentas resumen y mes cerrado, y le da el número.
// Contabilizado ya no se edita: se anula con un motivo y se hace otro.
const lineaVacia = () => ({ clave: crypto.randomUUID(), cuenta_id: null, tercero_id: null, centro_costo: '', detalle: '', debito: '', credito: '' })

export default function Comprobante() {
  const { id } = useParams()
  const nuevo = id === 'nuevo'
  const navigate = useNavigate()
  const [aviso, avisar] = useAviso()
  const { registra } = usePermisoConta()
  const { cuentas } = useCuentas()
  const { centros, nombreCentro } = useCentros()
  const { terceros, recargar: recargarTerceros } = useTerceros()
  const [tipos, setTipos] = useState([])
  const [cab, setCab] = useState({ tipo: 'NC', fecha: hoy(), concepto: '', tercero_id: null })
  const [lineas, setLineas] = useState([lineaVacia(), lineaVacia()])
  const [comp, setComp] = useState(null) // fila guardada
  const [cargando, setCargando] = useState(!nuevo)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [anulando, setAnulando] = useState(false)
  const [viendoRemision, setViendoRemision] = useState(false)
  const [creandoTercero, setCreandoTercero] = useState(null) // índice de línea, o 'cab'

  const cargar = useCallback(async () => {
    const t = await supabase.from('conta_tipos_comprobante').select('*').eq('activo', true).order('codigo')
    setTipos(t.data || [])
    if (nuevo) return
    const { data, error } = await supabase.from('conta_comprobantes')
      .select('*, creador:profiles!conta_comprobantes_creado_por_fkey(nombre), contabilizador:profiles!conta_comprobantes_contabilizado_por_fkey(nombre), anulador:profiles!conta_comprobantes_anulado_por_fkey(nombre), conta_lineas(*)')
      .eq('id', id).single()
    if (error) { setError(mensajeError(error)); setCargando(false); return }
    setComp(data)
    setCab({ tipo: data.tipo, fecha: data.fecha, concepto: data.concepto, tercero_id: data.tercero_id })
    const ls = [...(data.conta_lineas || [])].sort((a, b) => a.orden - b.orden)
      .map(l => ({ clave: l.id, cuenta_id: l.cuenta_id, tercero_id: l.tercero_id, centro_costo: l.centro_costo || '', detalle: l.detalle || '', debito: formatoEntrada(l.debito), credito: formatoEntrada(l.credito) }))
    setLineas(ls.length ? ls : [lineaVacia(), lineaVacia()])
    setCargando(false)
  }, [id, nuevo])
  useEffect(() => { cargar() }, [cargar])

  const editable = registra && (nuevo || comp?.estado === 'borrador')
  const borrador = useBorradorForm({
    clave: !editable ? null : nuevo ? 'comprobante-nuevo' : `comprobante-editar:${comp.id}`, editando: !nuevo,
    form: { cab, lineas }, setForm: d => { setCab(d.cab); setLineas(d.lineas) },
    yaGuardado: async compId => {
      const { data, error } = await supabase.from('conta_lineas').select('id').eq('comprobante_id', compId).limit(1)
      if (error) throw error
      return data.length > 0
    },
  })
  const cuentaPorId = useMemo(() => Object.fromEntries(cuentas.map(c => [c.id, c])), [cuentas])
  const opcionesCuenta = useMemo(() => cuentas.filter(c => c.acepta_movimiento && c.activa)
    .map(c => ({ id: c.id, texto: textoCuenta(c), detalle: [c.banco, c.numero_cuenta_banco].filter(Boolean).join(' · ') || undefined })), [cuentas])
  const opcionesTercero = useMemo(() => terceros.filter(t => t.activo).map(t => ({ id: t.id, texto: textoTercero(t) })), [terceros])
  const terceroPorId = useMemo(() => Object.fromEntries(terceros.map(t => [t.id, t])), [terceros])

  const usadas = lineas.filter(l => l.cuenta_id || leerPesos(l.debito) || leerPesos(l.credito))
  const debitos = usadas.reduce((s, l) => s + leerPesos(l.debito), 0)
  const creditos = usadas.reduce((s, l) => s + leerPesos(l.credito), 0)
  const diferencia = Math.round((debitos - creditos) * 100) / 100

  // Avisos antes de contabilizar (la base los vuelve a revisar)
  const problemas = []
  usadas.forEach((l, i) => {
    const c = cuentaPorId[l.cuenta_id]
    if (!l.cuenta_id) problemas.push(`Línea ${i + 1}: falta la cuenta.`)
    if (!!leerPesos(l.debito) === !!leerPesos(l.credito)) problemas.push(`Línea ${i + 1}: lleva valor en débito o en crédito, no en los dos ni en ninguno.`)
    if (c?.exige_tercero && !l.tercero_id) problemas.push(`Línea ${i + 1}: la cuenta ${c.codigo} pide tercero.`)
    if (c?.exige_centro && !l.centro_costo) problemas.push(`Línea ${i + 1}: la cuenta ${c.codigo} pide centro de costo.`)
  })
  if (usadas.length < 2) problemas.push('Hacen falta al menos dos líneas.')
  if (diferencia !== 0) problemas.push(`No cuadra: la diferencia es ${pesos(diferencia)}.`)
  if (!cab.concepto.trim()) problemas.push('Falta el concepto.')

  const cambiarLinea = (i, k, v) => setLineas(ls => ls.map((l, j) => {
    if (j !== i) return l
    const n = { ...l, [k]: v }
    if (k === 'debito' && v) n.credito = ''
    if (k === 'credito' && v) n.debito = ''
    if (k === 'cuenta_id' && !cuentaPorId[v]?.exige_centro) n.centro_costo = ''
    // al elegir una cuenta que pide tercero, se propone el tercero del encabezado
    if (k === 'cuenta_id' && v && !n.tercero_id && cab.tercero_id && cuentaPorId[v]?.exige_tercero) n.tercero_id = cab.tercero_id
    return n
  }))
  // Nueva línea con el valor que falta para cuadrar, del lado que falta
  const agregarLinea = () => setLineas(ls => [...ls, {
    ...lineaVacia(),
    debito: diferencia < 0 ? formatoEntrada(-diferencia) : '',
    credito: diferencia > 0 ? formatoEntrada(diferencia) : '',
  }])

  // Guarda el borrador: encabezado + reemplaza todas sus líneas. Devuelve el id.
  const guardar = async () => {
    if (!cab.concepto.trim()) throw { message: 'Escribe el concepto del comprobante.' }
    const fila = { tipo: cab.tipo, fecha: cab.fecha, concepto: cab.concepto.trim(), tercero_id: cab.tercero_id }
    const compId = comp?.id || borrador.idParaGuardar()
    let existe = !!comp
    if (!existe) {
      const { error } = await supabase.from('conta_comprobantes').insert({ ...fila, id: compId })
      existe = esYaGuardado(error) // un intento anterior alcanzó a crearlo
      if (error && !existe) throw error
    }
    if (existe) {
      const { error } = await supabase.from('conta_comprobantes').update(fila).eq('id', compId)
      if (error) throw error
    }
    const { error: eBorrar } = await supabase.from('conta_lineas').delete().eq('comprobante_id', compId)
    if (eBorrar) throw eBorrar
    const filas = usadas.filter(l => l.cuenta_id).map((l, i) => ({
      comprobante_id: compId, orden: i, cuenta_id: l.cuenta_id, tercero_id: l.tercero_id, centro_costo: l.centro_costo || null, detalle: l.detalle.trim() || null,
      debito: leerPesos(l.debito), credito: leerPesos(l.credito),
    })).filter(l => (l.debito > 0) !== (l.credito > 0))
    if (filas.length) {
      const { error } = await supabase.from('conta_lineas').insert(filas)
      if (error) throw error
    }
    return compId
  }

  const accion = async (fn, exito) => {
    setTrabajando(true); setError('')
    try { await fn(); exito && avisar(exito) }
    catch (e) { setError(mensajeError(e)) }
    finally { setTrabajando(false) }
  }

  const guardarBorrador = () => accion(async () => {
    const compId = await guardar()
    if (nuevo) { borrador.borrar(); navigate(`/contabilidad/comprobantes/${compId}`, { replace: true }) }
    else { await cargar(); borrador.borrar() }
  }, 'Borrador guardado')

  const contabilizar = () => accion(async () => {
    const compId = await guardar()
    const { data, error } = await supabase.rpc('conta_contabilizar', { p_comprobante: compId })
    if (error) {
      // quedó guardado como borrador; se muestra el porqué
      borrador.borrar()
      if (nuevo) navigate(`/contabilidad/comprobantes/${compId}`, { replace: true })
      throw error
    }
    if (nuevo) { borrador.borrar(); navigate(`/contabilidad/comprobantes/${compId}`, { replace: true }) }
    else { borrador.borrar(); await cargar() }
    avisar(`Contabilizado como ${data}`)
  })

  const borrarBorrador = () => accion(async () => {
    if (!window.confirm('¿Borrar este borrador? No se puede deshacer.')) return
    const { error } = await supabase.from('conta_comprobantes').delete().eq('id', comp.id)
    if (error) throw error
    borrador.borrar()
    navigate('/contabilidad/comprobantes')
  })

  if (cargando) return <Cargando />

  const titulo = nuevo ? 'Nueva nota contable' : `${tipos.find(t => t.codigo === cab.tipo)?.nombre || cab.tipo} ${comp?.numero ? numeroComprobante(comp) : ''}`.trim()

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={() => navigate('/contabilidad/comprobantes')} className="text-xs text-gray-400 inline-flex items-center gap-1 hover:text-feisen-texto">
            <ArrowLeft size={12} /> Comprobantes
          </button>
          <h1 className="text-xl font-semibold text-feisen-texto flex items-center gap-2">{titulo} {comp && <EstadoComprobante estado={comp.estado} />}</h1>
          {comp && (
            <p className="text-sm text-feisen-texto-2 mt-0.5">
              Creado por {comp.creador?.nombre || '—'}
              {comp.contabilizado_at && ` · contabilizado por ${comp.contabilizador?.nombre || '—'} el ${fechaCorta(comp.contabilizado_at)}`}
            </p>
          )}
        </div>
        {comp?.origen === 'recibo' && <Link className={botonSecundario} to={`/contabilidad/recibos?ver=${comp.origen_id}`}>Ver recibo de caja</Link>}
        {comp?.origen === 'compra' && <Link className={botonSecundario} to={`/contabilidad/compras?ver=${comp.origen_id}`}>Ver compra</Link>}
        {comp?.origen === 'egreso' && <Link className={botonSecundario} to={`/contabilidad/pagos?ver=${comp.origen_id}`}>Ver pago</Link>}
        {comp?.origen === 'remision' && <button type="button" className={botonSecundario} onClick={() => setViendoRemision(true)}>Ver remisión</button>}
        {registra && comp?.estado === 'contabilizado' && comp.origen === 'manual' && (
          <button type="button" className={botonSecundario} onClick={() => setAnulando(true)}>Anular</button>
        )}
      </div>

      <AvisoBorrador borrador={borrador} />

      {comp?.estado === 'anulado' && (
        <div className="rounded-lg bg-feisen-rojo-suave text-feisen-rojo text-sm px-4 py-3">
          Anulado por {comp.anulador?.nombre || '—'} el {fechaCorta(comp.anulado_at)}: {comp.motivo_anulacion}. No cuenta en ningún informe.
        </div>
      )}

      {/* Encabezado */}
      <div className="bg-white border border-feisen-borde rounded-xl p-4 grid gap-3 sm:grid-cols-[150px_170px_1fr]">
        <label className="block"><span className={etiqueta}>Tipo</span>
          <select className={campo} value={cab.tipo} disabled={!editable || !!comp} onChange={e => setCab(c => ({ ...c, tipo: e.target.value }))}>
            {tipos.filter(t => t.manual || t.codigo === cab.tipo).map(t => <option key={t.codigo} value={t.codigo}>{t.codigo} · {t.nombre}</option>)}
          </select></label>
        <label className="block"><span className={etiqueta}>Fecha</span>
          <input type="date" className={campo} value={cab.fecha} disabled={!editable} onChange={e => setCab(c => ({ ...c, fecha: e.target.value }))} /></label>
        <label className="block"><span className={etiqueta}>Concepto</span>
          <input className={campo} value={cab.concepto} disabled={!editable} placeholder="Por qué se hace este comprobante" onChange={e => setCab(c => ({ ...c, concepto: e.target.value }))} /></label>
        <div className="sm:col-span-3">
          <span className={etiqueta}>Tercero principal <span className="normal-case tracking-normal font-normal">(opcional: se propone en las líneas que lo piden)</span></span>
          {editable
            ? <div className="flex gap-2">
                <Selector opciones={opcionesTercero} valor={cab.tercero_id} onCambiar={v => setCab(c => ({ ...c, tercero_id: v }))} placeholder="Buscar tercero…" vacio="No existe: créalo con el botón de al lado" />
                <button type="button" title="Crear tercero" aria-label="Crear tercero" className={botonSecundario} onClick={() => setCreandoTercero('cab')}><UserPlus size={16} /></button>
              </div>
            : <p className="text-sm text-feisen-texto py-2">{textoTercero(terceroPorId[cab.tercero_id]) || '—'}</p>}
        </div>
      </div>

      {/* Líneas */}
      <div className="bg-white border border-feisen-borde rounded-xl">
        <div className="hidden lg:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.4fr)_140px_140px_36px] gap-2 px-4 py-2 text-xs font-medium uppercase tracking-wide text-feisen-texto-2 border-b border-feisen-borde-suave">
          <span>Cuenta</span><span>Tercero</span><span>Detalle</span><span className="text-right">Débito</span><span className="text-right">Crédito</span><span />
        </div>
        <ul className="divide-y divide-feisen-borde-suave">
          {lineas.map((l, i) => {
            const c = cuentaPorId[l.cuenta_id]
            const faltaTercero = c?.exige_tercero && !l.tercero_id
            return (
              <li key={l.clave} className="px-4 py-3 grid gap-2 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.4fr)_140px_140px_36px] lg:items-start">
                {editable ? (
                  <>
                    <div className="space-y-2 min-w-0">
                      <Selector opciones={opcionesCuenta} valor={l.cuenta_id} onCambiar={v => cambiarLinea(i, 'cuenta_id', v)} placeholder="Cuenta: código o nombre" />
                      {(c?.exige_centro || l.centro_costo) && <SelectorCentro centros={centros} valor={l.centro_costo} onCambiar={v => cambiarLinea(i, 'centro_costo', v)} />}
                    </div>
                    <div className="flex gap-1">
                      <Selector opciones={opcionesTercero} valor={l.tercero_id} onCambiar={v => cambiarLinea(i, 'tercero_id', v)}
                        placeholder={c?.exige_tercero ? 'Tercero (obligatorio)' : 'Tercero'} invalido={faltaTercero} vacio="No existe: créalo con el botón de al lado" />
                      <button type="button" title="Crear tercero" aria-label="Crear tercero" onClick={() => setCreandoTercero(i)} className="px-2 text-feisen-texto-2 hover:text-feisen-azul"><UserPlus size={16} /></button>
                    </div>
                    <input className={`${campo} py-2`} value={l.detalle} placeholder="Detalle" onChange={e => cambiarLinea(i, 'detalle', e.target.value)} />
                    <div className="grid grid-cols-2 gap-2 lg:contents">
                      <input className={`${campo} py-2 text-right tabular-nums`} inputMode="decimal" placeholder="Débito" value={l.debito} onChange={e => cambiarLinea(i, 'debito', e.target.value)}
                        onBlur={e => e.target.value && cambiarLinea(i, 'debito', formatoEntrada(leerPesos(e.target.value)))} />
                      <input className={`${campo} py-2 text-right tabular-nums`} inputMode="decimal" placeholder="Crédito" value={l.credito} onChange={e => cambiarLinea(i, 'credito', e.target.value)}
                        onBlur={e => e.target.value && cambiarLinea(i, 'credito', formatoEntrada(leerPesos(e.target.value)))} />
                    </div>
                    <button type="button" aria-label={`Quitar línea ${i + 1}`} onClick={() => setLineas(ls => ls.length > 1 ? ls.filter((_, j) => j !== i) : [lineaVacia()])}
                      className="justify-self-end p-2 text-gray-400 hover:text-feisen-rojo"><Trash2 size={16} /></button>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-feisen-texto">{textoCuenta(c)}{l.centro_costo && <span className="block text-xs text-feisen-texto-2">{nombreCentro(l.centro_costo)}</span>}</span>
                    <span className="text-sm text-feisen-texto-2">{terceroPorId[l.tercero_id]?.nombre || ''}</span>
                    <span className="text-sm text-feisen-texto-2">{l.detalle}</span>
                    <span className="text-sm text-right tabular-nums text-feisen-texto">{leerPesos(l.debito) ? pesos(leerPesos(l.debito)) : ''}</span>
                    <span className="text-sm text-right tabular-nums text-feisen-texto">{leerPesos(l.credito) ? pesos(leerPesos(l.credito)) : ''}</span>
                    <span />
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {editable && (
          <div className="px-4 py-2 border-t border-feisen-borde-suave">
            <button type="button" onClick={agregarLinea} className="text-sm font-medium text-feisen-azul inline-flex items-center gap-1 py-1"><Plus size={14} /> Agregar línea</button>
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,5.2fr)_140px_140px_36px] gap-2 px-4 py-3 bg-feisen-fondo border-t border-feisen-borde-suave rounded-b-xl text-sm">
          <span className="hidden lg:block text-feisen-texto-2">Totales</span>
          <span className="text-right tabular-nums font-semibold text-feisen-texto"><span className="lg:hidden font-normal text-feisen-texto-2">Débitos </span>{pesos(debitos)}</span>
          <span className="text-right tabular-nums font-semibold text-feisen-texto"><span className="lg:hidden font-normal text-feisen-texto-2">Créditos </span>{pesos(creditos)}</span>
          <span />
          {diferencia !== 0 && (
            <span className="col-span-2 lg:col-span-4 text-right font-medium text-feisen-rojo">Diferencia {pesos(diferencia)} · {diferencia > 0 ? 'faltan créditos' : 'faltan débitos'}</span>
          )}
        </div>
      </div>

      <Error mensaje={error} />

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {problemas.length > 0 && usadas.length > 0 && <p className="mr-auto text-xs text-amber-700 max-w-md">{problemas[0]}{problemas.length > 1 ? ` (y ${problemas.length - 1} más)` : ''}</p>}
          {comp && <button type="button" className={`${botonSecundario} text-feisen-rojo`} disabled={trabajando} onClick={borrarBorrador}>Borrar</button>}
          <button type="button" className={botonSecundario} disabled={trabajando} onClick={guardarBorrador}>Guardar borrador</button>
          <button type="button" className={botonPrincipal} disabled={trabajando || problemas.length > 0} onClick={contabilizar}>{trabajando ? 'Un momento…' : 'Contabilizar'}</button>
        </div>
      )}

      {comp && <Historial documento="comprobante" id={comp.id} version={comp} puedeNota={registra} className="bg-white border border-feisen-borde rounded-xl p-4" />}

      {anulando && <ModalAnular comprobante={comp} onCerrar={() => setAnulando(false)} onAnulado={async () => { setAnulando(false); await cargar(); avisar('Comprobante anulado') }} />}

      {viendoRemision && <DetalleRemision id={comp.origen_id} onCerrar={() => setViendoRemision(false)} onAnulada={async () => { setViendoRemision(false); await cargar(); avisar('Remisión anulada') }} />}

      {creandoTercero !== null && (
        <Modal titulo="Nuevo tercero" onCerrar={() => setCreandoTercero(null)}>
          <FormTercero onGuardado={async t => {
            await recargarTerceros()
            if (creandoTercero === 'cab') setCab(c => ({ ...c, tercero_id: t.id }))
            else cambiarLinea(creandoTercero, 'tercero_id', t.id)
            setCreandoTercero(null)
            avisar(`Tercero ${t.nombre} creado`)
          }} />
        </Modal>
      )}
      {aviso}
    </div>
  )
}

function ModalAnular({ comprobante, onCerrar, onAnulado }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const anular = async () => {
    if (!motivo.trim()) { setError('Escribe por qué se anula.'); return }
    setTrabajando(true)
    const { error } = await supabase.rpc('conta_anular', { p_comprobante: comprobante.id, p_motivo: motivo })
    setTrabajando(false)
    if (error) { setError(mensajeError(error)); return }
    onAnulado()
  }
  return (
    <Modal titulo={`Anular ${numeroComprobante(comprobante)}`} onCerrar={onCerrar}>
      <div className="space-y-3">
        <p className="text-sm text-feisen-texto-2">El comprobante conserva su número, pero deja de contar en los saldos. Si había que corregirlo, después haz uno nuevo.</p>
        <label className="block"><span className={etiqueta}>Motivo</span>
          <textarea className={campo} rows={3} value={motivo} autoFocus onChange={e => setMotivo(e.target.value)} /></label>
        <Error mensaje={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={botonSecundario} onClick={onCerrar}>Cancelar</button>
          <button type="button" className={`${botonPrincipal} !bg-feisen-rojo`} disabled={trabajando} onClick={anular}>{trabajando ? 'Anulando…' : 'Anular comprobante'}</button>
        </div>
      </div>
    </Modal>
  )
}

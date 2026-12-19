import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useBorradorForm, nuevoId } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { Segmentado, useAviso } from '../shared/ui'
import { Paperclip, Plus, Trash2, UserPlus, X } from '../shared/iconos'
import { Error as Aviso, Selector, SelectorCentro, botonSecundario, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCentros, useCuentas } from './comun'
import { accionFina } from './DetalleFino'
import { Campo } from './VentanaRegistro'
import FormatoDocumento, { Persona, Resumen, Tarjeta, alRegistrar, botonAncho, botonAnchoSecundario, useProximo } from './FormatoDocumento'
import { DE_COMPRA, DE_DINERO, TIPOS_SOPORTE, datosProveedor, idTercero, numeroCP, opcionesCuenta, problemaSoporte, redondear, subirSoporte, useProveedores } from './comunCompras'

const GENERICO = 'generico'
const renglon = (cuenta = null, centro = '') => ({ k: nuevoId(), item: GENERICO, detalle: '', cuenta, centro, cantidad: '1', precio: '' })
// "2", "1,5" o "1.5" (el punto es decimal); hasta 3 decimales, como la base
const leerCantidad = t => { const n = parseFloat(String(t).trim().replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0 }
const subtotal = r => redondear(leerCantidad(r.cantidad) * leerPesos(r.precio))

// Compra nueva, con su pago si se pagó de una vez. Se abre en otra ventana desde Compras.
export default function NuevaCompra() {
  const navigate = useNavigate()
  const { perfil } = useAuth()
  const [aviso, avisar] = useAviso()
  const [proximo, leerProximo] = useProximo('CP')
  const [compras, setCompras] = useState([])        // las ya registradas: proponen la cuenta de siempre y avisan si parece repetida
  const { cuentas } = useCuentas()
  const { centros } = useCentros()
  const { opciones: proveedores, error: errorProveedores, recargar } = useProveedores()
  const [items, setItems] = useState([])
  const [proveedor, setProveedor] = useState(null)
  const [creando, setCreando] = useState(null)      // { nombre, documento }
  const [cab, setCab] = useState({ fecha: hoy(), factura: '', notas: '' })
  const [lineas, setLineas] = useState([renglon()])
  const [forma, setForma] = useState(null)          // efectivo · banco · debe
  const [banco, setBanco] = useState(null)
  const [pagado, setPagado] = useState(null)        // null = todo
  const [vence, setVence] = useState('')
  const [archivo, setArchivo] = useState(null)
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const archivoRef = useRef(null)
  const borrador = useBorradorForm({
    clave: 'compra-contable-nueva', form: { proveedor, cab, lineas, forma, banco, pagado, vence },
    setForm: d => { setProveedor(d.proveedor); setCab(d.cab); setLineas(d.lineas); setForma(d.forma); setBanco(d.banco); setPagado(d.pagado); setVence(d.vence) },
    sinGuardar: [archivo && 'el soporte'],
  })

  const cargarCompras = useCallback(() => fetchAllPages((d, h) => supabase.from('conta_compras')
    .select('id, numero, fecha, estado, total, tercero_id, conta_compra_lineas(*)').order('numero', { ascending: false }).range(d, h))
    .then(({ data, error }) => { setCompras(data || []); if (error) setError(mensajeError(error)) }), [])
  useEffect(() => { cargarCompras() }, [cargarCompras])
  useEffect(() => {
    fetchAllPages((d, h) => supabase.from('items').select('id, nombre, unidad_medida').eq('activo', true).order('nombre').order('id').range(d, h))
      .then(({ data, error }) => { setItems(data || []); if (error) setError(mensajeError(error)) })
  }, [])

  const productos = useMemo(() => [{ id: GENERICO, texto: 'Genérico' }, ...items.map(i => ({ id: i.id, texto: i.nombre, detalle: i.unidad_medida || undefined }))], [items])
  const cuentasCompra = useMemo(() => opcionesCuenta(cuentas, DE_COMPRA), [cuentas])
  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const efectivo = dinero.find(c => c.codigo === '110500')
  const bancos = dinero.filter(c => c.codigo !== '110500')
  const pideCentro = useMemo(() => new Set(cuentas.filter(c => c.exige_centro).map(c => c.id)), [cuentas]) // gastos y costos; se marca en Plan de cuentas
  const cambiar = (k, c) => setLineas(ls => ls.map(l => l.k === k ? { ...l, ...c } : l))

  const elegirProveedor = v => {
    setProveedor(v); setCreando(null)
    const anterior = compras.find(c => c.estado === 'contabilizada' && c.tercero_id === idTercero(v))
    const primera = anterior && [...anterior.conta_compra_lineas].sort((a, b) => a.orden - b.orden)[0]
    if (primera) setLineas(ls => ls.map(l => l.cuenta ? l : { ...l, cuenta: primera.cuenta_id, centro: l.centro || primera.centro_costo || '' }))
  }
  const crearProveedor = async () => {
    const [documento, dv] = creando.documento.replace(/[^\d-]/g, '').split('-')
    if (!documento) { setError('Escribe el NIT o la cédula del proveedor. Sin documento no se le puede pagar.'); return }
    setTrabajando(true); setError('')
    const { data, error } = await supabase.from('conta_terceros').insert({
      nombre: creando.nombre.trim(), es_proveedor: true, numero_documento: documento || null, dv: dv || null,
      tipo_documento: !documento || dv || /^[89]\d{8}$/.test(documento) ? 'NIT' : 'CC',
    }).select('id').single()
    if (!error) await recargar()
    setTrabajando(false)
    if (error) { setError(/duplicate key/.test(error.message) ? 'Ya existe alguien con ese documento: búscalo en la lista por el número.' : mensajeError(error)); return }
    elegirProveedor(`t:${data.id}`)
  }

  const total = redondear(lineas.reduce((s, l) => s + subtotal(l), 0))
  const pago = forma === 'efectivo' || forma === 'banco' ? (pagado === null ? total : leerPesos(pagado)) : 0
  const cuentaPago = forma === 'efectivo' ? efectivo?.id : banco
  const queda = redondear(total - pago)
  const igual = idTercero(proveedor) && total > 0 && compras.find(c => c.estado === 'contabilizada' && c.tercero_id === idTercero(proveedor) && c.fecha === cab.fecha && Number(c.total) === total)
  const falta = !proveedor ? 'Escoge el proveedor.' : !cab.fecha ? 'Escribe la fecha.' : lineas.some(l => !l.cuenta) ? 'Falta la cuenta en un renglón.'
    : lineas.some(l => pideCentro.has(l.cuenta) && !l.centro) ? 'Falta el centro de costo en un renglón.'
    : lineas.some(l => subtotal(l) <= 0) ? 'Falta el valor en un renglón.' : !forma ? 'Indica cómo se pagó.'
      : forma !== 'debe' && !cuentaPago ? 'Escoge de qué banco salió.' : forma !== 'debe' && pago <= 0 ? 'Escribe cuánto se pagó.' : queda < 0 ? 'El pago es mayor que la compra.' : ''

  const guardar = async otra => {
    setTrabajando(true); setError('')
    borrador.idParaGuardar() // si se cierra la app aquí, al volver se pide revisar que no haya quedado
    const { data, error } = await supabase.rpc('conta_registrar_compra', {
      p_datos: { ...datosProveedor(proveedor), ...cab, vence: queda > 0 ? vence : '' },
      p_lineas: lineas.map(l => ({ cuenta_id: l.cuenta, centro_costo: pideCentro.has(l.cuenta) ? l.centro : null, item_id: l.item === GENERICO ? null : l.item, cantidad: leerCantidad(l.cantidad), precio: leerPesos(l.precio),
        descripcion: l.item === GENERICO ? l.detalle.trim() || 'Genérico' : productos.find(p => p.id === l.item)?.texto })),
      p_pago: forma === 'debe' ? null : { cuenta_id: cuentaPago, valor: pago },
    })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    borrador.borrar()
    const sinSoporte = archivo ? await subirSoporte(data.id, archivo) : ''
    setTrabajando(false)
    const problema = sinSoporte && `El soporte no subió: ${sinSoporte} Adjúntalo aquí.`
    if (!otra) {
      navigate(`/contabilidad/compras/${data.id}`, alRegistrar(`quedó contabilizada${queda > 0 ? ` y se deben ${pesos(queda)}` : ' y pagada'}.`, { problema, probable: proximo && numeroCP(proximo), otra: ['Registrar otra', '/contabilidad/compras/nueva'] }))
      return
    }
    limpiar(); recargar(); cargarCompras(); leerProximo()
    window.scrollTo(0, 0)
    avisar(`${numeroCP(data.numero)} contabilizada`)
    if (problema) setError(`${numeroCP(data.numero)}: ${problema.replace('aquí', 'desde la compra')}`)
  }
  const limpiar = () => {
    setProveedor(null); setCreando(null); setCab(c => ({ fecha: c.fecha, factura: '', notas: '' })); setLineas([renglon()]); setForma(null); setPagado(null); setVence(''); setArchivo(null)
  }

  const numero = `${campo} text-right tabular-nums`
  const nombre = proveedores.find(p => p.id === proveedor)?.nombre
  return (
    <FormatoDocumento volver="/contabilidad/compras" lista="Compras" nuevo={{ tipo: 'Compra nueva', probable: proximo && numeroCP(proximo) }} persona={nombre}
      etapas={[['Registrada', 'Al registrar', false], ['Soporte', archivo ? 'Listo para subir' : 'Sin adjuntar', false], ['Pagada', forma === 'debe' ? 'Queda por pagar' : forma ? (queda > 0 ? 'En parte' : 'De una vez') : 'Pendiente', false]]}
      antes={<AvisoBorrador borrador={borrador} />} lateral={
        <Resumen valor={total} datos={[['Registra', perfil?.nombre || '—'], pago > 0 && ['Se pagó', pesos(pago)], forma && queda > 0 && ['Queda por pagar', pesos(queda)]]}>
          {igual && <p className="text-xs text-amber-700">Ojo: la {numeroCP(igual.numero)} es del mismo proveedor, del {fechaCorta(igual.fecha)} y por el mismo valor. Revisa que no sea la misma.</p>}
          <Aviso mensaje={error || errorProveedores} />
          {falta && <p className="text-xs text-feisen-texto-2">{falta}</p>}
          <button type="button" className={botonAncho} disabled={!!falta || trabajando} onClick={() => guardar(false)}>{trabajando ? 'Un momento…' : 'Registrar compra'}</button>
          <button type="button" className={botonAnchoSecundario} disabled={!!falta || trabajando} onClick={() => guardar(true)}>Registrar y hacer otra</button>
          <p className="text-xs text-feisen-texto-2">Queda contabilizada al registrarla, con su pago si ya se pagó.</p>
        </Resumen>}>
      <Tarjeta className="space-y-4">
        <Persona titulo="Proveedor" nombre={nombre}>
          <div className="flex gap-2">
            <Selector opciones={proveedores} valor={proveedor} onCambiar={elegirProveedor} placeholder="Buscar por nombre o NIT…" vacio="No está: créalo con el botón de al lado" />
            <button type="button" title="Crear proveedor" aria-label="Crear proveedor" className={botonSecundario} onClick={() => setCreando(creando ? null : { nombre: '', documento: '' })}>{creando ? <X size={16} /> : <UserPlus size={16} />}</button>
          </div>
        </Persona>
        {creando && <div className="rounded-lg bg-feisen-fondo p-3 grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 items-end">
          <Campo titulo="Nombre"><input autoFocus className={campo} value={creando.nombre} onChange={e => setCreando(c => ({ ...c, nombre: e.target.value }))} /></Campo>
          <Campo titulo="NIT o cédula"><input className={campo} value={creando.documento} placeholder="900123456-7" onChange={e => setCreando(c => ({ ...c, documento: e.target.value }))} /></Campo>
          <button type="button" className={botonSecundario} disabled={!creando.nombre.trim() || trabajando} onClick={crearProveedor}>Crear</button>
        </div>}
        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-feisen-borde-suave">
          <Campo titulo="Fecha"><input type="date" className={campo} value={cab.fecha} onChange={e => setCab(c => ({ ...c, fecha: e.target.value }))} /></Campo>
          <Campo titulo="N.º de factura"><input className={campo} value={cab.factura} placeholder="Si la dieron" onChange={e => setCab(c => ({ ...c, factura: e.target.value }))} /></Campo>
        </div>
      </Tarjeta>

      <Tarjeta titulo={<>Qué se compró<span className="font-normal text-feisen-texto-2"> · {lineas.length}</span></>} className="!py-0">
        <ul className="divide-y divide-feisen-borde-suave">{lineas.map((l, i) => (
          <li key={l.k} className="py-4 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3 items-start">
              <div className="min-w-0"><span className={etiqueta}>Producto</span>
                <Selector opciones={productos} valor={l.item} onCambiar={v => cambiar(l.k, { item: v || GENERICO })} placeholder="Genérico" vacio="No está en el inventario: usa Genérico" />
                {l.item === GENERICO && <input aria-label={`Detalle del renglón ${i + 1}`} className={`${campo} mt-2`} value={l.detalle} placeholder="Detalle (opcional)" onChange={e => cambiar(l.k, { detalle: e.target.value })} />}</div>
              <div className="min-w-0"><span className={etiqueta}>Cuenta</span>
                <Selector opciones={cuentasCompra} valor={l.cuenta} onCambiar={v => cambiar(l.k, { cuenta: v })} placeholder="Materia prima, transporte…" vacio="No hay una cuenta con ese nombre" />
                {pideCentro.has(l.cuenta) && <SelectorCentro centros={centros} valor={l.centro} onCambiar={v => cambiar(l.k, { centro: v })} className="mt-2 min-h-[44px] sm:min-h-0 sm:!text-sm" />}</div>
            </div>
            <div className="grid grid-cols-[76px_minmax(0,1fr)_44px] sm:grid-cols-[90px_minmax(0,170px)_minmax(0,1fr)_44px] gap-3 items-end">
              <label className="block"><span className={etiqueta}>Cant.</span><input aria-label="Cantidad" className={numero} inputMode="decimal" value={l.cantidad} onFocus={e => e.target.select()} onChange={e => cambiar(l.k, { cantidad: e.target.value })} /></label>
              <label className="block"><span className={etiqueta}>Valor unitario</span><input aria-label="Valor unitario" className={numero} inputMode="decimal" value={l.precio} placeholder="0" onChange={e => cambiar(l.k, { precio: e.target.value })} onBlur={e => cambiar(l.k, { precio: formatoEntrada(leerPesos(e.target.value)) })} /></label>
              <p className="order-last sm:order-none col-span-3 sm:col-span-1 text-right text-sm font-semibold text-feisen-texto tabular-nums sm:py-2.5">{pesos(subtotal(l))}</p>
              <button type="button" aria-label={`Quitar renglón ${i + 1}`} disabled={lineas.length === 1} className="h-11 w-11 sm:h-10 grid place-items-center text-gray-400 hover:text-feisen-rojo disabled:opacity-30" onClick={() => setLineas(ls => ls.filter(x => x.k !== l.k))}><Trash2 size={16} /></button>
            </div>
          </li>))}</ul>
        <div className="py-2 border-t border-feisen-borde-suave"><button type="button" className={`${accionFina} !text-feisen-azul`} onClick={() => setLineas(ls => [...ls, renglon(ls[ls.length - 1].cuenta, ls[ls.length - 1].centro)])}><Plus size={15} /> Otro renglón</button></div>
      </Tarjeta>

      <Tarjeta titulo="Cómo se pagó" className="space-y-4">
        <Segmentado valor={forma} onCambiar={f => { setForma(f); setPagado(null) }} opciones={[{ valor: 'efectivo', texto: 'Efectivo' }, { valor: 'banco', texto: 'Banco' }, { valor: 'debe', texto: 'Se debe' }]} />
        {forma === 'banco' && (bancos.length
          ? <div><span className={etiqueta}>Salió de</span><Selector opciones={bancos} valor={banco} onCambiar={setBanco} placeholder="Escoge el banco…" vacio="No está: créalo en Plan de cuentas" /></div>
          : <p className="text-[13px] text-feisen-texto-2">Todavía no hay bancos. Créalos en <Link className="text-feisen-azul" to="/contabilidad/plan">Plan de cuentas</Link>, debajo de 111001.</p>)}
        {forma && <div className="grid grid-cols-2 gap-3 items-end">
          {forma !== 'debe' && <Campo titulo="Valor pagado"><input className={numero} inputMode="decimal" value={pagado ?? formatoEntrada(total)} onChange={e => setPagado(e.target.value)}
            onBlur={e => setPagado(leerPesos(e.target.value) === total ? null : formatoEntrada(leerPesos(e.target.value)))} /></Campo>}
          {queda > 0 && <Campo titulo="Se paga antes del"><input type="date" className={campo} min={cab.fecha} value={vence || cab.fecha} onChange={e => setVence(e.target.value)} /></Campo>}
        </div>}
      </Tarjeta>

      <Tarjeta className="space-y-4">
        <div><span className={etiqueta}>Soporte</span>
          <input ref={archivoRef} type="file" accept={TIPOS_SOPORTE} className="hidden" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { const p = problemaSoporte(f); setError(p); if (!p) setArchivo(f) } }} />
          <div className="flex items-center gap-2"><button type="button" className={`${botonSecundario} !font-normal !text-[13px] min-h-[44px] min-w-0`} onClick={() => archivoRef.current.click()}><Paperclip size={16} className="shrink-0" /><span className="truncate">{archivo ? archivo.name : 'Foto o PDF de la factura'}</span></button>
            {archivo && <button type="button" aria-label="Quitar soporte" className="p-3.5 text-gray-400 hover:text-gray-600" onClick={() => setArchivo(null)}><X size={16} /></button>}</div>
          {!archivo && <p className="mt-1 text-xs text-feisen-texto-2">Sin soporte también se guarda. Queda marcada para adjuntarlo después.</p>}</div>
        <Campo titulo="Notas"><input className={campo} value={cab.notas} placeholder="Opcional" onChange={e => setCab(c => ({ ...c, notas: e.target.value }))} /></Campo>
      </Tarjeta>
      {aviso}
    </FormatoDocumento>
  )
}

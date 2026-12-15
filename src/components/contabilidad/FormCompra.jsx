import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBorradorForm, nuevoId } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { PanelLateral, Segmentado } from '../shared/ui'
import { Paperclip, Plus, Trash2, UserPlus, X } from '../shared/iconos'
import { Error as Aviso, Selector, botonPrincipal, botonSecundario, campo, etiqueta, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos, useCuentas } from './comun'
import { DE_COMPRA, DE_DINERO, TIPOS_SOPORTE, datosProveedor, idTercero, numeroCP, opcionesCuenta, problemaSoporte, redondear, subirSoporte, useProveedores } from './comunCompras'

const GENERICO = 'generico'
const renglon = (cuenta = null) => ({ k: nuevoId(), item: GENERICO, detalle: '', cuenta, cantidad: '1', precio: '' })
// "2", "1,5" o "1.5" (el punto es decimal); hasta 3 decimales, como la base
const leerCantidad = t => { const n = parseFloat(String(t).trim().replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0 }
const subtotal = r => redondear(leerCantidad(r.cantidad) * leerPesos(r.precio))

// Compra nueva, con su pago si se pagó de una vez. `compras` = las ya registradas, para proponer la cuenta
// de siempre de ese proveedor y avisar si parece repetida.
export default function FormCompra({ compras, onCerrar, onListo }) {
  const { cuentas } = useCuentas()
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

  useEffect(() => {
    fetchAllPages((d, h) => supabase.from('items').select('id, nombre, unidad_medida').eq('activo', true).order('nombre').order('id').range(d, h))
      .then(({ data, error }) => { setItems(data || []); if (error) setError(mensajeError(error)) })
  }, [])

  const productos = useMemo(() => [{ id: GENERICO, texto: 'Genérico' }, ...items.map(i => ({ id: i.id, texto: i.nombre, detalle: i.unidad_medida || undefined }))], [items])
  const cuentasCompra = useMemo(() => opcionesCuenta(cuentas, DE_COMPRA), [cuentas])
  const dinero = useMemo(() => opcionesCuenta(cuentas, DE_DINERO), [cuentas])
  const efectivo = dinero.find(c => c.codigo === '110500')
  const bancos = dinero.filter(c => c.codigo !== '110500')
  const cambiar = (k, c) => setLineas(ls => ls.map(l => l.k === k ? { ...l, ...c } : l))

  const elegirProveedor = v => {
    setProveedor(v); setCreando(null)
    const anterior = compras.find(c => c.estado === 'contabilizada' && c.tercero_id === idTercero(v))
    const cuenta = anterior?.conta_compra_lineas[0]?.cuenta_id
    if (cuenta) setLineas(ls => ls.map(l => l.cuenta ? l : { ...l, cuenta }))
  }
  const crearProveedor = async () => {
    const [documento, dv] = creando.documento.replace(/[^\d-]/g, '').split('-')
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
    : lineas.some(l => subtotal(l) <= 0) ? 'Falta el valor en un renglón.' : !forma ? 'Indica cómo se pagó.'
      : forma !== 'debe' && !cuentaPago ? 'Escoge de qué banco salió.' : forma !== 'debe' && pago <= 0 ? 'Escribe cuánto se pagó.' : queda < 0 ? 'El pago es mayor que la compra.' : ''

  const guardar = async otra => {
    setTrabajando(true); setError('')
    borrador.idParaGuardar() // si se cierra la app aquí, al volver se pide revisar que no haya quedado
    const { data, error } = await supabase.rpc('conta_registrar_compra', {
      p_datos: { ...datosProveedor(proveedor), ...cab, vence: queda > 0 ? vence : '' },
      p_lineas: lineas.map(l => ({ cuenta_id: l.cuenta, item_id: l.item === GENERICO ? null : l.item, cantidad: leerCantidad(l.cantidad), precio: leerPesos(l.precio),
        descripcion: l.item === GENERICO ? l.detalle.trim() || 'Genérico' : productos.find(p => p.id === l.item)?.texto })),
      p_pago: forma === 'debe' ? null : { cuenta_id: cuentaPago, valor: pago },
    })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    borrador.borrar()
    const sinSoporte = archivo ? await subirSoporte(data.id, archivo) : ''
    setTrabajando(false)
    if (otra) {
      borrador.borrar()
      setProveedor(null); setCab(c => ({ ...c, factura: '', notas: '' })); setLineas([renglon()]); setForma(null); setPagado(null); setVence(''); setArchivo(null)
      recargar()
    }
    onListo(`${numeroCP(data.numero)} contabilizada${sinSoporte ? `, pero el soporte no subió: ${sinSoporte}` : ''}`, otra)
  }

  return (
    <PanelLateral etiqueta="Registrar compra" ancho="sm:w-[720px]" onCerrar={onCerrar} encabezado={<h2 className="text-lg font-semibold text-feisen-texto">Registrar compra</h2>}>
      <AvisoBorrador borrador={borrador} />
      <div className="space-y-3">
        <div>
          <span className={etiqueta}>Proveedor</span>
          <div className="flex gap-2">
            <Selector opciones={proveedores} valor={proveedor} onCambiar={elegirProveedor} placeholder="Buscar por nombre o NIT…" vacio="No está: créalo con el botón de al lado" />
            <button type="button" title="Crear proveedor" aria-label="Crear proveedor" className={botonSecundario} onClick={() => setCreando(creando ? null : { nombre: '', documento: '' })}>{creando ? <X size={16} /> : <UserPlus size={16} />}</button>
          </div>
        </div>
        {creando && <div className="rounded-lg bg-feisen-fondo p-3 grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 items-end">
          <label className="block"><span className={etiqueta}>Nombre</span><input autoFocus className={campo} value={creando.nombre} onChange={e => setCreando(c => ({ ...c, nombre: e.target.value }))} /></label>
          <label className="block"><span className={etiqueta}>NIT o cédula</span><input className={campo} value={creando.documento} placeholder="900123456-7" onChange={e => setCreando(c => ({ ...c, documento: e.target.value }))} /></label>
          <button type="button" className={botonSecundario} disabled={!creando.nombre.trim() || trabajando} onClick={crearProveedor}>Crear</button>
        </div>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={etiqueta}>Fecha</span><input type="date" className={campo} value={cab.fecha} onChange={e => setCab(c => ({ ...c, fecha: e.target.value }))} /></label>
          <label className="block"><span className={etiqueta}>N.º de factura</span><input className={campo} value={cab.factura} placeholder="Si la dieron" onChange={e => setCab(c => ({ ...c, factura: e.target.value }))} /></label>
        </div>
      </div>

      <section className="space-y-3">
        <h3 className={etiqueta}>Qué se compró</h3>
        {lineas.map((l, i) => (
          <div key={l.k} className="border border-feisen-borde rounded-xl p-3 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><span className={etiqueta}>Producto</span><Selector opciones={productos} valor={l.item} onCambiar={v => cambiar(l.k, { item: v || GENERICO })} placeholder="Genérico" vacio="No está en el inventario: usa Genérico" /></div>
              <div><span className={etiqueta}>Cuenta</span><Selector opciones={cuentasCompra} valor={l.cuenta} onCambiar={v => cambiar(l.k, { cuenta: v })} placeholder="Materia prima, transporte…" vacio="No hay una cuenta con ese nombre" /></div>
            </div>
            {l.item === GENERICO && <input aria-label={`Detalle del renglón ${i + 1}`} className={campo} value={l.detalle} placeholder="Detalle (opcional)" onChange={e => cambiar(l.k, { detalle: e.target.value })} />}
            <div className="grid grid-cols-[72px_1fr_auto] sm:grid-cols-[90px_180px_1fr_auto] gap-3 items-end">
              <label className="block"><span className={etiqueta}>Cant.</span><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={l.cantidad} onChange={e => cambiar(l.k, { cantidad: e.target.value })} /></label>
              <label className="block"><span className={etiqueta}>Valor unitario</span><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={l.precio} placeholder="0" onChange={e => cambiar(l.k, { precio: e.target.value })} onBlur={e => cambiar(l.k, { precio: formatoEntrada(leerPesos(e.target.value)) })} /></label>
              <p className="order-last sm:order-none col-span-3 sm:col-span-1 text-right text-sm font-semibold tabular-nums sm:pb-2.5">{pesos(subtotal(l))}</p>
              <button type="button" aria-label={`Quitar renglón ${i + 1}`} disabled={lineas.length === 1} className="h-11 w-11 grid place-items-center text-gray-400 hover:text-feisen-rojo disabled:opacity-30" onClick={() => setLineas(ls => ls.filter(x => x.k !== l.k))}><Trash2 size={16} /></button>
            </div>
          </div>))}
        <div className="flex items-center justify-between gap-3">
          <button type="button" className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-feisen-azul" onClick={() => setLineas(ls => [...ls, renglon(ls[ls.length - 1].cuenta)])}><Plus size={16} /> Otro renglón</button>
          <p className="text-feisen-texto tabular-nums"><span className="text-sm text-feisen-texto-2 mr-2">Total</span><span className="text-xl font-semibold">{pesos(total)}</span></p>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className={etiqueta}>Cómo se pagó</h3>
        <Segmentado valor={forma} onCambiar={f => { setForma(f); setPagado(null) }} opciones={[{ valor: 'efectivo', texto: 'Efectivo' }, { valor: 'banco', texto: 'Banco' }, { valor: 'debe', texto: 'Se debe' }]} />
        {forma === 'banco' && (bancos.length
          ? <div><span className={etiqueta}>Salió de</span><Selector opciones={bancos} valor={banco} onCambiar={setBanco} placeholder="Escoge el banco…" vacio="No está: créalo en Plan de cuentas" /></div>
          : <p className="text-sm text-feisen-texto-2">Todavía no hay bancos. Créalos en <Link className="text-feisen-azul font-medium" to="/contabilidad/plan">Plan de cuentas</Link>, debajo de 111001.</p>)}
        {forma && <div className="grid grid-cols-2 gap-3">
          {forma !== 'debe' && <label className="block"><span className={etiqueta}>Valor pagado</span><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={pagado ?? formatoEntrada(total)} onChange={e => setPagado(e.target.value)}
            onBlur={e => setPagado(leerPesos(e.target.value) === total ? null : formatoEntrada(leerPesos(e.target.value)))} /></label>}
          {queda > 0 && <label className="block"><span className={etiqueta}>{forma === 'debe' ? 'Se paga antes del' : `Quedan ${pesos(queda)}, antes del`}</span><input type="date" className={campo} min={cab.fecha} value={vence || cab.fecha} onChange={e => setVence(e.target.value)} /></label>}
        </div>}
      </section>

      <div className="space-y-3">
        <label className="block"><span className={etiqueta}>Notas</span><input className={campo} value={cab.notas} placeholder="Opcional" onChange={e => setCab(c => ({ ...c, notas: e.target.value }))} /></label>
        <div>
          <input ref={archivoRef} type="file" accept={TIPOS_SOPORTE} className="hidden" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { const p = problemaSoporte(f); setError(p); if (!p) setArchivo(f) } }} />
          <div className="flex items-center gap-2"><button type="button" className={`${botonSecundario} min-w-0`} onClick={() => archivoRef.current.click()}><Paperclip size={16} className="shrink-0" /><span className="truncate">{archivo ? archivo.name : 'Foto o PDF de la factura'}</span></button>
            {archivo && <button type="button" aria-label="Quitar soporte" className="p-2.5 text-gray-400 hover:text-gray-600" onClick={() => setArchivo(null)}><X size={16} /></button>}</div>
          {!archivo && <p className="text-xs text-feisen-texto-2 mt-1">Sin soporte también se guarda. Queda marcada para adjuntarlo después.</p>}
        </div>
      </div>

      {igual && <p className="rounded-lg bg-amber-50 text-amber-700 text-sm px-4 py-3">Ojo: la {numeroCP(igual.numero)} es del mismo proveedor, del {fechaCorta(igual.fecha)} y por el mismo valor. Revisa que no sea la misma.</p>}
      <Aviso mensaje={error || errorProveedores} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {falta && <p className="text-sm text-feisen-texto-2 mr-auto">{falta}</p>}
        <button type="button" className={botonSecundario} disabled={!!falta || trabajando} onClick={() => guardar(true)}>Registrar y hacer otra</button>
        <button type="button" className={botonPrincipal} disabled={!!falta || trabajando} onClick={() => guardar(false)}>{trabajando ? 'Un momento…' : 'Registrar compra'}</button>
      </div>
    </PanelLateral>
  )
}

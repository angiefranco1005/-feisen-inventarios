import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatCOP } from '../../utils/formatters'
import { PanelLateral, Segmentado } from '../shared/ui'
import { CheckCircle, ChevronDown } from '../shared/iconos'
import { useBorrador } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { CENTROS_COSTO, nombreCentro } from '../costeo/utils/centrosCosto'
import { calcularCostosEquipo } from '../costeo/utils/equipoCosto'
import {
  campo, etiquetaCampo, FUENTES_ENERGIA, SERVICIOS, VOLTAJES, ESTADO_LLEGADA, FASES, kwDe, sugerirCodigo,
} from './comun'

// Crear o editar la ficha de un equipo (solo ADMIN) con los datos del formato FO-MAN-001.
// El área es una bodega; sin bodega = General (lo ven todos los jefes).
// «Valor y costeo» se guarda en costeo_equipos_planta (lo usa Costeo para el valor hora-máquina):
// si el equipo no está vinculado, se crea allá al llenar algún valor, o se vincula con uno que ya exista.
const NUEVO_COSTEO = 'nuevo'
const SIN_COSTEO = 'ninguno'
const txt = v => (v === null || v === undefined ? '' : String(v))
const numero = s => { const t = String(s).trim().replace(/\./g, '').replace(',', '.'); return t === '' ? null : Number(t) }
const numeroCO = v => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','))
// La vida útil se pide en meses; en la base sigue en años (vida_util_anios = meses ÷ 12).
const mesesDe = anios => (Number(anios) > 0 ? String(Math.round(Number(anios) * 12)) : '')
const enAnios = ({ vida_util_meses, ...resto }) => ({ ...resto, vida_util_anios: vida_util_meses == null ? vida_util_meses : vida_util_meses / 12 })

const valoresCosteo = c => ({
  centro_costo: c?.centro_costo || 'Feisen', valor_activo: numeroCO(c?.valor_activo), saldo_pendiente_depreciar: numeroCO(c?.saldo_pendiente_depreciar),
  vida_util_meses: mesesDe(c?.vida_util_anios), horas_disponibles_anio: numeroCO(c?.horas_disponibles_anio),
  mantenimiento_anual: numeroCO(c?.mantenimiento_anual),
})
const CAMPOS_VALOR = ['valor_activo', 'saldo_pendiente_depreciar', 'vida_util_meses', 'horas_disponibles_anio', 'mantenimiento_anual']

// "marca, modelo y 2 más"
const listaFaltan = l => (l.length <= 2 ? l.join(' y ') : `${l.slice(0, 2).join(', ')} y ${l.length - 2} más`)

// Un tema de la ficha que se abre y se cierra. Cerrado, dice si está completo o qué le falta.
function Bloque({ titulo, abierto, onAlternar, resumen, faltan = [], children }) {
  const completo = !resumen && faltan.length === 0
  return (
    <section className={`rounded-xl border ${abierto ? 'border-feisen-borde' : 'border-feisen-borde-suave'}`}>
      <button type="button" onClick={onAlternar} aria-expanded={abierto}
        className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-xl hover:bg-feisen-fondo">
        <ChevronDown size={16} className={`shrink-0 text-feisen-texto-2 transition-transform motion-reduce:transition-none ${abierto ? '' : '-rotate-90'}`} />
        <span className="flex-1 font-semibold text-feisen-texto">{titulo}</span>
        {resumen ? <span className="text-xs text-feisen-texto-2 text-right">{resumen}</span>
          : completo ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle size={14} />Completo</span>
          : <span className="text-xs font-medium text-amber-700 text-right">Falta {listaFaltan(faltan)}</span>}
      </button>
      {abierto && <div className="px-4 pb-4 pt-1 space-y-3">{children}</div>}
    </section>
  )
}

export default function FormEquipo({ equipo, bodegas, equiposCosteo, tarifaKwh, codigosUsados, onCerrar, onGuardado }) {
  const nuevo = !equipo?.id
  const vinculado = equiposCosteo.find(c => c.id === equipo?.costeo_equipo_id)
  const otroVoltaje = equipo?.voltaje && !VOLTAJES.includes(equipo.voltaje)
  const [f, setF] = useState({
    codigo: equipo?.codigo || '', nombre: equipo?.nombre || '', marca: equipo?.marca || '', modelo: equipo?.modelo || '',
    serie: equipo?.serie || '', anio_fabricacion: txt(equipo?.anio_fabricacion), bodega_id: equipo?.bodega_id || '',
    ubicacion: equipo?.ubicacion || '', funcion: equipo?.funcion || '', importancia: equipo?.importancia || 'importante',
    fecha_compra: equipo?.fecha_compra || '', garantia_hasta: equipo?.garantia_hasta || '',
    proveedor: equipo?.proveedor || '', proveedor_telefono: equipo?.proveedor_telefono || '', estado_llegada: equipo?.estado_llegada || '',
    fuentes_energia: equipo?.fuentes_energia || [], voltaje: otroVoltaje ? 'otro' : (equipo?.voltaje || ''), voltaje_otro: otroVoltaje ? equipo.voltaje : '',
    fases: equipo?.fases || '', amperaje: numeroCO(equipo?.amperaje), frecuencia_hz: numeroCO(equipo?.frecuencia_hz),
    potencia: numeroCO(equipo?.potencia), potencia_unidad: equipo?.potencia_unidad || 'kW', num_motores: txt(equipo?.num_motores),
    consumo_combustible: equipo?.consumo_combustible || '', capacidad: equipo?.capacidad || '', servicios: equipo?.servicios || [],
    activo_fijo: equipo?.activo_fijo || '', notas: equipo?.notas || '',
  })
  const [costeoId, setCosteoId] = useState(equipo?.costeo_equipo_id || NUEVO_COSTEO)
  const [v, setV] = useState(valoresCosteo(vinculado))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambiar = (k, val) => setF(prev => ({ ...prev, [k]: val }))
  // Código sugerido por el nombre. En un equipo nuevo se llena solo mientras no escribas uno propio.
  const [codigoPropio, setCodigoPropio] = useState(!nuevo)
  const sugerido = sugerirCodigo(f.nombre, codigosUsados, equipo?.codigo || '')
  const cambiarNombre = val => setF(prev => ({ ...prev, nombre: val, ...(codigoPropio ? {} : { codigo: sugerirCodigo(val, codigosUsados) }) }))
  const cambiarV = (k, val) => setV(prev => ({ ...prev, [k]: val }))
  // Bloques abiertos: un equipo nuevo arranca en Identificación; al editar, todos cerrados para ver qué falta.
  const [abiertos, setAbiertos] = useState(() => new Set(nuevo ? ['ident'] : []))
  const alternarBloque = id => setAbiertos(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s })
  const abrir = id => setAbiertos(prev => new Set(prev).add(id))
  const alternar = (k, opcion) => cambiar(k, f[k].includes(opcion) ? f[k].filter(x => x !== opcion) : [...f[k], opcion])

  // Borrador automático (hooks/useBorrador.js): uno para el equipo nuevo y otro por cada ficha que se edita
  const [original] = useState(() => JSON.stringify([f, costeoId, v]))
  const borrador = useBorrador({
    clave: nuevo ? 'equipo-nuevo' : `equipo-editar:${equipo.id}`, base: nuevo ? null : original,
    datos: { f, costeoId, v, codigoPropio, abiertos: [...abiertos] },
    hayDatos: JSON.stringify([f, costeoId, v]) !== original,
    alRecuperar: d => {
      setF(p => ({ ...p, ...d.f })); setV(p => ({ ...p, ...d.v })); setCodigoPropio(d.codigoPropio); setAbiertos(new Set(d.abiertos))
      setCosteoId([NUEVO_COSTEO, SIN_COSTEO].includes(d.costeoId) || equiposCosteo.some(c => c.id === d.costeoId) ? d.costeoId : NUEVO_COSTEO)
    },
    alDescartar: () => { const [f0, c0, v0] = JSON.parse(original); setF(f0); setCosteoId(c0); setV(v0); setCodigoPropio(!nuevo); setError('') },
    yaGuardado: nuevo ? async id => {
      const { data, error: e } = await supabase.from('mant_equipos').select('id').eq('id', id).limit(1)
      if (e) throw e
      return data.length > 0
    } : undefined,
  })

  // Solo los de Costeo que no tienen ficha (o el propio)
  const libres = equiposCosteo.filter(c => c.id === equipo?.costeo_equipo_id || !c.vinculado)
  const elegirCosteo = id => { setCosteoId(id); if (![NUEVO_COSTEO, SIN_COSTEO].includes(id)) setV(valoresCosteo(equiposCosteo.find(c => c.id === id))) }

  const kw = kwDe(numero(f.potencia), f.potencia_unidad)
  const hayValor = CAMPOS_VALOR.some(k => v[k] !== '')
  const vistaCosto = calcularCostosEquipo({ ...enAnios(Object.fromEntries(CAMPOS_VALOR.map(k => [k, numero(v[k]) || 0]))), kw_instalados: kw || 0, tarifa_kwh: tarifaKwh || 0 })

  // Qué le falta a cada bloque (solo lo que más se usa; lo demás es opcional)
  const vacio = k => !String(f[k] ?? '').trim()
  const faltanIdent = [['codigo', 'código'], ['nombre', 'nombre'], ['marca', 'marca'], ['modelo', 'modelo'], ['funcion', 'qué hace'], ['fecha_compra', 'fecha en planta']]
    .filter(([k]) => vacio(k)).map(([, t]) => t)
  const electrica = f.fuentes_energia.includes('Eléctrica')
  const faltanTec = [
    f.fuentes_energia.length === 0 && 'fuente de energía',
    electrica && !f.voltaje && 'voltaje',
    electrica && vacio('potencia') && 'potencia',
  ].filter(Boolean)
  const faltanValor = costeoId === SIN_COSTEO ? [] : [['valor_activo', 'valor'], ['saldo_pendiente_depreciar', 'saldo'], ['vida_util_meses', 'vida útil'], ['horas_disponibles_anio', 'horas al año']]
    .filter(([k]) => v[k] === '').map(([, t]) => t)
  const resumenValor = costeoId === SIN_COSTEO ? 'No va a Costeo'
    : faltanValor.length === 0 && vistaCosto.valorHora > 0 ? `${formatCOP(vistaCosto.valorHora)} la hora` : null

  const guardar = async () => {
    const codigo = f.codigo.trim().toUpperCase()
    if (!codigo || !f.nombre.trim()) { abrir('ident'); setError('El código y el nombre son obligatorios.'); return }
    if (codigosUsados.has(codigo) && codigo !== equipo?.codigo) { abrir('ident'); setError(`Ya hay un equipo con el código ${codigo}.`); return }
    const numeros = ['anio_fabricacion', 'amperaje', 'frecuencia_hz', 'potencia', 'num_motores'].map(k => [k, numero(f[k])])
    if (numeros.some(([, n]) => n !== null && Number.isNaN(n))) { abrir(Number.isNaN(numeros[0][1]) ? 'ident' : 'tec'); setError('Revisa los campos numéricos: solo números.'); return }
    const valores = Object.fromEntries(CAMPOS_VALOR.map(k => [k, numero(v[k])]))
    if (Object.values(valores).some(n => n !== null && Number.isNaN(n))) { abrir('valor'); setError('Revisa el valor del equipo: solo números.'); return }
    const llevarACosteo = costeoId !== SIN_COSTEO && (costeoId !== NUEVO_COSTEO || hayValor)
    if (llevarACosteo && !v.centro_costo) { abrir('valor'); setError('Elige el centro de costo para llevar el equipo a Costeo.'); return }

    setGuardando(true); setError('')
    if (nuevo && await borrador.yaQuedo()) { borrador.borrar(); setGuardando(false); onGuardado(`${codigo} ya había quedado creado`); return }
    let costeo_equipo_id = [NUEVO_COSTEO, SIN_COSTEO].includes(costeoId) ? null : costeoId
    if (llevarACosteo) {
      const anterior = equiposCosteo.find(c => c.id === costeo_equipo_id)
      const filaCosteo = {
        nombre: f.nombre.trim(), centro_costo: v.centro_costo,
        ...enAnios(Object.fromEntries(CAMPOS_VALOR.map(k => [k, valores[k] ?? 0]))),
        kw_instalados: kw ?? Number(anterior?.kw_instalados || 0),
        updated_at: new Date().toISOString(),
      }
      const r = costeo_equipo_id
        ? await supabase.from('costeo_equipos_planta').update(filaCosteo).eq('id', costeo_equipo_id)
        : await supabase.from('costeo_equipos_planta').insert(filaCosteo).select('id').single()
      if (r.error) { setGuardando(false); setError('No se pudo guardar en Costeo: ' + r.error.message); return }
      if (!costeo_equipo_id) costeo_equipo_id = r.data.id
    }

    const limpio = k => f[k].trim() || null
    const fila = {
      codigo, nombre: f.nombre.trim(),
      marca: limpio('marca'), modelo: limpio('modelo'), serie: limpio('serie'), ubicacion: limpio('ubicacion'), funcion: limpio('funcion'),
      proveedor: limpio('proveedor'), proveedor_telefono: limpio('proveedor_telefono'), consumo_combustible: limpio('consumo_combustible'),
      capacidad: limpio('capacidad'), activo_fijo: limpio('activo_fijo'), notas: limpio('notas'),
      ...Object.fromEntries(numeros),
      bodega_id: f.bodega_id || null, importancia: f.importancia,
      fecha_compra: f.fecha_compra || null, garantia_hasta: f.garantia_hasta || null,
      estado_llegada: f.estado_llegada || null, fases: f.fases || null,
      fuentes_energia: f.fuentes_energia, servicios: f.servicios,
      voltaje: f.voltaje === 'otro' ? (f.voltaje_otro.trim() || null) : (f.voltaje || null),
      potencia_unidad: numero(f.potencia) !== null ? f.potencia_unidad : null,
      costeo_equipo_id,
    }
    const { error: err } = nuevo
      ? await supabase.from('mant_equipos').insert({ id: borrador.idParaGuardar(), ...fila })
      : await supabase.from('mant_equipos').update(fila).eq('id', equipo.id)
    setGuardando(false)
    if (err) { setError(err.message); return }
    borrador.borrar()
    onGuardado(nuevo ? `${codigo} creado` : `${codigo} actualizado`)
  }

  const darDeBaja = async () => {
    setGuardando(true)
    const { error: err } = await supabase.from('mant_equipos').update({ activo: false }).eq('id', equipo.id)
    setGuardando(false)
    if (err) { setError(err.message); return }
    borrador.borrar()
    onGuardado(`${equipo.codigo} dado de baja`)
  }

  const input = (k, label, extra = {}) => (
    <div><label htmlFor={`eq-${k}`} className={etiquetaCampo}>{label}</label>
      <input id={`eq-${k}`} value={f[k]} onChange={e => cambiar(k, e.target.value)} className={campo} {...extra} /></div>
  )
  const inputNum = (k, label, extra = {}) => input(k, label, { inputMode: 'decimal', className: `${campo} tabular-nums`, ...extra })
  const inputValor = (k, label, ayuda) => (
    <div><label htmlFor={`v-${k}`} className={etiquetaCampo}>{label}</label>
      <input id={`v-${k}`} inputMode="decimal" value={v[k]} onChange={e => cambiarV(k, e.target.value)} className={`${campo} tabular-nums`} />
      {ayuda && <p className="text-xs text-feisen-texto-2 mt-1">{ayuda}</p>}</div>
  )
  const chips = (k, opciones) => (
    <div className="flex flex-wrap gap-1.5">
      {opciones.map(o => {
        const activo = f[k].includes(o)
        return (
          <button key={o} type="button" aria-pressed={activo} onClick={() => alternar(k, o)}
            className={`min-h-[36px] px-3 rounded-lg border text-sm font-medium ${activo ? 'border-feisen-azul bg-feisen-azul-suave text-feisen-azul' : 'border-feisen-borde text-feisen-texto-2 hover:bg-feisen-fondo'}`}>
            {o}
          </button>
        )
      })}
    </div>
  )
  const opcion = (k, opciones, conVacio = true) => (
    <Segmentado valor={f[k]} onCambiar={val => cambiar(k, conVacio && f[k] === val ? '' : val)}
      opciones={Object.entries(opciones).map(([valor, texto]) => ({ valor, texto }))} />
  )

  return (
    <PanelLateral etiqueta={nuevo ? 'Nuevo equipo' : 'Editar equipo'} onCerrar={onCerrar} ancho="sm:w-[560px]"
      encabezado={<><p className="text-xs text-gray-400">Mantenimiento</p><h2 className="text-lg font-semibold text-feisen-texto">{nuevo ? 'Nuevo equipo' : `Editar ${equipo.codigo}`}</h2></>}>

      <div className="mb-4 empty:hidden"><AvisoBorrador borrador={borrador} /></div>
      <div className="space-y-2">
      <Bloque titulo="Identificación" abierto={abiertos.has('ident')} onAlternar={() => alternarBloque('ident')} faltan={faltanIdent}>
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          {input('codigo', 'Código', { placeholder: 'TAL-001', className: `${campo} uppercase`,
            onChange: e => { cambiar('codigo', e.target.value); setCodigoPropio(e.target.value.trim() !== '') } })}
          {input('nombre', 'Nombre', { placeholder: 'Taladro de árbol', onChange: e => cambiarNombre(e.target.value) })}
        </div>
        {sugerido && sugerido !== f.codigo.trim().toUpperCase() ? (
          <p className="text-xs text-feisen-texto-2 -mt-1">Código sugerido por el nombre: <b className="font-semibold text-feisen-texto tabular-nums">{sugerido}</b>{' '}
            <button type="button" onClick={() => { cambiar('codigo', sugerido); setCodigoPropio(false) }} className="font-medium text-feisen-azul hover:underline">Usar</button></p>
        ) : (
          <p className="text-xs text-feisen-texto-2 -mt-1">Tipo de equipo (primeras palabras del nombre) y consecutivo: TAL-001, CNC-002…</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {input('marca', 'Marca')}
          {input('modelo', 'Modelo')}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {input('serie', 'Serie')}
          {inputNum('anio_fabricacion', 'Año de fabricación', { inputMode: 'numeric', placeholder: '2015' })}
        </div>
        <div><label htmlFor="eq-area" className={etiquetaCampo}>Área</label>
          <select id="eq-area" value={f.bodega_id} onChange={e => cambiar('bodega_id', e.target.value)} className={campo}>
            <option value="">General (lo ven todas las áreas)</option>
            {bodegas.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </select>
          <p className="text-xs text-feisen-texto-2 mt-1">Los jefes ven y reportan fallas solo de los equipos de su área.</p>
        </div>
        <div><label htmlFor="eq-funcion" className={etiquetaCampo}>Qué hace / qué produce</label>
          <textarea id="eq-funcion" rows={2} value={f.funcion} onChange={e => cambiar('funcion', e.target.value)} className={campo} /></div>
        <div><p className={etiquetaCampo}>Importancia</p>
          <Segmentado valor={f.importancia} onCambiar={val => cambiar('importancia', val)}
            opciones={[{ valor: 'critico', texto: 'Crítico' }, { valor: 'importante', texto: 'Importante' }, { valor: 'secundario', texto: 'Secundario' }]} />
          <p className="text-xs text-feisen-texto-2 mt-1">Crítico: si se para, se para el área.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {input('fecha_compra', 'En la planta desde', { type: 'date' })}
          {input('garantia_hasta', 'Garantía hasta', { type: 'date' })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {input('proveedor', 'Se compró a')}
          {input('proveedor_telefono', 'Teléfono del proveedor', { inputMode: 'tel' })}
        </div>
        <div><p className={etiquetaCampo}>Estado en que llegó</p>{opcion('estado_llegada', ESTADO_LLEGADA)}</div>
      </Bloque>

      <Bloque titulo="Datos técnicos y energía" abierto={abiertos.has('tec')} onAlternar={() => alternarBloque('tec')} faltan={faltanTec}>
        <div><p className={etiquetaCampo}>Fuente de energía</p>{chips('fuentes_energia', FUENTES_ENERGIA)}</div>
        <div><p className={etiquetaCampo}>Voltaje</p>
          <Segmentado valor={f.voltaje} onCambiar={val => cambiar('voltaje', f.voltaje === val ? '' : val)}
            opciones={[...VOLTAJES.map(x => ({ valor: x, texto: x })), { valor: 'otro', texto: 'Otro' }]} />
          {f.voltaje === 'otro' && <input aria-label="Otro voltaje" value={f.voltaje_otro} onChange={e => cambiar('voltaje_otro', e.target.value)} placeholder="Ej.: 380 V" className={`${campo} mt-2`} />}
        </div>
        <div><p className={etiquetaCampo}>Fases</p>{opcion('fases', FASES)}</div>
        <div className="grid grid-cols-2 gap-3">
          {inputNum('amperaje', 'Amperaje (A)')}
          {inputNum('frecuencia_hz', 'Frecuencia (Hz)', { placeholder: '60' })}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
          {inputNum('potencia', 'Potencia en placa')}
          <Segmentado valor={f.potencia_unidad} onCambiar={val => cambiar('potencia_unidad', val)}
            opciones={['kW', 'HP', 'CV'].map(x => ({ valor: x, texto: x }))} />
        </div>
        {kw !== null && f.potencia_unidad !== 'kW' && <p className="text-xs text-feisen-texto-2 -mt-1">Equivale a {String(kw).replace('.', ',')} kW (es lo que usa Costeo).</p>}
        <div className="grid grid-cols-2 gap-3">
          {inputNum('num_motores', 'N.º de motores', { inputMode: 'numeric' })}
          {input('consumo_combustible', 'Consumo de gas / combustible', { placeholder: 'Ej.: 3 m³ por hora' })}
        </div>
        {input('capacidad', 'Capacidad', { placeholder: 'Ej.: 500 kg por colada, volteo Ø 400 mm' })}
        <div><p className={etiquetaCampo}>Otros servicios que usa</p>{chips('servicios', SERVICIOS)}</div>
      </Bloque>

      <Bloque titulo="Valor y costeo" abierto={abiertos.has('valor')} onAlternar={() => alternarBloque('valor')} faltan={faltanValor} resumen={resumenValor}>
        <div><label htmlFor="eq-costeo" className={etiquetaCampo}>Equipo en Costeo</label>
          <select id="eq-costeo" value={costeoId} onChange={e => elegirCosteo(e.target.value)} className={campo}>
            {!equipo?.costeo_equipo_id && <option value={NUEVO_COSTEO}>Crear en Costeo con estos datos</option>}
            <option value={SIN_COSTEO}>{equipo?.costeo_equipo_id ? 'Desvincular de Costeo' : 'No llevar a Costeo'}</option>
            {libres.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          <p className="text-xs text-feisen-texto-2 mt-1">
            {costeoId === NUEVO_COSTEO ? 'Se crea en Costeo cuando llenes algún valor de esta sección.'
              : costeoId === SIN_COSTEO ? 'Los valores de esta sección no se guardan.' : 'Lo que cambies aquí se ve también en Costeo › Equipos de planta.'}
          </p>
        </div>
        <div><p className={etiquetaCampo}>Centro de costo</p>
          <Segmentado valor={v.centro_costo} onCambiar={val => cambiarV('centro_costo', val)} opciones={CENTROS_COSTO.map(c => ({ valor: c, texto: nombreCentro(c) }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {inputValor('valor_activo', 'Valor del activo ($)')}
          {inputValor('saldo_pendiente_depreciar', 'Saldo por depreciar hoy ($)', 'Si es nuevo, el valor de compra.')}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {inputValor('vida_util_meses', 'Vida útil restante (meses)', 'Ej.: 5 años = 60 meses.')}
          {inputValor('horas_disponibles_anio', 'Horas disponibles al año')}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {inputValor('mantenimiento_anual', 'Mantenimiento al año ($)', 'Presupuesto anual.')}
          <div><p className={etiquetaCampo}>Tarifa de energía</p>
            <p className="py-2.5 text-sm tabular-nums">{tarifaKwh ? `$ ${tarifaKwh.toLocaleString('es-CO', { maximumFractionDigits: 2 })} por kWh` : '—'}</p>
            <p className="text-xs text-feisen-texto-2">La misma para todos; se cambia en Costeo › Equipos de planta.</p></div>
        </div>
        {input('activo_fijo', 'N.º de activo fijo / placa contable')}
        {hayValor && (
          <div className="rounded-lg bg-feisen-fondo px-3 py-2.5 text-sm flex justify-between">
            <span className="text-feisen-texto-2">Valor hora-máquina</span>
            <b className="tabular-nums font-semibold">{vistaCosto.valorHora > 0 ? formatCOP(vistaCosto.valorHora) : 'Faltan horas al año'}</b>
          </div>
        )}
      </Bloque>

      <Bloque titulo="Notas" abierto={abiertos.has('notas')} onAlternar={() => alternarBloque('notas')} resumen={f.notas.trim() ? 'Con notas' : 'Sin notas'}>
        <label htmlFor="eq-notas" className="sr-only">Notas</label>
        <textarea id="eq-notas" rows={3} value={f.notas} onChange={e => cambiar('notas', e.target.value)} className={campo} placeholder="Repuestos especiales, mañas de la máquina, contacto del técnico…" />
      </Bloque>
      </div>

      {error && <p className="text-sm text-feisen-rojo bg-feisen-rojo-suave rounded-lg px-3 py-2">{error}</p>}

      {!nuevo && (
        <button type="button" onClick={darDeBaja} disabled={guardando} className="text-sm text-feisen-rojo hover:underline">
          Dar de baja el equipo (deja de aparecer; su historial se conserva)
        </button>
      )}

      <div className="sticky bottom-0 -mx-5 -mb-4 px-5 py-3 bg-white border-t border-feisen-borde-suave">
        <button type="button" onClick={guardar} disabled={guardando}
          className="w-full min-h-[48px] rounded-lg bg-feisen-azul text-white font-semibold disabled:opacity-50">
          {guardando ? 'Guardando…' : nuevo ? 'Crear equipo' : 'Guardar cambios'}
        </button>
      </div>
    </PanelLateral>
  )
}

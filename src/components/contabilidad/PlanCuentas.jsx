import { useMemo, useRef, useState } from 'react'
import { useBorradorForm, esYaGuardado } from '../../hooks/useBorrador'
import AvisoBorrador from '../shared/AvisoBorrador'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { EncabezadoPagina, PanelLateral, useAviso, useAtajoBuscar } from '../shared/ui'
import { Bank, ChevronRight, Plus } from '../shared/iconos'
import {
  Buscador, Cargando, Chip, CLASES, Error, NIVELES_CUENTA, botonPrincipal, botonSecundario, campo, etiqueta,
  mensajeError, useCuentas, usePermisoConta,
} from './comun'

// Plan de cuentas de FC: pedido de Angie el 15/12/2026 ("una pestaña como en Odoo FC de plan de
// cuentas para modificar si es necesario"). Responde: ¿qué cuentas hay y dónde va cada cosa?
// Solo el nivel 'todo' (Angie) crea, edita y archiva. Una cuenta con movimientos no cambia de código
// ni se borra: se archiva (lo impide la base, aquí solo se avisa).
const LARGO_HIJA = { 1: 2, 2: 4, 4: 6, 6: 8 }

// Siguiente código libre para una subcuenta de `padre` (p. ej. 111001 → 11100101, 11100102…)
function siguienteCodigo(padre, cuentas) {
  const largo = LARGO_HIJA[padre.codigo.length]
  if (!largo) return ''
  const hijas = cuentas.filter(c => c.codigo.length === largo && c.codigo.startsWith(padre.codigo)).map(c => Number(c.codigo))
  if (hijas.length) return String(Math.max(...hijas) + 1)
  return padre.codigo + (largo - padre.codigo.length === 1 ? '1' : '01')
}

const esBanco = codigo => codigo.startsWith('1110') && codigo.length === 8  // cada cuenta bancaria es un auxiliar bajo 1110xx

export default function PlanCuentas() {
  const { cuentas, cargando, error, recargar } = useCuentas()
  const { todo } = usePermisoConta()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [busqueda, setBusqueda] = useState('')
  const [clase, setClase] = useState(null)
  const [verArchivadas, setVerArchivadas] = useState(false)
  const [abierta, setAbierta] = useState(null) // cuenta (o { nueva: true, ... })

  const conteoClase = useMemo(() => {
    const m = {}
    for (const c of cuentas) if (c.activa && c.acepta_movimiento) m[c.codigo[0]] = (m[c.codigo[0]] || 0) + 1
    return m
  }, [cuentas])
  const archivadas = cuentas.filter(c => !c.activa).length

  const lista = useMemo(() => cuentas.filter(c =>
    (verArchivadas ? !c.activa : c.activa)
    && (!clase || c.codigo[0] === clase)
    && coincideBusqueda(`${c.codigo} ${c.nombre} ${c.banco || ''} ${c.numero_cuenta_banco || ''}`, busqueda)
  ), [cuentas, verArchivadas, clase, busqueda])

  const nuevaCuenta = padre => setAbierta({
    nueva: true, codigo: padre ? siguienteCodigo(padre, cuentas) : '', nombre: '', exige_tercero: false, exige_centro: deResultado(padre?.codigo),
    banco: '', tipo_cuenta_banco: '', numero_cuenta_banco: '', notas: '', activa: true, padre,
  })

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad" titulo="Plan de cuentas"
        subtitulo="Las cuentas de FC. Las que dicen «Resumen» suman lo de sus subcuentas y no reciben movimientos.">
        {todo && <button type="button" className={botonPrincipal} onClick={() => nuevaCuenta(null)}><Plus size={16} /> Nueva cuenta</button>}
      </EncabezadoPagina>

      <Error mensaje={error} />

      <div className="flex flex-wrap gap-2 items-center">
        <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por código, nombre o banco  ( / )" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip activo={!clase && !verArchivadas} onClick={() => { setClase(null); setVerArchivadas(false) }}>Todas</Chip>
        {Object.entries(CLASES).filter(([k]) => cuentas.some(c => c.codigo === k)).map(([k, n]) => (
          <Chip key={k} activo={clase === k && !verArchivadas} onClick={() => { setClase(clase === k ? null : k); setVerArchivadas(false) }}>
            {k} {n} · {conteoClase[k] || 0}
          </Chip>
        ))}
        {archivadas > 0 && <Chip activo={verArchivadas} onClick={() => setVerArchivadas(v => !v)}>Archivadas · {archivadas}</Chip>}
      </div>

      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-feisen-texto-2">
              {busqueda ? `Ninguna cuenta coincide con «${busqueda}».` : verArchivadas ? 'No hay cuentas archivadas.' : 'No hay cuentas en esta clase.'}
            </p>
          ) : (
            <ul className="divide-y divide-feisen-borde-suave">
              {lista.map(c => (
                <li key={c.id}>
                  <button type="button" onClick={() => setAbierta(c)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-feisen-fondo">
                    <span className={`tabular-nums text-sm w-24 shrink-0 ${c.nivel <= 2 ? 'font-semibold text-feisen-texto' : 'text-feisen-texto-2'}`}
                      style={{ paddingLeft: busqueda ? 0 : (c.nivel - 1) * 10 }}>{c.codigo}</span>
                    <span className="flex-1 min-w-0">
                      <span className={`block truncate text-sm ${c.nivel <= 2 ? 'font-semibold text-feisen-texto' : c.acepta_movimiento ? 'font-medium text-feisen-texto' : 'text-feisen-texto'}`}>{c.nombre}</span>
                      {(c.banco || c.numero_cuenta_banco) && (
                        <span className="block text-xs text-feisen-texto-2 truncate">{[c.banco, c.tipo_cuenta_banco, c.numero_cuenta_banco].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                    {!c.acepta_movimiento && c.nivel > 2 && <span className="hidden sm:inline rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-fondo text-feisen-texto-2">Resumen</span>}
                    {c.exige_tercero && <span className="hidden sm:inline rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-azul-suave text-feisen-azul">Pide tercero</span>}
                    {c.exige_centro && <span className="hidden sm:inline rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-azul-suave text-feisen-azul">Pide centro</span>}
                    <ChevronRight size={16} className="text-gray-300 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {abierta && (
        <PanelCuenta key={abierta.id || `nueva-${abierta.codigo}`} cuenta={abierta} cuentas={cuentas} puedeEditar={todo}
          onCerrar={() => setAbierta(null)}
          onNuevaSub={padre => nuevaCuenta(padre)}
          onGuardado={async texto => { await recargar(); setAbierta(null); avisar(texto) }} />
      )}
      {aviso}
    </div>
  )
}

// Ingresos, gastos y costos: una cuenta nueva de estas nace pidiendo centro de costo, para que el PyG por centro quede completo
const deResultado = codigo => /^[4-7]/.test(codigo || '')

function PanelCuenta({ cuenta, cuentas, puedeEditar, onCerrar, onNuevaSub, onGuardado }) {
  const [f, setF] = useState({
    codigo: cuenta.codigo || '', nombre: cuenta.nombre || '', exige_tercero: !!cuenta.exige_tercero, exige_centro: !!cuenta.exige_centro,
    banco: cuenta.banco || '', tipo_cuenta_banco: cuenta.tipo_cuenta_banco || '', numero_cuenta_banco: cuenta.numero_cuenta_banco || '',
    notas: cuenta.notas || '',
  })
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))
  const nueva = !!cuenta.nueva
  // El número de la cuenta bancaria no se deja en el borrador
  const { numero_cuenta_banco, ...sinNumero } = f
  const borrador = useBorradorForm({
    clave: !puedeEditar ? null : nueva ? `cuenta-nueva:${cuenta.codigo || ''}` : `cuenta-editar:${cuenta.id}`, editando: !nueva,
    tabla: 'conta_cuentas', form: sinNumero, setForm: d => setF(x => ({ ...x, ...d })),
    sinGuardar: [numero_cuenta_banco !== (cuenta.numero_cuenta_banco || '') && 'el número de la cuenta bancaria'],
  })
  const padreCodigo = f.codigo.length > 1 ? f.codigo.slice(0, { 2: 1, 4: 2, 6: 4, 8: 6 }[f.codigo.length] || 0) : null
  const padre = cuentas.find(c => c.codigo === padreCodigo)
  const hijas = nueva ? [] : cuentas.filter(c => c.padre_id === cuenta.id)
  const puedeTenerHijas = !nueva && LARGO_HIJA[cuenta.codigo?.length]

  const validar = () => {
    if (!/^[1-9]\d*$/.test(f.codigo) || ![1, 2, 4, 6, 8].includes(f.codigo.length)) return 'El código lleva 1, 2, 4, 6 u 8 dígitos (clase, grupo, cuenta, subcuenta o auxiliar).'
    if (f.codigo.length > 1 && !padre) return `Primero hay que crear la cuenta ${padreCodigo}.`
    if (!f.nombre.trim()) return 'Escribe el nombre de la cuenta.'
    return ''
  }

  const guardar = async () => {
    const v = validar(); if (v) { setError(v); return }
    setGuardando(true); setError('')
    const fila = {
      codigo: f.codigo, nombre: f.nombre.trim(), exige_tercero: f.exige_tercero, exige_centro: f.exige_centro, notas: f.notas.trim() || null,
      banco: f.banco.trim() || null, tipo_cuenta_banco: f.tipo_cuenta_banco || null, numero_cuenta_banco: f.numero_cuenta_banco.trim() || null,
    }
    const { error } = nueva
      ? await supabase.from('conta_cuentas').insert({ ...fila, id: borrador.idParaGuardar() })
      : await supabase.from('conta_cuentas').update(fila).eq('id', cuenta.id)
    setGuardando(false)
    if (error && !esYaGuardado(error)) { setError(mensajeError(error)); return }
    borrador.borrar()
    onGuardado(nueva ? `Cuenta ${f.codigo} creada` : `Cuenta ${f.codigo} guardada`)
  }

  const archivar = async activa => {
    setGuardando(true); setError('')
    const { error } = await supabase.from('conta_cuentas').update({ activa }).eq('id', cuenta.id)
    setGuardando(false)
    if (error) { setError(mensajeError(error)); return }
    onGuardado(activa ? `Cuenta ${cuenta.codigo} activada de nuevo` : `Cuenta ${cuenta.codigo} archivada`)
  }

  const soloLectura = !puedeEditar
  return (
    <PanelLateral etiqueta="Cuenta" onCerrar={onCerrar} encabezado={
      <div>
        <p className="text-xs text-feisen-texto-2">{nueva ? 'Nueva cuenta' : `${NIVELES_CUENTA[cuenta.nivel]} · ${CLASES[cuenta.codigo[0]]}`}</p>
        <h2 className="text-lg font-semibold text-feisen-texto">{nueva ? (f.codigo || 'Nueva cuenta') : `${cuenta.codigo} · ${cuenta.nombre}`}</h2>
        {!nueva && !cuenta.activa && <span className="rounded-md px-2 py-0.5 text-xs font-medium bg-feisen-rojo-suave text-feisen-rojo">Archivada</span>}
      </div>
    }>
      <AvisoBorrador borrador={borrador} />
      {padre && <p className="text-sm text-feisen-texto-2">Queda dentro de <b className="text-feisen-texto">{padre.codigo} · {padre.nombre}</b></p>}

      <div className="space-y-3">
        <label className="block">
          <span className={etiqueta}>Código</span>
          <input className={campo} value={f.codigo} inputMode="numeric" disabled={soloLectura || (!nueva && hijas.length > 0)}
            onChange={e => {
              const codigo = e.target.value.replace(/\D/g, '').slice(0, 8)
              setF(x => ({ ...x, codigo, ...(nueva && codigo[0] !== x.codigo[0] && { exige_centro: deResultado(codigo) }) }))
            }} />
          {!nueva && <span className="text-xs text-feisen-texto-2">Si la cuenta ya tiene movimientos, la base no deja cambiarle el código.</span>}
        </label>
        <label className="block">
          <span className={etiqueta}>Nombre</span>
          <input className={campo} value={f.nombre} disabled={soloLectura} onChange={e => cambiar('nombre', e.target.value)} autoFocus={nueva} />
        </label>
        <label className="flex items-start gap-3 py-1">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={f.exige_tercero} disabled={soloLectura} onChange={e => cambiar('exige_tercero', e.target.checked)} />
          <span className="text-sm text-feisen-texto">Pide tercero
            <span className="block text-xs text-feisen-texto-2">Ningún comprobante se contabiliza con esta cuenta sin decir el cliente, proveedor o trabajador.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 py-1">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={f.exige_centro} disabled={soloLectura} onChange={e => cambiar('exige_centro', e.target.checked)} />
          <span className="text-sm text-feisen-texto">Pide centro de costo
            <span className="block text-xs text-feisen-texto-2">Ningún comprobante se contabiliza con esta cuenta sin decir a qué centro de costo pertenece.</span>
          </span>
        </label>

        {esBanco(f.codigo) && (
          <div className="rounded-xl border border-feisen-borde p-3 space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-feisen-texto"><Bank size={16} /> Datos de la cuenta bancaria</p>
            <label className="block"><span className={etiqueta}>Banco</span>
              <input className={campo} value={f.banco} disabled={soloLectura} placeholder="Bancolombia, Davivienda…" onChange={e => cambiar('banco', e.target.value)} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className={etiqueta}>Tipo</span>
                <select className={campo} value={f.tipo_cuenta_banco} disabled={soloLectura} onChange={e => cambiar('tipo_cuenta_banco', e.target.value)}>
                  <option value="">—</option><option value="corriente">Corriente</option><option value="ahorros">Ahorros</option>
                  <option value="fiducia">Fiducia</option><option value="otra">Otra</option>
                </select></label>
              <label className="block"><span className={etiqueta}>Número</span>
                <input className={campo} value={f.numero_cuenta_banco} disabled={soloLectura} onChange={e => cambiar('numero_cuenta_banco', e.target.value)} /></label>
            </div>
          </div>
        )}

        <label className="block">
          <span className={etiqueta}>Notas</span>
          <textarea className={campo} rows={2} value={f.notas} disabled={soloLectura} placeholder="Qué va en esta cuenta" onChange={e => cambiar('notas', e.target.value)} />
        </label>
      </div>

      <Error mensaje={error} />

      {puedeEditar && (
        <div className="flex flex-wrap gap-2 justify-end">
          {!nueva && (cuenta.activa
            ? <button type="button" className={botonSecundario} disabled={guardando} onClick={() => archivar(false)}>Archivar</button>
            : <button type="button" className={botonSecundario} disabled={guardando} onClick={() => archivar(true)}>Activar de nuevo</button>)}
          <button type="button" className={botonPrincipal} disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : nueva ? 'Crear cuenta' : 'Guardar'}</button>
        </div>
      )}

      {!nueva && (
        <div className="pt-2 border-t border-feisen-borde-suave space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-feisen-texto-2">Subcuentas · {hijas.length}</p>
            {puedeEditar && puedeTenerHijas && cuenta.activa && (
              <button type="button" className="text-sm font-medium text-feisen-azul inline-flex items-center gap-1" onClick={() => onNuevaSub(cuenta)}>
                <Plus size={14} /> {cuenta.codigo.startsWith('1110') ? 'Nuevo banco' : 'Nueva subcuenta'}
              </button>
            )}
          </div>
          {hijas.length === 0
            ? <p className="text-sm text-feisen-texto-2">{cuenta.acepta_movimiento ? 'Recibe movimientos directamente.' : 'Todavía no tiene subcuentas. Los movimientos irán en las subcuentas que se creen.'}</p>
            : <ul className="text-sm divide-y divide-feisen-borde-suave">{hijas.map(h => <li key={h.id} className="py-1.5 flex gap-3"><span className="tabular-nums text-feisen-texto-2 w-20">{h.codigo}</span><span className="text-feisen-texto">{h.nombre}</span></li>)}</ul>}
        </div>
      )}
    </PanelLateral>
  )
}

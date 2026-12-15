import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, etiqueta, fechaCorta, hoy, mensajeError, pesos, usePermisoConta, useTerceros } from './comun'
import { numeroCE, numeroCP } from './comunCompras'
import { DetalleCompra } from './Compras'
import FormEgreso from './FormEgreso'

// ¿A quién le debe FC y qué está vencido? Un renglón por proveedor, del más vencido al menos.
// Solo cuenta lo que se compra en el ERP; los saldos viejos de Odoo entran en la fase 4.
const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const suma = (filas, k) => filas.reduce((s, f) => s + Number(f[k]), 0)

export default function PorPagar() {
  const { registra } = usePermisoConta()
  const { terceros, recargar } = useTerceros()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [compras, setCompras] = useState([])
  const [anticipos, setAnticipos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [proveedor, setProveedor] = useState(null)
  const [pago, setPago] = useState(null)          // { tercero } o { anticipo }
  const [compra, setCompra] = useState(null)

  const cargar = useCallback(async () => {
    const [c, a] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('conta_por_pagar').select('*').gt('saldo', 0).order('vence').order('id').range(d, h)),
      fetchAllPages((d, h) => supabase.from('conta_anticipos').select('*').order('fecha').order('id').range(d, h)),
      recargar(),
    ])
    setError(c.error || a.error ? mensajeError(c.error || a.error) : '')
    setCompras(c.data || []); setAnticipos(a.data || []); setCargando(false)
  }, [recargar])
  useEffect(() => { cargar() }, [cargar])

  const proveedores = useMemo(() => {
    const m = new Map()
    const de = id => { if (!m.has(id)) m.set(id, { id, compras: [], anticipos: [] }); return m.get(id) }
    compras.forEach(c => de(c.tercero_id).compras.push(c))
    anticipos.forEach(a => de(a.tercero_id).anticipos.push(a))
    return [...m.values()].map(p => ({
      ...p, nombre: terceros.find(t => t.id === p.id)?.nombre || '—', debe: suma(p.compras, 'saldo'),
      vencido: suma(p.compras.filter(c => c.vence < hoy()), 'saldo'), anticipo: suma(p.anticipos, 'disponible'),
    })).sort((a, b) => b.vencido - a.vencido || b.debe - a.debe)
  }, [compras, anticipos, terceros])
  const cumple = { vencido: p => p.vencido > 0, anticipo: p => p.anticipo > 0 }
  const lista = proveedores.filter(p => (!filtro || cumple[filtro](p)) && coincideBusqueda(p.nombre, busqueda))
  const abierto = proveedores.find(p => p.id === proveedor)
  const totales = [['Por pagar', suma(proveedores, 'debe'), contar(compras.length, 'compra', 'compras')], ['Vencido', suma(proveedores, 'vencido'), contar(proveedores.filter(cumple.vencido).length, 'proveedor', 'proveedores')], ['Anticipos', suma(proveedores, 'anticipo'), contar(proveedores.filter(cumple.anticipo).length, 'proveedor', 'proveedores')]]

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Proveedores" titulo="Cuentas por pagar" subtitulo="Lo que se debe de las compras hechas en el ERP. Los saldos que vienen de Odoo entran en la fase 4." />
      <Aviso mensaje={error} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{totales.map(([n, v, d], i) => (
        <div key={n} className="bg-white border border-feisen-borde rounded-xl px-4 py-3"><p className={etiqueta}>{n}</p><p className={`text-2xl font-semibold tabular-nums ${i === 1 && v > 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{pesos(v)}</p><p className="text-xs text-feisen-texto-2">{d}</p></div>))}</div>
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar proveedor  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {proveedores.length}</Chip>
        <Chip activo={filtro === 'vencido'} onClick={() => setFiltro(filtro === 'vencido' ? null : 'vencido')}>Con vencido · {proveedores.filter(cumple.vencido).length}</Chip>
        <Chip activo={filtro === 'anticipo'} onClick={() => setFiltro(filtro === 'anticipo' ? null : 'anticipo')}>Con anticipo · {proveedores.filter(cumple.anticipo).length}</Chip>
      </div>
      {cargando ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{proveedores.length ? 'Ningún proveedor coincide con el filtro.' : 'No se debe nada: todavía no hay compras por pagar hechas en el ERP.'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.map(p => (
              <li key={p.id}><button type="button" onClick={() => setProveedor(p.id)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-feisen-texto truncate">{p.nombre}</p>
                  <p className="text-xs text-feisen-texto-2">{contar(p.compras.length, 'compra', 'compras')}{p.anticipo > 0 ? ` · anticipo ${pesos(p.anticipo)}` : ''}</p></div>
                <div className="text-right tabular-nums shrink-0"><p className="text-sm font-semibold text-feisen-texto">{pesos(p.debe)}</p>{p.vencido > 0 && <p className="text-xs text-feisen-rojo">Vencido {pesos(p.vencido)}</p>}</div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" /></button></li>))}</ul>}
        </div>
      )}

      {abierto && !pago && !compra && (
        <PanelLateral etiqueta="Cuenta del proveedor" onCerrar={() => setProveedor(null)} encabezado={<><h2 className="text-lg font-semibold text-feisen-texto">{abierto.nombre}</h2><p className="text-sm text-feisen-texto-2">Se le deben {pesos(abierto.debe)}</p></>}>
          {abierto.compras.length > 0 && <section><h3 className={etiqueta}>Compras por pagar</h3>
            <ul className="divide-y divide-feisen-borde-suave">{abierto.compras.map(c => (
              <li key={c.id}><button type="button" onClick={() => setCompra(c.id)} className="w-full text-left py-3 flex justify-between gap-3 text-sm">
                <span><span className="text-feisen-texto">{numeroCP(c.numero)}{c.factura ? ` · factura ${c.factura}` : ''}</span><span className={`block text-xs ${c.vence < hoy() ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{c.vence < hoy() ? 'Venció' : 'Vence'} el {fechaCorta(c.vence)}</span></span>
                <span className="tabular-nums text-right">{pesos(c.saldo)}{Number(c.pagado) > 0 && <span className="block text-xs text-feisen-texto-2">de {pesos(c.total)}</span>}</span></button></li>))}</ul></section>}
          {abierto.anticipos.length > 0 && <section><h3 className={etiqueta}>Anticipos</h3>
            <ul className="divide-y divide-feisen-borde-suave">{abierto.anticipos.map(a => (
              <li key={a.id} className="py-2 flex items-center justify-between gap-3 text-sm"><span>{numeroCE(a.numero)} <span className="text-feisen-texto-2">· {fechaCorta(a.fecha)}</span></span>
                <span className="flex items-center gap-3 tabular-nums">{pesos(a.disponible)}{registra && abierto.debe > 0 && <button type="button" className="font-medium text-feisen-azul py-2" onClick={() => setPago({ anticipo: a })}>Aplicar</button>}</span></li>))}</ul></section>}
          {registra && <div className="flex justify-end"><button type="button" className={botonPrincipal} onClick={() => setPago({ tercero: abierto.id })}>Registrar pago</button></div>}
        </PanelLateral>
      )}
      {pago && <FormEgreso terceroInicial={pago.tercero} anticipo={pago.anticipo} onCerrar={() => setPago(null)} onListo={async t => { await cargar(); setPago(null); avisar(t) }} />}
      {compra && <DetalleCompra id={compra} onCerrar={() => setCompra(null)} onCambio={async t => { avisar(t); await cargar() }} />}
      {aviso}
    </div>
  )
}

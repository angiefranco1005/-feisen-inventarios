import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { coincideBusqueda } from '../../utils/busqueda'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { EncabezadoPagina, PanelLateral, useAtajoBuscar, useAviso } from '../shared/ui'
import { ChevronRight } from '../shared/iconos'
import { Buscador, Cargando, Chip, Error as Aviso, botonPrincipal, etiqueta, fechaCorta, hoy, mensajeError, pesos, usePermisoConta, useTerceros } from './comun'
import { numeroRC, numeroRM } from '../ventas/comun'
import { DetalleRemision } from '../ventas/Remisiones'
import FormRecibo from './FormRecibo'

// ¿Quién nos debe y cuánto está vencido? Un renglón por cliente, del que más debe vencido al que menos.
// Solo cuenta lo que se remisiona en el ERP; los saldos viejos de Odoo entran en la fase 4.
const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const suma = (filas, k) => filas.reduce((s, f) => s + Number(f[k]), 0)

export default function Cartera() {
  const { registra } = usePermisoConta()
  const { terceros, cargando: cargandoT, recargar } = useTerceros()
  const [aviso, avisar] = useAviso()
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const [remisiones, setRemisiones] = useState([])
  const [favores, setFavores] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [cliente, setCliente] = useState(null)
  const [recibo, setRecibo] = useState(null)      // { tercero } o { favor }
  const [remision, setRemision] = useState(null)

  const cargar = useCallback(async () => {
    const [r, f] = await Promise.all([
      fetchAllPages((d, h) => supabase.from('ventas_cartera').select('*').gt('saldo', 0).order('vence').order('id').range(d, h)),
      fetchAllPages((d, h) => supabase.from('ventas_saldos_a_favor').select('*').order('fecha').order('id').range(d, h)),
    ])
    setError(r.error || f.error ? mensajeError(r.error || f.error) : '')
    setRemisiones(r.data || []); setFavores(f.data || []); setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const clientes = useMemo(() => {
    const m = new Map()
    const de = id => { if (!m.has(id)) m.set(id, { id, remisiones: [], favores: [] }); return m.get(id) }
    remisiones.forEach(r => de(r.tercero_id).remisiones.push(r))
    favores.forEach(f => de(f.tercero_id).favores.push(f))
    return [...m.values()].map(c => ({
      ...c, nombre: terceros.find(t => t.id === c.id)?.nombre || '—', debe: suma(c.remisiones, 'saldo'),
      vencido: suma(c.remisiones.filter(r => r.vence < hoy()), 'saldo'), favor: suma(c.favores, 'disponible'),
    })).sort((a, b) => b.vencido - a.vencido || b.debe - a.debe)
  }, [remisiones, favores, terceros])
  const cumple = { vencido: c => c.vencido > 0, favor: c => c.favor > 0 }
  const lista = clientes.filter(c => (!filtro || cumple[filtro](c)) && coincideBusqueda(c.nombre, busqueda))
  const abierto = clientes.find(c => c.id === cliente)
  const totales = [['Por cobrar', suma(clientes, 'debe'), contar(remisiones.length, 'remisión', 'remisiones')], ['Vencido', suma(clientes, 'vencido'), contar(clientes.filter(cumple.vencido).length, 'cliente', 'clientes')], ['Saldos a favor', suma(clientes, 'favor'), contar(clientes.filter(cumple.favor).length, 'cliente', 'clientes')]]

  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad › Clientes" titulo="Cartera de clientes" subtitulo="Lo que deben las remisiones hechas en el ERP. Los saldos que vienen de Odoo entran en la fase 4." />
      <Aviso mensaje={error} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{totales.map(([n, v, d], i) => (
        <div key={n} className="bg-white border border-feisen-borde rounded-xl px-4 py-3"><p className={etiqueta}>{n}</p><p className={`text-2xl font-semibold tabular-nums ${i === 1 && v > 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{pesos(v)}</p><p className="text-xs text-feisen-texto-2">{d}</p></div>))}</div>
      <Buscador refInput={buscarRef} valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar cliente  ( / )" />
      <div className="flex flex-wrap gap-2">
        <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {clientes.length}</Chip>
        <Chip activo={filtro === 'vencido'} onClick={() => setFiltro(filtro === 'vencido' ? null : 'vencido')}>Con vencido · {clientes.filter(cumple.vencido).length}</Chip>
        <Chip activo={filtro === 'favor'} onClick={() => setFiltro(filtro === 'favor' ? null : 'favor')}>Con saldo a favor · {clientes.filter(cumple.favor).length}</Chip>
      </div>
      {cargando || cargandoT ? <Cargando /> : (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          {lista.length === 0 ? <p className="px-5 py-12 text-center text-sm text-feisen-texto-2">{clientes.length ? 'Ningún cliente coincide con el filtro.' : 'Nadie debe nada: todavía no hay remisiones por cobrar hechas en el ERP.'}</p>
            : <ul className="divide-y divide-feisen-borde-suave">{lista.map(c => (
              <li key={c.id}><button type="button" onClick={() => setCliente(c.id)} className="w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-feisen-fondo">
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-feisen-texto truncate">{c.nombre}</p>
                  <p className="text-xs text-feisen-texto-2">{contar(c.remisiones.length, 'remisión', 'remisiones')}{c.favor > 0 ? ` · a favor ${pesos(c.favor)}` : ''}</p></div>
                <div className="text-right tabular-nums shrink-0"><p className="text-sm font-semibold text-feisen-texto">{pesos(c.debe)}</p>{c.vencido > 0 && <p className="text-xs text-feisen-rojo">Vencido {pesos(c.vencido)}</p>}</div>
                <ChevronRight size={16} className="text-gray-300 shrink-0" /></button></li>))}</ul>}
        </div>
      )}

      {abierto && !recibo && !remision && (
        <PanelLateral etiqueta="Cartera del cliente" onCerrar={() => setCliente(null)} encabezado={<><h2 className="text-lg font-semibold text-feisen-texto">{abierto.nombre}</h2><p className="text-sm text-feisen-texto-2">Debe {pesos(abierto.debe)}</p></>}>
          {abierto.remisiones.length > 0 && <section><h3 className={etiqueta}>Remisiones por cobrar</h3>
            <ul className="divide-y divide-feisen-borde-suave">{abierto.remisiones.map(r => (
              <li key={r.id}><button type="button" onClick={() => setRemision(r.id)} className="w-full text-left py-3 flex justify-between gap-3 text-sm">
                <span><span className="text-feisen-texto">{numeroRM(r.numero)}</span><span className={`block text-xs ${r.vence < hoy() ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{r.vence < hoy() ? 'Venció' : 'Vence'} el {fechaCorta(r.vence)}</span></span>
                <span className="tabular-nums text-right">{pesos(r.saldo)}{Number(r.abonado) > 0 && <span className="block text-xs text-feisen-texto-2">de {pesos(r.total)}</span>}</span></button></li>))}</ul></section>}
          {abierto.favores.length > 0 && <section><h3 className={etiqueta}>Saldos a favor</h3>
            <ul className="divide-y divide-feisen-borde-suave">{abierto.favores.map(f => (
              <li key={f.id} className="py-2 flex items-center justify-between gap-3 text-sm"><span>{numeroRC(f.numero)} <span className="text-feisen-texto-2">· {fechaCorta(f.fecha)}</span></span>
                <span className="flex items-center gap-3 tabular-nums">{pesos(f.disponible)}{registra && abierto.debe > 0 && <button type="button" className="font-medium text-feisen-azul py-2" onClick={() => setRecibo({ favor: f })}>Aplicar</button>}</span></li>))}</ul></section>}
          {registra && <div className="flex justify-end"><button type="button" className={botonPrincipal} onClick={() => setRecibo({ tercero: abierto.id })}>Registrar pago</button></div>}
        </PanelLateral>
      )}
      {recibo && <FormRecibo terceros={terceros} terceroInicial={recibo.tercero} favor={recibo.favor} onCerrar={() => setRecibo(null)} onListo={async t => { await Promise.all([cargar(), recargar()]); setRecibo(null); avisar(t) }} />}
      {remision && <DetalleRemision id={remision} onCerrar={() => setRemision(null)} onAnulada={async () => { await cargar(); setRemision(null); avisar('Remisión anulada') }} />}
      {aviso}
    </div>
  )
}

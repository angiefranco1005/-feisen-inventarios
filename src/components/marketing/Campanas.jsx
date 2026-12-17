import { useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Cargando, Error as Aviso, hoy } from '../contabilidad/comun'
import { botonFino, fechaBreve } from '../contabilidad/ListaFina'
import FormularioPanel from './FormularioPanel'
import { CANALES, Cabecera, ESTADOS_CAMPANA, canalDeFuente, millones, normalizarCanal, pestana, useKommo, useTabla } from './comun'

// Campañas: presupuesto contra lo gastado (gastos con esa campaña en Inversión) y leads contra la meta.
// Leads de la campaña = leads nuevos de Kommo con fuente de ese canal creados entre el inicio y el fin
// (o hoy, si sigue abierta). Si Kommo no trae fuente, no se pueden atribuir y se dice.
const FILTROS = [['vivas', 'Planeadas y activas', c => c.estado === 'planeada' || c.estado === 'activa'], ['terminada', 'Terminadas', c => c.estado === 'terminada'], ['todas', 'Todas', () => true]]

export default function Campanas() {
  const campanas = useTabla('mkt_campanas', 'inicio')
  const gastos = useTabla('mkt_gastos', 'fecha')
  const kommo = useKommo()
  const [filtro, setFiltro] = useState('vivas')
  const [abierta, setAbierta] = useState(null)
  const [aviso, avisar] = useAviso()
  const hoyIso = hoy()

  const gastado = useMemo(() => {
    const m = {}
    for (const g of gastos.filas) if (g.campana_id) m[g.campana_id] = (m[g.campana_id] || 0) + Number(g.valor)
    return m
  }, [gastos.filas])
  const conFuente = (kommo.datos?.filas || []).some(l => l.o)
  const leadsDe = c => (kommo.datos?.filas || []).filter(l => l.t === 'Nuevo' && l.f >= c.inicio && l.f <= (c.fin || hoyIso) && canalDeFuente(l.o) === normalizarCanal(c.canal))
  const lista = campanas.filas.filter(FILTROS.find(f => f[0] === filtro)[2])
  const presupuesto = lista.reduce((s, c) => s + Number(c.presupuesto), 0)
  const gastoLista = lista.reduce((s, c) => s + (gastado[c.id] || 0), 0)

  const campos = [
    { k: 'nombre', t: 'Nombre', tipo: 'texto', req: true },
    { k: 'canal', t: 'Canal', tipo: 'texto', req: true, lista: CANALES, ancho: 'mitad' },
    { k: 'estado', t: 'Estado', tipo: 'lista', req: true, opciones: Object.entries(ESTADOS_CAMPANA), ancho: 'mitad' },
    { k: 'inicio', t: 'Inicio', tipo: 'fecha', req: true, ancho: 'mitad' },
    { k: 'fin', t: 'Fin', tipo: 'fecha', ancho: 'mitad' },
    { k: 'presupuesto', t: 'Presupuesto', tipo: 'pesos', ancho: 'mitad' },
    { k: 'meta_leads', t: 'Meta de leads', tipo: 'numero', ancho: 'mitad' },
    { k: 'objetivo', t: 'Objetivo', tipo: 'area' },
    { k: 'notas', t: 'Notas', tipo: 'area' },
  ]
  async function guardar(datos) {
    if (datos.fin && datos.fin < datos.inicio) return 'El fin no puede ser antes del inicio.'
    const fila = { ...datos, presupuesto: datos.presupuesto || 0 }
    const { error } = abierta.id ? await supabase.from('mkt_campanas').update(fila).eq('id', abierta.id) : await supabase.from('mkt_campanas').insert(fila)
    if (error) return `No se pudo guardar: ${error.message}`
    setAbierta(null); avisar(abierta.id ? 'Campaña actualizada' : 'Campaña creada'); campanas.recargar()
  }
  async function borrar() {
    const { error } = await supabase.from('mkt_campanas').delete().eq('id', abierta.id)
    if (error) return `No se pudo borrar: ${error.message}`
    setAbierta(null); avisar('Campaña borrada (sus gastos y piezas quedan sin campaña)'); campanas.recargar()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">Marketing</p>
        <button type="button" onClick={() => setAbierta({ estado: 'planeada', inicio: hoyIso })} className={botonFino}>Nueva campaña</button></div>
      <Aviso mensaje={campanas.error || gastos.error} />
      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <Cabecera titulo="Campañas" detalle={`${lista.length} ${lista.length === 1 ? 'campaña' : 'campañas'} · ${millones(gastoLista)} gastados de ${millones(presupuesto)} presupuestados`} />
        <div role="group" aria-label="Estado" className="px-4 sm:px-6 pt-3 flex gap-5 sm:gap-6 overflow-x-auto border-b border-feisen-borde-suave">
          {FILTROS.map(([k, t]) => <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)} className={pestana(filtro === k)}>{t}</button>)}
        </div>
        {campanas.cargando ? <Cargando /> : !lista.length ? (
          <p className="px-4 sm:px-6 py-6 text-[13px] text-feisen-texto-2">{campanas.filas.length ? 'No hay campañas en este filtro.' : 'Todavía no hay campañas. Crea la primera con su canal, fechas, presupuesto y meta de leads.'}</p>
        ) : lista.map(c => {
          const g = gastado[c.id] || 0
          const pres = Number(c.presupuesto)
          const leads = kommo.datos && conFuente ? leadsDe(c) : null
          const ganados = leads?.filter(l => l.g === 'Ganado').length
          const pasada = pres && g > pres
          const vencida = c.estado === 'activa' && c.fin && c.fin < hoyIso
          return (
            <button key={c.id} type="button" onClick={() => setAbierta(c)}
              className="w-full text-left px-4 sm:px-6 py-3.5 border-t first:border-t-0 border-feisen-borde-suave hover:bg-feisen-fondo grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_7rem] gap-x-4 gap-y-1 text-[13px]">
              <span className="min-w-0">
                <span className={`block truncate ${c.estado === 'cancelada' ? 'text-gray-400 line-through' : 'text-feisen-texto'}`}>{c.nombre}</span>
                <span className="block text-xs text-feisen-texto-2">{c.canal} · {fechaBreve(c.inicio)}{c.fin ? ` – ${fechaBreve(c.fin)}` : ' – sin fin'}
                  {vencida && <span className="text-feisen-rojo"> · ya terminó, sigue activa</span>}</span>
              </span>
              <span className="tabular-nums text-feisen-texto-2">
                <span className={pasada ? 'text-feisen-rojo' : 'text-feisen-texto'}>{millones(g)}</span> de {millones(pres)}
                {pres > 0 && <span className="block h-[3px] mt-1.5 bg-feisen-borde-suave rounded-full overflow-hidden"><span className={`block h-full ${pasada ? 'bg-feisen-rojo' : 'bg-feisen-azul'}`} style={{ width: `${Math.min(100, g / pres * 100)}%` }} /></span>}
              </span>
              <span className="tabular-nums text-feisen-texto-2">
                {leads == null ? <span className="text-gray-400">{kommo.datos ? 'Kommo sin fuente' : '…'}</span>
                  : <><span className="text-feisen-texto">{leads.length}</span>{c.meta_leads ? ` de ${c.meta_leads}` : ''} leads{ganados ? ` · ${ganados} clientes` : ''}</>}
              </span>
              <span className="sm:text-right text-xs text-feisen-texto-2">{ESTADOS_CAMPANA[c.estado]}</span>
            </button>
          )
        })}
        {kommo.datos && !conFuente && campanas.filas.length > 0 && (
          <p className="px-4 sm:px-6 py-3 text-xs text-feisen-texto-2 border-t border-feisen-borde-suave">Los leads por campaña salen cuando Kommo traiga la fuente u origen de cada lead.</p>
        )}
      </div>
      {abierta && (
        <FormularioPanel titulo={abierta.id ? abierta.nombre : 'Nueva campaña'} subtitulo="Campaña" campos={campos} inicial={abierta}
          onGuardar={guardar} onBorrar={abierta.id ? borrar : null} onCerrar={() => setAbierta(null)} />
      )}
      {aviso}
    </div>
  )
}

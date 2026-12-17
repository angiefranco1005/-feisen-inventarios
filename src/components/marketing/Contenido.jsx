import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAviso } from '../shared/ui'
import { Cargando, Error as Aviso, hoy } from '../contabilidad/comun'
import { botonFino, fechaBreve } from '../contabilidad/ListaFina'
import { ChevronLeft, ChevronRight } from '../shared/iconos'
import FormularioPanel from './FormularioPanel'
import { Cabecera, ESTADOS_CONTENIDO, FORMATOS, REDES, mesLargo, moverMes, pestana, useTabla } from './comun'

// Calendario de contenido: una pieza por publicación (red, formato, estado). Vista de mes en
// pantallas anchas y lista por día en el celular. Rojo solo si ya pasó la fecha y no se publicó.
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
const TONO = { idea: 'text-gray-400', en_diseno: 'text-amber-700', programada: 'text-feisen-azul', publicada: 'text-feisen-texto', cancelada: 'text-gray-300 line-through' }

function diasDelMes(ym) {
  const primero = new Date(`${ym}-01T12:00:00`)
  const vacios = (primero.getDay() + 6) % 7 // lunes primero
  const total = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()
  return [...Array(vacios).fill(null), ...Array.from({ length: total }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)]
}

export default function Contenido() {
  const piezas = useTabla('mkt_contenido', 'fecha')
  const campanas = useTabla('mkt_campanas', 'inicio')
  const hoyIso = hoy()
  const [mes, setMes] = useState(hoyIso.slice(0, 7))
  const [red, setRed] = useState('')
  const [abierta, setAbierta] = useState(null)
  const [aviso, avisar] = useAviso()

  const atrasada = p => p.fecha < hoyIso && (p.estado === 'idea' || p.estado === 'en_diseno' || p.estado === 'programada')
  const delMes = piezas.filas.filter(p => p.fecha.startsWith(mes) && (!red || p.red === red)).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const porDia = {}
  for (const p of delMes) (porDia[p.fecha] ||= []).push(p)
  const redes = [...new Set([...REDES, ...piezas.filas.map(p => p.red)])].filter(r => piezas.filas.some(p => p.red === r))
  const publicadas = delMes.filter(p => p.estado === 'publicada').length
  const atrasadas = delMes.filter(atrasada).length

  const campos = [
    { k: 'titulo', t: 'Tema o título', tipo: 'texto', req: true },
    { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true, ancho: 'mitad' },
    { k: 'estado', t: 'Estado', tipo: 'lista', req: true, opciones: Object.entries(ESTADOS_CONTENIDO), ancho: 'mitad' },
    { k: 'red', t: 'Red', tipo: 'texto', req: true, lista: REDES, ancho: 'mitad' },
    { k: 'formato', t: 'Formato', tipo: 'texto', lista: FORMATOS, ancho: 'mitad' },
    { k: 'responsable', t: 'Responsable', tipo: 'texto', ancho: 'mitad' },
    { k: 'campana_id', t: 'Campaña', tipo: 'lista', opciones: campanas.filas.map(c => [c.id, c.nombre]), ancho: 'mitad' },
    { k: 'copy', t: 'Texto de la publicación', tipo: 'area' },
    { k: 'enlace', t: 'Enlace (cuando se publique)', tipo: 'texto' },
    { k: 'notas', t: 'Notas', tipo: 'area' },
  ]
  async function guardar(datos) {
    const { error } = abierta.id ? await supabase.from('mkt_contenido').update(datos).eq('id', abierta.id) : await supabase.from('mkt_contenido').insert(datos)
    if (error) return `No se pudo guardar: ${error.message}`
    setAbierta(null); avisar(abierta.id ? 'Pieza actualizada' : 'Pieza agregada'); piezas.recargar()
    if (datos.fecha.slice(0, 7) !== mes) setMes(datos.fecha.slice(0, 7))
  }
  async function borrar() {
    const { error } = await supabase.from('mkt_contenido').delete().eq('id', abierta.id)
    if (error) return `No se pudo borrar: ${error.message}`
    setAbierta(null); avisar('Pieza borrada'); piezas.recargar()
  }
  const nueva = fecha => setAbierta({ fecha, estado: 'idea', red: red || 'Instagram' })

  const Pieza = ({ p, compacta }) => (
    <button type="button" onClick={e => { e.stopPropagation(); setAbierta(p) }}
      className={`block w-full text-left truncate rounded px-1 -mx-1 hover:bg-feisen-azul-suave ${compacta ? 'text-[12px] leading-5' : 'text-[13px] py-1'} ${atrasada(p) ? 'text-feisen-rojo' : TONO[p.estado]}`}
      title={`${p.titulo} · ${p.red}${p.formato ? ` · ${p.formato}` : ''} · ${ESTADOS_CONTENIDO[p.estado]}`}>
      <span className="text-gray-400">{p.red.slice(0, 2)}</span> {p.titulo}
      {!compacta && <span className="text-xs text-gray-400"> · {p.formato || p.red} · {ESTADOS_CONTENIDO[p.estado]}{p.responsable ? ` · ${p.responsable}` : ''}</span>}
    </button>
  )

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 min-h-[36px]"><p className="text-xs text-gray-400">Marketing</p>
        <button type="button" onClick={() => nueva(mes === hoyIso.slice(0, 7) ? hoyIso : `${mes}-01`)} className={botonFino}>Nueva pieza</button></div>
      <Aviso mensaje={piezas.error} />
      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <Cabecera titulo="Calendario de contenido"
          detalle={`${delMes.length} ${delMes.length === 1 ? 'pieza' : 'piezas'} · ${publicadas} publicadas`}>
          <div className="flex items-center gap-1 text-[13px] text-feisen-texto">
            <button type="button" aria-label="Mes anterior" onClick={() => setMes(moverMes(mes, -1))} className="p-2 rounded hover:bg-feisen-fondo"><ChevronLeft size={16} /></button>
            <span className="w-32 text-center">{mesLargo(mes)}</span>
            <button type="button" aria-label="Mes siguiente" onClick={() => setMes(moverMes(mes, 1))} className="p-2 rounded hover:bg-feisen-fondo"><ChevronRight size={16} /></button>
          </div>
        </Cabecera>
        {atrasadas > 0 && <p className="px-4 sm:px-6 -mt-3 pb-3 text-xs text-feisen-rojo">{atrasadas} {atrasadas === 1 ? 'pieza pasó' : 'piezas pasaron'} de fecha sin publicarse</p>}
        {redes.length > 1 && (
          <div role="group" aria-label="Red" className="px-4 sm:px-6 pt-3 flex gap-5 sm:gap-6 overflow-x-auto border-b border-feisen-borde-suave">
            {[['', 'Todas'], ...redes.map(r => [r, r])].map(([k, t]) => <button key={t} type="button" aria-pressed={red === k} onClick={() => setRed(k)} className={pestana(red === k)}>{t}</button>)}
          </div>
        )}
        {piezas.cargando ? <Cargando /> : (
          <>
            {/* Mes completo (pantallas anchas) */}
            <div className="hidden md:grid grid-cols-7">
              {DIAS.map(d => <span key={d} className="px-2 py-2 text-[11px] uppercase tracking-wide text-gray-400 border-b border-feisen-borde-suave">{d}</span>)}
              {diasDelMes(mes).map((f, i) => (
                <div key={f || `v${i}`} onClick={f ? () => nueva(f) : undefined}
                  className={`min-h-[96px] px-2 py-1.5 border-b border-r border-feisen-borde-suave [&:nth-child(7n)]:border-r-0 ${f ? 'cursor-pointer hover:bg-feisen-fondo/60' : 'bg-feisen-fondo/40'}`}>
                  {f && <span className={`block text-[12px] tabular-nums mb-0.5 ${f === hoyIso ? 'text-feisen-azul font-medium' : 'text-gray-400'}`}>{Number(f.slice(8))}</span>}
                  {(porDia[f] || []).map(p => <Pieza key={p.id} p={p} compacta />)}
                </div>
              ))}
            </div>
            {/* Lista por día (celular) */}
            <div className="md:hidden">
              {!delMes.length && <p className="px-4 py-6 text-[13px] text-feisen-texto-2">No hay piezas este mes.</p>}
              {Object.entries(porDia).map(([f, ps]) => (
                <div key={f} className="px-4 py-2.5 border-b border-feisen-borde-suave last:border-0">
                  <p className={`text-xs mb-1 ${f === hoyIso ? 'text-feisen-azul' : 'text-gray-400'}`}>{fechaBreve(f)}</p>
                  {ps.map(p => <Pieza key={p.id} p={p} />)}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <p className="text-xs text-feisen-texto-2">Idea · <span className="text-amber-700">En diseño</span> · <span className="text-feisen-azul">Programada</span> · Publicada · <span className="text-feisen-rojo">pasó de fecha sin publicarse</span>. Toca un día para agregar una pieza.</p>
      {abierta && (
        <FormularioPanel titulo={abierta.id ? abierta.titulo : 'Nueva pieza'} subtitulo="Calendario de contenido" campos={campos} inicial={abierta}
          onGuardar={guardar} onBorrar={abierta.id ? borrar : null} onCerrar={() => setAbierta(null)} />
      )}
      {aviso}
    </div>
  )
}

import { useMemo, useRef, useState } from 'react'
import {
  Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { EncabezadoPagina, PanelLateral, Segmentado, useAtajoBuscar } from '../shared/ui'
import { coincideBusqueda } from '../../utils/busqueda'
import {
  HandCoins, Receipt, Scale, ChartLine, ArrowsLeftRight, Search, ChevronRight, RefreshCw, X,
} from '../shared/iconos'
import {
  SelectorEmpresa, useEmpresa, useOdoo, Kpi, Cargando, ErrorOdoo,
  pesos, millones, hoyCol, diasEntre, fechaCorta, NOMBRE_EMPRESA,
} from './comun'

// ─────────────────────────────────────────────────────────────────────────────
// CARTERA Y PAGOS EN UNA SOLA PANTALLA (pedido de Angie, 15/12/2026)
//
// "¿Es posible que podamos ver el informe de cartera y cuentas por pagar en uno solo?"
// Sí, y sale más barato: las dos pantallas de hoy ya salen de la MISMA consulta a Odoo
// (`pendientes`, que trae las facturas de cliente y las de proveedor juntas) y cada una
// descarta la mitad. Esta pantalla hace una sola consulta y usa las dos mitades.
//
// De las tres formas que le mostré escogió dos, así que van como dos vistas de la misma
// información, no como dos pantallas:
//   · Espejo   → "¿cómo va lo que nos deben contra lo que debemos?", por edad de vencida.
//   · Caja     → "¿me alcanza?", lo que entra y lo que sale ordenado en el tiempo, con la
//                brecha acumulada. OJO: la brecha NO incluye el saldo en bancos; es solo
//                el efecto de cartera y proveedores (el disponible está en Flujo de caja).
//
// Las dos vistas comparten los mismos cubos y la misma lista de abajo: al tocar un cubo
// se filtra la lista, y al tocar un tercero se abre el panel con sus documentos.
//
// El 15/12/2026 Angie pidió quitar las dos pantallas viejas ("las subcategorías de cartera
// y cuentas por pagar elimínalas"): esta las reemplaza, el detalle de cada tercero quedó en
// el panel lateral y Pendientes.jsx se borró. El filtro "Nos deben / Debemos" hace lo que
// antes hacía entrar a una u otra.
// ─────────────────────────────────────────────────────────────────────────────

// Las franjas por días de vencida. Vivían en Pendientes.jsx; al quitar esa pantalla
// (15/12/2026) se mudaron aquí, que es donde se usan.
export const EDADES = [
  { id: 'aldia', texto: 'Al día', prueba: d => d <= 0 },
  { id: '1-30', texto: '1–30 días', prueba: d => d >= 1 && d <= 30 },
  { id: '31-60', texto: '31–60', prueba: d => d >= 31 && d <= 60 },
  { id: '61-90', texto: '61–90', prueba: d => d >= 61 && d <= 90 },
  { id: '90+', texto: 'Más de 90', prueba: d => d > 90 },
]

const VISTAS = [
  { valor: 'espejo', texto: 'Espejo por edades', icono: ArrowsLeftRight },
  { valor: 'caja', texto: 'Línea de tiempo de caja', icono: ChartLine },
]
const CLAVE_VISTA = 'feisen-posicion-vista'
const leer = (k, def) => { try { return localStorage.getItem(k) || def } catch { return def } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

// Los cubos de la vista de caja: el mismo documento, ordenado por CUÁNDO mueve la caja.
const TIEMPOS = [
  { id: 'vencido', texto: 'Vencido', prueba: d => d > 0 },
  { id: 'semana', texto: 'Esta semana', prueba: d => d <= 0 && d >= -7 },
  { id: '8-30', texto: '8 a 30 días', prueba: d => d < -7 && d >= -30 },
  { id: '31-60', texto: '31 a 60', prueba: d => d < -30 && d >= -60 },
  { id: 'despues', texto: 'Después', prueba: d => d < -60 },
]

const LADOS = [
  { id: '', texto: 'Todo' },
  { id: 'cobrar', texto: 'Nos deben' },
  { id: 'pagar', texto: 'Debemos' },
]

export default function Posicion() {
  const [empresa, setEmpresa] = useEmpresa()
  const { datos, cargando, error, recargar } = useOdoo('pendientes', empresa)
  const [vista, setVista] = useState(() => leer(CLAVE_VISTA, 'caja'))
  const [cubo, setCubo] = useState('')
  const [lado, setLado] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState(null)
  const buscarRef = useRef(null)
  useAtajoBuscar(buscarRef)
  const hoy = hoyCol()

  const cambiarVista = v => { setVista(v); setCubo(''); guardar(CLAVE_VISTA, v) }

  // Un solo recorrido de los documentos: se usan los dos tipos, no uno.
  const calc = useMemo(() => {
    if (!datos) return null
    const docs = Object.entries(datos).flatMap(([emp, d]) => (d?.docs || [])
      .map(x => ({ ...x, emp, atraso: x.vence ? diasEntre(x.vence, hoy) : 0 })))
    const suma = (f) => docs.filter(f).reduce((s, x) => s + x.saldo, 0)
    const cobrar = suma(x => x.tipo === 'cobrar')
    const pagar = suma(x => x.tipo === 'pagar')

    const porEdad = EDADES.map(e => ({
      ...e,
      cobrar: suma(x => x.tipo === 'cobrar' && e.prueba(x.atraso)),
      pagar: suma(x => x.tipo === 'pagar' && e.prueba(x.atraso)),
    }))
    let acumulado = 0
    const porTiempo = TIEMPOS.map(e => {
      const entra = suma(x => x.tipo === 'cobrar' && e.prueba(x.atraso))
      const sale = suma(x => x.tipo === 'pagar' && e.prueba(x.atraso))
      acumulado += entra - sale
      return { ...e, cobrar: entra, pagar: sale, entra, sale: -sale, acumulado }
    })

    // Terceros: un mismo nombre puede estar de los dos lados (cliente y proveedor a la vez),
    // por eso la clave lleva el tipo.
    const terceros = {}
    for (const x of docs) {
      const clave = `${x.tipo}·${x.tercero}`
      const g = terceros[clave] ??= {
        clave, tipo: x.tipo, tercero: x.tercero, total: 0, vencido: 0, docs: [], mayorAtraso: 0, empresas: new Set(),
      }
      g.total += x.saldo
      if (x.atraso > 0) { g.vencido += x.saldo; g.mayorAtraso = Math.max(g.mayorAtraso, x.atraso) }
      g.docs.push(x); g.empresas.add(x.emp)
    }
    return { docs, porEdad, porTiempo, terceros: Object.values(terceros), cobrar, pagar, neto: cobrar - pagar }
  }, [datos, hoy])

  const cubos = vista === 'espejo' ? EDADES : TIEMPOS
  const filtroCubo = cubos.find(e => e.id === cubo)
  const lista = useMemo(() => {
    if (!calc) return []
    return calc.terceros
      .filter(g => !lado || g.tipo === lado)
      .filter(g => coincideBusqueda(g.tercero, busqueda))
      .map(g => {
        if (!filtroCubo) return g
        const docs = g.docs.filter(x => filtroCubo.prueba(x.atraso))
        return { ...g, docsFiltrados: docs, enCubo: docs.reduce((s, x) => s + x.saldo, 0) }
      })
      .filter(g => !filtroCubo || g.docsFiltrados.length)
      .sort((a, b) => filtroCubo ? b.enCubo - a.enCubo : (b.vencido - a.vencido || b.total - a.total))
  }, [calc, busqueda, filtroCubo, lado])

  const ambas = empresa === 'ambas'
  const g = abierto && calc?.terceros.find(x => x.clave === abierto)

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-24 lg:pb-8">
      <EncabezadoPagina modulo="Finanzas" titulo="Cartera y pagos"
        subtitulo="¿Cuánto nos deben, cuánto debemos y cuándo aprieta la caja? Facturas sin saldar en Odoo.">
        <button type="button" onClick={recargar} disabled={cargando}
          className="flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-feisen-borde bg-white text-sm font-medium text-feisen-texto hover:bg-feisen-fondo disabled:opacity-60">
          <RefreshCw size={16} className={cargando ? 'animate-spin' : ''} /> Actualizar
        </button>
      </EncabezadoPagina>

      <SelectorEmpresa empresa={empresa} onCambiar={setEmpresa} />

      {cargando && !calc ? <Cargando /> : error ? <ErrorOdoo mensaje={error} onReintentar={recargar} /> : calc && <>
        <div className={`grid grid-cols-3 gap-3 ${cargando ? 'opacity-60' : ''}`}>
          <Kpi Icono={HandCoins} clase="bg-feisen-azul-suave text-feisen-azul" titulo="Nos deben" valor={millones(calc.cobrar)}
            detalle={`${calc.terceros.filter(x => x.tipo === 'cobrar').length} clientes`} />
          <Kpi Icono={Receipt} clase="bg-feisen-rojo-suave text-feisen-rojo" titulo="Debemos" valor={millones(calc.pagar)}
            detalle={`${calc.terceros.filter(x => x.tipo === 'pagar').length} proveedores`} />
          <Kpi Icono={Scale} clase="bg-gray-100 text-feisen-texto-2" titulo="Posición neta" valor={millones(calc.neto)}
            valorClase={calc.neto < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}
            detalle={calc.neto < 0 ? 'nos financian los proveedores' : 'financiamos a los clientes'} />
        </div>

        <Segmentado opciones={VISTAS} valor={vista} onCambiar={cambiarVista} />

        {vista === 'espejo'
          ? <Espejo filas={calc.porEdad} cubo={cubo} onCubo={setCubo} />
          : <Caja filas={calc.porTiempo} cubo={cubo} onCubo={setCubo} />}

        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-feisen-borde-suave flex-wrap">
            {LADOS.map(l => (
              <button key={l.id} type="button" onClick={() => setLado(l.id)} aria-pressed={lado === l.id}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold border ${lado === l.id
                  ? 'bg-feisen-azul-suave border-feisen-azul text-feisen-azul'
                  : 'bg-white border-feisen-borde text-feisen-texto-2 hover:bg-feisen-fondo'}`}>
                {l.texto}
              </button>
            ))}
            {filtroCubo && (
              <button type="button" onClick={() => setCubo('')}
                className="min-h-[32px] px-3 rounded-lg text-xs font-semibold border border-feisen-azul bg-feisen-azul-suave text-feisen-azul flex items-center gap-1">
                {filtroCubo.texto} <X size={12} />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-feisen-borde-suave">
            <Search size={16} className="text-feisen-texto-2" />
            <input ref={buscarRef} value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar cliente o proveedor…  ( / )"
              className="flex-1 min-h-[36px] text-sm focus:outline-none bg-transparent" />
            <span className="text-xs text-feisen-texto-2 shrink-0">{lista.length} de {calc.terceros.length}</span>
          </div>
          {lista.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-feisen-texto-2">
              {calc.terceros.length === 0
                ? 'No hay facturas pendientes en Odoo, ni de cliente ni de proveedor.'
                : `Nadie coincide${busqueda ? ` con "${busqueda}"` : ''}${filtroCubo ? ` en ${filtroCubo.texto.toLowerCase()}` : ''}.`}
            </p>
          ) : (
            <div className="divide-y divide-feisen-borde-suave">
              {lista.map(x => (
                <button key={x.clave} type="button" onClick={() => setAbierto(x.clave)}
                  className="relative w-full flex items-center gap-3 text-left px-4 py-3 hover:bg-feisen-fondo">
                  {x.vencido > 0 && <span className={`absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r ${x.mayorAtraso > 30 ? 'bg-feisen-rojo' : 'bg-amber-500'}`} />}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-feisen-texto truncate">{x.tercero}</span>
                    <span className="block text-xs text-feisen-texto-2 truncate">
                      {ambas && `${[...x.empresas].map(e => NOMBRE_EMPRESA[e]).join(' y ')} · `}
                      {x.docs.length} {x.docs.length === 1 ? 'documento' : 'documentos'}
                      {x.mayorAtraso > 0 && ` · el más atrasado: ${x.mayorAtraso} días`}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className={`block text-sm font-semibold tabular-nums ${x.tipo === 'pagar' ? 'text-feisen-rojo' : 'text-feisen-azul'}`}>
                      {x.tipo === 'pagar' ? '−' : '+'}{pesos(filtroCubo ? x.enCubo : x.total).replace('$ ', '$')}
                    </span>
                    <span className="block text-[11px] text-feisen-texto-2">{x.tipo === 'pagar' ? 'Proveedor' : 'Cliente'}</span>
                  </span>
                  <ChevronRight size={16} className="text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </>}

      {g && (
        <PanelLateral etiqueta={g.tercero} onCerrar={() => setAbierto(null)}
          encabezado={<>
            <p className="text-xs text-feisen-texto-2">{g.tipo === 'pagar' ? 'Proveedor · le debemos' : 'Cliente · nos debe'}</p>
            <h2 className="text-lg font-semibold text-feisen-texto">{g.tercero}</h2>
            <p className="text-sm text-feisen-texto-2 tabular-nums">Total {pesos(g.total)}{g.vencido > 0 && <> · <span className="text-feisen-rojo">vencido {pesos(g.vencido)}</span></>}</p>
          </>}>
          <div className="divide-y divide-feisen-borde-suave -mx-1">
            {[...g.docs].sort((a, b) => b.atraso - a.atraso).map((x, i) => (
              <div key={x.documento + i} className="flex items-start gap-3 px-1 py-2.5">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-feisen-texto">{x.documento || 'Sin número'}{ambas && <span className="text-feisen-texto-2"> · {NOMBRE_EMPRESA[x.emp]}</span>}</span>
                  <span className="block text-xs text-feisen-texto-2">Fecha {fechaCorta(x.fecha)} · vence {fechaCorta(x.vence)}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-sm tabular-nums text-feisen-texto">{pesos(x.saldo)}</span>
                  {x.atraso > 0
                    ? <span className={`inline-block mt-0.5 rounded-md px-2 py-0.5 text-xs font-medium ${x.atraso > 30 ? 'bg-feisen-rojo-suave text-feisen-rojo' : 'bg-amber-50 text-amber-700'}`}>{x.atraso} días vencida</span>
                    : <span className="block text-xs text-feisen-texto-2">{x.atraso === 0 ? 'vence hoy' : `en ${-x.atraso} días`}</span>}
                </span>
              </div>
            ))}
          </div>
        </PanelLateral>
      )}
    </div>
  )
}

// ── Vista 1: espejo ──────────────────────────────────────────────────────────
// Las dos columnas a la MISMA escala (el máximo de los dos lados), si no, comparar
// no significaría nada.
function Espejo({ filas, cubo, onCubo }) {
  const max = Math.max(1, ...filas.flatMap(f => [f.cobrar, f.pagar]))
  const totalCobrar = filas.reduce((s, f) => s + f.cobrar, 0)
  const totalPagar = filas.reduce((s, f) => s + f.pagar, 0)
  return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4 space-y-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px] font-semibold uppercase tracking-wide">
        <span className="text-right text-feisen-azul">Nos deben</span>
        <span className="w-20 text-center text-feisen-texto-2">Vencida</span>
        <span className="text-feisen-rojo">Debemos</span>
      </div>
      {filas.map(f => {
        const puesto = cubo === f.id
        return (
          <button key={f.id} type="button" onClick={() => onCubo(puesto ? '' : f.id)} aria-pressed={puesto}
            className={`w-full grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg px-1 py-1.5 border ${puesto ? 'border-feisen-azul bg-feisen-azul-suave' : 'border-transparent hover:bg-feisen-fondo'}`}>
            <span className="flex items-center justify-end gap-2 min-w-0">
              <span className="text-xs tabular-nums text-feisen-texto-2 shrink-0">{f.cobrar ? millones(f.cobrar) : ''}</span>
              <span className="h-5 rounded-l bg-feisen-azul shrink-0" style={{ width: `${f.cobrar / max * 60}%`, minWidth: f.cobrar > 0 ? 3 : 0 }} />
            </span>
            <span className="w-20 text-center text-[11px] text-feisen-texto-2 truncate">{f.texto}</span>
            <span className="flex items-center gap-2 min-w-0">
              <span className="h-5 rounded-r bg-feisen-rojo shrink-0" style={{ width: `${f.pagar / max * 60}%`, minWidth: f.pagar > 0 ? 3 : 0 }} />
              <span className="text-xs tabular-nums text-feisen-texto-2 shrink-0">{f.pagar ? millones(f.pagar) : ''}</span>
            </span>
          </button>
        )
      })}
      <p className="text-xs text-feisen-texto-2 border-t border-feisen-borde-suave pt-3">
        En total nos deben <strong className="text-feisen-azul tabular-nums">{millones(totalCobrar)}</strong> y debemos{' '}
        <strong className="text-feisen-rojo tabular-nums">{millones(totalPagar)}</strong>. Toca una franja para ver quiénes están en ella.
      </p>
    </div>
  )
}

// ── Vista 2: línea de tiempo de caja ─────────────────────────────────────────
function Caja({ filas, cubo, onCubo }) {
  const datos = filas.map(f => ({ ...f, nombre: f.texto }))
  const brecha = filas.length ? filas[filas.length - 1].acumulado : 0
  const eje = v => millones(v)
  return (
    <div className="bg-white border border-feisen-borde rounded-xl p-4 space-y-3">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold uppercase tracking-wide text-feisen-texto-2">Lo que entra y lo que sale</span>
        <span className="text-xs text-feisen-texto-2">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-feisen-azul align-middle" /> cobros ·{' '}
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-feisen-rojo align-middle" /> pagos ·{' '}
          <span className="inline-block w-4 border-t-2 border-dashed border-feisen-texto-2 align-middle" /> brecha acumulada
        </span>
      </div>
      <div className="h-64 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={datos} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
            onClick={e => { const n = e?.activePayload?.[0]?.payload; if (n) onCubo(cubo === n.id ? '' : n.id) }}>
            <CartesianGrid stroke="#EEF0F3" vertical={false} />
            <XAxis dataKey="nombre" tick={{ fontSize: 11, fill: '#5B6472' }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={eje} tick={{ fontSize: 11, fill: '#5B6472' }} axisLine={false} tickLine={false} width={70} />
            <ReferenceLine y={0} stroke="#5B6472" />
            <Tooltip formatter={(v, n) => [millones(Math.abs(v)), n]}
              contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #E3E6EB' }} />
            <Bar dataKey="entra" name="Cobros" fill="#064794" radius={[4, 4, 0, 0]} />
            <Bar dataKey="sale" name="Pagos" fill="#B4271D" radius={[0, 0, 4, 4]} />
            <Line type="monotone" dataKey="acumulado" name="Brecha acumulada" stroke="#5B6472" strokeDasharray="5 4" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] text-feisen-texto-2 mr-1">Ver quiénes están en:</span>
        {filas.map(f => (
          <button key={f.id} type="button" onClick={() => onCubo(cubo === f.id ? '' : f.id)} aria-pressed={cubo === f.id}
            className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold border ${cubo === f.id
              ? 'border-feisen-azul bg-feisen-azul-suave text-feisen-azul'
              : 'border-feisen-borde bg-white text-feisen-texto-2 hover:bg-feisen-fondo'}`}>
            {f.texto}
          </button>
        ))}
      </div>
      <p className="text-xs text-feisen-texto-2 border-t border-feisen-borde-suave pt-3">
        Si todo se cobrara y se pagara en su fecha, al final la cartera y los proveedores dejarían{' '}
        <strong className={`tabular-nums ${brecha < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{millones(brecha)}</strong>.
        No incluye el saldo que hay hoy en bancos: eso está en <strong>Flujo de caja</strong>.
      </p>
    </div>
  )
}

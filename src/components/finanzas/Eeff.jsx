import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { EncabezadoPagina, useAviso } from '../shared/ui'
import { ChevronDown, ChevronRight, RefreshCw } from '../shared/iconos'
import { useOdoo, Cargando, ErrorOdoo, pesos, millones, hoyCol } from './comun'
import {
  AUTO, BLOQUES, CENTROS, EMPRESAS, FILAS_COSTO, PRECIO_KG_HIERRO, VENTAS,
  calcularMes, calcularMesHistorico, hayHistorico, leerErpMes, leerOdooMes,
} from './calculoEeff'
import { CONCEPTO_DEUDA_CORRIENTE, SECCIONES, calcularBalance, conceptoBanco } from './calculoBalance'
import { calcularInventario, conceptoInventario } from './inventarioBalance'
import { calcularBalanceHistorico, hayBalanceHistorico } from './balanceHistorico'
import { INDICADORES_PYG, calcularIndicadoresPyg, formatearIndicador, mejoraFrenteA } from './indicadoresResultados'
import { INDICADORES_BALANCE, calcularIndicadoresBalance } from './indicadoresBalance'

// EEFF consolidados de Feisen y FC, armados paso a paso con el método de Angie (empezó con octubre 2026).
// Estructura = hoja "P&G CONSOLIDADO" de su Excel EEFF 2026. Ver OBSERVACIONES.md (2026-11-11).
//
// Esta pantalla solo pinta: **todo el cálculo está en calculoEeff.js** y lo comparten las dos vistas,
// "Un mes" y "Todo el año". Así no puede pasar que las dos muestren cifras distintas del mismo mes.
// Los criterios, en palabras, están en EEFF-CRITERIOS.md.
//
// La pantalla tiene **tres pestañas de carpeta**, porque son informes distintos y no vistas
// del mismo (decisión de Angie, 18/11/2026: "separa el informe de eeff el balance y el
// pyg... para que no se confundan con los mismos botones"). Cada pestaña trae **solo sus
// propios controles**, así que nunca se ve un botón que no sea de ese informe:
//
//  - **Estado de resultados**, con dos períodos:
//     · Un mes: el informe completo, con las casillas que se escriben a mano.
//     · Todo el año: los mismos renglones con un mes por columna y el total del año al final,
//       como la hoja del consolidado de su Excel. Ahí no se escribe nada: solo se mira.
//  - **Balance general**, a fin del mes que se escoja. No comparte cálculo con el estado de
//    resultados: tiene su propio dato (función `finanzas-balance`) y su propia cuenta, en
//    calculoBalance.js. El disponible (grupo 11) no sale de Odoo: lo escribe Angie con los
//    extractos del banco, y se guarda en `eeff_manual` igual que las casillas del P&G.
//  - **Indicadores**, también a fin del mes que se escoja. Usa exactamente los mismos datos
//    del balance de un mes (decisión de Angie, 19/11/2026: llevar la división de corriente y
//    no corriente a su propia pestaña). Arriba van los cuatro indicadores —razón corriente,
//    prueba ácida, capital de trabajo y endeudamiento— y abajo la división de corriente y no
//    corriente con la casilla de la deuda financiera, que es de donde salen.

// Filtro de vista: consolidado o un centro de costo (se recuerda en este equipo)
const CLAVE_VISTA = 'feisen-eeff-vista'
const VISTAS = [
  { valor: 'consolidado', texto: 'Consolidado', titulo: 'consolidado' },
  { valor: 'construequipos', texto: 'Construequipos', titulo: 'Construequipos' },
  { valor: 'hierro', texto: 'Fundición Hierro', titulo: 'Fundición Hierro' },
  { valor: 'aluminio', texto: 'Aluminio', titulo: 'Aluminio' },
]

// Qué informe se está mirando. Son dos documentos distintos, por eso van en pestañas de
// carpeta y no en la misma fila de botones que el período (se recuerda en este equipo).
const CLAVE_INFORME = 'feisen-eeff-informe'
const INFORMES = [
  { valor: 'resultados', texto: 'Estado de resultados' },
  { valor: 'balance', texto: 'Balance general' },
  { valor: 'indicadores', texto: 'Indicadores' },
]

// Dentro del estado de resultados: un mes o el año entero. El balance no tiene período:
// siempre se corta a fin del mes escogido.
const CLAVE_PERIODO = 'feisen-eeff-periodo'
const PERIODOS = [
  { valor: 'mes', texto: 'Un mes' },
  { valor: 'ano', texto: 'Todo el año' },
]

// Dentro de la pestaña del balance: un mes solo, o varios meses lado a lado con el
// análisis horizontal (decisión de Angie, 18/11/2026: "necesito poder ver cómo se comporta
// el balance con el comparativo entre meses y tener el análisis horizontal").
const CLAVE_VISTA_BAL = 'feisen-eeff-vista-balance'
const VISTAS_BAL = [
  { valor: 'mes', texto: 'Un mes' },
  { valor: 'comparar', texto: 'Comparar meses' },
]

// Hasta el 18/11/2026 los tres eran un solo botón ('mes' | 'ano' | 'balance') guardado aquí.
// Se lee una última vez para que a quien ya tenía una preferencia no se le pierda.
const CLAVE_MODO = 'feisen-eeff-modo'
function recordado(clave, opciones, viejo) {
  try {
    const v = localStorage.getItem(clave)
    if (opciones.some(o => o.valor === v)) return v
    return viejo(localStorage.getItem(CLAVE_MODO))
  } catch { return viejo(null) }
}

// Cómo se ven las cifras de la tabla del año (también se recuerda en este equipo).
// Arranca en pesos: Angie casi nunca mira las cifras en millones.
const CLAVE_FORMATO = 'feisen-eeff-formato'
const FORMATOS = [
  { valor: 'pesos', texto: 'Pesos' },
  { valor: 'millones', texto: 'Millones' },
  { valor: 'pct', texto: '% ventas' },
]

// Pesos apretados, solo para la tabla del año: sin espacio después del $, para que quepan los doce meses
const pesosApretado = n => `$${Math.round(n || 0).toLocaleString('es-CO')}`

// Un renglón como porcentaje de los ingresos netos (análisis vertical), con coma decimal
const porcentaje = (v, base) => (base ? `${((v / base) * 100).toFixed(1).replace('.', ',')} %` : '—')

// Columnas de cada renglón: concepto + Feisen / FC / Total (en celular solo concepto + Total)
const GRID = 'grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_repeat(3,8rem)_4.5rem] gap-3'

// Análisis vertical: cada renglón como % de los ingresos netos de la vista (consolidado o centro),
// igual que la hoja "ANÁLISIS VERTICAL" del Excel de Angie.
const BaseVertical = createContext(0)

// Los EEFF del ERP arrancan en 2026 (antes todo estaba en SIIGO y en el Excel)
const ANIOS = Array.from({ length: Math.max(1, Number(hoyCol().slice(0, 4)) - 2025) }, (_, i) => String(2026 + i))

const MES_CORTO =['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
// Todos los meses que se pueden escoger, del más nuevo al más viejo: desde enero de 2026 hasta el mes
// en curso. Se arma una lista y no un calendario para que escoger el mes sea un clic y se lea el nombre.
const MESES_ELEGIBLES = ANIOS.flatMap(a => Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}`))
  .filter(m => m <= hoyCol().slice(0, 7))
  .reverse()
// Con qué mes abre la pantalla. Los primeros días del mes todavía no hay casi movimiento, así que
// lo que uno quiere leer es el mes que acaba de terminar; del día 10 en adelante, el mes en curso.
// Para correr ese punto de cambio, se cambia este número y nada más.
const DIA_CAMBIO_DE_MES = 10
const mesDeEntrada = () => (Number(hoyCol().slice(8, 10)) >= DIA_CAMBIO_DE_MES
  ? MESES_ELEGIBLES[0]
  : MESES_ELEGIBLES[1] || MESES_ELEGIBLES[0])

const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreLargo = mes => MES_LARGO[Number(mes.slice(5, 7)) - 1]

// ── Barra de controles ──
// Cada control es un grupo con su etiqueta chiquita al lado. Los grupos se acomodan solos:
// en pantalla ancha van en una sola línea y en celular se van bajando, sin cortar los nombres.

// Caja de un control con su etiqueta
function Grupo({ etiqueta, children }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">{etiqueta}</span>
      {children}
    </div>
  )
}

// Botones en fila para escoger una opción. El escogido queda en azul, como en el resto de la app.
function Pildoras({ opciones, valor, onCambiar }) {
  return (
    <div role="group" className="flex flex-wrap gap-0.5 bg-feisen-fondo border border-feisen-borde rounded-lg p-0.5">
      {opciones.map(o => {
        const activo = valor === o.valor
        return (
          <button key={o.valor} type="button" aria-pressed={activo} onClick={() => onCambiar(o.valor)}
            className={`rounded-md px-2.5 min-h-[40px] sm:min-h-[32px] text-[13px] transition-colors active:scale-[.98]
              ${activo ? 'bg-feisen-azul-suave text-feisen-azul font-semibold' : 'text-feisen-texto-2 font-medium hover:bg-white'}`}>
            {o.texto}
          </button>
        )
      })}
    </div>
  )
}

// Las dos pestañas de arriba. El estado de resultados y el balance son dos informes
// distintos —no dos vistas del mismo—, así que se ven como carpetas: la abierta queda
// en blanco y se pega a la barra de controles de abajo, tapándole el borde.
function Carpetas({ valor, onCambiar }) {
  return (
    <div role="tablist" aria-label="Informe" className="relative z-10 -mb-px flex flex-wrap gap-1 pl-1">
      {INFORMES.map(o => {
        const activo = valor === o.valor
        return (
          <button key={o.valor} type="button" role="tab" aria-selected={activo}
            onClick={() => onCambiar(o.valor)}
            className={`rounded-t-xl border border-feisen-borde px-4 min-h-[44px] sm:min-h-[38px] text-[13px] font-semibold
              transition-colors active:scale-[.99]
              ${activo
                ? 'bg-white border-b-white text-feisen-azul shadow-[inset_0_2px_0_0_#064794]'
                : 'bg-feisen-fondo text-feisen-texto-2 hover:bg-white hover:text-feisen-texto'}`}>
            {o.texto}
          </button>
        )
      })}
    </div>
  )
}

// Mismo alto y mismo borde que las píldoras, para que la barra se vea pareja
const CAMPO = 'min-h-[42px] sm:min-h-[36px] border border-feisen-borde rounded-lg px-2 bg-white text-[13px] text-feisen-texto focus:outline-none focus:ring-2 focus:ring-feisen-azul-suave'

export default function Eeff() {
  const [mes, setMes] = useState(mesDeEntrada)
  const [aviso, avisar] = useAviso()
  const [abierto, setAbierto] = useState(null)
  const [vista, setVista] = useState(() => {
    try { const v = localStorage.getItem(CLAVE_VISTA); return VISTAS.some(o => o.valor === v) ? v : 'consolidado' } catch { return 'consolidado' }
  })
  const [informe, setInforme] = useState(
    () => recordado(CLAVE_INFORME, INFORMES, v => (v === 'balance' ? 'balance' : 'resultados')),
  )
  const [periodo, setPeriodo] = useState(
    () => recordado(CLAVE_PERIODO, PERIODOS, v => (v === 'ano' ? 'ano' : 'mes')),
  )
  const [vistaBal, setVistaBal] = useState(() => {
    try { const v = localStorage.getItem(CLAVE_VISTA_BAL); return VISTAS_BAL.some(o => o.valor === v) ? v : 'mes' } catch { return 'mes' }
  })
  const cambiarVistaBal = v => { setVistaBal(v); try { localStorage.setItem(CLAVE_VISTA_BAL, v) } catch { /* sin almacenamiento */ } }
  const [formato, setFormato] = useState(() => {
    try { const v = localStorage.getItem(CLAVE_FORMATO); return FORMATOS.some(o => o.valor === v) ? v : 'pesos' } catch { return 'pesos' }
  })
  const cambiarVista = v => { setVista(v); setAbierto(null); try { localStorage.setItem(CLAVE_VISTA, v) } catch { /* sin almacenamiento */ } }
  const cambiarInforme = v => { setInforme(v); setAbierto(null); try { localStorage.setItem(CLAVE_INFORME, v) } catch { /* sin almacenamiento */ } }
  // Cuál de las dos sub-pestañas de Indicadores está puesta. Vive aquí arriba y no dentro
  // de la vista porque de ella depende qué se carga: cada grupo pide cosas distintas y
  // Odoo tiene límite de consultas. Pedir las dos a la vez nos lo hizo saltar (19/11/2026).
  const [grupoInd, setGrupoInd] = useState(() => {
    try {
      const v = localStorage.getItem(CLAVE_GRUPO_IND)
      return GRUPOS_IND.some(g => g.valor === v) ? v : 'resultado'
    } catch { return 'resultado' }
  })
  const cambiarGrupoInd = v => { setGrupoInd(v); try { localStorage.setItem(CLAVE_GRUPO_IND, v) } catch { /* sin almacenamiento */ } }
  const cambiarPeriodo = v => { setPeriodo(v); setAbierto(null); try { localStorage.setItem(CLAVE_PERIODO, v) } catch { /* sin almacenamiento */ } }
  const cambiarFormato = v => { setFormato(v); try { localStorage.setItem(CLAVE_FORMATO, v) } catch { /* sin almacenamiento */ } }
  const verBalance = informe === 'balance'
  const verIndicadores = informe === 'indicadores'
  const compararBal = verBalance && vistaBal === 'comparar'
  const verResultados = !verBalance && !verIndicadores
  const verMes = verResultados && periodo === 'mes'
  const verAno = verResultados && periodo === 'ano'
  // Indicadores usa exactamente los mismos datos que el balance de un mes
  // Los indicadores del resultado no tocan el balance, así que no hay por qué pedirlo ni
  // dejar que un error de Odoo en el balance tape una pantalla que no lo necesita.
  const pideBalance = (verBalance && !compararBal) || (verIndicadores && grupoInd === 'balance')
  // Hasta septiembre el balance sale del Excel de Angie, igual que el P&G: a Odoo no se
  // le pide nada. El resultado del ejercicio sí se sigue calculando, porque el patrimonio
  // no sale de ese archivo (ver balanceHistorico.js).
  const balDelExcel = pideBalance && hayBalanceHistorico(mes)
  const pideOdooBal = pideBalance && !balDelExcel
  const centroId = vista === 'consolidado' ? null : vista

  // ── Datos del mes que se está mirando ──
  const pideOdoo = verMes && !hayHistorico(mes)
  const { datos, cargando, error, recargar } = useOdoo('pyg', 'ambas', { mes }, pideOdoo)
  const compras = useOdoo('resultado', 'feisen', { mes }, pideOdoo)
  const [erp, setErp] = useState({ cargando: true, hierro: null, nomina: null, error: '' })
  const [manual, setManual] = useState({})
  const cargarErp = useCallback(async () => {
    setErp(e => ({ ...e, cargando: true, error: '' }))
    try {
      const { manual: man, nomina, hierro } = await leerErpMes(mes)
      setManual(man)
      setErp({ cargando: false, error: '', nomina, hierro })
    } catch (e) {
      setErp({ cargando: false, hierro: null, nomina: null, error: e.message || 'No se pudo leer el ERP.' })
    }
  }, [mes])
  // Igual que las consultas de Odoo: solo se pide una vez por mes, no cada vez que se vuelve a esta vista
  const erpPedido = useRef(null)
  useEffect(() => {
    if (!verMes || erpPedido.current === cargarErp) return
    erpPedido.current = cargarErp
    cargarErp()
  }, [cargarErp, verMes])

  // ── Datos del año (se piden mes por mes y se guardan; cambiar de centro no vuelve a pedirlos) ──
  const [anio, setAnio] = useState(() => hoyCol().slice(0, 4))
  // Indicadores también necesita el año entero: los del estado de resultados se muestran mes
  // a mes, y salen del mismo cálculo que la tabla del año (ver indicadoresResultados.js).
  const ano = useAno(anio, verAno || (verIndicadores && grupoInd === 'resultado'))

  // ── Datos del balance (solo se piden cuando se abre el modo Balance) ──
  // Los saldos vienen cortados a fin del mes escogido, no a hoy, y el disponible no viene de
  // Odoo: lo escribe Angie con los extractos del banco (useBancos).
  const bal = useBalance(mes, pideOdooBal)
  const banc = useBancos(mes, pideOdooBal)
  const inv = useInventario(mes, pideOdooBal)
  const resultadoEjercicio = useResultadoEjercicio(mes, pideBalance)
  const histBal = useMemo(
    () => (balDelExcel && resultadoEjercicio.listo ? calcularBalanceHistorico(mes, resultadoEjercicio.valor) : null),
    [balDelExcel, mes, resultadoEjercicio.listo, resultadoEjercicio.valor],
  )
  const balMeses = useBalanceMeses(useMemo(() => mesesComparados(mes), [mes]), compararBal)
  // Los indicadores del balance se dibujan mes a mes, así que necesitan el año entero.
  // Hasta septiembre sale del Excel sin pedir nada; solo octubre en adelante cuesta red.
  // Un balance es el corte a fin de mes, así que el mes en curso no tiene balance todavía:
  // sale casi vacío y dispara los indicadores (el 19/11/2026 noviembre daba 10.287 % de
  // endeudamiento). La serie va hasta el último mes cerrado.
  const mesesBalAno = useMemo(() => {
    const cerrados = ano.lista.filter(m => m < hoyCol().slice(0, 7))
    return cerrados.length ? cerrados : ano.lista
  }, [ano.lista])
  const balAno = useBalanceMeses(mesesBalAno, verIndicadores && grupoInd === 'balance')

  // El cálculo del mes: la misma función que usa la vista del año
  // Los meses anteriores a octubre salen del Excel de Angie, igual que en la vista del año: si aquí se
  // leyera Odoo, el mismo mes mostraría cifras distintas en cada vista. En Odoo esos meses están
  // incompletos (Feisen venía de SIIGO y contabilidad cargó enero a marzo dentro de marzo).
  const esHistorico = hayHistorico(mes)
  const calc = useMemo(() => esHistorico ? calcularMesHistorico(mes, centroId) : calcularMes({
    pyg: datos, compras: compras.datos, hierro: erp.hierro?.valor, nomina: erp.nomina, manual, centroId,
  }), [esHistorico, mes, datos, compras.datos, erp.hierro, erp.nomina, manual, centroId])

  const {
    centro, ing, val, suma, totalVentas, neto, transfHierro, transfAluminio,
    escrito, valorEmpresa, valorFila, nominaDeLaVista,
    porBloque, ingresoBase, utilidadNeta, UTILIDAD, llenas, parcial,
  } = calc

  // Borrar la casilla devuelve el renglón a lo que trae Odoo; escribir en ella reemplaza ese valor
  async function guardarManual(concepto, empresa, texto) {
    const limpio = String(texto).replace(/[^\d-]/g, '')
    if (limpio === '') {
      const { error: err } = await supabase.from('eeff_manual').delete().eq('mes', mes).eq('concepto', concepto).eq('empresa', empresa)
      if (err) { avisar('No se pudo borrar: ' + err.message); return }
      setManual(m => { const n = { ...m }; delete n[`${concepto}|${empresa}`]; return n })
      avisar('Casilla vacía')
      return
    }
    const valor = Number(limpio) || 0
    const { error: err } = await supabase.from('eeff_manual').upsert({ mes, concepto, empresa, valor, updated_at: new Date().toISOString() })
    if (err) { avisar('No se pudo guardar: ' + err.message); return }
    setManual(m => ({ ...m, [`${concepto}|${empresa}`]: valor }))
    avisar('Guardado')
  }

  // Las casillas del disponible del balance: mismo patrón que guardarManual (dejar la casilla
  // vacía borra el renglón), con concepto 'banco:<cuenta>' y empresa 'total'.
  async function guardarBanco(id, texto) {
    const concepto = conceptoBanco(id)
    const limpio = String(texto).replace(/[^\d-]/g, '')
    if (limpio === '') {
      const { error: err } = await supabase.from('eeff_manual').delete().eq('mes', mes).eq('concepto', concepto).eq('empresa', 'total')
      if (err) { avisar('No se pudo borrar: ' + err.message); return }
      banc.setBancos(b => { const n = { ...b }; delete n[id]; return n })
      avisar('Casilla vacía')
      return
    }
    const valor = Number(limpio) || 0
    const { error: err } = await supabase.from('eeff_manual').upsert({ mes, concepto, empresa: 'total', valor, updated_at: new Date().toISOString() })
    if (err) { avisar('No se pudo guardar: ' + err.message); return }
    banc.setBancos(b => ({ ...b, [id]: valor }))
    avisar('Guardado')
  }

  // Las casillas del inventario del balance: igual que las de los bancos, con concepto
  // 'inv:<id del renglón>' y empresa 'total'. Es el id del renglón y no la categoría del
  // ERP, porque lo que Angie escribe es la línea que ve: "Almacén" es una sola casilla
  // aunque por dentro sean doce categorías. Vaciarla borra el renglón de `eeff_manual` y
  // la línea vuelve a mostrar lo que dice el ERP.
  async function guardarInventario(concepto, texto) {
    const limpio = String(texto).replace(/[^\d-]/g, '')
    const quitar = c => { const n = { ...c }; delete n[concepto]; return n }
    if (limpio === '') {
      const { error: err } = await supabase.from('eeff_manual').delete().eq('mes', mes).eq('concepto', concepto).eq('empresa', 'total')
      if (err) { avisar('No se pudo borrar: ' + err.message); return }
      inv.setDatos(d => ({ ...d, manual: quitar(d.manual) }))
      avisar('Casilla vacía · vuelve el valor del ERP')
      return
    }
    const valor = Number(limpio) || 0
    // `nota: null` a propósito: si el renglón traía una nota de cuando se llenó desde el
    // ERP ("cortado al 31/10..."), dejarla sería mentir sobre una cifra que ya es de Angie.
    const { error: err } = await supabase.from('eeff_manual')
      .upsert({ mes, concepto, empresa: 'total', valor, nota: null, updated_at: new Date().toISOString() })
    if (err) { avisar('No se pudo guardar: ' + err.message); return }
    inv.setDatos(d => ({ ...d, manual: { ...d.manual, [concepto]: valor } }))
    avisar('Guardado')
  }

  // Cuánto de la deuda financiera vence en doce meses. Mismo patrón que los bancos.
  async function guardarDeuda(texto) {
    const limpio = String(texto).replace(/[^\d-]/g, '')
    if (limpio === '') {
      const { error: err } = await supabase.from('eeff_manual').delete()
        .eq('mes', mes).eq('concepto', CONCEPTO_DEUDA_CORRIENTE).eq('empresa', 'total')
      if (err) { avisar('No se pudo borrar: ' + err.message); return }
      banc.setDeuda(null)
      avisar('Casilla vacía')
      return
    }
    const valor = Number(limpio) || 0
    const { error: err } = await supabase.from('eeff_manual')
      .upsert({ mes, concepto: CONCEPTO_DEUDA_CORRIENTE, empresa: 'total', valor, nota: null, updated_at: new Date().toISOString() })
    if (err) { avisar('No se pudo guardar: ' + err.message); return }
    banc.setDeuda(valor)
    avisar('Guardado')
  }

  const [y, m] = mes.split('-').map(Number)
  const nombreMes = new Date(y, m - 1, 15).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
  const Titulo = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)
  const tituloVista = VISTAS.find(v => v.valor === vista)?.titulo || 'consolidado'

  const alternar = id => setAbierto(a => (a === id ? null : id))
  const detalleDe = id => [...ing.feisen[id].detalle.map(d => ({ ...d, emp: 'Feisen' })), ...ing.fc[id].detalle.map(d => ({ ...d, emp: 'FC' }))]
  const filaVenta = (id, sangria) => (
    <Fila key={id} nombre={VENTAS.find(v => v.id === id).nombre} feisen={val('feisen', id)} fc={val('fc', id)} sangria={sangria}
      abierto={abierto === id} onClick={() => alternar(id)} detalle={detalleDe(id)} />
  )
  const filaDevoluciones = (
    <Fila nombre="(−) Devoluciones y descuentos comerciales" feisen={val('feisen', 'devoluciones')} fc={val('fc', 'devoluciones')}
      abierto={abierto === 'dev'} onClick={() => alternar('dev')} detalle={detalleDe('devoluciones')} />
  )
  const notaHierro = erp.cargando ? 'Leyendo salidas de Fundición…' : erp.error ? `Error: ${erp.error}`
    : `${Math.round(erp.hierro.piezas).toLocaleString('es-CO')} piezas · ${Math.round(erp.hierro.kg).toLocaleString('es-CO')} kg × $${PRECIO_KG_HIERRO.toLocaleString('es-CO')}${erp.hierro.sinPeso ? ` · ${erp.hierro.sinPeso} sin peso` : ''}${erp.hierro.excluido
      ? ` · Observación: se descontaron ${pesos(erp.hierro.excluido.valor)} de materia prima de Fundición registrada como salida a otra bodega (${erp.hierro.excluido.documentos.join(', ')}); no es transferencia interna`
      : ''}`
  const casillaAluminio = esHistorico
    ? <Cifra v={transfAluminio} />
    : <CasillaPesos key={`${mes}-${transfAluminio}`} valor={transfAluminio} onGuardar={t => guardarManual('transferencia_aluminio', 'total', t)} />

  // De dónde sale cada renglón, para que se vea en la pantalla
  const notaFila = f => {
    const extra = centro?.id === 'construequipos' && f.id === 'materia_prima' ? 'abajo van las piezas recibidas de Hierro y Aluminio' : ''
    if (f.id === 'mano_obra') return 'Feisen: mano de obra directa con prestaciones (7205xx) · FC: la nómina del ERP más lo que escribas'
    // La columna de FC ya no muestra el desglose abajo, así que la nota explica de dónde sale
    if (f.id === 'nomina_admin') return `Feisen: ${AUTO.feisen.nomina_admin.nota} · FC: nómina de administración del ERP más las quincenas escritas a mano`
    const notas = EMPRESAS.filter(e => AUTO[e.id]?.[f.id]).map(e => [e.nombre, AUTO[e.id][f.id].nota])
    // Si las dos empresas sacan el renglón de lo mismo, no se repite el texto
    const iguales = notas.length === 2 && notas[0][1] === notas[1][1]
    const auto = iguales ? [notas[0][1]] : notas.map(([emp, n]) => `${emp}: ${n}`)
    return [auto.join(' · '), extra].filter(Boolean).join(' · ') || undefined
  }
  // Celda de una empresa: casilla para escribir en la vista de un centro, cifra en Consolidado o si sale de Odoo
  const celda = (f, empresa) => {
    // En un mes que viene del Excel no se escribe nada: esas cifras ya están cerradas
    if (esHistorico) return <Cifra v={valorEmpresa(f.id, empresa)} />
    // Mano de obra de FC: la columna muestra el total (nómina del ERP + lo escrito); se escribe abajo
    if (!centro || AUTO[empresa]?.[f.id] || (empresa === 'fc' && (f.id === 'mano_obra' || f.id === 'nomina_admin'))) return <Cifra v={valorEmpresa(f.id, empresa)} />
    return <CasillaPesos key={`${mes}-${centro.id}-${f.id}-${empresa}-${escrito(centro.id, f.id, empresa)}`}
      valor={escrito(centro.id, f.id, empresa)} onGuardar={t => guardarManual(`${centro.id}:${f.id}`, empresa, t)} />
  }

  // Costos y gastos: cada renglón con su valor de Feisen y el de FC, como en el Excel.
  // En Construequipos, debajo de "Materia prima" van las piezas recibidas de Hierro y Aluminio.
  const pendientes = BLOQUES.map((b, i) => (
    <div key={b.id}>
      <Seccion titulo={b.seccion} nota={i !== 0 ? undefined
        : esHistorico ? 'Este mes viene de tu Excel: las cifras están cerradas y no se escriben aquí.'
        : centro ? 'Escribe el valor del mes en cada empresa: la utilidad de abajo se actualiza sola.'
        : 'Suma de los tres centros. Para escribir o corregir un valor, elige un centro arriba.'} />
      {b.filas.map(f => (
        <div key={f.id}>
          <div className={`${GRID} px-4 py-2 text-sm items-center border-t border-feisen-borde-suave`}>
            <span className="min-w-0">
              <span className="block text-feisen-texto">{f.nombre}</span>
              {notaFila(f) && <span className="block text-xs text-feisen-texto-2">{notaFila(f)}</span>}
            </span>
            <span className="hidden sm:contents">{celda(f, 'feisen')}{celda(f, 'fc')}</span>
            <Cifra v={valorFila(f.id)} fuerte />
            <Pct v={valorFila(f.id)} />
          </div>
          {f.id === 'mano_obra' && !esHistorico && (
            <SoloTotal nombre="De esa, la nómina ya cargada en el ERP (FC)" sangria valor={erp.nomina ? nominaDeLaVista() : null}
              nota={erp.cargando ? 'Leyendo la nómina…' : erp.error ? `Error: ${erp.error}`
                : erp.nomina?.quincenas?.length
                  ? `RRHH › Nómina · ${erp.nomina.quincenas.map(([q, e]) => `${q}.ª quincena${e !== 'cerrada' ? ` (${e})` : ''}`).join(' y ')} · total devengado (incluye la seguridad social que asume Feisen), de producción, sin administración`
                  : 'Todavía no hay nómina cargada de este mes: escribe el valor abajo'} />
          )}
          {f.id === 'mano_obra' && centro && !esHistorico && (
            <SoloTotal nombre="Más las quincenas que falten (FC)" sangria
              nota="Lo que todavía no está en el ERP. Se suma a lo de arriba.">
              <CasillaPesos key={`${mes}-${centro.id}-mano_obra-fc-${escrito(centro.id, 'mano_obra', 'fc')}`}
                valor={escrito(centro.id, 'mano_obra', 'fc')} onGuardar={t => guardarManual(`${centro.id}:mano_obra`, 'fc', t)} />
            </SoloTotal>
          )}
          {/* Los dos sub-renglones de nómina administrativa (lo del ERP y la casilla de las quincenas
              que falten) se quitaron de la vista el 13/11/2026: Angie no los necesita en el informe.
              El valor escrito a mano sigue guardado y sigue sumando en la columna de FC; ahora solo
              se cambia desde la base de datos (eeff_manual, concepto 'todos:nomina_admin'). */}
          {centro?.id === 'construequipos' && f.id === 'materia_prima' && (<>
            <SoloTotal nombre="Transferencia recibida — Fundición Hierro" nota={`del ERP · ${notaHierro}`} valor={erp.hierro ? transfHierro : null} sangria />
            <SoloTotal nombre="Transferencia recibida — Aluminio"
              nota={transfAluminio == null ? 'Sin valor: escríbelo en la vista Aluminio o Consolidado' : 'a mano'} valor={transfAluminio} sangria />
          </>)}
        </div>
      ))}
      <SoloTotal nombre={b.subtotal} valor={porBloque[b.id] || null} total />
      {b.utilidad && <SoloTotal nombre={b.utilidad} nota={parcial ? `con lo que va cargado: ${llenas} de ${FILAS_COSTO.length} renglones` : undefined}
        valor={UTILIDAD[b.utilidad]} total destacado />}
    </div>
  ))

  const cargandoMes = cargando || compras.cargando
  const recargandoAhora = verMes ? cargandoMes
    : compararBal ? balMeses.cargando
    : pideBalance ? (bal.cargando || banc.cargando || inv.cargando || resultadoEjercicio.cargando)
    : ano.cargando
  const recargarTodo = () => {
    if (verMes) { recargar(); compras.recargar(); cargarErp() }
    else if (compararBal) { balMeses.recargar() }
    else if (balDelExcel) { resultadoEjercicio.recargar() }
    else if (pideBalance) { bal.recargar(); banc.recargar(); inv.recargar(); resultadoEjercicio.recargar() }
    else ano.recargar()
  }
  return (
    <div className={`${verAno || verIndicadores ? 'max-w-[90rem]' : 'max-w-5xl'} mx-auto space-y-5 pb-24 lg:pb-8`}>
      <EncabezadoPagina modulo="Finanzas" titulo="EEFF"
        subtitulo={verIndicadores
          ? 'Cómo va el negocio en cifras: la liquidez y el endeudamiento del balance, y los márgenes del estado de resultados mes a mes.'
          : verBalance
          ? 'Qué tenía y qué debía la empresa al cierre del mes: Feisen y FC, con los bancos que escribes tú.'
          : 'Estado de resultados de Feisen y FC juntos, armado paso a paso con tu método.'}>
        <button type="button" onClick={recargarTodo} disabled={recargandoAhora}
          className="flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-feisen-borde bg-white text-sm font-medium text-feisen-texto hover:bg-feisen-fondo disabled:opacity-60">
          <RefreshCw size={16} className={recargandoAhora ? 'animate-spin' : ''} /> Actualizar
        </button>
      </EncabezadoPagina>

      {/* Dos pestañas de carpeta, una por informe, y debajo **solo** los controles de ese
          informe: así no se ve nunca un botón que no sea suyo. En celular cada grupo se va
          acomodando solo; el escogido se ve en azul. */}
      <div>
        <Carpetas valor={informe} onCambiar={cambiarInforme} />
        <div className="bg-white border border-feisen-borde rounded-xl rounded-tl-none px-3 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {verIndicadores ? (
            /* Indicadores: ni período, ni centro de costo, ni comparativo. Solo a fin de qué mes. */
            <>
              <Grupo etiqueta="A fin de">
                <select value={mes} onChange={e => setMes(e.target.value)} className={CAMPO}>
                  {MESES_ELEGIBLES.map(m => (
                    <option key={m} value={m}>
                      {`${nombreLargo(m).charAt(0).toUpperCase()}${nombreLargo(m).slice(1)} de ${m.slice(0, 4)}`}
                    </option>
                  ))}
                </select>
              </Grupo>
              <span className="sm:ml-auto text-xs bg-feisen-azul-suave text-feisen-azul rounded-md px-2 py-1 font-medium">
                El mes que escojas manda en los de liquidez · los del P&amp;G van del año entero
              </span>
            </>
          ) : verBalance ? (
            /* El balance no tiene período ni centro de costo: solo a fin de qué mes se corta */
            <>
              <Grupo etiqueta="Ver">
                <Pildoras opciones={VISTAS_BAL} valor={vistaBal} onCambiar={cambiarVistaBal} />
              </Grupo>
              <Grupo etiqueta={compararBal ? 'Hasta' : 'A fin de'}>
                <select value={mes} onChange={e => setMes(e.target.value)} className={CAMPO}>
                  {MESES_ELEGIBLES.map(m => (
                    <option key={m} value={m}>
                      {`${nombreLargo(m).charAt(0).toUpperCase()}${nombreLargo(m).slice(1)} de ${m.slice(0, 4)}`}
                    </option>
                  ))}
                </select>
              </Grupo>
              <span className="sm:ml-auto text-xs bg-feisen-azul-suave text-feisen-azul rounded-md px-2 py-1 font-medium">
                {compararBal
                  ? `${mesesComparados(mes).length} meses, terminando en ${nombreLargo(mes)}`
                  : 'Los bancos los escribes tú · no se divide por centro de costo'}
              </span>
            </>
          ) : (
            <>
              <Grupo etiqueta="Ver">
                <Pildoras opciones={PERIODOS} valor={periodo} onCambiar={cambiarPeriodo} />
              </Grupo>
              {verAno ? (
                <Grupo etiqueta="Año">
                  <select value={anio} onChange={e => setAnio(e.target.value)} className={CAMPO}>
                    {ANIOS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </Grupo>
              ) : (
                <Grupo etiqueta="Mes">
                  <select value={mes} onChange={e => setMes(e.target.value)} className={CAMPO}>
                    {MESES_ELEGIBLES.map(m => (
                      <option key={m} value={m}>
                        {`${nombreLargo(m).charAt(0).toUpperCase()}${nombreLargo(m).slice(1)} de ${m.slice(0, 4)}`}
                      </option>
                    ))}
                  </select>
                </Grupo>
              )}
              <Grupo etiqueta="Centro de costo">
                <Pildoras opciones={VISTAS} valor={vista} onCambiar={cambiarVista} />
              </Grupo>
              {verAno && (
                <Grupo etiqueta="Cifras en">
                  <Pildoras opciones={FORMATOS} valor={formato} onCambiar={cambiarFormato} />
                </Grupo>
              )}
              {verMes && esHistorico && (
                <span className="sm:ml-auto text-xs bg-feisen-azul-suave text-feisen-azul rounded-md px-2 py-1 font-medium">
                  De tu Excel de EEFF 2026 · desde octubre las cifras salen solas de Odoo
                </span>
              )}
              {verMes && !esHistorico && (
                <span className="sm:ml-auto text-xs bg-amber-50 text-amber-700 rounded-md px-2 py-1 font-medium">
                  Vamos por partes · {llenas} de {FILAS_COSTO.length} renglones de costos y gastos con valor
                </span>
              )}
              {verAno && ano.cargando && (
                <span className="sm:ml-auto flex items-center gap-2 text-xs font-medium text-feisen-texto-2">
                  <RefreshCw size={14} className="animate-spin" />
                  Vamos por {nombreLargo(ano.actual)}… {ano.listos} de {ano.lista.length} meses
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {verIndicadores && grupoInd === 'resultado'
        ? <VistaIndicadores grupo={grupoInd} onCambiarGrupo={cambiarGrupoInd} ano={ano} anio={anio} />
      : compararBal ? <VistaBalanceComparada bal={balMeses} />
      : balDelExcel ? (
        !histBal ? <Cargando texto={`Armando el balance de ${nombreLargo(mes)} con tus cifras del Excel…`} />
        : verIndicadores
          ? <VistaIndicadores grupo={grupoInd} onCambiarGrupo={cambiarGrupoInd}
              historico={histBal} datos={{ mes, hasta: ultimoDia(mes) }} bancos={{}} cargando={false}
              inv={{ filas: [], manual: {} }} resultado={resultadoEjercicio} deuda={null} onGuardarDeuda={guardarDeuda}
              ano={ano} anio={anio} balAno={balAno} />
          : <VistaBalance historico={histBal} datos={{ mes, hasta: ultimoDia(mes) }} bancos={{}} errorBancos=""
              cargando={false} onGuardarBanco={guardarBanco}
              inv={{ filas: [], manual: {} }} onGuardarInventario={guardarInventario}
              resultado={resultadoEjercicio} deuda={null} />
      )
      : pideBalance ? (
        (bal.cargando && !bal.datos) || !banc.listo || !inv.listo ? <Cargando texto={`Trayendo los saldos de las dos contabilidades a fin de ${nombreLargo(mes)}…`} />
        : bal.error ? <ErrorOdoo mensaje={bal.error} onReintentar={bal.recargar} />
        : !bal.datos ? null
        : verIndicadores
          ? <VistaIndicadores grupo={grupoInd} onCambiarGrupo={cambiarGrupoInd}
              datos={bal.datos} bancos={banc.bancos} cargando={bal.cargando || banc.cargando}
              inv={inv} resultado={resultadoEjercicio} deuda={banc.deuda} onGuardarDeuda={guardarDeuda}
              ano={ano} anio={anio} balAno={balAno} />
          : <VistaBalance datos={bal.datos} bancos={banc.bancos} errorBancos={banc.error}
              cargando={bal.cargando || banc.cargando} onGuardarBanco={guardarBanco}
              inv={inv} onGuardarInventario={guardarInventario} resultado={resultadoEjercicio}
              deuda={banc.deuda} />
      ) : verAno ? <VistaAno ano={ano} anio={anio} centroId={centroId} tituloVista={tituloVista} formato={formato} /> :
        (cargandoMes && !datos) || (compras.cargando && !compras.datos) ? <Cargando />
        : error || compras.error ? <ErrorOdoo mensaje={error || compras.error} onReintentar={() => { recargar(); compras.recargar() }} /> : datos && (
        <BaseVertical.Provider value={ingresoBase}>
        <div className={`bg-white border border-feisen-borde rounded-xl overflow-hidden ${cargandoMes ? 'opacity-60' : ''}`}>
          <div className="px-4 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-feisen-texto">P&amp;G {tituloVista} · {Titulo}</span>
            <span className={`text-xs font-semibold rounded-md px-2 py-1 tabular-nums ${utilidadNeta < 0 ? 'bg-feisen-rojo-suave text-feisen-rojo'
              : parcial ? 'bg-amber-50 text-amber-700' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
              Utilidad neta{parcial ? ' parcial' : ''}: {millones(utilidadNeta)}
            </span>
          </div>
          <Encabezado />

          {!centro ? (<>
            {/* Consolidado: ingresos agrupados por centro, con subtotal de cada uno */}
            <Seccion titulo="Ingresos" />
            {CENTROS.map(c => (
              <div key={c.id}>
                <Subtitulo titulo={c.nombre} />
                {c.renglones.map(id => filaVenta(id, true))}
                <Total nombre={`Subtotal ${c.nombre}`} feisen={suma('feisen', c.renglones)} fc={suma('fc', c.renglones)} />
              </div>
            ))}
            <div className="h-2" />
            <Total nombre="Total ventas" feisen={totalVentas('feisen')} fc={totalVentas('fc')} fuerte />
            {filaDevoluciones}
            <Total nombre="Ingresos netos" feisen={neto('feisen')} fc={neto('fc')} fuerte />

            <Seccion titulo="Transferencias internas a Construequipos" nota="Ingreso de Hierro y Aluminio y materia prima de Construequipos: en el consolidado se anulan, no suman a los ingresos netos" />
            <SoloTotal nombre={<>Fundición Hierro <span className="text-xs text-feisen-texto-2">· del ERP</span></>} nota={notaHierro} valor={erp.hierro ? transfHierro : null} sangria />
            <SoloTotal nombre={<>Aluminio <span className="text-xs text-feisen-texto-2">· a mano</span></>}
              nota="Total del mes de tu Excel de control (Aluminio aún no está en el ERP)" sangria>{casillaAluminio}</SoloTotal>
            <SoloTotal nombre="Total transferencias internas" valor={transfHierro + (transfAluminio || 0)} total />
          </>) : centro.id === 'construequipos' ? (<>
            {/* Construequipos: sus ventas, devoluciones e ingresos netos */}
            <Seccion titulo="Ingresos" />
            {centro.renglones.map(id => filaVenta(id))}
            <Total nombre="Total ventas" feisen={suma('feisen', centro.renglones)} fc={suma('fc', centro.renglones)} fuerte />
            {filaDevoluciones}
            <Total nombre="Ingresos netos" feisen={suma('feisen', centro.renglones) - val('feisen', 'devoluciones')}
              fc={suma('fc', centro.renglones) - val('fc', 'devoluciones')} fuerte />
          </>) : (<>
            {/* Fundición Hierro o Aluminio: ventas + transferencia interna (piezas a Construequipos) */}
            <Seccion titulo="Ingresos" />
            {filaVenta(centro.id)}
            <Total nombre="Ingresos netos" feisen={val('feisen', centro.id)} fc={val('fc', centro.id)} fuerte />
            {centro.id === 'hierro'
              ? <SoloTotal nombre="Transferencia interna — ingreso (piezas a Construequipos)" nota={`del ERP · ${notaHierro}`} valor={erp.hierro ? transfHierro : null} />
              : <SoloTotal nombre="Transferencia interna — ingreso (piezas a Construequipos)" nota="a mano · total del mes de tu Excel de control">{casillaAluminio}</SoloTotal>}
            <SoloTotal nombre="Ingresos totales" total
              valor={val('feisen', centro.id) + val('fc', centro.id) + (centro.id === 'hierro' ? transfHierro : (transfAluminio || 0))} />
          </>)}

          {pendientes}

        </div>
        </BaseVertical.Provider>
      )}

      {verResultados && <p className="text-xs text-feisen-texto-2 leading-relaxed">
        Ventas = cuenta 412000 de cada Odoo por centro; las demás cuentas de ingreso (no operacionales) van dentro de Construequipos.
        Devoluciones = descuentos comerciales (530508) y devoluciones en ventas; hoy todas son de Construequipos. Las notas crédito ya vienen restadas en las ventas.
        Toca un renglón de ingresos para ver de qué cuentas sale.
        La columna "% ventas" es el análisis vertical: cada renglón como porcentaje de los ingresos netos de la vista.
        Los costos y gastos se escriben por centro, en su columna de Feisen o de FC, y Consolidado suma los tres centros.
        Las dos vistas, "Un mes" y "Todo el año", hacen la misma cuenta: en el año los valores se ven pero no se escriben.
        Lo que viene sin centro se reparte entre los centros según lo que vendió cada uno. Enero, febrero y marzo no están en Odoo.
      </p>}
      {aviso}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// TODO EL AÑO
// ─────────────────────────────────────────────────────────────────────────────

// Trae el año mes por mes: una tanda de llamadas por mes, en fila, pintando lo que ya llegó.
// Lo que ya se pidió se guarda, así que cambiar el filtro de centro **no vuelve a pedir nada**:
// el reparto por centro se calcula con los mismos datos.
function useAno(anio, activo) {
  const [meses, setMeses] = useState({})       // { '2026-01': { pyg, compras, hierro, nomina, manual } }
  const [estado, setEstado] = useState({ cargando: false, listos: 0, actual: null, error: '' })
  const guardados = useRef({})
  const anioRef = useRef(anio)
  const tanda = useRef(0)

  const lista = useMemo(() => {
    const hasta = hoyCol().slice(0, 4) === anio ? Number(hoyCol().slice(5, 7)) : 12
    return Array.from({ length: hasta }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`)
  }, [anio])

  const cargar = useCallback(async (forzar) => {
    const mio = ++tanda.current
    if (anioRef.current !== anio || forzar) { guardados.current = {}; setMeses({}); anioRef.current = anio }
    // Los meses anteriores a octubre salen del Excel (eeffHistorico.js): no se le piden a Odoo
    const faltan = lista.filter(m => !guardados.current[m] && !hayHistorico(m))
    if (!faltan.length) { setEstado({ cargando: false, listos: lista.length, actual: null, error: '' }); return }
    setEstado({ cargando: true, listos: lista.length - faltan.length, actual: faltan[0], error: '' })
    const fallos = []
    for (const m of faltan) {
      if (tanda.current !== mio) return              // se cambió de año o se pidió actualizar: se abandona esta tanda
      setEstado(e => ({ ...e, actual: m }))
      try {
        const [odoo, erp] = await Promise.all([leerOdooMes(m), leerErpMes(m)])
        guardados.current[m] = { ...odoo, hierro: erp.hierro?.valor, nomina: erp.nomina, manual: erp.manual }
      } catch (e) {
        fallos.push(`${nombreLargo(m)} (${e.message || 'sin detalle'})`)
        guardados.current[m] = { fallo: true, manual: {} }
      }
      if (tanda.current !== mio) return
      setMeses({ ...guardados.current })
      setEstado(e => ({ ...e, listos: e.listos + 1 }))
    }
    setEstado({ cargando: false, listos: lista.length, actual: null, error: fallos.length ? `No se pudo leer ${fallos.join(' · ')}` : '' })
  }, [anio, lista])

  useEffect(() => { if (activo) cargar(false) }, [activo, cargar])
  return { meses, lista, ...estado, recargar: () => cargar(true) }
}

// Los renglones de la tabla del año. Cada uno sabe sacar su valor del cálculo de un mes
// (el mismo `calcularMes` de la vista mensual), así que no hay ninguna cuenta repetida aquí.
function renglonesAno(centroId) {
  const centro = CENTROS.find(c => c.id === centroId) || null
  const filas = [{ tipo: 'seccion', nombre: 'Ingresos' }]
  if (!centro) {
    for (const c of CENTROS) filas.push({ tipo: 'dato', nombre: `Ventas ${c.nombre}`, valor: k => k.suma('feisen', c.renglones) + k.suma('fc', c.renglones) })
    filas.push({ tipo: 'total', nombre: 'Total ventas', valor: k => k.totalVentas('feisen') + k.totalVentas('fc') })
    filas.push({ tipo: 'dato', nombre: '(−) Devoluciones y descuentos comerciales', valor: k => k.val('feisen', 'devoluciones') + k.val('fc', 'devoluciones') })
    filas.push({ tipo: 'total', nombre: 'Ingresos netos', valor: k => k.ingresoBase, fuerte: true })
    filas.push({ tipo: 'dato', nombre: 'Transferencias internas a Construequipos', nota: 'ingreso de las fundiciones y materia prima de Construequipos: en el consolidado se anulan', valor: k => k.transfRecibidas })
  } else if (centro.id === 'construequipos') {
    for (const id of centro.renglones) filas.push({ tipo: 'dato', nombre: VENTAS.find(v => v.id === id).nombre, valor: k => k.val('feisen', id) + k.val('fc', id) })
    filas.push({ tipo: 'total', nombre: 'Total ventas', valor: k => k.suma('feisen', centro.renglones) + k.suma('fc', centro.renglones) })
    filas.push({ tipo: 'dato', nombre: '(−) Devoluciones y descuentos comerciales', valor: k => k.val('feisen', 'devoluciones') + k.val('fc', 'devoluciones') })
    filas.push({ tipo: 'total', nombre: 'Ingresos netos', valor: k => k.ingresoBase, fuerte: true })
  } else {
    filas.push({ tipo: 'dato', nombre: 'Ventas', valor: k => k.val('feisen', centro.id) + k.val('fc', centro.id) })
    filas.push({ tipo: 'dato', nombre: 'Transferencia interna (piezas a Construequipos)', valor: k => centro.id === 'hierro' ? k.transfHierro : (k.transfAluminio || 0) })
    filas.push({ tipo: 'total', nombre: 'Ingresos totales', valor: k => k.ingresoBase, fuerte: true })
  }
  for (const b of BLOQUES) {
    filas.push({ tipo: 'seccion', nombre: b.seccion })
    for (const f of b.filas) filas.push({ tipo: 'dato', nombre: f.nombre, valor: k => k.valorFila(f.id) })
    filas.push({ tipo: 'total', nombre: b.subtotal, valor: k => k.porBloque[b.id] })
    if (b.utilidad) filas.push({ tipo: 'utilidad', nombre: b.utilidad, valor: k => k.UTILIDAD[b.utilidad] })
  }
  return filas
}

function VistaAno({ ano, anio, centroId, tituloVista, formato }) {
  // Un cálculo por mes, con la misma función de la vista mensual. Cambiar de centro rehace solo
  // esta cuenta (es instantánea): no se vuelve a pedir nada a Odoo.
  const porMes = useMemo(() => ano.lista.map(mes => {
    if (hayHistorico(mes)) return { mes, listo: true, fallo: false, historico: true, calc: calcularMesHistorico(mes, centroId) }
    const d = ano.meses[mes]
    return {
      mes,
      listo: !!d && !d.fallo,
      fallo: !!d?.fallo,
      calc: d ? calcularMes({ pyg: d.pyg, compras: d.compras, hierro: d.hierro, nomina: d.nomina, manual: d.manual, centroId }) : null,
    }
  }), [ano.meses, ano.lista, centroId])

  const filas = useMemo(() => renglonesAno(centroId), [centroId])
  const listos = porMes.filter(x => x.listo)
  const totalDe = fila => listos.reduce((s, x) => s + (fila.valor(x.calc) || 0), 0)
  const baseAno = listos.reduce((s, x) => s + x.calc.ingresoBase, 0)
  const utilidadAno = listos.reduce((s, x) => s + x.calc.utilidadNeta, 0)
  const deExcel = listos.filter(x => x.historico)
  // Un mes sin mano de obra no es un mes barato: es un mes al que le falta el dato. La nómina de
  // producción se empezó a cargar en el ERP hace poco y antes de eso no quedó en ninguna parte, así
  // que esos meses muestran una utilidad que no es real. Se marcan igual que los meses sin Odoo.
  const sinManoObra = x => !!x.calc && x.calc.ingresoBase > 0 && !Math.round(x.calc.valorFila('mano_obra'))
  const cojo = x => sinManoObra(x)
  const mesesSinManoObra = listos.filter(sinManoObra)
  const anoParcial = listos.some(cojo)

  const texto = (v, base) => {
    if (formato === 'pct') return porcentaje(v, base)
    if (!v) return '—'
    return formato === 'pesos' ? pesosApretado(v) : millones(v)
  }
  // El análisis vertical de la columna del año: la cifra y debajo su % de los ingresos netos del año.
  // Los meses se quedan solo con la cifra para no saturar la tabla.
  const verticalAno = formato !== 'pct'
  const anchoMes = formato === 'pesos' ? 'min-w-[5.75rem]' : 'min-w-[4.5rem]'

  if (!listos.length && ano.error) return <ErrorOdoo mensaje={ano.error} onReintentar={ano.recargar} />
  if (!listos.length) return <Cargando texto={`Trayendo el año mes por mes · vamos por ${nombreLargo(ano.actual || ano.lista[0])}…`} />

  return (
    <div className="space-y-3">
      {ano.error && <p className="text-xs text-feisen-rojo bg-feisen-rojo-suave rounded-md px-3 py-2">{ano.error}</p>}

      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-feisen-texto">P&amp;G {tituloVista} · año {anio}</span>
          <span className={`text-xs font-semibold rounded-md px-2 py-1 tabular-nums ${utilidadAno < 0 ? 'bg-feisen-rojo-suave text-feisen-rojo' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
            Utilidad neta del año{anoParcial ? ' (incompleta)' : ''}: {millones(utilidadAno)}
          </span>
        </div>

        <p className="px-4 py-2 text-xs text-feisen-texto-2 sm:hidden border-b border-feisen-borde-suave">
          Desliza la tabla a los lados para ver los demás meses. El concepto se queda quieto.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 bg-white text-left align-bottom px-3 py-1.5 min-w-[11rem] sm:min-w-[14rem] border-b border-r border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">
                  Concepto
                </th>
                {porMes.map(x => (
                  <th key={x.mes} className={`px-1.5 py-1.5 text-right align-bottom ${anchoMes} border-b border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide ${cojo(x) ? 'bg-amber-50 text-amber-700' : 'text-feisen-texto-2'}`}>
                    {MES_CORTO[Number(x.mes.slice(5, 7)) - 1]}
                    {sinManoObra(x) && <span className="block text-[10px] font-medium normal-case">sin mano de obra</span>}
                    {!x.listo && <span className="block text-[10px] font-medium normal-case text-feisen-texto-2">{x.fallo ? 'con error' : 'cargando…'}</span>}
                  </th>
                ))}
                <th className={`px-1.5 py-1.5 text-right align-bottom ${anchoMes} border-b border-l border-feisen-borde-suave bg-feisen-fondo text-[11px] font-semibold uppercase tracking-wide text-feisen-texto`}>
                  Año
                  {verticalAno && <span className="block text-[10px] font-medium normal-case text-feisen-texto-2">y su % de ventas</span>}
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => {
                if (f.tipo === 'seccion') return (
                  <tr key={i}>
                    <th scope="colgroup" className="sticky left-0 z-10 text-left px-3 pt-3.5 pb-1 bg-white border-r border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide text-feisen-azul">
                      {f.nombre}
                    </th>
                    <td colSpan={porMes.length + 1} className="bg-white" />
                  </tr>
                )
                const fondo = f.tipo === 'utilidad' ? 'bg-feisen-azul-suave' : f.tipo === 'total' ? 'bg-feisen-fondo' : 'bg-white'
                const letra = f.tipo === 'utilidad' ? 'font-semibold text-feisen-azul' : f.tipo === 'total' ? 'font-semibold text-feisen-texto' : 'text-feisen-texto'
                const total = totalDe(f)
                return (
                  <tr key={i}>
                    <th scope="row" className={`sticky left-0 z-10 text-left px-3 py-1.5 border-t border-r border-feisen-borde-suave font-normal ${fondo}`}>
                      <span className={`block ${letra}`}>{f.nombre}</span>
                      {f.nota && <span className="block text-[11px] text-feisen-texto-2">{f.nota}</span>}
                    </th>
                    {porMes.map(x => (
                      <td key={x.mes} className={`px-1.5 py-1.5 text-right tabular-nums text-xs border-t border-feisen-borde-suave ${letra} ${fondo}`}>
                        {!x.listo ? <span className="text-feisen-texto-2">·</span>
                          : <Numero v={f.valor(x.calc)} texto={texto(f.valor(x.calc), x.calc.ingresoBase)} />}
                      </td>
                    ))}
                    <td className={`px-1.5 py-1.5 text-right tabular-nums text-xs border-t border-l border-feisen-borde-suave font-semibold ${f.tipo === 'utilidad' ? 'bg-feisen-azul-suave text-feisen-azul' : 'bg-feisen-fondo text-feisen-texto'}`}>
                      <Numero v={total} texto={texto(total, baseAno)} />
                      {/* Análisis vertical del acumulado: el mismo % que muestra la vista de un mes */}
                      {verticalAno && !!total && (
                        <span className="block text-[10px] font-medium text-feisen-texto-2">{porcentaje(total, baseAno)}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {anoParcial && (
        <p className="text-xs text-amber-800 bg-amber-50 rounded-md px-3 py-2 leading-relaxed">
          <strong>La utilidad del año todavía no es real.</strong> Hay meses a los que les falta el costo,
          y un mes sin costo muestra una utilidad que no existe. Mientras falten esos datos, el número del
          año sirve para ver la tendencia, no para reportarlo.
        </p>
      )}
      {!!mesesSinManoObra.length && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-md px-3 py-2 leading-relaxed">
          {mesesSinManoObra.map(x => nombreLargo(x.mes)).join(', ')} no {mesesSinManoObra.length === 1 ? 'tiene' : 'tienen'} mano
          de obra: la nómina de producción se empezó a cargar en el ERP hace poco y la de FC nunca se registró en Odoo.
          Esos meses se ven más rentables de lo que fueron.
        </p>
      )}
      {!!deExcel.length && (
        <p className="text-xs text-feisen-texto-2 leading-relaxed">
          {nombreLargo(deExcel[0].mes)} a {nombreLargo(deExcel[deExcel.length - 1].mes)} salen de tu Excel de EEFF 2026,
          tal como los llevabas a mano. De octubre en adelante las cifras salen solas de Odoo y del ERP.
        </p>
      )}
      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        Los renglones y los subtotales son los mismos de la vista de un mes, hechos con la misma cuenta.
        {formato === 'pct' ? ' Cada celda es el renglón como porcentaje de los ingresos netos de ese mes (la columna del año, sobre los ingresos del año).'
          : ` En la columna "Año", debajo de cada cifra va el análisis vertical: ese renglón como porcentaje de los ingresos netos del año.${
            formato === 'millones' ? ' Las cifras están en millones; cambia a "Pesos" para ver el valor exacto.' : ''}`}
        {' '}Para escribir o corregir un valor a mano, vuelve a "Un mes".
      </p>
    </div>
  )
}

// Cifra de la tabla del año: en rojo si es negativa
function Numero({ v, texto }) {
  return <span className={v < 0 ? 'text-feisen-rojo' : ''}>{texto}</span>
}

// ─────────────────────────────────────────────────────────────────────────────
// BALANCE GENERAL
//
// Qué tenía y qué debía la empresa **al cierre del mes que se escoja**. No comparte
// nada con el estado de resultados: el dato viene de la función `finanzas-balance`
// (saldos de Odoo cortados a fin de ese mes) y la cuenta está en calculoBalance.js.
//
// El disponible (grupo 11) **no sale de Odoo**: lo escribe Angie con los extractos
// del banco y se guarda en `eeff_manual`, igual que las casillas del P&G. Por eso
// el balance es de un mes y no "a hoy": los extractos son mensuales y mezclarlos
// con la cartera de hoy daría un balance falso.
// ─────────────────────────────────────────────────────────────────────────────

// Los saldos de las dos empresas a fin del mes. Solo se piden cuando se abre este modo,
// y una sola vez por mes: volver a esta vista no gasta otra llamada.
function useBalance(mes, activo) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, error: '' })
  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, error: '' }))
    try {
      const { data, error } = await supabase.functions.invoke('finanzas-balance', { body: { mes } })
      if (error) {
        let msg = error.message
        try { msg = (await error.context.json()).error || msg } catch { /* sin cuerpo */ }
        throw new Error(msg)
      }
      if (data?.error) throw new Error(data.error)
      setEstado({ datos: data, cargando: false, error: '' })
    } catch (e) {
      setEstado({ datos: null, cargando: false, error: e.message || 'No se pudo consultar Odoo.' })
    }
  }, [mes])
  const pedido = useRef(null)
  useEffect(() => {
    if (!activo || pedido.current === cargar) return
    pedido.current = cargar
    cargar()
  }, [cargar, activo])
  return { ...estado, recargar: cargar }
}

// Lo que Angie escribió en las casillas del disponible de ese mes.
// Misma tabla y mismo patrón que las casillas del P&G: `eeff_manual`, empresa 'total',
// concepto 'banco:<cuenta>'. Una casilla vacía no tiene renglón en la tabla.
// El inventario del ERP, por bodega y categoría, más lo que Angie haya escrito encima.
// El ERP se pide **cortado al último día del mes**, con la misma regla que usa la
// pantalla Reportes › Corte de inventario: se parte del stock de hoy y se deshacen los
// movimientos posteriores. Antes se pedía el saldo de hoy y se dejaba la advertencia de
// que no era el del cierre; eso estaba mal y Angie lo corrigió el 18/11/2026 ("te vas a
// inventarios, corte de inventarios, y debería sacarte la información a la fecha").
function useInventario(mes, activo) {
  const [datos, setDatos] = useState({ filas: null, manual: {} })
  const [estado, setEstado] = useState({ cargando: true, error: '', listo: false })
  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, error: '' }))
    // Último día del mes: new Date(año, mes, 0) da el día 0 del siguiente, que es ese
    const [a, m] = mes.split('-').map(Number)
    const hasta = `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
    const [inv, man] = await Promise.all([
      supabase.rpc('finanzas_inventario', { hasta }),
      supabase.from('eeff_manual').select('concepto, valor')
        .eq('mes', mes).eq('empresa', 'total').like('concepto', 'inv:%'),
    ])
    const error = inv.error || man.error
    if (error) {
      setDatos({ filas: [], manual: {} })
      setEstado({ cargando: false, listo: true, error: error.message || 'No se pudo leer el inventario.' })
      return
    }
    setDatos({
      filas: inv.data || [],
      manual: Object.fromEntries((man.data || []).map(x => [x.concepto, Number(x.valor)])),
    })
    setEstado({ cargando: false, listo: true, error: '' })
  }, [mes])
  const pedido = useRef(null)
  useEffect(() => {
    if (!activo || pedido.current === cargar) return
    pedido.current = cargar
    setEstado(e => ({ ...e, listo: false }))
    cargar()
  }, [cargar, activo])
  return { ...datos, setDatos, ...estado, recargar: cargar }
}

// Cuántos meses se comparan en el balance, contando hacia atrás desde el mes elegido.
// Cuatro caben en pantalla y alcanzan para ver una tendencia; más columnas no se leen.
const MESES_COMPARA = 4

const ultimoDia = mes => {
  const [a, m] = mes.split('-').map(Number)
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
}

// Los meses del comparativo: el elegido y los anteriores, sin salirse del año.
function mesesComparados(mes) {
  const [a, m] = mes.split('-').map(Number)
  const desde = Math.max(1, m - MESES_COMPARA + 1)
  const lista = []
  for (let i = desde; i <= m; i++) lista.push(`${a}-${String(i).padStart(2, '0')}`)
  return lista
}

// El balance de varios meses a la vez, para el comparativo y el análisis horizontal.
//
// Cada mes necesita cuatro cosas: los saldos de Odoo cortados a fin de ese mes, el
// inventario del ERP cortado igual, las casillas que escribió Angie de ese mes, y el
// resultado del ejercicio acumulado hasta ahí.
//
// El resultado se calcula una sola vez para todos: se recorre el año de enero al último
// mes pedido sumando la utilidad, y se guarda el acumulado de cada mes por el camino. Así
// comparar cuatro meses no cuesta cuatro recorridos del año sino uno, y los meses
// anteriores a octubre salen del Excel sin pedirle nada a la red.
function useBalanceMeses(meses, activo) {
  const [estado, setEstado] = useState({ porMes: {}, cargando: false, listos: 0, actual: null, error: '', listo: false })
  const clave = meses.join(',')
  const cargar = useCallback(async () => {
    setEstado({ porMes: {}, cargando: true, listos: 0, actual: meses[0], error: '', listo: false })
    const fallos = []

    // 1. El resultado acumulado de cada mes, en un solo recorrido del año
    const anio = meses[0].slice(0, 4)
    const hastaNum = Number(meses[meses.length - 1].slice(5, 7))
    const acumulado = {}
    let suma = 0
    for (let i = 1; i <= hastaNum; i++) {
      const m = `${anio}-${String(i).padStart(2, '0')}`
      try {
        if (hayHistorico(m)) suma += calcularMesHistorico(m, null).utilidadNeta
        else {
          const [odoo, erp] = await Promise.all([leerOdooMes(m), leerErpMes(m)])
          suma += calcularMes({
            pyg: odoo.pyg, compras: odoo.compras,
            hierro: erp.hierro?.valor, nomina: erp.nomina, manual: erp.manual, centroId: null,
          }).utilidadNeta
        }
      } catch (e) {
        fallos.push(`la utilidad de ${nombreLargo(m)}`)
      }
      acumulado[m] = Math.round(suma)
    }

    // 2. El balance de cada mes del comparativo
    const porMes = {}
    for (const m of meses) {
      setEstado(e => ({ ...e, actual: m }))
      // Hasta septiembre mandan las cifras del Excel de Angie, igual que en el P&G
      if (hayBalanceHistorico(m)) {
        porMes[m] = calcularBalanceHistorico(m, acumulado[m] ?? null)
        setEstado(e => ({ ...e, porMes: { ...porMes }, listos: Object.keys(porMes).length }))
        continue
      }
      try {
        const [bal, inv, man] = await Promise.all([
          supabase.functions.invoke('finanzas-balance', { body: { mes: m } }),
          supabase.rpc('finanzas_inventario', { hasta: ultimoDia(m) }),
          supabase.from('eeff_manual').select('concepto, valor').eq('mes', m).eq('empresa', 'total'),
        ])
        const datos = bal.data
        if (bal.error || datos?.error) throw new Error(datos?.error || bal.error.message)
        if (inv.error) throw new Error(inv.error.message)
        const manual = Object.fromEntries((man.data || []).map(x => [x.concepto, Number(x.valor)]))
        const bancos = Object.fromEntries(
          Object.entries(manual).filter(([c]) => c.startsWith('banco:')).map(([c, v]) => [c.slice('banco:'.length), v]),
        )
        // La deuda corriente escrita de ese mes entra igual que en la vista de un mes. Sin
        // ella toda la deuda financiera contaba como no corriente, y la razón corriente de
        // octubre salía 1,07 aquí y 0,94 en la pantalla del mes (visto el 19/11/2026).
        porMes[m] = calcularBalance(
          datos, bancos, calcularInventario(inv.data || [], manual),
          acumulado[m] ?? null, manual[CONCEPTO_DEUDA_CORRIENTE] ?? null,
        )
      } catch (e) {
        fallos.push(`${nombreLargo(m)} (${e.message || 'sin detalle'})`)
      }
      setEstado(e => ({ ...e, porMes: { ...porMes }, listos: Object.keys(porMes).length }))
    }

    setEstado({
      porMes, cargando: false, listo: true, listos: Object.keys(porMes).length, actual: null,
      error: fallos.length ? `No se pudo leer ${fallos.join(' · ')}` : '',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])
  const pedido = useRef(null)
  useEffect(() => {
    if (!activo || pedido.current === cargar) return
    pedido.current = cargar
    cargar()
  }, [cargar, activo])
  return { ...estado, meses, recargar: cargar }
}

// El resultado del ejercicio del balance: **la utilidad de nuestro P&G**, acumulada de
// enero hasta el mes del balance. No sale de las cuentas de patrimonio de Odoo.
//
// Decisión de Angie (18/11/2026): "el capital social sé que es más, mis papás han
// reinvertido pero eso nunca quedó registrado contablemente; lo de las reservas nunca
// hemos tenido reservas reales; solo deberíamos contar el resultado del ejercicio, del
// PYG del erp".
//
// Por qué sale barato: los meses anteriores a octubre vienen del Excel (eeffHistorico),
// que no pide nada a la red. Solo octubre en adelante se le piden a Odoo y al ERP, así
// que un balance de octubre cuesta un mes de consultas, no doce.
//
// Y de paso arregla el problema de FC: su "resultado del periodo" en Odoo son varios
// años acumulados, porque nunca se hicieron los cierres. Nuestro P&G es de 2026.
function useResultadoEjercicio(mes, activo) {
  const [estado, setEstado] = useState({ valor: null, cargando: true, error: '', listo: false, meses: 0 })
  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, error: '' }))
    const anio = mes.slice(0, 4)
    const hasta = Number(mes.slice(5, 7))
    const lista = Array.from({ length: hasta }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`)
    let suma = 0
    const fallos = []
    for (const m of lista) {
      if (hayHistorico(m)) { suma += calcularMesHistorico(m, null).utilidadNeta; continue }
      try {
        const [odoo, erp] = await Promise.all([leerOdooMes(m), leerErpMes(m)])
        suma += calcularMes({
          pyg: odoo.pyg, compras: odoo.compras,
          hierro: erp.hierro?.valor, nomina: erp.nomina, manual: erp.manual, centroId: null,
        }).utilidadNeta
      } catch (e) {
        fallos.push(`${nombreLargo(m)} (${e.message || 'sin detalle'})`)
      }
    }
    setEstado({
      valor: Math.round(suma), cargando: false, listo: true, meses: lista.length,
      error: fallos.length ? `No se pudo leer ${fallos.join(' · ')}` : '',
    })
  }, [mes])
  const pedido = useRef(null)
  useEffect(() => {
    if (!activo || pedido.current === cargar) return
    pedido.current = cargar
    setEstado(e => ({ ...e, listo: false }))
    cargar()
  }, [cargar, activo])
  return { ...estado, recargar: cargar }
}

function useBancos(mes, activo) {
  const [bancos, setBancos] = useState({})
  // Cuánto de la deuda financiera vence en doce meses: vive en la misma tabla del mes
  const [deuda, setDeuda] = useState(null)
  // `listo` evita que la pantalla alcance a decir "todavía no has escrito nada" mientras lee
  const [estado, setEstado] = useState({ cargando: true, error: '', listo: false })
  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, error: '' }))
    const { data, error } = await supabase.from('eeff_manual')
      .select('concepto, valor').eq('mes', mes).eq('empresa', 'total')
      .or(`concepto.like.banco:%,concepto.eq.${CONCEPTO_DEUDA_CORRIENTE}`)
    if (error) { setBancos({}); setEstado({ cargando: false, listo: true, error: error.message || 'No se pudieron leer los bancos.' }); return }
    const filas = data || []
    setBancos(Object.fromEntries(filas.filter(x => String(x.concepto).startsWith('banco:'))
      .map(x => [String(x.concepto).slice('banco:'.length), Number(x.valor)])))
    const d = filas.find(x => x.concepto === CONCEPTO_DEUDA_CORRIENTE)
    setDeuda(d == null ? null : Number(d.valor))
    setEstado({ cargando: false, listo: true, error: '' })
  }, [mes])
  const pedido = useRef(null)
  useEffect(() => {
    if (!activo || pedido.current === cargar) return
    pedido.current = cargar
    setEstado(e => ({ ...e, listo: false }))
    cargar()
  }, [cargar, activo])
  return { bancos, setBancos, deuda, setDeuda, ...estado, recargar: cargar }
}

// '2026-10-31' → '31 de octubre de 2026'
const fechaLarga = iso => {
  const [a, m, d] = String(iso || '').split('-').map(Number)
  return d ? `${d} de ${MES_LARGO[m - 1]} de ${a}` : '—'
}

// Mismas columnas que el P&G (concepto · Feisen · FC · Total), pero sin la de "% ventas":
// un balance no se lee como porcentaje de las ventas. En celular solo concepto y total.
const GRID_BAL = 'grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_repeat(3,9rem)] gap-3'

// `heredar` deja que el renglón ponga el color (totales en azul, en ámbar o en rojo);
// `ceros` muestra "$ 0" en vez de la raya, para cuando el cero sí es una cifra.
function CifraB({ v, fuerte, alerta, tenue, heredar, ceros }) {
  const color = heredar ? '' : alerta ? 'text-amber-700' : v < 0 ? 'text-feisen-rojo' : tenue ? 'text-feisen-texto-2' : 'text-feisen-texto'
  return <span className={`text-right tabular-nums ${fuerte ? 'font-semibold' : ''} ${alerta ? 'font-medium' : ''} ${color}`}>
    {v || ceros ? pesos(v) : '—'}</span>
}

function EncabezadoBal() {
  return (
    <div className="hidden sm:grid grid-cols-[1fr_repeat(3,9rem)] gap-3 px-4 py-2 border-b border-feisen-borde-suave text-xs font-semibold uppercase tracking-wide text-feisen-texto-2">
      <span>Concepto</span><span className="text-right">Feisen</span><span className="text-right">FC</span><span className="text-right">Total</span>
    </div>
  )
}

// Una cuenta del detalle: código, nombre y saldo. En celular, Feisen y FC van debajo del nombre.
function FilaCuenta({ c }) {
  return (
    <div className={`${GRID_BAL} px-4 py-1 pl-9 text-xs items-center`}>
      <span className="min-w-0">
        <span className="block truncate text-feisen-texto-2"><span className="tabular-nums">{c.codigo}</span> · {c.nombre}</span>
        <span className="block sm:hidden tabular-nums text-[11px] text-feisen-texto-2">
          Feisen {pesos(c.feisen)} · FC {pesos(c.fc)}
        </span>
      </span>
      <span className="hidden sm:contents"><CifraB v={c.feisen} tenue /><CifraB v={c.fc} tenue /></span>
      <CifraB v={c.total} />
    </div>
  )
}

// El detalle de un grupo. Propiedad, planta y equipo trae `partes` para que se vea la resta
// (costo menos depreciación acumulada) y no solo el neto.
function DetalleBalance({ grupo }) {
  if (!grupo.detalle.length) {
    return <p className="px-4 pb-2 pl-9 text-xs text-feisen-texto-2">Ninguna de las dos empresas tiene saldo en este grupo.</p>
  }
  const partes = grupo.partes
    ? grupo.partes.map(p => ({ ...p, cuentas: grupo.detalle.filter(c => p.test(c.codigo)) })).filter(p => p.cuentas.length)
    : null
  if (!partes) return <div className="pb-2">{grupo.detalle.map(c => <FilaCuenta key={c.codigo} c={c} />)}</div>
  return (
    <div className="pb-2">
      {partes.map(p => {
        const feisen = p.cuentas.reduce((s, c) => s + c.feisen, 0)
        const fc = p.cuentas.reduce((s, c) => s + c.fc, 0)
        return (
          <div key={p.id}>
            <div className={`${GRID_BAL} px-4 pt-2 pb-1 pl-9 text-xs items-center font-semibold`}>
              <span className="uppercase tracking-wide text-feisen-texto-2">{p.nombre}</span>
              <span className="hidden sm:contents"><CifraB v={feisen} fuerte /><CifraB v={fc} fuerte /></span>
              <CifraB v={feisen + fc} fuerte />
            </div>
            {p.cuentas.map(c => <FilaCuenta key={c.codigo} c={c} />)}
          </div>
        )
      })}
    </div>
  )
}

// Un grupo del PUC. Se abre y muestra el detalle cuenta por cuenta, igual que los
// renglones de ventas de la vista de un mes.
function FilaBalance({ grupo, abierto, onClick }) {
  const Icono = abierto ? ChevronDown : ChevronRight
  const codigos = grupo.prefijos?.length ? grupo.prefijos.join(' y ') : ''
  return (
    <div className="border-t border-feisen-borde-suave">
      <button type="button" onClick={onClick}
        className={`w-full ${GRID_BAL} px-4 py-2 text-sm items-center text-left hover:bg-feisen-fondo`}>
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-feisen-texto">
            <Icono size={14} className="text-gray-400 shrink-0" />
            <span className="truncate">{codigos && <span className="tabular-nums text-feisen-texto-2">{codigos} </span>}{grupo.nombre}</span>
          </span>
          {grupo.nota && <span className="block pl-5 text-xs text-feisen-texto-2">{grupo.nota}</span>}
          {grupo.soloFeisen && (
            <span className={`block pl-5 text-xs ${grupo.fcFuera ? 'text-amber-700' : 'text-feisen-texto-2'}`}>
              {grupo.fcFuera
                ? `solo Feisen · ${pesos(grupo.fcFuera.total)} de FC quedaron fuera (${grupo.fcFuera.cuentas.map(c => c.codigo).join(', ')})`
                : 'solo Feisen · FC no tiene nada en estas cuentas'}
            </span>
          )}
        </span>
        <span className="hidden sm:contents"><CifraB v={grupo.feisen} /><CifraB v={grupo.fc} /></span>
        <CifraB v={grupo.total} fuerte />
      </button>
      {abierto && <DetalleBalance grupo={grupo} />}
    </div>
  )
}

function TotalBalance({ nombre, nota, cifras, destacado, alerta, ambar, ceros, soloTotal }) {
  const pintado = destacado || alerta || ambar
  const fondo = alerta ? 'bg-feisen-rojo-suave border-y border-feisen-borde text-feisen-rojo'
    : ambar ? 'bg-amber-50 border-y border-amber-200 text-amber-900'
    : destacado ? 'bg-feisen-azul-suave border-y border-feisen-borde text-feisen-azul'
    : 'bg-feisen-fondo border-y border-feisen-borde-suave text-feisen-texto'
  const c = { fuerte: true, heredar: pintado, ceros }
  return (
    <div className={`${GRID_BAL} px-4 py-2.5 text-sm font-semibold items-center ${fondo}`}>
      <span className="min-w-0">
        <span className="block">{nombre}</span>
        {nota && <span className="block text-xs font-normal opacity-80">{nota}</span>}
      </span>
      <span className="hidden sm:contents">
        {soloTotal ? <><span /><span /></> : <><CifraB v={cifras.feisen} {...c} /><CifraB v={cifras.fc} {...c} /></>}
      </span>
      <CifraB v={cifras.total} {...c} />
    </div>
  )
}

// El grupo 11 del activo. No sale de Odoo: son las casillas que llena Angie con los
// extractos del mes, y nada más. Desde el 18/11/2026 las cuentas 11xx de Odoo ni
// siquiera se muestran como referencia: "deja solo lo que yo voy a ingresar".
// Se abre y se cierra igual que los demás grupos del balance (FilaBalance): adentro, en vez
// del detalle de Odoo, están las casillas. Cuando el mes está vacío llega abierto (lo decide
// VistaBalance), para que la nota en ámbar no quede escondida.
function GrupoDisponible({ disponible, mes, onGuardar, abierto, onClick }) {
  const Icono = abierto ? ChevronDown : ChevronRight
  return (
    <div className="border-t border-feisen-borde-suave">
      <button type="button" onClick={onClick}
        className={`w-full ${GRID_BAL} px-4 py-2 text-sm items-center text-left hover:bg-feisen-fondo`}>
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-feisen-texto">
            <Icono size={14} className="text-gray-400 shrink-0" />
            <span className="truncate"><span className="tabular-nums text-feisen-texto-2">11 </span>Disponible</span>
          </span>
          <span className="block pl-5 text-xs text-feisen-texto-2">lo escribes tú, con los extractos del mes · es el total de las dos empresas</span>
        </span>
        <span className="hidden sm:contents"><CifraB v={null} tenue /><CifraB v={null} tenue /></span>
        <CifraB v={disponible.total} fuerte ceros={disponible.hay} />
      </button>

      {abierto && <>
        {disponible.casillas.map(c => (
          <div key={c.id} className={`${GRID_BAL} px-4 py-1.5 pl-9 text-sm items-center`}>
            <span className="text-feisen-texto">{c.nombre}</span>
            <span className="hidden sm:block" /><span className="hidden sm:block" />
            <CasillaPesos key={`${mes}-${c.id}-${c.valor}`} alto valor={c.valor} onGuardar={t => onGuardar(c.id, t)} />
          </div>
        ))}

        {!disponible.hay && (
          <p className="mx-4 mb-3 mt-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
            <strong>Todavía no has escrito los saldos de este mes.</strong> Copia de cada extracto lo que
            había el último día del mes. Mientras tanto el disponible queda en blanco —no en $0, que sería
            decir que no hay plata— y el total del activo está incompleto.
          </p>
        )}
      </>}
    </div>
  )
}

// Una línea del inventario. Puede ser un renglón de los que definió Angie (que junta
// una o varias categorías del ERP) o una categoría suelta que no cayó en ninguno, que
// se pinta en ámbar con `alerta`.
function FilaRenglon({ r, mes, onGuardar }) {
  const escrito = r.escrito != null
  return (
    <div className={`${GRID_BAL} px-4 py-1.5 pl-9 text-xs items-center ${r.alerta ? 'bg-amber-50' : ''}`}>
      <span className="min-w-0">
        <span className="block truncate text-feisen-texto">
          {r.nombre}{r.bodegaTexto ? <span className="text-feisen-texto-2"> · {r.bodegaTexto}</span> : null}
        </span>
        <span className="block text-[11px] text-feisen-texto-2">
          {escrito ? 'escrito por ti'
            : r.erp ? `el ERP dice ${pesos(r.erp)}`
            : 'el ERP no le pone valor'}
          {!!r.sinCosto && (
            <span className="text-amber-700"> · {r.sinCosto} de {r.items} sin costear</span>
          )}
          {r.nota ? ` · ${r.nota}` : ''}
        </span>
      </span>
      <span className="hidden sm:block" /><span className="hidden sm:block" />
      <CasillaPesos key={`${mes}-${r.concepto}-${r.escrito}`} alto valor={r.escrito}
        auto={r.erp || undefined} onGuardar={t => onGuardar(r.concepto, t)} />
    </div>
  )
}

// El grupo 14 del activo. No sale de Odoo: sale del inventario del ERP, agrupado en los
// tres tipos que escogió Angie y, dentro de cada uno, en los renglones que ella definió
// (que no son las categorías del ERP: "Almacén" junta las doce de esa bodega). Cada
// renglón tiene casilla: lo que se escribe reemplaza lo del ERP, porque el ERP es de hoy
// y el balance es a fin de mes.
function GrupoInventario({ inventario, odoo, mes, cargando, error, abierto, onClick, onGuardar }) {
  const Icono = abierto ? ChevronDown : ChevronRight
  const inv = inventario
  return (
    <div className="border-t border-feisen-borde-suave">
      <button type="button" onClick={onClick}
        className={`w-full ${GRID_BAL} px-4 py-2 text-sm items-center text-left hover:bg-feisen-fondo`}>
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-feisen-texto">
            <Icono size={14} className="text-gray-400 shrink-0" />
            <span className="truncate"><span className="tabular-nums text-feisen-texto-2">14 </span>Inventarios</span>
          </span>
          <span className="block pl-5 text-xs text-feisen-texto-2">
            {cargando ? 'Leyendo el inventario del ERP…'
              : error ? `No se pudo leer el inventario: ${error}`
              : `del ERP a fin de mes, por tipo · la contabilidad dice ${pesos(odoo)}`}
          </span>
        </span>
        <span className="hidden sm:contents"><CifraB v={null} tenue /><CifraB v={null} tenue /></span>
        <CifraB v={inv?.total ?? null} fuerte ceros={!!inv} />
      </button>

      {abierto && !!inv && <>
        {inv.tipos.map(t => (
          <div key={t.id}>
            <div className={`${GRID_BAL} px-4 pt-2 pb-1 pl-9 text-xs items-center font-semibold`}>
              <span className="min-w-0">
                <span className="block uppercase tracking-wide text-feisen-texto-2">{t.nombre}</span>
                {t.nota && <span className="block font-normal normal-case tracking-normal text-[11px] text-feisen-texto-2">{t.nota}</span>}
              </span>
              <span className="hidden sm:contents"><span /><span /></span>
              <CifraB v={t.total} fuerte tenue={t.fueraDelTotal} ceros />
            </div>
            {t.renglones.map(r => <FilaRenglon key={r.id} r={r} mes={mes} onGuardar={onGuardar} />)}
          </div>
        ))}

        {!!inv.sinClasificar.length && (
          <div>
            <div className={`${GRID_BAL} px-4 pt-2 pb-1 pl-9 text-xs items-center font-semibold bg-amber-50`}>
              <span className="min-w-0">
                <span className="block uppercase tracking-wide text-amber-800">Sin clasificar</span>
                <span className="block font-normal normal-case tracking-normal text-[11px] text-amber-700">
                  categorías del ERP que todavía no tienen renglón. Suman al inventario para que no se pierda la
                  plata, pero hay que decidir a cuál renglón van
                </span>
              </span>
              <span className="hidden sm:contents"><span /><span /></span>
              <CifraB v={inv.totalSinClasificar} fuerte ceros />
            </div>
            {inv.sinClasificar.map(r => <FilaRenglon key={r.id} r={r} mes={mes} onGuardar={onGuardar} />)}
          </div>
        )}

        <p className="mx-4 mb-3 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
          <strong>Antes de fiarte de estas cifras.</strong> El valor del ERP viene{' '}
          <strong>cortado al último día del mes</strong>, con la misma regla que Reportes › Corte de
          inventario: se parte del stock de hoy y se deshacen los movimientos posteriores. Pero de{' '}
          {inv.items.toLocaleString('es-CO')} artículos con existencias,{' '}
          <strong>{inv.sinCosto.toLocaleString('es-CO')} no tienen precio de costo</strong> y entran
          valiendo cero, así que el inventario sale por debajo de lo que vale. Por eso cada renglón
          tiene casilla: lo que escribas reemplaza lo del ERP.
        </p>
      </>}
    </div>
  )
}

const ID_DISPONIBLE = 'activo-11'
const ID_INVENTARIO = 'activo-14'

// Los renglones del comparativo. Cada uno sabe sacar su valor del cálculo de un mes (el
// mismo `calcularBalance` de la vista de un mes), así que aquí no se repite ninguna cuenta.
function renglonesBalance() {
  const filas = []
  const grupoDe = (secId, gId) => b => b.secciones.find(s => s.id === secId)?.grupos.find(g => g.id === gId)?.total ?? null
  for (const sec of SECCIONES) {
    filas.push({ tipo: 'seccion', nombre: sec.titulo })
    for (const g of sec.grupos) {
      if (sec.id === 'activo' && g.id === '11') { filas.push({ tipo: 'dato', nombre: 'Disponible', valor: b => b.disponible.total }); continue }
      if (sec.id === 'activo' && g.id === '14') { filas.push({ tipo: 'dato', nombre: 'Inventarios', valor: b => b.inventario?.total ?? null }); continue }
      if (sec.id === 'patrimonio') { filas.push({ tipo: 'dato', nombre: 'Resultado del ejercicio', valor: b => b.secciones.find(s => s.id === 'patrimonio')?.total ?? null }); continue }
      filas.push({ tipo: 'dato', nombre: g.nombre, codigos: g.prefijos?.join(' y '), valor: grupoDe(sec.id, g.id) })
    }
    filas.push({ tipo: 'total', nombre: sec.tituloTotal, valor: b => b.secciones.find(s => s.id === sec.id)?.total ?? null })
  }
  filas.push({ tipo: 'seccion', nombre: 'Comprobación' })
  filas.push({ tipo: 'dato', nombre: 'Pasivo + patrimonio', valor: b => b.ecuacion.pasivoMasPatrimonio })
  filas.push({ tipo: 'dato', nombre: 'Activo', valor: b => b.ecuacion.activo })
  filas.push({ tipo: 'total', nombre: 'Diferencia', valor: b => b.ecuacion.diferencia, alerta: true })
  return filas
}

// El balance de varios meses, uno por columna, con el análisis horizontal al final:
// cuánto cambió cada renglón entre el primer mes que se muestra y el último.
function VistaBalanceComparada({ bal }) {
  const filas = useMemo(() => renglonesBalance(), [])
  const meses = bal.meses.filter(m => bal.porMes[m])
  const primero = meses[0], ultimo = meses[meses.length - 1]
  // OJO: las columnas van en estilo en línea, no en una clase de Tailwind. Tailwind solo
  // reconoce clases completas escritas tal cual en el código, así que una clase armada con
  // plantilla (`grid-cols-[...repeat(${'$'}{n}...)]`) no existe en el CSS compilado y la
  // rejilla se queda sin columnas: todo se apila en una sola fila. Pasó el 19/11/2026.
  const cols = { gridTemplateColumns: `minmax(10rem,1fr) repeat(${meses.length + 2}, minmax(6.5rem,8rem))` }

  if (!meses.length) {
    return <Cargando texto={bal.actual ? `Armando el balance de ${nombreLargo(bal.actual)}…` : 'Armando el comparativo…'} />
  }

  const cifra = (v, extra = '') => (
    <span className={`text-right tabular-nums ${extra}`}>{v == null ? '—' : pesos(v)}</span>
  )

  return (
    <div className="space-y-3">
      {bal.error && <p className="text-xs text-feisen-rojo bg-feisen-rojo-suave rounded-md px-3 py-2">{bal.error}</p>}
      {bal.cargando && (
        <p className="flex items-center gap-2 text-xs font-medium text-feisen-texto-2">
          <RefreshCw size={14} className="animate-spin" />
          Vamos por {bal.actual ? nombreLargo(bal.actual) : '…'} · {bal.listos} de {bal.meses.length} meses
        </p>
      )}

      <div className="bg-white border border-feisen-borde rounded-xl overflow-x-auto">
        <div className="min-w-max">
          <div style={cols} className="grid gap-3 px-4 py-2 border-b border-feisen-borde-suave text-xs font-semibold uppercase tracking-wide text-feisen-texto-2">
            <span>Concepto</span>
            {meses.map(m => <span key={m} className="text-right">{nombreLargo(m).slice(0, 3)}</span>)}
            <span className="text-right">Variación</span>
            <span className="text-right">%</span>
          </div>

          {filas.map((f, i) => {
            if (f.tipo === 'seccion') {
              return (
                <div key={i} className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-feisen-texto-2 bg-feisen-fondo border-y border-feisen-borde-suave">
                  {f.nombre}
                </div>
              )
            }
            const vals = meses.map(m => f.valor(bal.porMes[m]))
            const a = vals[0], z = vals[vals.length - 1]
            const dif = a == null || z == null ? null : z - a
            const pct = dif == null || !a ? null : (dif / Math.abs(a)) * 100
            const fuerte = f.tipo === 'total'
            return (
              <div key={i} style={cols} className={`grid gap-3 px-4 py-1.5 text-xs items-center border-t border-feisen-borde-suave
                ${fuerte ? 'font-semibold bg-feisen-fondo' : ''} ${f.alerta ? 'bg-amber-50' : ''}`}>
                <span className="min-w-0 truncate">
                  {f.codigos && <span className="tabular-nums text-feisen-texto-2">{f.codigos} </span>}{f.nombre}
                </span>
                {vals.map((v, n) => <span key={n} className="text-right tabular-nums">{v == null ? '—' : pesos(v)}</span>)}
                {cifra(dif, dif == null ? '' : dif < 0 ? 'text-feisen-rojo' : 'text-feisen-texto')}
                <span className={`text-right tabular-nums ${pct == null ? '' : pct < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>
                  {pct == null ? '—' : `${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')} %`}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        El <strong>análisis horizontal</strong> compara el último mes que se muestra ({nombreLargo(ultimo)}) contra
        el primero ({nombreLargo(primero)}): la columna <strong>Variación</strong> es la diferencia en pesos y la
        de <strong>%</strong> es esa diferencia sobre el valor de {nombreLargo(primero)}. Un renglón que arranca en
        cero no tiene porcentaje, porque no se puede dividir por cero.
        Cada mes se corta a su último día, igual que en la vista de un mes, y trae el disponible y las casillas de
        inventario que escribiste <strong>para ese mes</strong>: un mes sin escribir sale incompleto.
      </p>
    </div>
  )
}

function VistaBalance({ datos, bancos, errorBancos, cargando, onGuardarBanco, inv, onGuardarInventario, resultado, deuda, historico }) {
  const inventario = useMemo(
    () => (inv.filas ? calcularInventario(inv.filas, inv.manual) : null),
    [inv.filas, inv.manual],
  )
  const b = useMemo(
    () => historico || calcularBalance(datos, bancos, inventario, resultado.listo ? resultado.valor : null, deuda),
    [historico, datos, bancos, inventario, resultado.listo, resultado.valor, deuda],
  )
  // Si el mes llega sin saldos escritos, el disponible arranca abierto para que se vea la nota
  // en ámbar; al cambiar de mes se vuelve a decidir, pero nunca se le cierra en la cara a Angie
  // mientras escribe.
  const [abierto, setAbierto] = useState(() => (b.disponible.hay ? null : ID_DISPONIBLE))
  useEffect(() => {
    setAbierto(b.disponible.hay ? null : ID_DISPONIBLE)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.mes])
  const alternar = id => setAbierto(a => (a === id ? null : id))

  const activo = b.activo
  const alCierre = fechaLarga(datos.hasta)

  return (
    <div className="space-y-3">
      {errorBancos && <p className="text-xs text-feisen-rojo bg-feisen-rojo-suave rounded-md px-3 py-2">
        No se pudieron leer los bancos que escribiste: {errorBancos}
      </p>}

      <div className={`bg-white border border-feisen-borde rounded-xl overflow-hidden ${cargando ? 'opacity-60' : ''}`}>
        <div className="px-4 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-feisen-texto">Balance general · Feisen y FC · al {alCierre}</span>
          <span className={`text-xs font-semibold rounded-md px-2 py-1 tabular-nums ${activo.sinDisponible
            ? 'bg-amber-50 text-amber-700' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
            {activo.sinDisponible ? 'Falta el disponible del mes' : `Total activo: ${millones(activo.total)}`}
          </span>
        </div>
        <EncabezadoBal />

        {b.secciones.map(sec => (
          <div key={sec.id}>
            <Seccion titulo={sec.titulo} nota={sec.id === 'activo' ? 'el disponible lo escribes tú con los extractos; lo demás sale de Odoo, cortado al último día del mes'
              : sec.id === 'pasivo' ? 'el pasivo y el patrimonio vienen en negativo de Odoo: aquí se muestran en positivo'
              : sec.id === 'patrimonio' ? 'no sale de Odoo: es la utilidad de tu estado de resultados, acumulada desde enero. El capital y las reservas que Odoo tiene registrados quedan fuera'
              : undefined} />
            {sec.grupos.map(g => {
              if (g.manual && g.id === '11') {
                return <GrupoDisponible key={g.id} disponible={b.disponible} mes={datos.mes} onGuardar={onGuardarBanco}
                  abierto={abierto === ID_DISPONIBLE} onClick={() => alternar(ID_DISPONIBLE)} />
              }
              if (g.manual && g.id === '14') {
                return <GrupoInventario key={g.id} inventario={inventario} odoo={b.inventarioOdoo} mes={datos.mes}
                  cargando={inv.cargando} error={inv.error} onGuardar={onGuardarInventario}
                  abierto={abierto === ID_INVENTARIO} onClick={() => alternar(ID_INVENTARIO)} />
              }
              return <FilaBalance key={g.id} grupo={g} abierto={abierto === `${sec.id}-${g.id}`} onClick={() => alternar(`${sec.id}-${g.id}`)} />
            })}
            {sec.id === 'patrimonio' && (
              <div className={`${GRID_BAL} px-4 py-2 text-sm items-center`}>
                <span className="min-w-0">
                  <span className="block text-feisen-texto">Resultado del ejercicio</span>
                  <span className="block text-xs text-feisen-texto-2">
                    {resultado.cargando ? 'Sumando la utilidad del año…'
                      : resultado.error ? `No se pudo calcular: ${resultado.error}`
                      : `la utilidad de tu estado de resultados, de enero a ${nombreLargo(datos.mes)} · ${resultado.meses} meses`}
                  </span>
                </span>
                <span className="hidden sm:contents"><CifraB v={null} tenue /><CifraB v={null} tenue /></span>
                <CifraB v={resultado.valor} fuerte ceros={resultado.valor != null} />
              </div>
            )}
            <TotalBalance nombre={sec.tituloTotal} cifras={sec} destacado={sec.id === 'activo'}
              nota={sec.id !== 'activo' ? undefined
                : activo.sinDisponible ? 'va sin el disponible: todavía no has escrito los bancos de este mes'
                : 'incluye el disponible que escribiste y el inventario del ERP, que no se reparten entre Feisen y FC'} />
          </div>
        ))}

        {/* La comprobación: pasivo + patrimonio contra activo. Angie pidió dejar solo esto
            —"si hay diferencia mencionar de cuánto es la diferencia, el resto no lo tengas
            en cuenta"— así que aquí no se explica la diferencia, solo se dice cuánta es. */}
        <Seccion titulo="Comprobación" nota="Un balance cuadra cuando el pasivo más el patrimonio dan lo mismo que el activo." />
        <TotalBalance soloTotal ceros nombre="Pasivo + patrimonio" cifras={{ total: b.ecuacion.pasivoMasPatrimonio }} />
        <TotalBalance soloTotal ceros nombre="Activo" cifras={{ total: b.ecuacion.activo }} />
        {b.ecuacion.incompleta ? (
          <p className="px-4 py-3 text-sm text-feisen-texto-2 leading-relaxed">
            Faltan datos del mes, así que todavía no tiene sentido comparar: escribe los bancos del
            disponible y espera a que termine de calcularse el resultado del ejercicio.
          </p>
        ) : (<>
          <TotalBalance soloTotal ceros ambar={!!b.ecuacion.diferencia}
            destacado={!b.ecuacion.diferencia} nombre="Diferencia"
            cifras={{ total: b.ecuacion.diferencia }} />
          <p className="px-4 py-3 text-xs text-feisen-texto-2 leading-relaxed">
            {b.ecuacion.diferencia
              ? <>El balance todavía no cuadra: hay <strong>{pesos(Math.abs(b.ecuacion.diferencia))}</strong> de
                diferencia entre los dos lados.</>
              : <>El balance cuadra: el pasivo más el patrimonio dan exactamente el activo.</>}
          </p>
        </>)}

      </div>

      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        El balance se corta al <strong>{alCierre}</strong>: cada cuenta trae lo acumulado hasta ese día, no lo de hoy.
        Se hace así porque los extractos del banco son mensuales, y mezclar un extracto de octubre con la cartera de
        hoy daría un balance falso. Todo menos el disponible sale de Odoo ({b.cuentas.toLocaleString('es-CO')} cuentas
        entre las dos empresas); <strong>el disponible es solo lo que tú escribes</strong> y las cuentas de bancos de
        Odoo (las 11xx) no se usan ni se muestran, porque lo que tienen registrado casi nunca es verídico.
        Toca un grupo para ver el detalle cuenta por cuenta.
        En Odoo el pasivo, el patrimonio y los ingresos vienen en negativo; aquí <strong>se les volteó el signo</strong> para
        que se lean en positivo, así que un número en rojo en esas secciones es un saldo al revés de lo normal.
        Propiedad, planta y equipo se muestra <strong>neta</strong>: el costo menos la depreciación acumulada (las cuentas 159xxx,
        que vienen en negativo); ábrelo para ver la resta.
        <strong> Aquí el balance va sin dividir entre corriente y no corriente</strong>, como sí lo hacía tu Excel: esa
        división no viene de Odoo, se arma clasificando cada cuenta, y está en la pestaña <strong>Indicadores</strong>,
        junto con la razón corriente, la prueba ácida, el capital de trabajo y el endeudamiento que salen de ella.
        Un balance tampoco se divide por centro de costo, por eso ese filtro no aparece en esta pestaña.
      </p>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// INDICADORES
// ─────────────────────────────────────────────────────────────────────────────

// Los indicadores salen del mismo balance del mes: los mismos datos, la misma cuenta
// (calcularBalance), solo que leídos de otra manera. Por eso esta pestaña no pide nada
// nuevo —ni un dato más que escribir, fuera de la casilla de la deuda financiera, que ya
// estaba— y por eso vive aquí y no dentro del balance (decisión de Angie, 19/11/2026).
//
// Arriba los cuatro indicadores, cada uno con una línea que dice qué significa, porque el
// número solo no dice nada. Abajo la división de corriente y no corriente, que es de donde
// salen: así, si una cifra extraña, se ve en el mismo tiro de dónde viene.

// Dos decimales con coma, como se escriben los números en Colombia
const dosDecimales = n => n.toFixed(2).replace('.', ',')

// Una tarjeta de indicador. `valor` ya viene formateado; `null` se muestra como "—".
function Tarjeta({ titulo, valor, explica, falta, alerta }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${alerta ? 'border-amber-200 bg-amber-50' : 'border-feisen-borde bg-white'}`}>
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">{titulo}</span>
      <span className={`block mt-1 text-2xl font-semibold tabular-nums ${alerta ? 'text-amber-900' : 'text-feisen-texto'}`}>
        {valor == null ? '—' : valor}
      </span>
      <span className="block mt-1 text-xs text-feisen-texto-2 leading-relaxed">
        {valor == null ? falta : explica}
      </span>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// LA PESTAÑA DE INDICADORES
//
// Dos sub-pestañas, y dentro de cada una tarjetas con minigráfico arriba y la tabla mes a
// mes debajo. Angie lo escogió así el 19/11/2026 —"una combinación entre la A y la B"— de
// tres formas que le mostré: la A separaba los dos grupos en sub-pestañas y la B los
// mostraba en tarjetas. Las tarjetas son para ver de un vistazo cómo viene cada cosa; la
// tabla es para la cifra exacta, que es lo que ella acaba necesitando.
//
// Las fórmulas no viven aquí: las del resultado están en indicadoresResultados.js y las
// del balance en indicadoresBalance.js. Esta parte solo pinta.
// ─────────────────────────────────────────────────────────────────────────────

const GRUPOS_IND = [
  { valor: 'resultado', texto: 'Del resultado' },
  { valor: 'balance', texto: 'Del balance' },
]
const CLAVE_GRUPO_IND = 'feisen-eeff-grupo-indicadores'

function SubPestanas({ valor, onCambiar }) {
  return (
    <div className="flex gap-1 flex-wrap" role="tablist">
      {GRUPOS_IND.map(g => {
        const puesto = g.valor === valor
        return (
          <button key={g.valor} type="button" role="tab" aria-selected={puesto}
            onClick={() => onCambiar(g.valor)}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold border ${puesto
              ? 'bg-white border-feisen-borde text-feisen-azul'
              : 'bg-feisen-fondo border-transparent text-feisen-texto-2 hover:bg-white'}`}>
            {g.texto}
          </button>
        )
      })}
    </div>
  )
}

// El minigráfico de una tarjeta: cómo viene el indicador en lo que va del año. No lleva
// ejes ni números a propósito; es para ver la forma, y la cifra exacta está en la tabla.
function Chispa({ valores, mejorEs }) {
  const vivos = valores.filter(v => v != null && Number.isFinite(v))
  if (vivos.length < 2) return <div className="h-9" />
  const min = Math.min(...vivos)
  const max = Math.max(...vivos)
  const rango = (max - min) || Math.abs(max) || 1
  const an = 200, al = 36, margen = 4
  const puntos = []
  valores.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) return
    const x = (i / Math.max(1, valores.length - 1)) * an
    const y = al - margen - ((v - min) / rango) * (al - margen * 2)
    puntos.push([x, y])
  })
  const linea = puntos.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `M${puntos.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')} L${an},${al} L0,${al} Z`
  const fin = puntos[puntos.length - 1]
  const ultimos = vivos.slice(-2)
  const mejor = !mejorEs ? null : ((ultimos[1] - ultimos[0]) > 0) === (mejorEs === 'alto')
  const color = mejor == null ? 'text-feisen-azul' : mejor ? 'text-emerald-600' : 'text-feisen-rojo'
  return (
    <svg viewBox={`0 0 ${an} ${al}`} preserveAspectRatio="none" aria-hidden="true"
      className={`block w-full h-9 ${color}`}>
      <path d={area} fill="currentColor" opacity="0.12" />
      <polyline points={linea} fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={fin[0].toFixed(1)} cy={fin[1].toFixed(1)} r="3" fill="currentColor" />
    </svg>
  )
}

// Una tarjeta: el nombre, la última cifra en grande, cómo viene, y la cifra de cierre
// (el año en los del resultado, el último mes cerrado en los del balance).
function TarjetaIndicador({ ind, valores, etiquetas, cierre, etiquetaCierre, indiceAviso = -1 }) {
  const vivos = valores.map((v, i) => ({ v, i })).filter(x => x.v != null && Number.isFinite(x.v))
  const ultimo = vivos[vivos.length - 1]
  const previo = vivos[vivos.length - 2]
  // La cifra grande es la del último mes con dato; si ese mes va a medias, hay que decirlo
  // aquí mismo y no solo en una nota al pie, porque es la cifra que se lee primero.
  const avisoUltimo = !!ultimo && ultimo.i === indiceAviso

  return (
    <div className="border border-feisen-borde rounded-xl p-3 flex flex-col gap-1.5 min-w-0">
      <span className="text-xs text-feisen-texto-2 font-medium">{ind.nombre}</span>
      <span className="flex items-baseline gap-1.5 flex-wrap">
        <span className={`text-xl font-bold tabular-nums tracking-tight ${ultimo && ultimo.v < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>
          {formatearIndicador(ultimo ? ultimo.v : null, ind.formato)}
        </span>
        <span className={`text-[11px] ${avisoUltimo ? 'text-amber-700 font-medium' : 'text-feisen-texto-2'}`}>
          {ultimo ? etiquetas[ultimo.i] : ''}{avisoUltimo ? ' · va a mitad' : ''}
        </span>
        {ultimo && previo && <Flecha ind={ind} v={ultimo.v} vPrev={previo.v} />}
      </span>
      <Chispa valores={valores} mejorEs={ind.mejorEs} />
      <span className="flex justify-between gap-2 text-[11px] text-feisen-texto-2">
        <span>{etiquetas[0]} a {ultimo ? etiquetas[ultimo.i] : etiquetas[etiquetas.length - 1]}</span>
        {cierre != null && <span className="tabular-nums">{etiquetaCierre} {formatearIndicador(cierre, ind.formato)}</span>}
      </span>
      <span className="text-[11px] text-feisen-texto-2 leading-snug">{ind.explica}</span>
    </div>
  )
}

const REJILLA_TARJETAS = 'grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3'

// `grupo` lo manda la pantalla, no esta vista: de él depende qué datos se piden, y los dos
// grupos piden cosas distintas (ver el comentario de `grupoInd` más arriba).
function VistaIndicadores({ grupo, onCambiarGrupo, datos, bancos, cargando, inv, resultado, deuda, onGuardarDeuda, historico, ano, anio, balAno }) {
  return (
    <div className="space-y-3">
      <SubPestanas valor={grupo} onCambiar={onCambiarGrupo} />
      {grupo === 'resultado'
        ? (ano ? <IndicadoresResultado ano={ano} anio={anio} /> : null)
        : <IndicadoresBalance datos={datos} bancos={bancos} cargando={cargando} inv={inv}
            resultado={resultado} deuda={deuda} onGuardarDeuda={onGuardarDeuda}
            historico={historico} balAno={balAno} />}
    </div>
  )
}

// ── LOS DEL BALANCE ──────────────────────────────────────────────────────────
function IndicadoresBalance({ datos, bancos, cargando, inv, resultado, deuda, onGuardarDeuda, historico, balAno }) {
  const inventario = useMemo(
    () => (inv.filas ? calcularInventario(inv.filas, inv.manual) : null),
    [inv.filas, inv.manual],
  )
  const b = useMemo(
    () => historico || calcularBalance(datos, bancos, inventario, resultado.listo ? resultado.valor : null, deuda),
    [historico, datos, bancos, inventario, resultado.listo, resultado.valor, deuda],
  )

  const alCierre = fechaLarga(datos.hasta)
  const c = b.corriente
  const invTotal = b.inventario?.total || 0
  const pasivoTotal = b.secciones.find(s => s.id === 'pasivo')?.total || 0
  const activoTotal = b.activo.total
  const deuda21 = b.secciones.find(s => s.id === 'pasivo')?.grupos.find(g => g.id === '21')?.total || 0

  // Las tarjetas salen de todos los meses del año, no solo del escogido
  const meses = balAno?.meses || []
  const etiquetas = meses.map(m => MES_CORTO[Number(m.slice(5, 7)) - 1])
  const series = useMemo(
    () => (balAno?.porMes ? calcularIndicadoresBalance(balAno.porMes, meses) : null),
    [balAno?.porMes, meses],
  )
  return (
    <div className="space-y-3">
      <div className={`bg-white border border-feisen-borde rounded-xl overflow-hidden ${cargando ? 'opacity-60' : ''}`}>
        <div className="px-4 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-feisen-texto">Indicadores del balance · Feisen y FC</span>
          <span className={`text-xs font-semibold rounded-md px-2 py-1 tabular-nums ${b.activo.sinDisponible
            ? 'bg-amber-50 text-amber-700' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
            {b.activo.sinDisponible ? 'Falta el disponible del mes' : `Total activo al ${alCierre}: ${millones(activoTotal)}`}
          </span>
        </div>

        {b.activo.sinDisponible && (
          <p className="mx-4 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
            <strong>Falta escribir los bancos de este mes.</strong> El disponible es activo corriente, así que
            mientras esté vacío los cuatro indicadores salen peor de lo que de verdad están. Se escriben en la
            pestaña <strong>Balance general</strong>, en el renglón del disponible.
          </p>
        )}

        {series ? (
          <div className={REJILLA_TARJETAS}>
            {series.map(f => (
              <TarjetaIndicador key={f.indicador.id} ind={f.indicador} valores={f.valores} etiquetas={etiquetas}
                cierre={null} etiquetaCierre="" />
            ))}
          </div>
        ) : (
          <div className="p-4">
            <Cargando texto={balAno?.actual ? `Armando el balance de ${nombreLargo(balAno.actual)}…` : 'Armando los balances del año…'} />
          </div>
        )}

        {/* De aquí salen los cuatro de arriba: estaba en el balance hasta el 19/11/2026 */}
        <Seccion titulo={`Corriente y no corriente · al ${alCierre}`}
          nota="Corriente es lo que se vuelve plata, o hay que pagar, dentro de los próximos doce meses. Esta división no está en Odoo: se arma clasificando cada cuenta, y es la que permite calcular los indicadores de arriba." />
        <div className={`${GRID_BAL} px-4 py-1.5 text-xs items-center`}>
          <span className="min-w-0">
            <span className="block text-feisen-texto">De la deuda financiera, ¿cuánto vence en doce meses?</span>
            <span className="block text-[11px] text-feisen-texto-2">
              sale de las tablas de amortización de los créditos y los leasings · hoy el grupo 21 son {pesos(deuda21)}
            </span>
          </span>
          <span className="hidden sm:block" /><span className="hidden sm:block" />
          <CasillaPesos key={`${datos.mes}-deuda-${deuda}`} alto valor={deuda} onGuardar={onGuardarDeuda} />
        </div>
        {c.sinDeuda && (
          <p className="mx-4 mb-3 mt-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
            <strong>Mientras no la escribas, toda la deuda financiera cuenta como no corriente.</strong> Es el
            supuesto prudente: no infla el pasivo de corto plazo con cuotas que a lo mejor vencen dentro de tres
            años. Pero la razón corriente que ves arriba está mejor de lo que de verdad es.
          </p>
        )}
        <TotalBalance soloTotal ceros nombre="Activo corriente" cifras={{ total: c.activoCorriente }} />
        <TotalBalance soloTotal ceros nombre="Activo no corriente" cifras={{ total: c.activoNoCorriente }} />
        <TotalBalance soloTotal ceros nombre="Pasivo corriente" cifras={{ total: c.pasivoCorriente }} />
        <TotalBalance soloTotal ceros nombre="Pasivo no corriente" cifras={{ total: c.pasivoNoCorriente }} />
        <TotalBalance soloTotal ceros destacado nombre="Capital de trabajo"
          nota="activo corriente menos pasivo corriente: lo que queda después de pagar lo que vence en doce meses"
          cifras={{ total: c.capitalTrabajo }} />
        <p className="px-4 py-2.5 text-xs text-feisen-texto-2 leading-relaxed">
          Las <strong>deudas de difícil cobro</strong> van como <strong>no corrientes</strong> y los
          <strong> anticipos de impuestos</strong> como <strong>corrientes</strong>. Las dos son decisión tuya: los
          anticipos el 19 de noviembre de 2026 y las deudas de difícil cobro el 20.
        </p>
      </div>

      {series && (
        <TablaIndicadores titulo="Los cuatro, mes a mes" filas={series} etiquetas={etiquetas}
          columnas={meses} cierre={null} etiquetaCierre="" definiciones={INDICADORES_BALANCE} />
      )}

      {balAno?.error && <p className="text-xs text-feisen-rojo bg-feisen-rojo-suave rounded-md px-3 py-2">{balAno.error}</p>}

      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        Las tarjetas van de enero en adelante; el bloque de corriente y no corriente, y las cifras que lo
        acompañan, se cortan al <strong>{alCierre}</strong>, el mes que escogiste arriba. Aquí no hay columna de
        año: un balance es una foto de un día, así que no existe "la razón corriente del año". El
        <strong> inventario que se resta en la prueba ácida</strong> son {pesos(invTotal)}. El
        <strong> endeudamiento</strong> compara el pasivo total ({pesos(pasivoTotal)}) contra el activo total
        ({pesos(activoTotal)}). Ninguno se divide por centro de costo, porque un balance tampoco.
      </p>
    </div>
  )
}

// ── LOS DEL ESTADO DE RESULTADOS ─────────────────────────────────────────────
function IndicadoresResultado({ ano, anio }) {
  const porMes = useMemo(() => ano.lista.map(mes => {
    if (hayHistorico(mes)) return { mes, listo: true, historico: true, calc: calcularMesHistorico(mes, null) }
    const d = ano.meses[mes]
    return {
      mes,
      listo: !!d && !d.fallo,
      fallo: !!d?.fallo,
      calc: d ? calcularMes({ pyg: d.pyg, compras: d.compras, hierro: d.hierro, nomina: d.nomina, manual: d.manual, centroId: null }) : null,
    }
  }), [ano.meses, ano.lista])

  const filas = useMemo(() => calcularIndicadoresPyg(porMes), [porMes])
  const listos = porMes.filter(x => x.listo)
  const etiquetas = porMes.map(x => MES_CORTO[Number(x.mes.slice(5, 7)) - 1])

  const sinManoObra = x => !!x.calc && x.calc.ingresoBase > 0 && !Math.round(x.calc.valorFila('mano_obra'))
  const mesesSinManoObra = listos.filter(sinManoObra)
  const mesEnCurso = hoyCol().slice(0, 7)

  if (!listos.length) {
    return (
      <div className="bg-white border border-feisen-borde rounded-xl p-4">
        <Cargando texto={`Trayendo el año mes por mes · vamos por ${nombreLargo(ano.actual || ano.lista[0])}…`} />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {ano.error && <p className="text-xs text-feisen-rojo bg-feisen-rojo-suave rounded-md px-3 py-2">{ano.error}</p>}

      <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-feisen-borde-suave flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-feisen-texto">Indicadores del estado de resultados · año {anio}</span>
          <span className="text-xs text-feisen-texto-2">
            la flecha dice para dónde se movió · <span className="text-emerald-600 font-semibold">verde</span> mejoró,
            <span className="text-feisen-rojo font-semibold"> rojo</span> empeoró
          </span>
        </div>
        <div className={REJILLA_TARJETAS}>
          {filas.map(f => (
            <TarjetaIndicador key={f.indicador.id} ind={f.indicador} valores={f.valores} etiquetas={etiquetas}
              cierre={f.ano} etiquetaCierre="Año"
              indiceAviso={porMes.findIndex(x => x.mes === mesEnCurso)} />
          ))}
        </div>
      </div>

      <TablaIndicadores titulo={`Los diez, mes a mes · ${anio}`} filas={filas} etiquetas={etiquetas}
        columnas={porMes.map(x => x.mes)} cierre="Año" etiquetaCierre="sobre el total"
        definiciones={INDICADORES_PYG} marcar={porMes} mesEnCurso={mesEnCurso} sinManoObra={sinManoObra} />

      {!!mesesSinManoObra.length && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-md px-3 py-2 leading-relaxed">
          {mesesSinManoObra.map(x => nombreLargo(x.mes)).join(', ')} {mesesSinManoObra.length === 1 ? 'no tiene' : 'no tienen'} mano
          de obra cargada, así que su margen sale mejor de lo que fue. Las flechas de esos meses y de los que vienen
          justo después no significan nada.
        </p>
      )}
      <p className="text-xs text-amber-800 bg-amber-50 rounded-md px-3 py-2 leading-relaxed">
        <strong>{nombreLargo(mesEnCurso)} va a mitad de camino</strong> y por eso engaña: todavía le faltan ventas por
        entrar, pero los gastos fijos del mes ya pesan casi completos. Su margen no se puede comparar con el de los
        meses cerrados, y su flecha no quiere decir que la cosa haya mejorado o empeorado.
      </p>
      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        Estos márgenes no van a dar exactamente iguales a los de la hoja <strong>INDICADORES</strong> de tu Excel, y
        no es un error de ninguno de los dos: ahí los ingresos dejan por fuera las <strong>ventas no
        operacionales</strong> y aquí entran, porque para nosotros también son plata que entró por vender. En enero,
        por ejemplo, son $4.465.500, y eso solo sube el margen bruto de 20,6 % a 21,6 %.
      </p>
      <p className="text-xs text-feisen-texto-2 leading-relaxed">
        <strong>La columna "Año" no es el promedio de los meses:</strong> es el indicador calculado sobre los totales
        del año, igual que en tu Excel. Es lo correcto, porque así cada mes pesa lo que vendió y no lo mismo que los
        demás. El <strong>margen neto</strong> de aquí sí descuenta los intereses y el 4x1000 de verdad (en tu Excel
        era un estimado, la utilidad operacional por 0,67), y va antes del impuesto de renta. Los indicadores salen
        del mismo cálculo que el P&amp;G: para ver de dónde sale cada cifra, vuelve a <strong>Estado de resultados</strong>.
      </p>
    </div>
  )
}

// ── LA TABLA MES A MES, LA MISMA PARA LOS DOS GRUPOS ─────────────────────────
function TablaIndicadores({ titulo, filas, etiquetas, columnas, cierre, etiquetaCierre, definiciones, marcar, mesEnCurso, sinManoObra }) {
  const marcado = i => {
    if (!marcar) return ''
    const x = marcar[i]
    if (!x) return ''
    if (x.mes === mesEnCurso) return 'curso'
    if (sinManoObra && sinManoObra(x)) return 'sin-mano'
    return ''
  }
  const porId = Object.fromEntries(filas.map(f => [f.indicador.id, f]))

  // Los meses nuevos quedan al final de la tabla y son los que más se miran, así que la tabla se abre
  // ya corrida hasta la derecha. Se vuelve a correr cuando cambia el número de meses.
  const caja = useRef(null)
  useEffect(() => {
    const el = caja.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [columnas.length, cierre])

  return (
    <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-feisen-borde-suave">
        <span className="text-sm font-semibold text-feisen-texto">{titulo}</span>
      </div>
      <p className="px-4 py-2 text-xs text-feisen-texto-2 border-b border-feisen-borde-suave">
        Abre en los meses más nuevos. Corre la tabla a los lados para ver los anteriores: con el dedo en
        el celular, y en el computador arrastrando la barra de abajo o con Shift y la rueda del mouse.
        La columna del indicador se queda quieta.
      </p>
      <div ref={caja} className="overflow-x-auto">
        <table className="w-full text-[13px] border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-20 bg-white text-left align-bottom px-3 py-1.5 min-w-[10rem] sm:min-w-[13rem] border-b border-r border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide text-feisen-texto-2">
                Indicador
              </th>
              {columnas.map((m, i) => {
                const marca = marcado(i)
                return (
                  <th key={m} className={`px-1.5 py-1.5 text-right align-bottom min-w-[5rem] border-b border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide ${marca ? 'bg-amber-50 text-amber-700' : 'text-feisen-texto-2'}`}>
                    {etiquetas[i]}
                    {marca === 'curso' && <span className="block text-[10px] font-medium normal-case">va a mitad</span>}
                    {marca === 'sin-mano' && <span className="block text-[10px] font-medium normal-case">sin mano de obra</span>}
                  </th>
                )
              })}
              {cierre && (
                <th className="px-1.5 py-1.5 text-right align-bottom min-w-[5.5rem] border-b border-l border-feisen-borde-suave bg-feisen-fondo text-[11px] font-semibold uppercase tracking-wide text-feisen-texto">
                  {cierre}
                  <span className="block text-[10px] font-medium normal-case text-feisen-texto-2">{etiquetaCierre}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {definiciones.map(item => {
              if (item.tipo === 'grupo') return (
                <tr key={`g-${item.nombre}`}>
                  <th scope="colgroup" className="sticky left-0 z-10 text-left px-3 pt-3.5 pb-1 bg-white border-r border-feisen-borde-suave text-[11px] font-semibold uppercase tracking-wide text-feisen-azul">
                    {item.nombre}
                  </th>
                  <td colSpan={columnas.length + (cierre ? 1 : 0)} className="bg-white" />
                </tr>
              )
              const f = porId[item.id]
              if (!f) return null
              return (
                <tr key={item.id}>
                  <th scope="row" className="sticky left-0 z-10 text-left px-3 py-1.5 border-t border-r border-feisen-borde-suave font-normal bg-white align-top text-feisen-texto">
                    {item.nombre}
                  </th>
                  {columnas.map((m, i) => (
                    <td key={m} className="px-1.5 py-1.5 text-right tabular-nums text-xs border-t border-feisen-borde-suave bg-white">
                      <span className={f.valores[i] != null && f.valores[i] < 0 ? 'text-feisen-rojo' : ''}>
                        {formatearIndicador(f.valores[i], item.formato)}
                      </span>
                      {i > 0 && <Flecha ind={item} v={f.valores[i]} vPrev={f.valores[i - 1]} />}
                    </td>
                  ))}
                  {cierre && (
                    <td className="px-1.5 py-1.5 text-right tabular-nums text-xs border-t border-l border-feisen-borde-suave bg-feisen-fondo font-semibold text-feisen-texto">
                      <span className={f.ano != null && f.ano < 0 ? 'text-feisen-rojo' : ''}>
                        {formatearIndicador(f.ano, item.formato)}
                      </span>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// La flechita de cada celda. **La flecha dice para dónde se movió la cifra y el color dice
// si eso fue bueno**, que es como se leen en todas partes. Importa en los renglones de
// costos: que "costos directos / ventas" baje es una mejora, así que ahí se ve una flecha
// hacia abajo pintada de verde. Si la flecha dijera "mejoró" se vería una flecha hacia
// arriba en una cifra que bajó, y eso confunde.
function Flecha({ ind, v, vPrev }) {
  const mejora = mejoraFrenteA(ind, v, vPrev)
  if (mejora == null || mejora === 0) return null
  const subio = v > vPrev
  const bien = mejora === 1
  return (
    <span className={`ml-0.5 text-[9px] align-middle ${bien ? 'text-emerald-600' : 'text-feisen-rojo'}`}
      title={`${subio ? 'subió' : 'bajó'} frente al mes anterior · ${bien ? 'mejoró' : 'empeoró'}`}>
      {subio ? '▲' : '▼'}
    </span>
  )
}


// ─────────────────────────────────────────────────────────────────────────────
// Piezas de la vista de un mes
// ─────────────────────────────────────────────────────────────────────────────

function Encabezado() {
  return (
    <div className="hidden sm:grid grid-cols-[1fr_repeat(3,8rem)_4.5rem] gap-3 px-4 py-2 border-b border-feisen-borde-suave text-xs font-semibold uppercase tracking-wide text-feisen-texto-2">
      <span>Concepto</span><span className="text-right">Feisen</span><span className="text-right">FC</span><span className="text-right">Total</span><span className="text-right">% ventas</span>
    </div>
  )
}

function Seccion({ titulo, nota }) {
  return (
    <div className="px-4 pt-4 pb-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-feisen-azul">{titulo}</span>
      {nota && <span className="block text-xs text-feisen-texto-2">{nota}</span>}
    </div>
  )
}

// Celda del análisis vertical
function Pct({ v }) {
  const base = useContext(BaseVertical)
  return <span className="hidden sm:block text-right tabular-nums text-xs text-feisen-texto-2">
    {base && v ? porcentaje(v, base) : ''}</span>
}

function Cifra({ v, fuerte }) {
  return <span className={`text-right tabular-nums ${fuerte ? 'font-semibold' : ''} ${v < 0 ? 'text-feisen-rojo' : 'text-feisen-texto'}`}>{v ? pesos(v) : '—'}</span>
}

// Nombre del centro dentro de la sección (vista consolidada)
function Subtitulo({ titulo }) {
  return <div className="px-4 pt-3 pb-1 border-t border-feisen-borde-suave text-sm font-semibold text-feisen-texto">{titulo}</div>
}

function Fila({ nombre, feisen, fc, detalle, abierto, onClick, sangria }) {
  const Icono = abierto ? ChevronDown : ChevronRight
  return (
    <div className="border-t border-feisen-borde-suave">
      <button type="button" onClick={onClick}
        className={`w-full ${GRID} px-4 py-2 text-sm items-center text-left hover:bg-feisen-fondo`}>
        <span className={`flex items-center gap-1 text-feisen-texto min-w-0 ${sangria ? 'pl-3' : ''}`}>
          <Icono size={14} className="text-gray-400 shrink-0" /><span className="truncate">{nombre}</span>
        </span>
        <span className="hidden sm:contents"><Cifra v={feisen} /><Cifra v={fc} /></span>
        <Cifra v={feisen + fc} fuerte />
        <Pct v={feisen + fc} />
      </button>
      {abierto && (
        <div className={`px-4 pb-2 space-y-1 ${sangria ? 'pl-11' : 'pl-8'}`}>
          {detalle.length === 0 ? <p className="text-xs text-feisen-texto-2">Sin movimiento en el mes.</p>
            : detalle.map((d, i) => (
              <div key={i} className="flex justify-between gap-3 text-xs text-feisen-texto-2">
                <span className="truncate">{d.emp} · {d.codigo} {d.cuenta} · {d.centro}</span>
                <span className="tabular-nums shrink-0">{pesos(d.valor)}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}

function Total({ nombre, feisen, fc, fuerte }) {
  return (
    <div className={`${GRID} px-4 py-2.5 bg-feisen-fondo border-y border-feisen-borde-suave text-sm ${fuerte ? 'font-semibold' : 'font-medium'}`}>
      <span className="text-feisen-texto">{nombre}</span>
      <span className="hidden sm:contents"><Cifra v={feisen} fuerte={fuerte} /><Cifra v={fc} fuerte={fuerte} /></span>
      <Cifra v={feisen + fc} fuerte />
      <Pct v={feisen + fc} />
    </div>
  )
}

// Renglón que solo tiene valor en la columna Total (transferencias, costos y gastos).
// `children` reemplaza la cifra (casilla a mano); `destacado` es para las utilidades.
function SoloTotal({ nombre, nota, valor, sangria, total, destacado, children }) {
  return (
    <div className={`${GRID} px-4 text-sm items-center ${destacado ? 'py-3 bg-feisen-azul-suave border-y border-feisen-borde font-semibold'
      : total ? 'py-2.5 bg-feisen-fondo border-y border-feisen-borde-suave font-semibold' : 'py-2 border-t border-feisen-borde-suave'}`}>
      <span className={`min-w-0 ${sangria ? 'pl-3' : ''}`}>
        <span className={`block ${destacado ? 'text-feisen-azul' : 'text-feisen-texto'}`}>{nombre}</span>
        {nota && <span className="block text-xs font-normal text-feisen-texto-2">{nota}</span>}
      </span>
      <span className="hidden sm:block" /><span className="hidden sm:block" />
      {children || <span className={`text-right tabular-nums ${valor < 0 ? 'text-feisen-rojo' : destacado ? 'text-feisen-azul' : 'text-feisen-texto'}`}>
        {valor != null ? pesos(valor) : '—'}</span>}
      <Pct v={valor || 0} />
    </div>
  )
}

// Casilla de pesos que guarda al salir del campo o con Enter.
// `alto` la deja de 44 px en celular, para las casillas de los bancos: son las que más se tocan
// con el dedo y las que no se pueden errar.
function CasillaPesos({ valor, auto, alto, onGuardar }) {
  const [texto, setTexto] = useState(valor != null ? Math.round(valor).toLocaleString('es-CO') : '')
  const guardar = () => {
    const limpio = texto.replace(/[^\d-]/g, '')
    if (limpio === String(Math.round(valor ?? NaN))) return
    if (limpio === '' && valor == null) return
    onGuardar(limpio)
  }
  return (
    <input inputMode="numeric" value={texto} placeholder={auto ? `$ ${Math.round(auto).toLocaleString('es-CO')}` : '$ escribe el valor'}
      onChange={e => setTexto(e.target.value)} onBlur={guardar} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      onFocus={e => e.target.select()}
      className={`w-full sm:w-32 justify-self-end text-right tabular-nums border border-feisen-borde rounded-lg px-2 bg-white focus:outline-none focus:ring-2 focus:ring-feisen-azul-suave
        ${alto ? 'min-h-[44px] sm:min-h-[36px] text-base sm:text-sm' : 'min-h-[36px]'}`} />
  )
}

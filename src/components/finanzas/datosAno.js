// ─────────────────────────────────────────────────────────────────────────────
// TRAER UN AÑO ENTERO DE EEFF (P&G y balance), mes por mes
//
// Vivía dentro de Eeff.jsx. Se sacó aquí el 11/12/2026, cuando el Inicio de gerencia
// estrenó su pestaña de Finanzas: las gráficas del Inicio y la pantalla de EEFF tienen
// que decir exactamente lo mismo, y la única forma de garantizarlo es que carguen y
// calculen con este mismo código. Aquí no hay ninguna cuenta nueva: `calcularMes`,
// `calcularMesHistorico`, `calcularBalance` y `calcularBalanceHistorico` siguen siendo
// los únicos que hacen cuentas.
//
// Los meses anteriores a octubre de 2026 salen del Excel de Angie y no cuestan red.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { hoyCol } from './comun'
import { calcularMes, calcularMesHistorico, hayHistorico, leerErpMes, leerOdooMes } from './calculoEeff'
import { CONCEPTO_DEUDA_CORRIENTE, calcularBalance } from './calculoBalance'
import { calcularInventario } from './inventarioBalance'
import { calcularBalanceHistorico, hayBalanceHistorico } from './balanceHistorico'

export const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const nombreLargo = mes => MES_LARGO[Number(mes.slice(5, 7)) - 1]
export const nombreCorto = mes => MES_CORTO[Number(mes.slice(5, 7)) - 1]

export const ultimoDia = mes => {
  const [a, m] = mes.split('-').map(Number)
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
}

// Trae el año mes por mes: una tanda de llamadas por mes, en fila, pintando lo que ya llegó.
// Lo que ya se pidió se guarda, así que cambiar el filtro de centro **no vuelve a pedir nada**:
// el reparto por centro se calcula con los mismos datos.
export function useAno(anio, activo) {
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

// El P&G ya calculado de cada mes del año, para la vista que se pida (consolidado o un
// centro). Es la misma forma que espera `calcularIndicadoresPyg`.
export function calculoPorMes(ano, centroId) {
  return ano.lista.map(mes => {
    if (hayHistorico(mes)) return { mes, listo: true, fallo: false, historico: true, calc: calcularMesHistorico(mes, centroId) }
    const d = ano.meses[mes]
    return {
      mes,
      listo: !!d && !d.fallo,
      fallo: !!d?.fallo,
      calc: d ? calcularMes({ pyg: d.pyg, compras: d.compras, hierro: d.hierro, nomina: d.nomina, manual: d.manual, centroId }) : null,
    }
  })
}

// El balance de varios meses a la vez, para el comparativo y el análisis horizontal.
//
// Cada mes necesita cuatro cosas: los saldos de Odoo cortados a fin de ese mes, el
// inventario del ERP cortado igual, las casillas que escribió Angie de ese mes, y el
// resultado del ejercicio acumulado hasta ahí.
export function useBalanceMeses(meses, activo) {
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
      } catch {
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

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { EncabezadoPagina, useAviso } from '../shared/ui'
import { Download, Trash2 } from '../shared/iconos'
import { Cargando, Error, botonPrincipal, botonSecundario, hoy, mensajeError, pesos } from './comun'

// Traer de Odoo FC (solo nivel 'todo'). Prueba de la fase 4 pedida por Angie el 17/12/2026: todo el historial de
// Odoo FC asiento por asiento, más las remisiones y compras pendientes, marcado para borrarlo de un golpe.
// Responde: ¿ya está todo lo de Odoo en el ERP y cuadra cuenta por cuenta?
// Lee Odoo con la función odoo-fc-historial (solo lectura) y escribe con conta_traer_*_odoo (ver
// supabase/migraciones/2026-12-17_traer_odoo_fc.sql). Si se corta, al volver a darle sigue donde iba.
const PAGINA = 200

// Las mismas equivalencias de la base (conta_cuenta_odoo), para comparar saldos
const EQUIVALE = { 111001: '11100101', 111003: '11100101', 111004: '11100101', 133003: '130500', 233506: '220500', 510510: '720511', 513504: '733505', 523500: '733505', 999999: '370500' }

const odoo = async cuerpo => {
  const { data, error } = await supabase.functions.invoke('odoo-fc-historial', { body: cuerpo })
  if (error || data?.error) throw new globalThis.Error(data?.error || error.message)
  return data
}
const rpc = async (nombre, args) => {
  const { data, error } = await supabase.rpc(nombre, args)
  if (error) throw new globalThis.Error(mensajeError(error))
  return data
}

export default function TraerOdoo() {
  const [aviso, avisar] = useAviso()
  const [estado, setEstado] = useState(null)
  const [error, setError] = useState('')
  const [paso, setPaso] = useState('')           // qué está haciendo ahora
  const [avance, setAvance] = useState(null)     // { hechos, total }
  const [comparacion, setComparacion] = useState(null)
  const [comparando, setComparando] = useState(false)
  const detener = useRef(false)

  const cargar = useCallback(async () => {
    const contar = q => q.then(r => r.count || 0)
    const [comprobantes, remisiones, compras, terceros] = await Promise.all([
      contar(supabase.from('conta_comprobantes').select('id', { count: 'exact', head: true }).eq('origen', 'odoo')),
      contar(supabase.from('ventas_remisiones').select('id', { count: 'exact', head: true }).not('odoo_nombre', 'is', null)),
      contar(supabase.from('conta_compras').select('id', { count: 'exact', head: true }).not('odoo_nombre', 'is', null)),
      contar(supabase.from('conta_odoo_terceros').select('odoo_id', { count: 'exact', head: true })),
    ])
    setEstado({ comprobantes, remisiones, compras, terceros })
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const traer = async () => {
    setError(''); detener.current = false; setComparacion(null)
    try {
      setPaso('Leyendo los contactos de Odoo…')
      const { fc, terceros } = await odoo({ accion: 'terceros' })
      for (let i = 0; i < terceros.length; i += PAGINA) {
        setAvance({ hechos: i, total: terceros.length })
        await rpc('conta_traer_terceros_odoo', { p_terceros: terceros.slice(i, i + PAGINA) })
      }

      setPaso('Contando los asientos de Odoo…')
      const resumen = await odoo({ accion: 'resumen' })
      const total = resumen.tipos.reduce((s, t) => s + t.__count, 0)
      // Sigue después del último asiento ya traído (en Odoo van en orden de id)
      const { data: ultimo } = await supabase.from('conta_comprobantes').select('odoo_id').eq('origen', 'odoo')
        .order('odoo_id', { ascending: false }).limit(1).maybeSingle()
      let desde = ultimo?.odoo_id || 0
      let hechos = estado?.comprobantes || 0
      const vacios = []
      setPaso('Trayendo los asientos…')
      while (desde !== null && !detener.current) {
        setAvance({ hechos, total })
        const pagina = await odoo({ accion: 'asientos', desde_id: desde, n: PAGINA })
        if (!pagina.asientos.length) break
        const r = await rpc('conta_traer_asientos_odoo', { p_asientos: pagina.asientos, p_fc: fc })
        hechos += r.traidos + r.vacios.length
        vacios.push(...r.vacios)
        desde = pagina.siguiente
      }
      if (detener.current) { setPaso(''); setAvance(null); await cargar(); avisar('Se detuvo: al volver a darle sigue donde iba'); return }

      setPaso('Trayendo lo pendiente por cobrar y por pagar…')
      setAvance(null)
      const { pendientes } = await odoo({ accion: 'pendientes' })
      const p = await rpc('conta_traer_pendientes_odoo', { p_pendientes: pendientes })
      setPaso('')
      await cargar()
      avisar(`Listo: ${p.remisiones} remisiones y ${p.compras} compras pendientes${vacios.length ? ` · ${vacios.length} asientos en cero no se trajeron` : ''}`)
      await comparar(resumen)
    } catch (e) {
      setError(`${e.message} Lo que alcanzó a entrar se queda; al volver a darle sigue donde iba.`)
      setPaso(''); setAvance(null); await cargar()
    }
  }

  // Saldo de cada cuenta en Odoo (llevado a la cuenta del ERP) contra el saldo en el ERP, solo de lo traído
  const comparar = async resumenYa => {
    setComparando(true); setError('')
    try {
      const resumen = resumenYa || await odoo({ accion: 'resumen' })
      const enOdoo = {}
      for (const c of resumen.cuentas) if (c.cuenta) {
        const k = EQUIVALE[c.cuenta] || c.cuenta
        enOdoo[k] = (enOdoo[k] || 0) + Number(c.saldo || 0)
      }
      const filas = await rpc('conta_balance_prueba', { p_desde: '2000-01-01', p_hasta: hoy() })
      const enErp = Object.fromEntries(filas.filter(f => f.acepta_movimiento).map(f => [f.codigo, { nombre: f.nombre, saldo: Number(f.saldo_final) }]))
      const codigos = [...new Set([...Object.keys(enOdoo), ...Object.keys(enErp).filter(k => enErp[k].saldo)])].sort()
      setComparacion(codigos.map(k => ({ codigo: k, nombre: enErp[k]?.nombre || '(no existe en el ERP)', odoo: Math.round(enOdoo[k] || 0), erp: Math.round(enErp[k]?.saldo || 0) })))
    } catch (e) { setError(e.message) }
    setComparando(false)
  }

  const borrar = async () => {
    if (!window.confirm('¿Borrar todo lo traído de Odoo FC? Se quitan los comprobantes OD, las remisiones y compras de Odoo y los terceros que se crearon. Lo hecho en el ERP no se toca.')) return
    setError(''); setPaso('Borrando lo traído de Odoo…'); setComparacion(null)
    try {
      const r = await rpc('conta_borrar_odoo', {})
      avisar(`Se borraron ${r.comprobantes} comprobantes y ${r.terceros} terceros traídos de Odoo`)
    } catch (e) { setError(e.message) }
    setPaso(''); await cargar()
  }

  const ocupado = !!paso
  const diferencias = comparacion?.filter(f => f.odoo !== f.erp) || []
  return (
    <div className="space-y-4">
      <EncabezadoPagina modulo="Contabilidad" titulo="Traer de Odoo FC"
        subtitulo="Prueba: todo el historial de Odoo FC entra como comprobantes OD, más lo pendiente por cobrar y por pagar. Se puede borrar de un golpe.">
        <button type="button" className={botonPrincipal} disabled={ocupado} onClick={traer}>
          <Download size={16} /> {estado?.comprobantes ? 'Traer lo que falta' : 'Traer de Odoo'}
        </button>
      </EncabezadoPagina>

      <Error mensaje={error} />

      {!estado ? <Cargando /> : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[['Comprobantes OD', estado.comprobantes], ['Terceros ligados', estado.terceros], ['Remisiones pendientes', estado.remisiones], ['Compras pendientes', estado.compras]].map(([t, n]) => (
            <div key={t} className="bg-white border border-feisen-borde rounded-xl p-4">
              <p className="text-xs uppercase tracking-wide text-feisen-texto-2">{t}</p>
              <p className="text-2xl font-semibold text-feisen-texto tabular-nums">{n.toLocaleString('es-CO')}</p>
            </div>
          ))}
        </div>
      )}

      {ocupado && (
        <div className="bg-white border border-feisen-borde rounded-xl p-4 space-y-2">
          <p className="text-sm text-feisen-texto">{paso}</p>
          {avance && (
            <>
              <div className="h-1.5 bg-feisen-fondo rounded-full overflow-hidden">
                <div className="h-full bg-feisen-azul" style={{ width: `${Math.min(100, (avance.hechos / Math.max(avance.total, 1)) * 100)}%` }} />
              </div>
              <p className="text-xs text-feisen-texto-2 tabular-nums">{avance.hechos.toLocaleString('es-CO')} de {avance.total.toLocaleString('es-CO')} · no cierres esta pestaña</p>
            </>
          )}
          {paso.startsWith('Trayendo los asientos') && (
            <button type="button" className="text-sm font-medium text-feisen-azul" onClick={() => { detener.current = true }}>Detener</button>
          )}
        </div>
      )}

      {estado?.comprobantes > 0 && !ocupado && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={botonSecundario} disabled={comparando} onClick={() => comparar()}>{comparando ? 'Comparando…' : 'Comparar con Odoo'}</button>
          <button type="button" className={botonSecundario} onClick={borrar}><Trash2 size={16} /> Borrar lo traído</button>
        </div>
      )}

      {comparacion && (
        <div className="bg-white border border-feisen-borde rounded-xl overflow-hidden">
          <p className="px-4 py-3 text-sm border-b border-feisen-borde-suave">
            {diferencias.length ? `${diferencias.length} cuentas no cuadran con Odoo.` : 'Todas las cuentas cuadran con Odoo, peso a peso.'}
            <span className="text-feisen-texto-2"> Saldo a hoy; lo hecho en el ERP después también cuenta.</span>
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs uppercase tracking-wide text-feisen-texto-2 text-left">
                <th className="px-4 py-2 font-medium">Cuenta</th><th className="px-4 py-2 font-medium text-right">Odoo</th>
                <th className="px-4 py-2 font-medium text-right">ERP</th><th className="px-4 py-2 font-medium text-right">Diferencia</th>
              </tr></thead>
              <tbody className="divide-y divide-feisen-borde-suave">
                {comparacion.map(f => (
                  <tr key={f.codigo}>
                    <td className="px-4 py-2 whitespace-nowrap"><span className="tabular-nums text-feisen-texto-2">{f.codigo}</span> {f.nombre}</td>
                    <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{pesos(f.odoo)}</td>
                    <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{pesos(f.erp)}</td>
                    <td className={`px-4 py-2 text-right tabular-nums whitespace-nowrap ${f.odoo !== f.erp ? 'text-feisen-rojo font-medium' : 'text-feisen-texto-2'}`}>{f.odoo === f.erp ? '—' : pesos(f.erp - f.odoo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {aviso}
    </div>
  )
}

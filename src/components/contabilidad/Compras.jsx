import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { Paperclip } from '../shared/iconos'
import { hoy, mensajeError, pesos, usePermisoConta } from './comun'
import ListaFina from './ListaFina'
import { numeroCP, redondear } from './comunCompras'
import { CAMPOS_CRUCES, crucesDe, sumaCruces } from './comunCruces'
import { sumar } from '../ventas/comun'
import { BotonRegistro, useAlVolver } from './VentanaRegistro'

// ¿Qué ha comprado FC, qué falta por pagar y qué compras están sin soporte?
export const CAMPOS_COMPRA = `*, proveedor:conta_terceros(nombre, numero_documento, dv), conta_compra_lineas(*, cuenta:conta_cuentas(codigo, nombre)), conta_egreso_aplicaciones(id, valor, egreso:conta_egresos(id, numero, fecha, estado, valor)), ${CAMPOS_CRUCES}`
export const conSaldo = c => {
  const pagos = c.conta_egreso_aplicaciones.filter(a => a.egreso?.estado === 'contabilizado')
  return { ...c, pagos, cruces: crucesDe(c), saldo: c.estado === 'anulada' ? 0 : redondear(Number(c.total) - Number(c.odoo_pagado || 0) - sumaCruces(c) - pagos.reduce((s, a) => s + Number(a.valor), 0)) }
}
export const vencida = c => c.saldo > 0 && c.vence < hoy()
const FILTROS = [
  ['deben', 'Por pagar', c => c.saldo > 0],
  ['vencidas', 'Vencidas', vencida],
  ['soporte', 'Sin soporte', c => c.estado === 'contabilizada' && !c.soporte_path],
  ['anuladas', 'Anuladas', c => c.estado === 'anulada'],
]
const queFue = c => { const l = [...c.conta_compra_lineas].sort((a, b) => a.orden - b.orden); return `${l[0]?.descripcion === 'Genérico' ? l[0]?.cuenta?.nombre : l[0]?.descripcion}${l.length > 1 ? ` y ${l.length - 1} más` : ''}` }

export default function Compras() {
  const { registra } = usePermisoConta()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_compras').select(CAMPOS_COMPRA).order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(conSaldo)); setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Proveedores" titulo="Compras" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Proveedor, producto o factura"
        accion={registra && <BotonRegistro a="/contabilidad/compras/nueva">Registrar compra</BotonRegistro>}
        buscarEn={c => `${numeroCP(c.numero, c.odoo_nombre)} ${c.proveedor?.nombre || ''} ${c.factura || ''} ${c.notas || ''} ${c.conta_compra_lineas.map(l => `${l.descripcion} ${l.cuenta?.nombre}`).join(' ')}`}
        columnas={{ persona: 'Proveedor', detalle: 'Qué se compró', ultima: 'Por pagar' }} enlace={c => `/contabilidad/compras/${c.id}`}
        resumen={l => { const vivas = l.filter(c => c.estado === 'contabilizada'); return [pesos(sumar(vivas, 'total')), `por pagar ${pesos(sumar(vivas, 'saldo'))}`] }}
        fila={c => ({ numero: numeroCP(c.numero, c.odoo_nombre), persona: c.proveedor?.nombre, detalle: queFue(c), valor: c.total, apagada: c.estado === 'anulada',
          marca: c.soporte_path && <Paperclip size={12} className="inline ml-1.5 text-gray-400" aria-label="Con soporte" />,
          ultima: c.estado === 'anulada' ? { texto: 'Anulada' } : c.saldo > 0 ? { texto: pesos(c.saldo), movil: vencida(c) ? 'Vencida' : 'Se debe', tono: vencida(c) && 'rojo' } : { texto: 'Pagada', tono: 'gris' } })}
        sinCoincidencias="Ninguna compra coincide con lo que filtraste."
        vacio="Todavía no hay compras. Regístralas con «Registrar compra»: proveedor, cuenta, valor y cómo se pagó." />
    </div>
  )
}

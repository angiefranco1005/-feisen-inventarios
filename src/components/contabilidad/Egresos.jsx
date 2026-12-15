import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { mensajeError, pesos, usePermisoConta } from './comun'
import ListaFina from './ListaFina'
import { numeroCE, redondear } from './comunCompras'
import { sumar } from '../ventas/comun'
import { BotonRegistro, useAlVolver } from './VentanaRegistro'

// ¿Qué se les ha pagado a los proveedores y de dónde salió? Lo que no pagó una compra queda como anticipo.
const FILTROS = [
  ['anticipo', 'Con anticipo', e => e.estado === 'contabilizado' && e.disponible > 0],
  ['anulados', 'Anulados', e => e.estado === 'anulado'],
]

export default function Egresos() {
  const { registra } = usePermisoConta()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('conta_egresos')
      .select('*, proveedor:conta_terceros(nombre), cuenta:conta_cuentas(nombre), conta_egreso_aplicaciones(valor)')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(e => ({ ...e, disponible: redondear(Number(e.valor) - e.conta_egreso_aplicaciones.reduce((s, a) => s + Number(a.valor), 0)) })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Proveedores" titulo="Pagos a proveedores" todas="Todos" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número, proveedor o banco"
        accion={registra && <BotonRegistro a="/contabilidad/pagos/nuevo">Nuevo pago</BotonRegistro>}
        buscarEn={x => `${numeroCE(x.numero)} ${x.proveedor?.nombre || ''} ${x.cuenta?.nombre || ''} ${x.notas || ''}`}
        columnas={{ persona: 'Proveedor', detalle: 'Salió de', ultima: 'Anticipo' }} enlace={x => `/contabilidad/pagos/${x.id}`}
        resumen={l => { const vivos = l.filter(x => x.estado === 'contabilizado'), libre = sumar(vivos, 'disponible'); return [pesos(sumar(vivos, 'valor')), ...(libre > 0 ? [`en anticipos ${pesos(libre)}`] : [])] }}
        fila={x => ({ numero: numeroCE(x.numero), persona: x.proveedor?.nombre, detalle: x.cuenta?.nombre, valor: x.valor, apagada: x.estado === 'anulado',
          ultima: x.estado === 'anulado' ? { texto: 'Anulado' } : x.disponible > 0 ? { texto: pesos(x.disponible), movil: 'Anticipo' } : { texto: 'Aplicado', tono: 'gris' } })}
        sinCoincidencias="Ningún pago coincide con lo que filtraste."
        vacio="Todavía no hay pagos. Salen solos al registrar una compra pagada; también puedes hacer uno con «Nuevo pago»." />
    </div>
  )
}

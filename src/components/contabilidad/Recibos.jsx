import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { mensajeError, pesos, usePermisoConta } from './comun'
import ListaFina from './ListaFina'
import { sumar, numeroRC } from '../ventas/comun'
import { BotonRegistro, useAlVolver } from './VentanaRegistro'

// ¿Qué han pagado los clientes? Lo que no se aplicó a una remisión queda como saldo a favor.
const FILTROS = [
  ['favor', 'Con saldo a favor', r => r.estado === 'contabilizado' && r.disponible > 0],
  ['anulados', 'Anulados', r => r.estado === 'anulado'],
]

export default function Recibos() {
  const { registra } = usePermisoConta()
  const [filas, setFilas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('ventas_recibos')
      .select('*, cliente:conta_terceros(nombre), cuenta:conta_cuentas(nombre), ventas_recibo_aplicaciones(valor)')
      .order('numero', { ascending: false }).range(d, h))
    setError(error ? mensajeError(error) : '')
    setFilas((data || []).map(r => ({ ...r, disponible: Math.round((Number(r.valor) - r.ventas_recibo_aplicaciones.reduce((s, a) => s + Number(a.valor), 0)) * 100) / 100 })))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])
  useAlVolver(cargar)

  return (
    <div className="space-y-4">
      <ListaFina modulo="Contabilidad › Clientes" titulo="Recibos de caja" todas="Todos" filas={filas} cargando={cargando} error={error} filtros={FILTROS} placeholder="Número, cliente o nota"
        accion={registra && <BotonRegistro a="/contabilidad/recibos/nuevo">Nuevo recibo</BotonRegistro>}
        buscarEn={x => `${numeroRC(x.numero)} ${x.numero} ${x.cliente?.nombre || ''} ${x.notas || ''}`}
        columnas={{ persona: 'Cliente', detalle: 'Entró a', ultima: 'Saldo a favor' }} enlace={x => `/contabilidad/recibos/${x.id}`}
        resumen={l => { const vivos = l.filter(x => x.estado === 'contabilizado'), libre = sumar(vivos, 'disponible'); return [pesos(sumar(vivos, 'valor')), ...(libre > 0 ? [`saldo a favor ${pesos(libre)}`] : [])] }}
        fila={x => ({ numero: numeroRC(x.numero), persona: x.cliente?.nombre, detalle: x.cuenta?.nombre, valor: x.valor, apagada: x.estado === 'anulado',
          ultima: x.estado === 'anulado' ? { texto: 'Anulado' } : x.disponible > 0 ? { texto: pesos(x.disponible), movil: 'A favor' } : { texto: 'Aplicado', tono: 'gris' } })}
        sinCoincidencias="Ningún recibo coincide con lo que filtraste."
        vacio="Todavía no hay recibos. Cuando un cliente pague, regístralo con «Nuevo recibo» y baja lo que debe." />
    </div>
  )
}

import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Cargando, Error as Aviso, campo, fechaCorta, formatoEntrada, hoy, leerPesos, mensajeError, pesos } from './comun'
import { numeroCP, redondear } from './comunCompras'
import { AsientoCruce, numeroCR } from './comunCruces'
import Reparto, { cuentasReparto, repartir } from './Reparto'
import { Campo } from './VentanaRegistro'
import FormatoDocumento, { CAMPOS_PERSONA, Persona, Resumen, Tarjeta, alRegistrar, botonAncho, useProximo } from './FormatoDocumento'
import { numeroRM } from '../ventas/comun'

const AYUDA = 'Marca lo que entra en el cruce. Para cruzar solo una parte, cambia el valor de «Se aplica».'
const total = l => redondear(l.reduce((s, x) => s + Number(x.saldo), 0))

// Cruce nuevo (?contacto=id): viene con lo máximo que se puede cruzar, empezando por lo que vence primero.
export default function NuevoCruce() {
  const [params] = useSearchParams()
  const id = params.get('contacto')
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [proximo] = useProximo('CR')
  useEffect(() => {
    let vivo = true
    setD(null); setError('')
    if (!id) { setError('Entra al contacto con el que quieres cruzar y usa «Cruzar cuentas».'); return }
    const pendientes = vista => supabase.from(vista).select('*').eq('tercero_id', id).gt('saldo', 0).order('vence').order('numero')
    Promise.all([supabase.from('conta_terceros').select(CAMPOS_PERSONA).eq('id', id).maybeSingle(), pendientes('ventas_cartera'), pendientes('conta_por_pagar')]).then(([t, rm, cp]) => {
      if (!vivo) return
      const e = t.error || rm.error || cp.error
      if (e) setError(mensajeError(e))
      else if (!t.data) setError('Este contacto no existe.')
      else if (!rm.data.length || !cp.data.length) setError(`No hay nada para cruzar con ${t.data.nombre}: ${rm.data.length ? 'no le debemos ninguna compra' : 'no nos debe ninguna remisión'}.`)
      else setD({ tercero: t.data, rm: rm.data, cp: cp.data })
    })
    return () => { vivo = false }
  }, [id])
  const formato = { volver: id ? `/contactos/${id}` : '/contactos', lista: d?.tercero.nombre || 'Contactos', nuevo: { tipo: 'Cruce de cuentas nuevo', probable: proximo && numeroCR(proximo) } }
  if (!d) return <FormatoDocumento {...formato}>{error ? <Aviso mensaje={error} /> : <Cargando />}</FormatoDocumento>
  return <Formulario key={id} id={id} {...d} formato={formato} />
}

function Formulario({ id, tercero, rm: RM, cp: CP, formato }) {
  const navigate = useNavigate()
  const nosDebe = total(RM), leDebemos = total(CP), maximo = Math.min(nosDebe, leDebemos)
  const [valor, setValor] = useState(formatoEntrada(maximo))
  const [fecha, setFecha] = useState(hoy())
  const [notas, setNotas] = useState('')
  const [rm, setRm] = useState(() => repartir(maximo, RM))
  const [cp, setCp] = useState(() => repartir(maximo, CP))
  const [error, setError] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  const v = leerPesos(valor), a = cuentasReparto(v, RM, rm), b = cuentasReparto(v, CP, cp)
  const posterior = [...RM.filter(x => leerPesos(rm[x.id]) > 0).map(x => [x, numeroRM]), ...CP.filter(x => leerPesos(cp[x.id]) > 0).map(x => [x, numeroCP])].find(([x]) => x.fecha > fecha)
  const falta = v <= 0 ? 'Escribe cuánto se cruza.' : v > maximo ? `Lo máximo que se puede cruzar es ${pesos(maximo)}.`
    : a.pasada ? `A la ${numeroRM(a.pasada.numero, a.pasada.odoo_nombre)} le pusiste más de lo que debe.` : b.pasada ? `A la ${numeroCP(b.pasada.numero, b.pasada.odoo_nombre)} le pusiste más de lo que se debe.`
      : a.sobra ? `Las remisiones suman ${pesos(a.suma)} y el cruce es de ${pesos(v)}.` : b.sobra ? `Las compras suman ${pesos(b.suma)} y el cruce es de ${pesos(v)}.`
        : !fecha ? 'Escribe la fecha.' : fecha > hoy() ? 'La fecha no puede ser futura.' : posterior ? `La ${posterior[1](posterior[0].numero, posterior[0].odoo_nombre)} es del ${fechaCorta(posterior[0].fecha)}: el cruce no puede ser anterior.` : ''
  const cambiarValor = texto => { const n = leerPesos(texto); setValor(texto); setRm(repartir(n, RM)); setCp(repartir(n, CP)) }
  const lista = (docs, aplicado) => docs.map(x => ({ id: x.id, valor: leerPesos(aplicado[x.id]) })).filter(x => x.valor > 0)

  const guardar = async () => {
    setTrabajando(true); setError('')
    const { data, error } = await supabase.rpc('conta_registrar_cruce', { p_tercero: id, p_fecha: fecha, p_remisiones: lista(RM, rm), p_compras: lista(CP, cp), p_notas: notas })
    if (error) { setTrabajando(false); setError(mensajeError(error)); return }
    navigate(`/contabilidad/cruces/${data}`, alRegistrar('quedó contabilizado. Descarga el acta para que la firmen.', { probable: formato.nuevo.probable }))
  }

  return (
    <FormatoDocumento {...formato} persona={tercero.nombre} etapas={[['Cruzado', 'Al registrar', false], ['Acta', 'Para firmar', false]]} lateral={
      <Resumen titulo="Valor del cruce" valor={v} datos={[['Nos debe', pesos(nosDebe)], ['Le debemos', pesos(leDebemos)], ['Nos queda debiendo', pesos(Math.max(nosDebe - v, 0))], ['Le quedamos debiendo', pesos(Math.max(leDebemos - v, 0))]]}>
        <Aviso mensaje={error} />
        <p className={`text-xs ${falta ? 'text-feisen-rojo' : 'text-feisen-texto-2'}`}>{falta || 'Los dos lados cuadran.'}</p>
        <button type="button" className={botonAncho} disabled={!!falta || trabajando} onClick={guardar}>{trabajando ? 'Un momento…' : 'Registrar cruce'}</button>
        <p className="text-xs text-feisen-texto-2">No mueve bancos: baja lo que nos debe y lo que le debemos.</p>
      </Resumen>}>
      <Tarjeta className="space-y-4">
        <Persona titulo="Cliente y proveedor" nombre={tercero.nombre} tercero={tercero} />
        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-feisen-borde-suave">
          <Campo titulo="Valor del cruce"><input className={`${campo} text-right tabular-nums`} inputMode="decimal" value={valor} onChange={e => cambiarValor(e.target.value)} onBlur={() => setValor(formatoEntrada(v))} /></Campo>
          <Campo titulo="Fecha"><input type="date" className={campo} max={hoy()} value={fecha} onChange={e => setFecha(e.target.value)} /></Campo>
          <Campo titulo="Notas" className="col-span-2"><input className={campo} value={notas} placeholder="Quién lo acordó, correo del…" onChange={e => setNotas(e.target.value)} /></Campo>
        </div>
      </Tarjeta>
      <Reparto titulo="Remisiones que nos debe" ayuda={AYUDA} numero={numeroRM} pendientes={RM} aplicado={rm} onCambiar={setRm} valor={v} tope={v} />
      <Reparto titulo="Compras que le debemos" ayuda={AYUDA} numero={numeroCP} pendientes={CP} aplicado={cp} onCambiar={setCp} valor={v} tope={v} />
      <AsientoCruce valor={v} />
    </FormatoDocumento>
  )
}

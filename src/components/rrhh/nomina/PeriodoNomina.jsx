import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../contexts/AuthContext'
import { exportarNominaQuincena } from '../../../utils/exportExcel'
import Spinner from '../../shared/Spinner'
import Alerta from '../../shared/Alerta'
import Modal from '../../shared/Modal'
import { ArrowLeft, Download, Lock, Unlock, ChevronRight, UserPlus, Search, AlertTriangle, FileText, Fingerprint, CalendarRange, CheckCircle2, Mail, MailX, Send, WhatsApp } from '../../shared/iconos'
import * as E from '../estilos'
import { nombreCompleto, iniciales, formatoPesos, urlsFirmadas, BUCKET_RRHH, CENTROS_COSTO, centroCostoLabel } from '../catalogosRRHH'
import { MODALIDADES, diasLaborales, calcularTotales, totalesGuardados } from './nominaCalculo'
import HuelleroQuincena from './HuelleroQuincena'
import { generarDesprendibles, desprendibleBase64, nombreArchivoDesprendible } from '../../../utils/desprendiblePagoPDF'
import { nombreQuincena, contextoQuincena, liquidacionSugerida, cambiarQuincena, rangoQuincena, CAMPOS_PAGO_EMPLEADO, huelleroDeQuincena, cambiosPorHuellero } from './nominaQuincena'

// Envío de desprendibles por correo y WhatsApp: apagado por ahora (solo descarga)
const ENVIO_DESPRENDIBLES = false

// Planilla de una quincena: todas las personas con lo que se les paga
export default function PeriodoNomina() {
  const { periodoId } = useParams()
  const navigate = useNavigate()
  const { perfil, esAdmin } = useAuth()
  const [periodo,   setPeriodo]   = useState(null)
  const [liqs,      setLiqs]      = useState([])
  const [piezas,    setPiezas]    = useState([])
  const [empleados, setEmpleados] = useState([])
  const [fotos,     setFotos]     = useState({})
  const [cargando,  setCargando]  = useState(true)
  const [msg,       setMsg]       = useState(null)
  const [fMod,      setFMod]      = useState('')
  const [fCentro,   setFCentro]   = useState('')   // centro de costo ('' = todos, '_' = sin centro)
  const [busqueda,  setBusqueda]  = useState('')
  const [agregar,   setAgregar]   = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [editFechas, setEditFechas] = useState(null)   // { anio, mes, quincena } mientras se edita
  const [envio,      setEnvio]      = useState(null)   // { hechos, total, errores[] } mientras se envían correos

  useEffect(() => { cargar() }, [periodoId])

  async function cargar() {
    setCargando(true)
    const [{ data: p, error }, { data: ls }, { data: emps }] = await Promise.all([
      supabase.from('nomina_periodos').select('*').eq('id', periodoId).single(),
      supabase.from('nomina_liquidaciones').select('*').eq('periodo_id', periodoId),
      supabase.from('empleados').select(CAMPOS_PAGO_EMPLEADO).order('nombres'),
    ])
    if (error) { setMsg({ tipo: 'error', texto: error.message }); setCargando(false); return }
    const ids = (ls || []).map(l => l.id)
    const { data: pz } = ids.length
      ? await supabase.from('nomina_piezas').select('liquidacion_id, descripcion, cantidad, valor_unitario').in('liquidacion_id', ids)
      : { data: [] }
    setPeriodo(p)
    // Totales con la regla vigente del subsidio de seguridad social (informativo):
    // las quincenas anteriores al 2026-12-11 tienen el subsidio dentro del devengado guardado
    setLiqs((ls || []).map(l => ({ ...l, ...totalesGuardados(l) })))
    setPiezas(pz || [])
    setEmpleados(emps || [])
    setFotos(await urlsFirmadas((emps || []).map(e => e.foto_path)))
    setCargando(false)
  }

  const empPorId = useMemo(() => new Map(empleados.map(e => [e.id, e])), [empleados])
  // Centro de costo de una liquidación; las creadas antes de existir el campo toman el de la ficha
  // (un valor que no esté en el catálogo cuenta como "sin centro", para que nadie se salga del resumen)
  const centroDe = (l) => {
    const v = l.centro_costo || empPorId.get(l.empleado_id)?.centro_costo || null
    return CENTROS_COSTO.some(c => c.value === v) ? v : null
  }
  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return liqs
      .map(l => ({ ...l, emp: empPorId.get(l.empleado_id), centro: centroDe(l) }))
      .filter(l => (!fMod || l.modalidad === fMod) && (!fCentro || (l.centro || '_') === fCentro)
        && (!q || nombreCompleto(l.emp).toLowerCase().includes(q)))
      .sort((a, b) => nombreCompleto(a.emp).localeCompare(nombreCompleto(b.emp)))
  }, [liqs, empPorId, fMod, fCentro, busqueda])

  // Totales por centro de costo (sobre toda la quincena, sin filtros)
  const porCentro = useMemo(() => {
    const filasC = [...CENTROS_COSTO.map(c => c.value), '']
      .map(v => {
        const ls = liqs.filter(l => (centroDe(l) || '') === v)
        return { value: v, label: centroCostoLabel(v), personas: ls.length, devengado: suma(ls, 'total_devengado'), subsidio: suma(ls, 'subsidio_ss'), deducciones: suma(ls, 'total_deducciones'), neto: suma(ls, 'neto') }
      })
    return filasC.filter(f => f.value || f.personas)
  }, [liqs, empPorId])

  function suma(lista, k) { return lista.reduce((t, l) => t + (Number(l[k]) || 0), 0) }
  // borrador → cerrada (RRHH) → aprobada (gerencia). Cerrada o aprobada = solo lectura.
  const cerrada = !!periodo && periodo.estado !== 'borrador'
  const aprobada = periodo?.estado === 'aprobada'
  const correoDe = (e) => (e?.email_corporativo || e?.email_personal || '').trim()
  // Celular para wa.me: solo dígitos y con el indicativo 57 si viene como celular colombiano de 10 dígitos
  const whatsappDe = (e) => {
    const d = (e?.celular || '').replace(/\D/g, '')
    if (/^3\d{9}$/.test(d)) return `57${d}`
    return /^\d{11,15}$/.test(d) ? d : ''
  }
  const fuera = empleados.filter(e => e.estado !== 'retirado' && !liqs.some(l => l.empleado_id === e.id))

  async function cambiarEstado() {
    const cerrar = periodo.estado === 'borrador'
    if (!window.confirm(cerrar
      ? '¿Cerrar la quincena? Ya no se podrá editar (se puede reabrir después).'
      : '¿Reabrir la quincena para hacer cambios?')) return
    const { data, error } = await supabase.from('nomina_periodos')
      .update(cerrar ? { estado: 'cerrada', cerrada_por: perfil?.id, cerrada_en: new Date().toISOString() } : { estado: 'borrador', cerrada_por: null, cerrada_en: null })
      .eq('id', periodoId).select('*').single()
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    setPeriodo(data)
  }

  // ── Aprobación de gerencia y envío de desprendibles ──
  // Por ahora los desprendibles solo se descargan (pedido de Angie, 2026-11-17): aprobar no
  // envía correos y no se muestran los botones de correo ni WhatsApp. El código del envío
  // queda listo; para activarlo, ENVIO_DESPRENDIBLES = true (y configurar Resend, ver OBSERVACIONES).
  async function aprobarYEnviar() {
    if (!ENVIO_DESPRENDIBLES) {
      if (!window.confirm(`¿Aprobar la nómina ${nombreQuincena(periodo).toLowerCase()}?\n\nDespués de aprobada, nadie de RRHH puede modificarla.`)) return
      setMsg(null)
      const { data, error } = await supabase.from('nomina_periodos')
        .update({ estado: 'aprobada', aprobada_por: perfil?.id, aprobada_en: new Date().toISOString() })
        .eq('id', periodoId).select('*').single()
      if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
      setPeriodo(data)
      return
    }
    const conCorreo = liqs.filter(l => correoDe(empPorId.get(l.empleado_id)))
    const sinCorreo = liqs.filter(l => !correoDe(empPorId.get(l.empleado_id)))
    if (!window.confirm(`¿Aprobar la nómina ${nombreQuincena(periodo).toLowerCase()}?\n\n`
      + `Se enviará el desprendible por correo a ${conCorreo.length} persona${conCorreo.length === 1 ? '' : 's'}.`
      + (sinCorreo.length ? `\n${sinCorreo.length} no tiene${sinCorreo.length === 1 ? '' : 'n'} correo en la ficha: ${sinCorreo.map(l => nombreCompleto(empPorId.get(l.empleado_id))).join(', ')}.` : '')
      + '\n\nDespués de aprobada, nadie de RRHH puede modificarla.')) return
    setMsg(null)
    const { data, error } = await supabase.from('nomina_periodos')
      .update({ estado: 'aprobada', aprobada_por: perfil?.id, aprobada_en: new Date().toISOString() })
      .eq('id', periodoId).select('*').single()
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    setPeriodo(data)
    await enviarDesprendibles(conCorreo.filter(l => !l.email_enviado_en), data)
  }

  async function desaprobar() {
    if (!window.confirm(`¿Quitar la aprobación? La quincena vuelve a "cerrada" y RRHH podrá reabrirla.${ENVIO_DESPRENDIBLES ? ' Los correos ya enviados no se recuperan.' : ''}`)) return
    const { data, error } = await supabase.from('nomina_periodos')
      .update({ estado: 'cerrada', aprobada_por: null, aprobada_en: null }).eq('id', periodoId).select('*').single()
    if (error) { setMsg({ tipo: 'error', texto: error.message }); return }
    setPeriodo(data)
  }

  // Envía uno por uno (cada correo lleva su PDF) y deja el estado en cada liquidación
  async function enviarDesprendibles(lista, per = periodo) {
    if (!lista.length) { setMsg({ tipo: 'info', texto: 'No hay desprendibles pendientes por enviar.' }); return }
    const { data: pzs } = await supabase.from('nomina_piezas').select('liquidacion_id, descripcion, cantidad, valor_unitario').in('liquidacion_id', lista.map(l => l.id))
    const errores = []
    setEnvio({ hechos: 0, total: lista.length, errores })
    for (const [i, l] of lista.entries()) {
      const emp = empPorId.get(l.empleado_id)
      const doc = {
        ...l, nombre: nombreCompleto(emp), documento: `${emp?.tipo_documento || ''} ${emp?.numero_documento || ''}`.trim(),
        cargo: emp?.cargo, area: emp?.area, tipo_contrato: emp?.tipo_contrato, piezas: (pzs || []).filter(p => p.liquidacion_id === l.id),
      }
      try {
        const { error } = await supabase.functions.invoke('enviar-desprendible', {
          body: {
            liquidacion_id: l.id, para: correoDe(emp), nombre: doc.nombre, periodo: nombreQuincena(per),
            pdf_base64: desprendibleBase64(doc, nombreQuincena(per)), nombre_archivo: nombreArchivoDesprendible(doc, per),
          },
        })
        if (error) {
          let detalle = error.message
          try { detalle = (await error.context?.json())?.error || detalle } catch { /* sin detalle */ }
          throw new Error(detalle)
        }
      } catch (err) {
        errores.push(`${doc.nombre}: ${err.message}`)
      }
      setEnvio({ hechos: i + 1, total: lista.length, errores })
    }
    setEnvio(null)
    setMsg(errores.length
      ? { tipo: 'error', texto: `Se enviaron ${lista.length - errores.length} de ${lista.length}. Fallaron: ${errores.join(' · ')}` }
      : { tipo: 'exito', texto: `Se enviaron los ${lista.length} desprendibles por correo.` })
    await cargar()
  }

  // WhatsApp (pedido de Angie, 2026-11-04): se guarda el PDF en el bucket privado, se
  // crea un enlace firmado de 30 días y se abre el chat de la persona con el mensaje
  // listo; quien envía es RRHH desde el WhatsApp de la empresa. WhatsApp no deja
  // adjuntar archivos desde un enlace, por eso va el enlace al PDF.
  async function enviarWhatsApp(l) {
    const emp = empPorId.get(l.empleado_id)
    const numero = whatsappDe(emp)
    if (!numero) { setMsg({ tipo: 'error', texto: `${nombreCompleto(emp)} no tiene un celular válido en la ficha.` }); return }
    // La ventana se abre ya (dentro del clic) para que el navegador no la bloquee
    const ventana = window.open('', '_blank')
    setMsg(null)
    try {
      const { data: pzs } = await supabase.from('nomina_piezas').select('descripcion, cantidad, valor_unitario').eq('liquidacion_id', l.id)
      const doc = {
        ...l, nombre: nombreCompleto(emp), documento: `${emp?.tipo_documento || ''} ${emp?.numero_documento || ''}`.trim(),
        cargo: emp?.cargo, area: emp?.area, tipo_contrato: emp?.tipo_contrato, piezas: pzs || [],
      }
      const b64 = desprendibleBase64(doc, nombreQuincena(periodo))
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const path = `nomina/${periodoId}/whatsapp/${l.id}-${crypto.randomUUID()}.pdf`
      const { error: errUp } = await supabase.storage.from(BUCKET_RRHH).upload(path, new Blob([bytes], { type: 'application/pdf' }), { contentType: 'application/pdf' })
      if (errUp) throw new Error(`No se pudo guardar el PDF: ${errUp.message}`)
      const { data: firmado, error: errUrl } = await supabase.storage.from(BUCKET_RRHH).createSignedUrl(path, 60 * 60 * 24 * 30, { download: nombreArchivoDesprendible(doc, periodo) })
      if (errUrl) throw new Error(errUrl.message)
      const nombre = (emp?.nombres || '').split(' ')[0].toLowerCase().replace(/^\p{L}/u, c => c.toUpperCase())
      const texto = `Hola ${nombre}, este es tu comprobante de pago de Feisen de la quincena ${nombreQuincena(periodo).toLowerCase()}. `
        + `Total a pagar: ${formatoPesos(l.neto)}.\n\n${firmado.signedUrl}\n\nEl enlace funciona durante 30 días.`
      const url = `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
      if (ventana) ventana.location.href = url
      else window.open(url, '_blank')
      await supabase.from('nomina_liquidaciones').update({ whatsapp_enviado_en: new Date().toISOString(), whatsapp_enviado_a: numero }).eq('id', l.id)
      setLiqs(ls => ls.map(x => (x.id === l.id ? { ...x, whatsapp_enviado_en: new Date().toISOString(), whatsapp_enviado_a: numero } : x)))
    } catch (err) {
      ventana?.close()
      setMsg({ tipo: 'error', texto: err.message })
    }
  }

  // Mover la quincena a otras fechas (solo en borrador)
  async function moverQuincena(destino, { desdeHuellero = false } = {}) {
    setTrabajando(true); setMsg(null)
    try {
      await cambiarQuincena(periodo, destino)
      setEditFechas(null)
      setMsg({ tipo: 'exito', texto: desdeHuellero
        ? 'Fechas actualizadas y días de los de "al día" recalculados. El archivo del huellero se está cargando.'
        : 'Fechas actualizadas. Se recalcularon los días de los de "al día"; si tenías un archivo de huellero, vuelve a cargarlo.' })
      await cargar()
    } catch (err) {
      setMsg({ tipo: 'error', texto: err.message })
    }
    setTrabajando(false)
  }

  async function agregarPersona() {
    const emp = empPorId.get(agregar)
    if (!emp) return
    setTrabajando(true); setMsg(null)
    try {
      const ctx = await contextoQuincena(periodo.fecha_inicio, periodo.fecha_fin)
      const { liq, piezas: pz } = liquidacionSugerida(emp, periodo.fecha_inicio, periodo.fecha_fin, ctx)
      // Si la quincena ya tiene huellero cargado, se toma de una vez su sugerencia
      const h = (await huelleroDeQuincena(periodo, ctx.empleados)).get(emp.id)
      const conH = h ? { ...liq, ...cambiosPorHuellero(liq, h, periodo.huellero_nombre, pz) } : liq
      const { data, error } = await supabase.from('nomina_liquidaciones')
        .insert({ ...conH, periodo_id: periodoId, ...calcularTotales(conH, pz) }).select('id').single()
      if (error) throw error
      if (pz.length) await supabase.from('nomina_piezas').insert(pz.map(p => ({ ...p, liquidacion_id: data.id })))
      navigate(`/rrhh/nomina/${periodoId}/${data.id}`)
    } catch (err) {
      setMsg({ tipo: 'error', texto: err.message })
      setTrabajando(false)
    }
  }

  // Trae de una vez a todos los activos que no están (p. ej. fichas creadas después de abrir la quincena)
  async function agregarTodos() {
    if (!window.confirm(`¿Agregar a la quincena a ${fuera.length} persona${fuera.length === 1 ? '' : 's'} que falta${fuera.length === 1 ? '' : 'n'}? Se crean con los valores sugeridos de su ficha.`)) return
    setTrabajando(true); setMsg(null)
    try {
      const ctx = await contextoQuincena(periodo.fecha_inicio, periodo.fecha_fin)
      const ids = new Set(fuera.map(e => e.id))
      const huellero = await huelleroDeQuincena(periodo, ctx.empleados)
      const sugeridas = ctx.empleados.filter(e => ids.has(e.id))
        .map(e => liquidacionSugerida(e, periodo.fecha_inicio, periodo.fecha_fin, ctx))
        .map(({ liq, piezas: pz }) => {
          const h = huellero.get(liq.empleado_id)
          return { liq: h ? { ...liq, ...cambiosPorHuellero(liq, h, periodo.huellero_nombre, pz) } : liq, piezas: pz }
        })
      const { data: creadas, error } = await supabase.from('nomina_liquidaciones')
        .insert(sugeridas.map(({ liq, piezas: pz }) => ({ ...liq, periodo_id: periodoId, ...calcularTotales(liq, pz) })))
        .select('id, empleado_id')
      if (error) throw error
      const idPorEmpleado = new Map((creadas || []).map(c => [c.empleado_id, c.id]))
      const pzs = sugeridas.flatMap(({ liq, piezas: pz }) => pz.map(p => ({ ...p, liquidacion_id: idPorEmpleado.get(liq.empleado_id) })))
      if (pzs.length) { const { error: e2 } = await supabase.from('nomina_piezas').insert(pzs); if (e2) throw e2 }
      await cargar()
      setMsg({ tipo: 'exito', texto: `Se agregaron ${creadas?.length || 0} personas a la quincena.` })
    } catch (err) {
      setMsg({ tipo: 'error', texto: err.message })
    }
    setTrabajando(false)
  }

  const paraDocumentos = () => filas.map(l => ({
    ...l, nombre: nombreCompleto(l.emp), documento: l.emp ? `${l.emp.tipo_documento || ''} ${l.emp.numero_documento || ''}`.trim() : '',
    cargo: l.emp?.cargo, area: l.emp?.area, tipo_contrato: l.emp?.tipo_contrato, piezas: piezas.filter(p => p.liquidacion_id === l.id),
    centro_costo_nombre: centroCostoLabel(l.centro),
  }))
  function exportar() {
    exportarNominaQuincena({ titulo: nombreQuincena(periodo), filas: paraDocumentos() })
  }
  function desprendibles() {
    generarDesprendibles(paraDocumentos(), nombreQuincena(periodo), `desprendibles_${periodo.anio}_${String(periodo.mes).padStart(2, '0')}_q${periodo.quincena}`)
  }

  if (cargando) return <Spinner />
  if (!periodo) return (
    <div className="max-w-6xl mx-auto space-y-4">
      <button onClick={() => navigate('/rrhh/nomina')} className={`${E.btnTexto} -ml-2.5`}><ArrowLeft {...E.ICONO} /> Nómina</button>
      <Alerta tipo="error" mensaje={msg?.texto || 'No se encontró la quincena.'} />
    </div>
  )

  const Avatar = ({ e }) => e && fotos[e.foto_path]
    ? <img src={fotos[e.foto_path]} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
    : <span className="w-8 h-8 rounded-full bg-feisen-fondo border border-feisen-borde-suave flex items-center justify-center text-xs font-semibold text-feisen-texto-2 flex-shrink-0">{e ? iniciales(e) : '?'}</span>

  const detalle = (l) => {
    if (l.modalidad === 'destajo') {
      const pz = piezas.filter(p => p.liquidacion_id === l.id)
      const n = pz.reduce((t, p) => t + Number(p.cantidad || 0), 0)
      return pz.length ? `${n.toLocaleString('es-CO')} pieza${n === 1 ? '' : 's'} · ${pz.length} referencia${pz.length === 1 ? '' : 's'}` : 'Sin piezas'
    }
    if (l.modalidad === 'dia') return l.dias !== null ? `${Number(l.dias).toLocaleString('es-CO')} días × ${formatoPesos(l.valor_dia)}` : 'Sin días'
    return l.valor_fijo ? `Fijo ${formatoPesos(l.valor_fijo)}` : 'Sin valor fijo'
  }
  const sinValor = (l) => (l.modalidad === 'dia' && !Number(l.valor_dia)) || (l.modalidad === 'fijo' && !Number(l.valor_fijo))
    || (l.modalidad === 'destajo' && piezas.some(p => p.liquidacion_id === l.id && !Number(p.valor_unitario)))
  // Con correo y sin desprendible enviado (para "Enviar pendientes")
  const pendientesEnvio = liqs.filter(l => !l.email_enviado_en && correoDe(empPorId.get(l.empleado_id)))
  // El huellero sugiere horas distintas a las que ya tiene la liquidación
  const huelleroPendiente = (l) => l.huellero && (Number(l.huellero.horas_extra || 0) !== Number(l.horas_extra || 0)
    || Number(l.huellero.horas_nocturna || 0) !== Number(l.horas_extra_nocturna || 0)
    || Number(l.huellero.horas_recargo || 0) !== Number(l.horas_extra_recargo || 0))
  const columnas = 'md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.5fr)_8rem_8rem_8rem_1rem]'

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <button onClick={() => navigate('/rrhh/nomina')} className={`${E.btnTexto} -ml-2.5`}><ArrowLeft {...E.ICONO} /> Nómina</button>

      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className={E.tituloPagina}>{nombreQuincena(periodo)}</h1>
          <p className={E.subtituloPagina}>
            {diasLaborales(periodo.fecha_inicio, periodo.fecha_fin)} días laborales (lunes a viernes sin festivos) ·{' '}
            {aprobada
              ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 size={12} strokeWidth={1.8} /> Aprobada por gerencia</span>
              : cerrada
              ? <span className="inline-flex items-center gap-1"><Lock size={12} strokeWidth={1.8} /> Cerrada · pendiente de aprobación de gerencia</span>
              : <span className="text-amber-600">En borrador</span>}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {!cerrada && (
            <button onClick={() => setEditFechas({ anio: periodo.anio, mes: periodo.mes, quincena: periodo.quincena })} className={E.btnSecundario}>
              <CalendarRange {...E.ICONO} /> Cambiar fechas
            </button>
          )}
          <button onClick={desprendibles} disabled={!filas.length} className={E.btnSecundario} title="Un PDF con el desprendible de cada persona de la vista">
            <FileText {...E.ICONO} /> Descargar desprendibles
          </button>
          <button onClick={exportar} className={E.btnSecundario}><Download {...E.ICONO} /> Excel</button>
          {!aprobada && (
            <button onClick={cambiarEstado} disabled={!!envio} className={cerrada ? E.btnSecundario : E.btnPrimario}>
              {cerrada ? <><Unlock {...E.ICONO} /> Reabrir</> : <><Lock {...E.ICONO} /> Cerrar quincena</>}
            </button>
          )}
          {cerrada && !aprobada && esAdmin && (
            <button onClick={aprobarYEnviar} disabled={!!envio} className={E.btnPrimario}>
              <CheckCircle2 {...E.ICONO} /> {ENVIO_DESPRENDIBLES ? 'Aprobar y enviar desprendibles' : 'Aprobar nómina'}
            </button>
          )}
          {ENVIO_DESPRENDIBLES && aprobada && esAdmin && pendientesEnvio.length > 0 && (
            <button onClick={() => enviarDesprendibles(pendientesEnvio)} disabled={!!envio} className={E.btnPrimario}>
              <Send {...E.ICONO} /> Enviar pendientes ({pendientesEnvio.length})
            </button>
          )}
          {aprobada && esAdmin && (
            <button onClick={desaprobar} disabled={!!envio} className={E.btnSecundario}>Quitar aprobación</button>
          )}
        </div>
      </div>

      {msg && <Alerta tipo={msg.tipo} mensaje={msg.texto} />}
      {envio && (
        <div className={`${E.tarjeta} px-5 py-3`}>
          <p className="text-sm text-feisen-texto">Enviando desprendibles… {envio.hechos} de {envio.total}</p>
          <div className="mt-2 h-1 rounded-full bg-feisen-borde-suave overflow-hidden">
            <div className="h-full bg-feisen-azul transition-all" style={{ width: `${(envio.hechos / envio.total) * 100}%` }} />
          </div>
        </div>
      )}
      {cerrada && !aprobada && !esAdmin && (
        <Alerta tipo="info" mensaje={`Quincena cerrada. Falta la aprobación de gerencia${ENVIO_DESPRENDIBLES ? '; al aprobarla se envía a cada persona su desprendible por correo' : ''}.`} />
      )}

      {/* Totales */}
      <div className={`${E.tarjeta} grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-feisen-borde-suave overflow-hidden`}>
        {[
          { label: 'Personas', valor: filas.length.toLocaleString('es-CO') },
          { label: 'Total devengado', valor: formatoPesos(suma(filas, 'total_devengado')) },
          { label: 'Total deducciones', valor: formatoPesos(suma(filas, 'total_deducciones')) },
          { label: 'Total a pagar', valor: formatoPesos(suma(filas, 'neto')), fuerte: true },
        ].map(k => (
          <div key={k.label} className="px-5 py-3.5">
            <p className={E.etiqueta}>{k.label}</p>
            <p className={`text-xl font-semibold mt-0.5 ${k.fuerte ? 'text-feisen-azul' : 'text-feisen-texto'}`}>{k.valor}</p>
          </div>
        ))}
      </div>

      {/* Por centro de costo */}
      <div className={E.tarjeta}>
        <div className={E.cabTarjeta}>
          <h2 className={E.tituloTarj}>Por centro de costo</h2>
          {fCentro && <button onClick={() => setFCentro('')} className={`${E.btnTextoAzul} -mr-2`}>Ver todos</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead><tr className="text-left text-xs text-feisen-gris-medio border-b border-feisen-borde-suave">
              <th className="font-medium px-5 py-2">Centro de costo</th><th className="font-medium px-3 py-2 text-right">Personas</th>
              <th className="font-medium px-3 py-2 text-right">Devengado</th><th className="font-medium px-3 py-2 text-right">Deducciones</th>
              <th className="font-medium px-3 py-2 text-right">Total a pagar</th>
              <th className="font-medium px-5 py-2 text-right" title="Subsidio de seguridad social que Feisen paga en la planilla. Ya está incluido en el devengado y se resta en deducciones: no cambia el total a pagar.">De esto, SS que asume Feisen</th>
            </tr></thead>
            <tbody className="divide-y divide-feisen-borde-suave">
              {porCentro.map(c => (
                <tr key={c.value || '_'} onClick={() => setFCentro(fCentro === (c.value || '_') ? '' : (c.value || '_'))}
                  className={`cursor-pointer hover:bg-feisen-fondo ${fCentro === (c.value || '_') ? 'bg-feisen-azul-suave' : ''} ${!c.value ? 'text-amber-700' : ''}`}>
                  <td className="px-5 py-2 font-medium">{!c.value && <AlertTriangle size={13} className="inline -mt-0.5 mr-1 text-amber-500" />}{c.label}</td>
                  <td className="px-3 py-2 text-right text-feisen-texto-2">{c.personas}</td>
                  <td className="px-3 py-2 text-right text-feisen-texto-2">{formatoPesos(c.devengado)}</td>
                  <td className="px-3 py-2 text-right text-feisen-texto-2">{formatoPesos(c.deducciones)}</td>
                  <td className="px-3 py-2 text-right font-medium text-feisen-texto">{formatoPesos(c.neto)}</td>
                  <td className="px-5 py-2 text-right text-feisen-gris-medio">{c.subsidio ? formatoPesos(c.subsidio) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {porCentro.some(c => !c.value) && (
          <p className="px-5 py-2.5 text-xs text-amber-700 border-t border-feisen-borde-suave">
            Hay personas sin centro de costo: ponlo en su ficha (Laboral) o en su liquidación. Clic en una fila para ver solo esas personas.
          </p>
        )}
      </div>

      <HuelleroQuincena periodo={periodo} liqs={liqs} piezas={piezas} empleados={empleados} cerrada={cerrada} onActualizado={cargar} onMoverQuincena={moverQuincena} />

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex border border-feisen-borde rounded-lg p-0.5 bg-white self-start">
          {[['', 'Todos'], ...Object.entries(MODALIDADES).map(([k, m]) => [k, m.label])].map(([k, label]) => (
            <button key={k} onClick={() => setFMod(k)}
              className={`px-2.5 py-1.5 rounded-md text-sm transition-colors ${fMod === k ? 'bg-feisen-azul-suave text-feisen-azul font-medium' : 'text-feisen-texto-2 hover:text-feisen-texto'}`}>
              {label} <span className="text-xs text-feisen-gris-medio">{(k ? liqs.filter(l => l.modalidad === k) : liqs).length}</span>
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search {...E.ICONO} className="absolute left-3 top-1/2 -translate-y-1/2 text-feisen-gris-medio" />
          <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar persona" className={`${E.input} pl-9`} />
        </div>
      </div>

      {/* Planilla */}
      <div className={`${E.tarjeta} overflow-hidden`}>
        <div className={`hidden md:grid ${columnas} gap-4 px-5 py-2 border-b border-feisen-borde-suave text-xs font-medium text-feisen-gris-medio`}>
          <span>Colaborador</span><span>Detalle</span><span className="text-right">Devengado</span><span className="text-right">Deducciones</span><span className="text-right">A pagar</span><span />
        </div>
        {filas.length === 0
          ? <p className="px-5 py-6 text-sm text-feisen-gris-medio text-center">No hay personas en esta vista.</p>
          : <div className="divide-y divide-feisen-borde-suave">
              {filas.map(l => {
                const m = MODALIDADES[l.modalidad]
                return (
                  <button key={l.id} onClick={() => navigate(`/rrhh/nomina/${periodoId}/${l.id}`)}
                    className={`w-full grid grid-cols-[minmax(0,1fr)_auto] ${columnas} gap-x-4 gap-y-0.5 items-center px-5 py-2.5 hover:bg-feisen-fondo text-left`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar e={l.emp} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-feisen-texto truncate">{nombreCompleto(l.emp)}</p>
                        <p className="text-xs text-feisen-gris-medio truncate flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${m?.punto}`} /> {m?.label}{l.emp?.area && ` · ${l.emp.area}`}
                        </p>
                      </div>
                    </div>
                    <span className="hidden md:flex items-center gap-1.5 text-sm text-feisen-texto-2 truncate">
                      {detalle(l)}
                      {huelleroPendiente(l) && <span title="El huellero sugiere horas adicionales distintas a las registradas" className="inline-flex items-center gap-0.5 text-xs text-feisen-azul"><Fingerprint size={12} strokeWidth={1.8} /> {(Number(l.huellero.horas_extra) + Number(l.huellero.horas_nocturna || 0) + Number(l.huellero.horas_recargo)).toLocaleString('es-CO')} h</span>}
                      {sinValor(l) && <AlertTriangle size={13} strokeWidth={1.8} className="text-amber-500 flex-shrink-0" />}
                    </span>
                    <span className="hidden md:block text-sm text-right text-feisen-texto-2">{formatoPesos(l.total_devengado)}</span>
                    <span className="hidden md:block text-sm text-right text-feisen-texto-2">{formatoPesos(l.total_deducciones)}</span>
                    <span className="text-sm text-right font-medium text-feisen-texto inline-flex items-center justify-end gap-1.5">
                      {ENVIO_DESPRENDIBLES && aprobada && (l.email_enviado_en
                        ? <Mail size={13} strokeWidth={1.8} className="text-green-600" title={`Enviado a ${l.email_enviado_a}`} />
                        : l.email_error
                        ? <MailX size={13} strokeWidth={1.8} className="text-feisen-rojo" title={l.email_error} />
                        : !correoDe(l.emp) && <MailX size={13} strokeWidth={1.8} className="text-feisen-gris-medio" title="Sin correo en la ficha" />)}
                      {ENVIO_DESPRENDIBLES && aprobada && (whatsappDe(l.emp) ? (
                        <span role="button" tabIndex={0}
                          onClick={e => { e.stopPropagation(); enviarWhatsApp(l) }}
                          onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); enviarWhatsApp(l) } }}
                          title={l.whatsapp_enviado_en ? `Enviado por WhatsApp el ${new Date(l.whatsapp_enviado_en).toLocaleString('es-CO')}. Clic para enviarlo otra vez.` : 'Enviar comprobante por WhatsApp'}
                          className={`p-1 -my-1 rounded-md hover:bg-green-50 ${l.whatsapp_enviado_en ? 'text-green-600' : 'text-feisen-gris-medio hover:text-green-600'}`}>
                          <WhatsApp size={16} weight={l.whatsapp_enviado_en ? 'fill' : 'regular'} />
                        </span>
                      ) : <WhatsApp size={14} className="text-feisen-borde" title="Sin celular en la ficha" />)}
                      {formatoPesos(l.neto)}
                    </span>
                    <ChevronRight size={16} strokeWidth={1.8} className="hidden md:block text-feisen-gris-medio justify-self-end" />
                    <p className="md:hidden col-span-2 pl-11 text-xs text-feisen-texto-2 truncate">{detalle(l)}</p>
                  </button>
                )
              })}
            </div>}
      </div>
      <p className="text-xs text-feisen-gris-medio flex items-center gap-1.5">
        <AlertTriangle size={12} strokeWidth={1.8} className="text-amber-500" /> Falta un valor (día, fijo o tarifa de alguna pieza): revísalo antes de cerrar.
        <Fingerprint size={12} strokeWidth={1.8} className="text-feisen-azul ml-3" /> Horas adicionales que sugiere el huellero y aún no se han aplicado.
      </p>

      {editFechas && (
        <Modal titulo="Cambiar fechas de la nómina" onCerrar={() => !trabajando && setEditFechas(null)}>
          <form onSubmit={e => { e.preventDefault(); moverQuincena(editFechas) }} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={E.labelForm}>Año</label>
                <input type="number" value={editFechas.anio} onChange={e => setEditFechas(f => ({ ...f, anio: Number(e.target.value) }))} className={E.input} />
              </div>
              <div>
                <label className={E.labelForm}>Mes</label>
                <select value={editFechas.mes} onChange={e => setEditFechas(f => ({ ...f, mes: Number(e.target.value) }))} className={E.input}>
                  {['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((mm, i) => <option key={mm} value={i + 1}>{mm}</option>)}
                </select>
              </div>
              <div>
                <label className={E.labelForm}>Quincena</label>
                <select value={editFechas.quincena} onChange={e => setEditFechas(f => ({ ...f, quincena: Number(e.target.value) }))} className={E.input}>
                  <option value={1}>1 al 15</option>
                  <option value={2}>16 al fin de mes</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-feisen-texto-2">
              Nuevo periodo: {(() => { const r = rangoQuincena(editFechas.anio, editFechas.mes, editFechas.quincena); return `${r.inicio.split('-').reverse().join('/')} al ${r.fin.split('-').reverse().join('/')}` })()}.
              Se recalculan los días sugeridos de los de "al día" y se borra la sugerencia del huellero (corresponde a las fechas anteriores).
              Piezas, valores, anticipos y demás conceptos se conservan.
            </p>
            <div className="flex gap-2">
              <button type="button" disabled={trabajando} onClick={() => setEditFechas(null)} className={`${E.btnSecundario} flex-1`}>Cancelar</button>
              <button type="submit" disabled={trabajando} className={`${E.btnPrimario} flex-1`}>{trabajando ? 'Guardando…' : 'Cambiar fechas'}</button>
            </div>
          </form>
        </Modal>
      )}

      {!cerrada && (
        <div className={E.tarjeta}>
          <div className={E.cabTarjeta}><h2 className={E.tituloTarj}><UserPlus {...E.ICONO} className={E.iconoTitulo} /> Agregar persona</h2></div>
          <div className="px-5 py-4 flex gap-2">
            <select value={agregar} onChange={e => setAgregar(e.target.value)} className={`${E.input} flex-1`}>
              <option value="">{fuera.length ? 'Seleccionar…' : 'Todos los activos ya están'}</option>
              {fuera.map(e => <option key={e.id} value={e.id}>{nombreCompleto(e)}</option>)}
            </select>
            <button onClick={agregarPersona} disabled={!agregar || trabajando} className={E.btnPrimario}>Agregar</button>
          </div>
          {fuera.length > 1 && (
            <div className="px-5 pb-4 -mt-1 flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs text-feisen-gris-medio">Faltan {fuera.length} colaboradores activos en esta quincena.</p>
              <button onClick={agregarTodos} disabled={trabajando} className={E.btnSecundario}>
                <UserPlus {...E.ICONO} /> {trabajando ? 'Agregando…' : `Agregar a todos (${fuera.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

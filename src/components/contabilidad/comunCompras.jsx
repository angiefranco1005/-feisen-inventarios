// Piezas comunes de Compras, Pagos a proveedores y Cuentas por pagar (Contabilidad de FC, fase 3).
// Las reglas viven en la base: ver supabase/migraciones/2026-12-15_contabilidad_compras.sql.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { mensajeError, textoCuenta, textoTercero, useTerceros } from './comun'

const numero = (prefijo, n) => n ? `${prefijo}-${String(n).padStart(4, '0')}` : ''
export const numeroCP = (n, odoo) => odoo || numero('CP', n)  // las traídas de Odoo, con su nombre de Odoo
export const numeroCE = n => numero('CE', n)
export const redondear = n => Math.round(Number(n || 0) * 100) / 100

// Cuentas a las que puede ir una compra (la misma regla de la base) y cuentas de donde sale el dinero
export const opcionesCuenta = (cuentas, patron) => cuentas.filter(c => patron.test(c.codigo) && c.acepta_movimiento && c.activa)
  .map(c => ({ id: c.id, codigo: c.codigo, texto: textoCuenta(c), detalle: [c.banco, c.numero_cuenta_banco].filter(Boolean).join(' · ') || undefined }))
export const DE_COMPRA = /^([567]|1[24-9])/
export const DE_DINERO = /^11/

// A quién se le compra: los terceros de Contabilidad y los proveedores del ERP a los que todavía no se les
// ha comprado (la base les crea su tercero en la primera compra). El id dice de cuál lista es: "t:…" o "p:…".
export function useProveedores() {
  const { terceros, recargar } = useTerceros()
  const [proveedores, setProveedores] = useState([])
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await fetchAllPages((d, h) => supabase.from('proveedores').select('id, nombre, nit').eq('activo', true).order('nombre').order('id').range(d, h))
    setError(error ? mensajeError(error) : '')
    setProveedores(data || [])
  }, [])
  useEffect(() => { cargar() }, [cargar])
  const opciones = useMemo(() => {
    const ligados = new Set(terceros.map(t => t.proveedor_id).filter(Boolean))
    const documentos = new Set(terceros.map(t => t.numero_documento).filter(Boolean))
    return [
      ...terceros.filter(t => t.activo).map(t => ({ id: `t:${t.id}`, texto: textoTercero(t), nombre: t.nombre })),
      ...proveedores.filter(p => !ligados.has(p.id) && !documentos.has((p.nit || '').replace(/[^\d-]/g, '').split('-')[0]))
        .map(p => ({ id: `p:${p.id}`, texto: [p.nombre, p.nit].filter(Boolean).join(' · '), nombre: p.nombre })),
    ].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [terceros, proveedores])
  return { opciones, terceros, error, recargar }
}
export const idTercero = valor => valor?.startsWith('t:') ? valor.slice(2) : null
export const datosProveedor = valor => valor?.startsWith('p:') ? { proveedor_id: valor.slice(2) } : { tercero_id: idTercero(valor) }

// ── Soporte (foto o PDF de la factura) ──
const BUCKET = 'contabilidad'
const MAXIMO = 10 * 1024 * 1024
export const TIPOS_SOPORTE = 'application/pdf,image/jpeg,image/png,image/webp,image/heic'
export const problemaSoporte = f => !f ? '' : !TIPOS_SOPORTE.split(',').includes(f.type) ? 'El soporte debe ser una foto o un PDF.'
  : f.type === 'application/pdf' && f.size > MAXIMO ? 'El PDF pesa más de 10 MB.' : ''

// Las fotos del celular pesan varios MB: se bajan a 1.800 px, que se siguen leyendo bien
export async function reducir(f) {
  if (!f.type.startsWith('image/')) return f
  try {
    const bmp = await createImageBitmap(f)
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))
    return b && b.size < f.size ? b : f
  } catch { return f }
}
// Devuelve el mensaje de error, o '' si quedó guardado
export async function subirSoporte(compraId, archivo) {
  const problema = problemaSoporte(archivo)
  if (problema) return problema
  const cuerpo = await reducir(archivo)
  const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }[cuerpo.type]
  const path = `compras/${compraId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, cuerpo, { contentType: cuerpo.type })
  if (error) return mensajeError(error)
  const r = await supabase.rpc('conta_soporte_compra', { p_compra: compraId, p_path: path })
  return r.error ? mensajeError(r.error) : ''
}
export async function enlaceSoporte(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600)
  return { url: data?.signedUrl, error: error ? mensajeError(error) : '' }
}

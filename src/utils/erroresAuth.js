// Traduce los errores de Supabase Auth a un mensaje que le diga al usuario qué pasó de verdad.
// Antes todo salía como "Correo o contraseña incorrectos", incluso sin internet (2026-12-14).

export function esErrorDeConexion(err) {
  if (!err) return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const nombre = err.name || ''
  const msg = String(err.message || '')
  return nombre === 'AuthRetryableFetchError'
    || err.status === 0
    || (typeof err.status === 'number' && err.status >= 500)
    || /failed to fetch|networkerror|network request failed|load failed/i.test(msg)
}

const SIN_CONEXION = 'No hay conexión con el servidor. Revisa el internet de este equipo e intenta de nuevo.'

export function mensajeErrorLogin(err) {
  const msg = String(err?.message || '')
  if (/desactivado/.test(msg)) return msg
  if (esErrorDeConexion(err)) return SIN_CONEXION
  if (err?.code === 'email_not_confirmed') return 'Este correo aún no está confirmado. Pídele a la administración que lo revise.'
  if (err?.status === 429 || err?.code === 'over_request_rate_limit')
    return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.'
  if (err?.code === 'user_banned') return 'Este usuario está bloqueado. Pídele a la administración que lo revise.'
  return 'Correo o contraseña incorrectos. Verifica tus datos.'
}

export function mensajeErrorGeneral(err, porDefecto) {
  if (esErrorDeConexion(err)) return SIN_CONEXION
  if (err?.status === 429 || err?.code === 'over_email_send_rate_limit' || err?.code === 'over_request_rate_limit')
    return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.'
  return porDefecto
}

// El motor cotizado ("MOTOR GASOLINA FORTE 6.5HP 3600RPM") y el de la bodega ("FORTE 6,5 HP GASOLINA") no se llaman igual.
// Propone el de bodega solo si hay uno que coincide en marca, caballos, combustible/fases y RPM; si hay duda, no propone nada.
const limpio = t => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/GOOD\s+YEAR/g, 'GOODYEAR')
const MARCAS = ['FORTE', 'GOODYEAR', 'HONDA', 'WEG', 'COMPANY', 'POWER', 'FRANCO', 'TOYAMA', 'HYUNDAI', 'TECHTOP', 'MEGAPACK', 'MEGA', 'HIPOWER', 'MAQUIEQUIPOS', 'GRAN SURTIDOR']

function datos(t) {
  const x = limpio(t)
  return {
    marcas: MARCAS.filter(m => new RegExp(`\\b${m}\\b`).test(x)),
    hp: Number((x.match(/(\d+(?:[.,]\d+)?)\s*HP/) || [])[1]?.replace(',', '.')) || null,
    rpm: (x.match(/(\d{4})\s*RPM/) || [])[1] || null,
    tipo: (x.match(/GASOLINA|DIESEL|MONOFASICO|TRIFASICO/) || [])[0] || null,
    usado: /\bUSADO\b/.test(x),
  }
}
export function motorDeBodega(descripcion, motores) {
  const c = datos(descripcion)
  if (!c.hp || !c.marcas.length) return null
  const iguales = motores.filter(m => {
    const b = datos(m.nombre)
    return !b.usado && b.hp === c.hp && b.marcas.some(x => c.marcas.includes(x)) && (!b.rpm || !c.rpm || b.rpm === c.rpm) && b.tipo === c.tipo
  })
  return iguales.length === 1 ? iguales[0] : null
}

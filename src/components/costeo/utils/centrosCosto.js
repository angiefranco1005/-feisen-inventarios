export const CENTROS_COSTO = ['Aluminio', 'Fundición', 'Feisen']

// Cómo se muestran (Angie: «AL, HR o FEISEN»). En la base se guardan los nombres de arriba.
export const NOMBRE_CENTRO = { Aluminio: 'AL', 'Fundición': 'HR', Feisen: 'FEISEN' }
export const nombreCentro = c => NOMBRE_CENTRO[c] || c

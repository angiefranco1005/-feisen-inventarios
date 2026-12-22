// Catálogo de módulos del ERP para los permisos editables desde Configuración › Permisos.
// La tabla `rol_permisos` (rol × módulo → nivel) dice qué módulo ve cada rol; ADMIN siempre
// tiene todo y no se guarda. Ver supabase/migraciones/2026-10-29_rol_permisos.sql.
//
// Niveles: 'no' · 've' (solo consulta) · 'registra' (crea y edita lo suyo, en su bodega) · 'todo'.
// `niveles` = lo que la pantalla de verdad sabe hacer para un rol que no es ADMIN; la matriz
// solo ofrece esos. `rutas` = rutas de App.jsx que abre el módulo; `rutasNivel` = rutas que
// piden un nivel mínimo (las demás se abren con cualquier nivel distinto de 'no').
// `usaBodega` = el módulo trabaja con las bodegas asignadas a la persona: si su rol no tiene
// ninguno de esos, no hace falta asignarle bodega (ej. quien solo ve OF).
//
// Etapa 1: esto manda en el menú y las rutas. Las políticas RLS siguen por rol fijo, así que
// darle un módulo a un rol que no lo tenía puede mostrar la pantalla vacía (etapa 2).
// `rlsPorMatriz` = las RLS de ese módulo ya leen rol_permisos (función mi_nivel), así que
// cualquier nivel funciona también en la base de datos.

export const NIVELES = {
  no:       { texto: 'No',       ayuda: 'No le aparece' },
  ve:       { texto: 'Ve',       ayuda: 'Solo consulta' },
  registra: { texto: 'Registra', ayuda: 'Crea y edita lo suyo, en su bodega' },
  todo:     { texto: 'Todo',     ayuda: 'Crea, edita y ve todo el módulo' },
}
export const ORDEN_NIVEL = { no: 0, ve: 1, registra: 2, todo: 3 }

export const MODULOS = [
  { clave: 'productos',      grupo: 'Inventario', nombre: 'Productos y stock', detalle: 'existencias de su bodega', niveles: ['ve', 'registra'], usaBodega: true,
    rutas: ['/productos'] },
  { clave: 'movimientos',    grupo: 'Inventario', nombre: 'Entradas y salidas', detalle: 'registrar movimientos', niveles: ['registra'], usaBodega: true,
    rutas: ['/movimientos/nuevo'] },
  { clave: 'historial',      grupo: 'Inventario', nombre: 'Historial', detalle: 'movimientos registrados', niveles: ['ve'], usaBodega: true,
    rutas: ['/movimientos'] },
  { clave: 'motores',        grupo: 'Inventario', nombre: 'Motores por serial', detalle: 'cuándo entró y salió cada motor, OF y cliente', niveles: ['ve'],
    rutas: ['/motores'] },
  { clave: 'transferencias', grupo: 'Inventario', nombre: 'Transferencias', detalle: 'aprobar lo que llega a su bodega', niveles: ['registra'], usaBodega: true,
    rutas: ['/transferencias'] },
  { clave: 'paquetes',       grupo: 'Inventario', nombre: 'Paquetes por máquina', detalle: 'kits para sacar de una vez · solo los de su bodega', niveles: ['todo'], usaBodega: true, rlsPorMatriz: true,
    rutas: ['/mecanizados/paquetes'] },
  { clave: 'reportes',       grupo: 'Inventario', nombre: 'Inventario físico, kardex y corte', detalle: 'Inventarios › Informes', niveles: ['ve'], usaBodega: true,
    rutas: ['/reportes', '/reportes/corte', '/reportes/inventario-fisico', '/reportes/kardex'] },

  { clave: 'pedidos',        grupo: 'Compras', nombre: 'Pedidos internos', detalle: 'Registra: los suyos · Todo: gestiona los de todos', niveles: ['registra', 'todo'], usaBodega: true,
    rutas: ['/pedidos'] },
  { clave: 'ordenes_compra', grupo: 'Compras', nombre: 'Órdenes de compra', detalle: 'a proveedores', niveles: ['todo'],
    rutas: ['/ordenes-compra', '/proveedores'] },

  { clave: 'fundicion',      grupo: 'Producción', nombre: 'Fundición', detalle: 'fundidas, moldeo, recogida, coquillada, BOM, nómina', niveles: ['todo'], usaBodega: true,
    rutas: ['/fundidas', '/fundidas/nueva', '/moldeo', '/moldeo/nueva', '/moldeo/catalogo', '/recogida', '/coquillada', '/nomina/fundicion', '/analitica/fundicion'] },
  { clave: 'informes_fundicion', grupo: 'Producción', nombre: 'Informes de fundición', detalle: 'balance de hierro, transferencias internas', niveles: ['ve'],
    rutas: ['/reportes/balance-hierro', '/reportes/ventas-internas-fundicion', '/reportes/transferencias-internas'] },
  { clave: 'mecanizados',    grupo: 'Producción', nombre: 'Mecanizados', detalle: 'registro de mecanizado', niveles: ['todo'], usaBodega: true,
    rutas: ['/mecanizados/registro'] },
  { clave: 'ensamble',       grupo: 'Producción', nombre: 'Ensamble', detalle: 'planillas de producción y números de máquina', niveles: ['todo'], usaBodega: true, rlsPorMatriz: true,
    rutas: ['/ensamble', '/ensamble/seriales'] },
  { clave: 'calidad',        grupo: 'Producción', nombre: 'Calidad', detalle: 'no conformidades', niveles: ['registra'], usaBodega: true,
    rutas: ['/calidad'] },
  { clave: 'mantenimiento',  grupo: 'Producción', nombre: 'Mantenimiento', detalle: 'equipos; reporta fallas de su área', niveles: ['registra'], usaBodega: true,
    rutas: ['/mantenimiento'] },

  { clave: 'of',             grupo: 'Ventas', nombre: 'Órdenes de fabricación', detalle: 'Ve: despachos, sin cliente · Registra: crea y edita las suyas, despacha todas · Todo: edita todas', niveles: ['ve', 'registra', 'todo'], rlsPorMatriz: true,
    rutasNivel: { '/of/nueva': 'registra', '/of/productos': 'registra', '/of/clientes': 'registra', '/of/consecutivos': 'registra' },
    // Sin Dashboard en el menú (2026-11-20): administración lo ve en su Inicio y la gerente de ventas en el suyo
    rutas: ['/of/nueva', '/of/ordenes', '/of/alistar', '/of/resumen', '/of/calendario', '/of/productos', '/of/clientes', '/of/consecutivos'] },

  // `soloAdmin` aquí y en contabilidad: Angie pidió (2026-12-15) que por ahora solo lo vea ella; para abrirlo, quitar esa marca.
  // Cotización → remisión de FC (Contabilidad fase 2, 2026-12-15). Las RLS leen rol_permisos con ventas_nivel_minimo().
  // Remisiones se ve en el menú de Contabilidad › Clientes, pero su permiso sigue siendo este: la hace quien vende.
  { clave: 'cotizaciones',   grupo: 'Ventas', nombre: 'Cotizaciones y remisiones', detalle: 'Ve: consulta · Registra: clientes, cotizaciones y remisiones (se contabilizan solas) · Todo: además lista de precios y anular remisiones', niveles: ['ve', 'registra', 'todo'], soloAdmin: true, rlsPorMatriz: true,
    rutasNivel: { '/contabilidad/remisiones/nueva': 'registra' },
    rutas: ['/ventas/cotizaciones', '/ventas/cotizaciones/:id', '/contabilidad/remisiones', '/contabilidad/remisiones/nueva', '/contabilidad/remisiones/:id', '/ventas/precios'] },

  // Encuesta por WhatsApp 7 días después de la venta (2026-12-19). Solo lectura; la base deja leerla con ventas_puede_ver().
  { clave: 'postventa',      grupo: 'Ventas', nombre: 'Postventa', detalle: 'calificaciones y observaciones de los clientes por WhatsApp · por ahora solo Angie', niveles: [], soloAdmin: true,
    rutas: ['/ventas/postventa'] },

  { clave: 'manuales',       grupo: 'Administración', nombre: 'Manuales de procedimiento', detalle: 'Ve: consulta lo aprobado · Registra: crea y ve solo sus propios documentos · Todo: ve todo, revisa y marca obsoletos (aprueba solo ADMIN)', niveles: ['ve', 'registra', 'todo'], rlsPorMatriz: true,
    rutas: ['/manuales'] },
  { clave: 'costeo',         grupo: 'Administración', nombre: 'Costeo', detalle: 'fichas de costo', niveles: ['todo'],
    rutas: ['/costeo', '/costeo/fichas/:id', '/costeo/etapas', '/costeo/cif', '/costeo/equipos', '/costeo/bases', '/costeo/pasos/:paso', '/costeo/maquina/:id', '/costeo/diagrama/:id',
      // Cada paso con su ruta exacta para que el menú los muestre (moduloDeRuta compara texto exacto)
      '/costeo/pasos/despiece', '/costeo/pasos/ruta', '/costeo/pasos/materia', '/costeo/pasos/tiempos'] },
  { clave: 'rrhh',           grupo: 'Administración', nombre: 'Recursos Humanos', detalle: 'colaboradores, nómina, novedades', niveles: ['todo'],
    rutas: ['/rrhh/empleados', '/rrhh/empleados/:id', '/rrhh/organigrama', '/rrhh/organigrama/:id', '/rrhh/novedades', '/rrhh/calendario',
      '/rrhh/nomina', '/rrhh/nomina/tarifas', '/rrhh/nomina/:periodoId', '/rrhh/nomina/:periodoId/:liqId',
      '/rrhh/desempeno', '/rrhh/desempeno/plan-jefes', '/rrhh/desempeno/:cicloId', '/rrhh/desempeno/:cicloId/:evalId', '/rrhh/dotacion'] },
  { clave: 'finanzas',       grupo: 'Administración', nombre: 'Finanzas', detalle: 'EEFF, cartera y pagos, flujo de caja e impuestos (Odoo)', niveles: [], soloAdmin: true,
    rutas: ['/finanzas/eeff', '/finanzas/posicion', '/finanzas/flujo', '/finanzas/impuestos'] },
  // Contabilidad de FC dentro del ERP (fase 1, 2026-12-15). Las RLS leen rol_permisos con
  // conta_nivel_minimo(): Ve consulta · Registra hace comprobantes y terceros · Todo además
  // cambia el plan de cuentas y cierra meses. Ver contabilidad/PLAN-CUENTAS-FC-REVISION.md.
  { clave: 'contabilidad',   grupo: 'Administración', nombre: 'Contabilidad', detalle: 'Ve: consulta · Registra: comprobantes, compras, pagos, recibos de caja y terceros · Todo: además plan de cuentas y cierre de mes', niveles: ['ve', 'registra', 'todo'], soloAdmin: true, rlsPorMatriz: true,
    rutasNivel: { '/contabilidad/cierre': 'todo', '/contabilidad/odoo': 'todo', '/contabilidad/compras/nueva': 'registra', '/contabilidad/recibos/nuevo': 'registra', '/contabilidad/pagos/nuevo': 'registra', '/contabilidad/cruces/nuevo': 'registra' },
    rutas: ['/contabilidad/comprobantes', '/contabilidad/comprobantes/:id', '/contabilidad/plan', '/contabilidad/terceros', '/contabilidad/auxiliar', '/contabilidad/balance', '/contabilidad/balance-general', '/contabilidad/resultados', '/contabilidad/cierre', '/contabilidad/odoo', '/contabilidad/recibos', '/contabilidad/recibos/nuevo', '/contabilidad/recibos/:id', '/contabilidad/cartera', '/contabilidad/compras', '/contabilidad/compras/nueva', '/contabilidad/compras/:id', '/contabilidad/pagos', '/contabilidad/pagos/nuevo', '/contabilidad/pagos/:id', '/contabilidad/cruces/nuevo', '/contabilidad/cruces/:id', '/contabilidad/por-pagar', '/contabilidad/cuentas/:id'] },
  // Innovación: proyectos que el jefe de Innovación y Diseño (Leonardo, JEFE_MANTENIMIENTO) llena y
  // sigue con planos y fotos. Abierto a su rol el 2026-11-20; aprobar es solo de Angie (trigger en la base).
  { clave: 'innovacion',     grupo: 'Administración', nombre: 'Proyectos de innovación', detalle: 'ficha, cronograma y seguimiento con planos · aprueba solo Angie', niveles: ['todo'], rlsPorMatriz: true,
    rutas: ['/innovacion', '/innovacion/:id'] },
  // Reuniones de jefes: acta, aprobación y tareas. Por ahora solo Angie (2026-12-15), ni siquiera otro ADMIN:
  // `soloUsuario` = id de la única persona que lo ve. La base lo cuida igual en reuniones_puede_ver().
  { clave: 'reuniones',      grupo: 'Administración', nombre: 'Reuniones', detalle: 'actas y tareas de la reunión de jefes · solo Angie', niveles: [], soloAdmin: true, soloUsuario: 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e',
    rutas: ['/reuniones', '/reuniones/:id'] },
  // Marketing (2026-12-17): CRM de Kommo, inversión y retorno, campañas y calendario de contenido.
  // Por ahora solo Angie (como Reuniones); la base lo cuida en marketing_puede_ver(). Más adelante: la persona de
  // marketing registra y gerencia/comercial ven (ver supabase/migraciones/2026-12-17_marketing.sql).
  { clave: 'marketing',      grupo: 'Administración', nombre: 'Marketing', detalle: 'CRM, Google Ads, inversión y retorno, campañas y contenido · solo Angie', niveles: [], soloAdmin: true, soloUsuario: 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e',
    rutas: ['/marketing/crm', '/marketing/google', '/marketing/inversion', '/marketing/campanas', '/marketing/contenido'] },
  // Contactos (19-dic-2026): una sola lista de clientes, proveedores y empleados (conta_terceros + contacto_id).
  // Ve: consulta · Registra: crea y corrige datos. Un empleado que no es cliente ni proveedor solo lo ven ADMIN y RRHH (RLS).
  { clave: 'contactos',      grupo: 'Administración', nombre: 'Contactos', detalle: 'clientes, proveedores y empleados en una sola lista · Registra: crea y corrige datos', niveles: ['ve', 'registra'], rlsPorMatriz: true,
    rutasNivel: { '/contactos/nuevo': 'registra' },
    rutas: ['/contactos', '/contactos/nuevo', '/contactos/:id'] },
  { clave: 'config',         grupo: 'Administración', nombre: 'Configuración', detalle: 'usuarios, bodegas, roles y permisos', niveles: [], soloAdmin: true,
    rutas: ['/config'] },
]

export const MODULO_POR_CLAVE = Object.fromEntries(MODULOS.map(m => [m.clave, m]))

// Lo que cada rol tenía cuando se creó la tabla (= carga inicial de la migración). Sirve de
// respaldo si la tabla no carga, y para avisar en la matriz cuando se le da a un rol algo
// que la base de datos todavía no le deja ver (las RLS siguen por rol hasta la etapa 2).
const BASE_INVENTARIO = { productos: 'registra', movimientos: 'registra', historial: 've', pedidos: 'registra', calidad: 'registra', manuales: 've' }
export const PERMISOS_INICIALES = {
  LOGISTICA:        { ...BASE_INVENTARIO, pedidos: 'todo', ordenes_compra: 'todo' },
  ALMACENISTA:      { ...BASE_INVENTARIO },
  OPERARIO:         { ...BASE_INVENTARIO },
  JEFE_FUNDICION:   { ...BASE_INVENTARIO, transferencias: 'registra', mantenimiento: 'registra', fundicion: 'todo', paquetes: 'todo' }, // paquetes: el BOM de Fundición (09/12/2026)
  JEFE_MECANIZADOS: { ...BASE_INVENTARIO, transferencias: 'registra', mantenimiento: 'registra', mecanizados: 'todo' },
  JEFE_ENSAMBLE:    { ...BASE_INVENTARIO, mantenimiento: 'registra', ensamble: 'todo' },
  CONSULTOR:        { historial: 've', manuales: 've' },
  COMERCIAL:        { of: 'registra', manuales: 've' },
  DESPACHOS:        { of: 've', productos: 've', manuales: 've' },
  JEFE_MANTENIMIENTO: { pedidos: 'registra', manuales: 've', innovacion: 'todo', mantenimiento: 'registra', mecanizados: 'todo', calidad: 'registra' },
  RRHH:             { rrhh: 'todo', productos: 'registra', movimientos: 'registra', historial: 've', pedidos: 'registra', manuales: 've' },
}

// Nivel de un rol en un módulo según el mapa { rol: { modulo: nivel } }
export function nivelDe(mapa, rol, modulo) {
  if (rol === 'ADMIN') return 'todo'
  if (MODULO_POR_CLAVE[modulo]?.soloAdmin) return 'no'
  return mapa?.[rol]?.[modulo] || 'no'
}

// Módulo al que pertenece una ruta (para el menú)
export function moduloDeRuta(ruta) {
  return MODULOS.find(m => m.rutas.includes(ruta))?.clave || null
}

// ¿El rol trabaja con bodegas? (si no, la persona puede quedar sin bodega asignada)
export function rolUsaBodega(mapa, rol) {
  if (rol === 'ADMIN') return false
  return MODULOS.some(m => m.usaBodega && nivelDe(mapa, rol, m.clave) !== 'no')
}

// ¿Este rol puede abrir la ruta? Algunas rutas son solo de ciertos roles (ver `rutasRoles`); ADMIN siempre
export function rolAbreRuta(modulo, ruta, rol) {
  if (rol === 'ADMIN') return true
  const roles = MODULO_POR_CLAVE[modulo]?.rutasRoles?.[ruta]
  return !roles || roles.includes(rol)
}

// ¿Este nivel alcanza para abrir la ruta? (ver `rutasNivel`)
export function nivelAbreRuta(modulo, ruta, nivel) {
  if (nivel === 'no') return false
  const minimo = MODULO_POR_CLAVE[modulo]?.rutasNivel?.[ruta]
  return !minimo || ORDEN_NIVEL[nivel] >= ORDEN_NIVEL[minimo]
}

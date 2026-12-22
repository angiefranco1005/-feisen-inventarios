import { BrowserRouter, Routes, Route, Navigate, useSearchParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import LoginPage from './components/auth/LoginPage'
import ResetPasswordPage from './components/auth/ResetPasswordPage'
import Layout from './components/shared/Layout'
import Spinner from './components/shared/Spinner'
import ErrorPantalla from './components/shared/ErrorPantalla'

import InicioGerencia     from './components/admin/inicio/InicioGerencia'
import InicioVentas       from './components/of/InicioVentas'
import DashboardLogistica from './components/logistica/Dashboard'
import DashboardConsultor from './components/consultor/Dashboard'
import GestionProductos   from './components/productos/GestionProductos'
import RegistrarMovimiento           from './components/movimientos/RegistrarMovimiento'
import RegistrarMovimientoAlmacenista from './components/movimientos/RegistrarMovimientoAlmacenista'
import Historial          from './components/movimientos/Historial'
import MotoresSerial      from './components/movimientos/MotoresSerial'
import ListaPedidos       from './components/pedidos/ListaPedidos'
import GestionConfig      from './components/config/GestionConfig'
import Informes, { IrAInforme } from './components/reportes/Informes'
import CorteInventario    from './components/reportes/CorteInventario'
import InventarioFisico   from './components/reportes/InventarioFisico'
import InformeKardex      from './components/reportes/InformeKardex'
import InformeTransferenciasInternas from './components/reportes/InformeTransferenciasInternas'
import InformeBalanceHierro from './components/reportes/InformeBalanceHierro'
import RegistrarFundida    from './components/fundicion/RegistrarFundida'
import ListaFundidas       from './components/fundicion/ListaFundidas'
import CrearOrdenMoldeo    from './components/fundicion/CrearOrdenMoldeo'
import ListaOrdenesMoldeo  from './components/fundicion/ListaOrdenesMoldeo'
import RecogidaFundida     from './components/fundicion/RecogidaFundida'
import AnaliticaFundicion  from './components/fundicion/AnaliticaFundicion'
import InicioFundicion     from './components/fundicion/InicioFundicion'
import Coquillada          from './components/fundicion/Coquillada'
import InformeNomina       from './components/reportes/InformeNomina'
import RegistroMecanizado       from './components/mecanizados/RegistroMecanizado'
import GestionPaquetes          from './components/mecanizados/GestionPaquetes'
import TransferenciasPendientes from './components/transferencias/TransferenciasPendientes'
import NoConformidades          from './components/calidad/NoConformidades'
import NuevaOrdenOF        from './components/of/NuevaOrden'
import ListaOrdenesOF       from './components/of/ListaOrdenes'
import AlistarDespachos     from './components/of/AlistarDespachos'
import CalendarioOF         from './components/of/Calendario'
import ProductosOF          from './components/of/ProductosOF'
import ConsecutivosEquipos from './components/of/consecutivos/Consecutivos'
import CosteoFichas         from './components/costeo/CosteoFichas'
import CosteoFicha          from './components/costeo/CosteoFicha'
import EtapasMaestro        from './components/costeo/EtapasMaestro'
import CifMaestro           from './components/costeo/CifMaestro'
import EquiposMaestro       from './components/costeo/EquiposMaestro'
import CosteoPasos          from './components/costeo/pasos/CosteoPasos'
import BasesCosteo          from './components/costeo/pasos/BasesCosteo'
import TableroMaquina       from './components/costeo/inicio/TableroMaquina'
import DiagramaMaquina      from './components/costeo/inicio/DiagramaMaquina'
import OrdenesCompra            from './components/compras/OrdenesCompra'
import ListaEmpleados           from './components/rrhh/ListaEmpleados'
import FichaEmpleado            from './components/rrhh/FichaEmpleado'
import Organigrama              from './components/rrhh/Organigrama'
import FichaCargo               from './components/rrhh/FichaCargo'
import Novedades                from './components/rrhh/Novedades'
import Calendario               from './components/rrhh/Calendario'
import Nomina                   from './components/rrhh/nomina/Nomina'
import PeriodoNomina            from './components/rrhh/nomina/PeriodoNomina'
import LiquidacionPersona       from './components/rrhh/nomina/LiquidacionPersona'
import TarifasDestajo           from './components/rrhh/nomina/TarifasDestajo'
import Desempeno                from './components/rrhh/desempeno/Desempeno'
import CicloDesempeno           from './components/rrhh/desempeno/CicloDesempeno'
import EvaluacionPersona        from './components/rrhh/desempeno/EvaluacionPersona'
import PlanJefes                from './components/rrhh/desempeno/PlanJefes'
import EntregasDotacion         from './components/rrhh/dotacion/EntregasDotacion'
import PlanillasProduccion      from './components/ensamble/PlanillasProduccion'
import SerialesMaquina          from './components/ensamble/SerialesMaquina'
import Mantenimiento            from './components/mantenimiento/Mantenimiento'
import PosicionFinanzas         from './components/finanzas/Posicion'
import FlujoCaja                from './components/finanzas/FlujoCaja'
import Eeff                     from './components/finanzas/Eeff'
import Impuestos                from './components/finanzas/Impuestos'
import ComprobantesConta        from './components/contabilidad/Comprobantes'
import ComprobanteConta         from './components/contabilidad/Comprobante'
import PlanCuentas              from './components/contabilidad/PlanCuentas'
import AuxiliarConta            from './components/contabilidad/Auxiliar'
import { BalanceGeneral, EstadoResultados } from './components/contabilidad/Informes'
import BalancePrueba            from './components/contabilidad/BalancePrueba'
import CierreMes                from './components/contabilidad/CierreMes'
import TraerOdoo               from './components/contabilidad/TraerOdoo'
import RecibosCaja              from './components/contabilidad/Recibos'
import CarteraClientes          from './components/contabilidad/Cartera'
import ComprasConta             from './components/contabilidad/Compras'
import Remision                 from './components/ventas/Remision'
import Compra                   from './components/contabilidad/Compra'
import Recibo                   from './components/contabilidad/Recibo'
import Pago                     from './components/contabilidad/Pago'
import NuevoRecibo              from './components/contabilidad/NuevoRecibo'
import NuevoCruce               from './components/contabilidad/NuevoCruce'
import Cruce                    from './components/contabilidad/Cruce'
import NuevoPago                from './components/contabilidad/NuevoPago'
import NuevaCompra              from './components/contabilidad/NuevaCompra'
import PagosProveedores         from './components/contabilidad/Egresos'
import PorPagar                 from './components/contabilidad/PorPagar'
import EstadoCuenta             from './components/contabilidad/EstadoCuenta'
import Cotizaciones             from './components/ventas/Cotizaciones'
import Cotizacion               from './components/ventas/Cotizacion'
import Remisiones               from './components/ventas/Remisiones'
import NuevaRemision            from './components/ventas/NuevaRemision'
import ListaPrecios             from './components/ventas/ListaPrecios'
import Postventa                from './components/ventas/Postventa'
import ProyectosInnovacion      from './components/innovacion/ProyectosInnovacion'
import FichaProyectoInnovacion  from './components/innovacion/FichaProyecto'
import Manuales                 from './components/manuales/Manuales'
import Contactos, { Contacto, NuevoContacto } from './components/contactos/Contactos'
import Reuniones                from './components/reuniones/Reuniones'
import Reunion                  from './components/reuniones/Reunion'
import CrmMarketing             from './components/marketing/Crm'
import GoogleAdsMarketing       from './components/marketing/GoogleAds'
import InversionMarketing       from './components/marketing/Inversion'
import CampanasMarketing        from './components/marketing/Campanas'
import ContenidoMarketing       from './components/marketing/Contenido'
import { MODULOS }              from './permisos/modulos'

// Al pasar de "Editar OF" (/of/nueva?editar=...) a "Nueva OF" React reutilizaba el formulario
// con los datos de la OF editada; con la clave arranca limpio cada vez que cambia la OF.
function NuevaOrdenOFConClave() {
  const [params] = useSearchParams()
  return <NuevaOrdenOF key={params.get('editar') || 'nueva'} />
}

function Cargando() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <Spinner />
    </div>
  )
}

function AppRoutes() {
  const { session, cargando, rolEfectivo, puede, puedeRuta, esComercial } = useAuth()

  if (cargando) return <Cargando />

  // Sin sesión → Login
  if (!session) {
    return (
      <Routes>
        <Route path="/login"          element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*"               element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  // Pantallas por ruta. Qué rutas abre cada persona lo decide su rol en Configuración ›
  // Permisos (tabla rol_permisos, catálogo en src/permisos/modulos.js); ADMIN abre todo.
  const registrarMov = rolEfectivo === 'ADMIN' || rolEfectivo === 'LOGISTICA' ? <RegistrarMovimiento /> : <RegistrarMovimientoAlmacenista />
  const PANTALLAS = {
    '/productos': <GestionProductos />, '/movimientos/nuevo': registrarMov, '/movimientos': <Historial />, '/motores': <MotoresSerial />,
    '/transferencias': <TransferenciasPendientes />, '/mecanizados/paquetes': <GestionPaquetes />,
    '/reportes': <Informes />, '/reportes/corte': <IrAInforme clave="corte" />, '/reportes/inventario-fisico': <IrAInforme clave="fisico" />, '/reportes/kardex': <IrAInforme clave="kardex" />,
    '/pedidos': <ListaPedidos />, '/ordenes-compra': <OrdenesCompra />, '/proveedores': <Navigate to="/contactos?ver=proveedores" replace />,
    '/fundidas': <ListaFundidas />, '/fundidas/nueva': <RegistrarFundida />, '/moldeo': <ListaOrdenesMoldeo />, '/moldeo/nueva': <CrearOrdenMoldeo />,
    // El BOM de Fundición vive en Paquetes › Fundición desde el 09/12/2026 (un solo lugar)
    '/moldeo/catalogo': <Navigate to="/mecanizados/paquetes?bodega=fundicion" replace />, '/recogida': <RecogidaFundida />, '/coquillada': <Coquillada />, '/nomina/fundicion': <InformeNomina />, '/analitica/fundicion': <AnaliticaFundicion />,
    '/reportes/balance-hierro': <InformeBalanceHierro />, // Ventas internas salió del menú el 19/12/2026 (Angie): lo da Transferencias internas
    '/reportes/ventas-internas-fundicion': <Navigate to="/reportes/transferencias-internas" replace />,
    '/reportes/transferencias-internas': <IrAInforme clave="transferencias" />,
    '/mecanizados/registro': <RegistroMecanizado />, '/ensamble': <PlanillasProduccion />, '/ensamble/seriales': <SerialesMaquina />,
    '/calidad': <NoConformidades />, '/mantenimiento': <Mantenimiento />,
    '/of/nueva': <NuevaOrdenOFConClave />, '/of/ordenes': <ListaOrdenesOF />, '/of/alistar': <AlistarDespachos />, '/of/resumen': <Navigate to="/of/ordenes?vista=resumen" replace />, '/of/calendario': <CalendarioOF />,
    '/of/productos': <ProductosOF />, '/of/clientes': <Navigate to="/contactos?ver=clientes" replace />, '/of/consecutivos': <ConsecutivosEquipos />,
    '/costeo': <CosteoFichas />, '/costeo/fichas/:id': <CosteoFicha />, '/costeo/etapas': <EtapasMaestro />, '/costeo/cif': <CifMaestro />, '/costeo/equipos': <EquiposMaestro />, '/costeo/bases': <BasesCosteo />, '/costeo/pasos/:paso': <CosteoPasos />, '/costeo/maquina/:id': <TableroMaquina />, '/costeo/diagrama/:id': <DiagramaMaquina />,
    '/rrhh/empleados': <ListaEmpleados />, '/rrhh/empleados/:id': <FichaEmpleado />, '/rrhh/organigrama': <Organigrama />, '/rrhh/organigrama/:id': <FichaCargo />,
    '/rrhh/novedades': <Novedades />, '/rrhh/calendario': <Calendario />, '/rrhh/nomina': <Nomina />, '/rrhh/nomina/tarifas': <TarifasDestajo />,
    '/rrhh/nomina/:periodoId': <PeriodoNomina />, '/rrhh/nomina/:periodoId/:liqId': <LiquidacionPersona />,
    '/rrhh/desempeno': <Desempeno />, '/rrhh/desempeno/plan-jefes': <PlanJefes />, '/rrhh/desempeno/:cicloId': <CicloDesempeno />, '/rrhh/desempeno/:cicloId/:evalId': <EvaluacionPersona />, '/rrhh/dotacion': <EntregasDotacion />,
    '/finanzas/posicion': <PosicionFinanzas />, '/finanzas/flujo': <FlujoCaja />, '/finanzas/eeff': <Eeff />, '/finanzas/impuestos': <Impuestos />,
    '/contabilidad/comprobantes': <ComprobantesConta />, '/contabilidad/comprobantes/:id': <ComprobanteConta />, '/contabilidad/plan': <PlanCuentas />,
    '/contabilidad/terceros': <Navigate to="/contactos" replace />, '/contabilidad/auxiliar': <AuxiliarConta />, '/contabilidad/balance': <BalancePrueba />, '/contabilidad/balance-general': <BalanceGeneral />, '/contabilidad/resultados': <EstadoResultados />, '/contabilidad/cierre': <CierreMes />, '/contabilidad/odoo': <TraerOdoo />,
    '/contabilidad/recibos': <RecibosCaja />, '/contabilidad/recibos/nuevo': <NuevoRecibo />, '/contabilidad/recibos/:id': <Recibo />, '/contabilidad/cartera': <CarteraClientes />,
    '/contabilidad/compras': <ComprasConta />, '/contabilidad/compras/nueva': <NuevaCompra />, '/contabilidad/compras/:id': <Compra />, '/contabilidad/pagos': <PagosProveedores />, '/contabilidad/pagos/nuevo': <NuevoPago />, '/contabilidad/pagos/:id': <Pago />, '/contabilidad/cruces/nuevo': <NuevoCruce />, '/contabilidad/cruces/:id': <Cruce />, '/contabilidad/por-pagar': <PorPagar />, '/contabilidad/cuentas/:id': <EstadoCuenta />,
    '/ventas/cotizaciones': <Cotizaciones />, '/ventas/cotizaciones/:id': <Cotizacion />, '/contabilidad/remisiones': <Remisiones />, '/contabilidad/remisiones/nueva': <NuevaRemision />, '/contabilidad/remisiones/:id': <Remision />, '/ventas/precios': <ListaPrecios />,
    '/ventas/postventa': <Postventa />,
    '/innovacion': <ProyectosInnovacion />, '/innovacion/:id': <FichaProyectoInnovacion />,
    '/manuales': <Manuales />,
    '/contactos': <Contactos />, '/contactos/nuevo': <NuevoContacto />, '/contactos/:id': <Contacto />,
    '/reuniones': <Reuniones />, '/reuniones/:id': <Reunion />,
    '/marketing/crm': <CrmMarketing />, '/marketing/google': <GoogleAdsMarketing />, '/marketing/inversion': <InversionMarketing />, '/marketing/campanas': <CampanasMarketing />, '/marketing/contenido': <ContenidoMarketing />,
    '/config': <GestionConfig />,
  }
  const permitidos = MODULOS.filter(m => puede(m.clave))
  const rutasPermitidas = permitidos.flatMap(m => m.rutas).filter(puedeRuta)
  const primera = rutasPermitidas.find(r => !r.includes(':'))

  // Inicio según el rol: gerencia, consulta de ventas, registro de bodega o la primera pantalla que tenga
  const inicio = rolEfectivo === 'ADMIN' ? <Layout><InicioGerencia /></Layout>
    : rolEfectivo === 'CONSULTOR' ? <Layout><DashboardConsultor /></Layout>
    : rolEfectivo === 'RRHH' && puede('rrhh') ? <Layout><InicioGerencia modo="rrhh" /></Layout>
    : esComercial ? <Layout><InicioVentas /></Layout>
    : rolEfectivo === 'LOGISTICA' ? <Layout><InicioGerencia modo="logistica" /></Layout>
    // Jefe de Fundición: merma de hierro y piezas no conformes (KPIs 2027) + su inicio de siempre
    : rolEfectivo === 'JEFE_FUNDICION' && puede('fundicion') ? <Layout><InicioFundicion /></Layout>
    : puede('movimientos') ? <Layout><DashboardLogistica /></Layout>
    : primera ? <Navigate to={primera} replace />
    : <Layout><SinModulos /></Layout>

  return (
    <Routes>
      <Route path="/"          element={inicio} />
      <Route path="/dashboard" element={inicio} />
      {/* Analítica quedó dentro del Inicio de gerencia (2026-10-28) */}
      <Route path="/analitica" element={<Navigate to="/dashboard" replace />} />
      <Route path="/marketing" element={<Navigate to="/marketing/inversion" replace />} />
      <Route path="/ventas/remisiones" element={<Navigate to="/contabilidad/remisiones" replace />} />
      <Route path="/contabilidad/ventas-centro" element={<Navigate to="/contabilidad/resultados?columnas=centro" replace />} />
      {rutasPermitidas.map(ruta => PANTALLAS[ruta] &&
        <Route key={ruta} path={ruta} element={<Layout>{PANTALLAS[ruta]}</Layout>} />)}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}

// Rol sin ningún módulo asignado en Configuración › Permisos
function SinModulos() {
  return (
    <div className="max-w-md mx-auto mt-16 bg-white border border-feisen-borde rounded-xl p-6 text-center">
      <p className="font-semibold text-feisen-texto">Tu usuario todavía no tiene módulos asignados</p>
      <p className="text-sm text-feisen-texto-2 mt-1">Pídele a la administración que le dé permisos a tu rol en Configuración › Permisos.</p>
    </div>
  )
}

export default function App() {
  return (
    <ErrorPantalla>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorPantalla>
  )
}

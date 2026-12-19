import ErrorPantalla from './ErrorPantalla'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { LayoutDashboard, Package, ArrowUpDown, ShoppingCart, Settings, LogOut, Menu, X, KeyRound, RefreshCw, CalendarDays, Eye, Flame, Layers, Factory, FileSpreadsheet, PackageCheck, Download, Upload, ClipboardList, TrendingUp, Activity, Wrench, ShieldAlert, Boxes, FileText, Users, Warehouse, Truck, ChevronDown, ChevronRight, ClipboardCheck, Scale, HardHat, Network, CalendarClock, Wallet, Target, FilePlus, ListChecks, Building2, Calculator, Cog, History, ArrowsLeftRight, Table, CalendarCheck, Swap, MoveRight, TreeStructure, Money, ChartLine, TrayArrowDown, Invoice, BookOpenText, BookOpen, Files, CalendarDots, Tag, Engine, UsersThree, Shirt, SealCheck, Handshake, Toolbox, Bank, Percent, Storefront, Lightbulb, Disc, Hash, Receipt, ListTree, Lock, HandCoins, UserList, Megaphone, GoogleLogo, Contact, Star } from './iconos'
import { useUpdateAvailable } from '../../hooks/useUpdateAvailable'
import { pantallaNueva, queHayAMedias } from '../../lib/actualizacion'
import { Fragment, useEffect, useState } from 'react'
import Modal from './Modal'
import Alerta from './Alerta'
import logoFeisen from '../../assets/logo-feisen.png'

// Admin: menú por módulos de la empresa. Cada `modulo` se muestra desplegable con sus
// submódulos; `abajo` va al final, separado (Configuración).
const MODULOS = {
  'Inventarios':      Warehouse,
  'Logística':        Truck,
  'Mecanizados':      Wrench,
  'Fundición':        Flame,
  'Producción y Ensamble': Factory,
  'Ventas':           Handshake,
  'Costeo':           Calculator,
  'Recursos Humanos': HardHat,
  'Calidad':          SealCheck,
  'Mantenimiento':    Toolbox,
  'Finanzas':         Bank,
  'Contabilidad':     BookOpenText,
  'Innovación':       Lightbulb,
  'Marketing':        Megaphone,
}

// Nombre corto en el menú para que no ocupe dos renglones (en las pantallas sigue el completo)
const NOMBRE_EN_MENU = { 'Producción y Ensamble': 'Ensamble' }

const NAV_ADMIN = [
  { to: '/dashboard',                         icon: LayoutDashboard, label: 'Inicio' },
  { to: '/productos',                         icon: Package,         label: 'Productos',          modulo: 'Inventarios' },
  { to: '/movimientos/nuevo',                 icon: ArrowsLeftRight,     label: 'Movimiento',         modulo: 'Inventarios' },
  { to: '/mecanizados/paquetes',              icon: Boxes,           label: 'Paquetes',           modulo: 'Inventarios' },
  { to: '/movimientos',                       icon: History,       label: 'Historial',          modulo: 'Inventarios' },
  { to: '/motores',                           icon: Engine,          label: 'Motores por serial', modulo: 'Inventarios' },
  { to: '/reportes/inventario-fisico',        icon: ClipboardCheck,  label: 'Inventario físico',  modulo: 'Inventarios' },
  { to: '/reportes/kardex',                   icon: Table, label: 'Kardex',             modulo: 'Inventarios' },
  { to: '/reportes/transferencias-internas',  icon: MoveRight, label: 'Transferencias internas', modulo: 'Inventarios' },
  { to: '/reportes/corte',                    icon: CalendarCheck,    label: 'Corte de inventario', modulo: 'Inventarios' },
  { to: '/pedidos',                           icon: ShoppingCart,    label: 'Pedidos',            modulo: 'Logística' },
  { to: '/ordenes-compra',                    icon: FileText,        label: 'Órdenes de compra',  modulo: 'Logística' },
  { to: '/mecanizados/registro',              icon: Wrench,          label: 'Registro',           modulo: 'Mecanizados' },
  { to: '/transferencias',                    icon: Swap,   label: 'Transferencias',     modulo: 'Mecanizados' },
  { to: '/fundidas',                          icon: Flame,           label: 'Fundidas',           modulo: 'Fundición' },
  { to: '/moldeo',                            icon: Layers,          label: 'Moldeo',             modulo: 'Fundición' },
  { to: '/recogida',                          icon: TrayArrowDown,    label: 'Recogida',           modulo: 'Fundición' },
  { to: '/coquillada',                        icon: Disc,             label: 'Coquillada',         modulo: 'Fundición' },
  { to: '/nomina/fundicion',                  icon: Money, label: 'Nómina',             modulo: 'Fundición' },
  { to: '/reportes/balance-hierro',           icon: Scale,           label: 'Balance de hierro',  modulo: 'Fundición' },
  { to: '/reportes/ventas-internas-fundicion', icon: Invoice,        label: 'Ventas internas',    modulo: 'Fundición' },
  { to: '/ensamble',                          icon: ClipboardList,   label: 'Planillas',          modulo: 'Producción y Ensamble' },
  { to: '/ensamble/seriales',                 icon: Tag,             label: 'Números de máquina', modulo: 'Producción y Ensamble' },
  { to: '/of/alistar',                        icon: CalendarCheck,   label: 'Alistar despachos',  modulo: 'Producción y Ensamble' },
  { to: '/ventas/cotizaciones',               icon: FileText,        label: 'Cotizaciones',       modulo: 'Ventas' },
  { to: '/ventas/precios',                    icon: Money,           label: 'Lista de precios',   modulo: 'Ventas' },
  { to: '/ventas/postventa',                  icon: Star,            label: 'Postventa',          modulo: 'Ventas' },
  { to: '/of/nueva',                          icon: FilePlus,        label: 'Nueva OF',           modulo: 'Ventas' },
  { to: '/of/ordenes',                        icon: Files,   label: 'Órdenes',            modulo: 'Ventas' },
  { to: '/of/resumen',                        icon: ListChecks,      label: 'Resumen',            modulo: 'Ventas' },
  { to: '/of/calendario',                     icon: CalendarDots,    label: 'Calendario',         modulo: 'Ventas' },
  { to: '/of/productos',                      icon: Tag,         label: 'Productos OF',       modulo: 'Ventas' },
  { to: '/of/consecutivos',                   icon: Hash,            label: 'Consecutivos',       modulo: 'Ventas' },
  // Costeo (2026-11-26, Angie): un solo ítem. Las etapas (despiece, hojas de ruta, materia prima, tiempos)
  // se ven dentro de cada máquina; las bases (responsables, CIF, equipos) se abren desde el inicio de Costeo.
  { to: '/costeo',                            icon: Calculator,      label: 'Fichas de costeo',   modulo: 'Costeo' },
  { to: '/rrhh/empleados',                    icon: UsersThree,           label: 'Colaboradores',      modulo: 'Recursos Humanos' },
  { to: '/rrhh/organigrama',                  icon: Network,         label: 'Organigrama',        modulo: 'Recursos Humanos' },
  { to: '/rrhh/novedades',                    icon: CalendarClock,   label: 'Novedades',          modulo: 'Recursos Humanos' },
  { to: '/rrhh/calendario',                   icon: CalendarDays,    label: 'Calendario',         modulo: 'Recursos Humanos' },
  { to: '/rrhh/nomina',                       icon: Wallet,          label: 'Nómina',             modulo: 'Recursos Humanos' },
  { to: '/rrhh/desempeno',                    icon: Target,          label: 'Desempeño',          modulo: 'Recursos Humanos' },
  { to: '/calidad',                           icon: SealCheck,     label: 'No conformidades',   modulo: 'Calidad' },
  { to: '/mantenimiento',                     icon: Toolbox,       label: 'Equipos de planta',  modulo: 'Mantenimiento' },
  { to: '/finanzas/eeff',                     icon: Table,         label: 'EEFF',               modulo: 'Finanzas' },
  { to: '/finanzas/posicion',                 icon: Scale,         label: 'Cartera y pagos',    modulo: 'Finanzas' },
  { to: '/finanzas/flujo',                    icon: Bank,          label: 'Flujo de caja',      modulo: 'Finanzas' },
  { to: '/finanzas/impuestos',                icon: Percent,       label: 'Impuestos',          modulo: 'Finanzas' },
  // Contabilidad de FC, organizada como en Odoo (2026-12-15, Angie): `seccion` = subtítulo dentro del módulo
  { to: '/contabilidad/remisiones',           icon: Truck,         label: 'Remisiones',           modulo: 'Contabilidad', seccion: 'Clientes' },
  { to: '/contabilidad/recibos',              icon: HandCoins,     label: 'Recibos de caja',      modulo: 'Contabilidad', seccion: 'Clientes' },
  { to: '/contabilidad/cartera',              icon: UserList,      label: 'Cartera de clientes',  modulo: 'Contabilidad', seccion: 'Clientes' },
  { to: '/contabilidad/compras',              icon: ShoppingCart,  label: 'Compras',              modulo: 'Contabilidad', seccion: 'Proveedores' },
  { to: '/contabilidad/pagos',                icon: Money,         label: 'Pagos a proveedores',  modulo: 'Contabilidad', seccion: 'Proveedores' },
  { to: '/contabilidad/por-pagar',            icon: Invoice,       label: 'Cuentas por pagar',    modulo: 'Contabilidad', seccion: 'Proveedores' },
  { to: '/contabilidad/comprobantes',         icon: Receipt,       label: 'Comprobantes',         modulo: 'Contabilidad', seccion: 'Contabilidad' },
  { to: '/contabilidad/plan',                 icon: ListTree,      label: 'Plan de cuentas',      modulo: 'Contabilidad', seccion: 'Contabilidad' },
  { to: '/contabilidad/cierre',               icon: Lock,          label: 'Cierre de mes',        modulo: 'Contabilidad', seccion: 'Contabilidad' },
  { to: '/contabilidad/odoo',                 icon: Download,      label: 'Traer de Odoo FC',     modulo: 'Contabilidad', seccion: 'Contabilidad' },
  { to: '/contabilidad/balance-general',      icon: Table,         label: 'Balance general',      modulo: 'Contabilidad', seccion: 'Reportes' },
  { to: '/contabilidad/resultados',           icon: ChartLine,     label: 'PyG',                  modulo: 'Contabilidad', seccion: 'Reportes' },
  { to: '/contabilidad/balance',              icon: Scale,         label: 'Balance de prueba',    modulo: 'Contabilidad', seccion: 'Reportes' },
  { to: '/contabilidad/auxiliar',             icon: BookOpen,      label: 'Libro auxiliar',       modulo: 'Contabilidad', seccion: 'Reportes' },
  { to: '/innovacion',                       icon: Lightbulb,     label: 'Proyectos',          modulo: 'Innovación' },
  { to: '/marketing/crm',                    icon: UsersThree,    label: 'CRM',                modulo: 'Marketing' },
  { to: '/marketing/google',                 icon: GoogleLogo,    label: 'Google Ads',         modulo: 'Marketing' },
  { to: '/marketing/inversion',              icon: ChartLine,     label: 'Inversión y retorno', modulo: 'Marketing' },
  { to: '/marketing/campanas',               icon: Target,        label: 'Campañas',           modulo: 'Marketing' },
  { to: '/marketing/contenido',              icon: CalendarDots,  label: 'Calendario de contenido', modulo: 'Marketing' },
  // Suelto (sin módulo): sale arriba en el menú, pero al final para no cambiar la barra inferior del celular
  { to: '/manuales',                          icon: BookOpen,        label: 'Manuales' },
  { to: '/contactos',                         icon: Contact,         label: 'Contactos' },
  { to: '/reuniones',                         icon: UsersThree,      label: 'Reuniones' },
  { to: '/config',                            icon: Settings,        label: 'Configuración',      abajo: true },
]

const NAV_LOGISTICA = [
  { to: '/dashboard',         icon: LayoutDashboard, label: 'Inicio' },
  { to: '/productos',         icon: Package,         label: 'Productos' },
  { to: '/movimientos',       icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo', icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',           icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/ordenes-compra',    icon: FileText,         label: 'Órdenes de compra' },
  { to: '/contactos',         icon: Contact,          label: 'Contactos' },
  { to: '/calidad',           icon: SealCheck,      label: 'Calidad' },
]

const NAV_ALMACENISTA = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/productos',                      icon: Package,         label: 'Productos' },
  { to: '/movimientos',                    icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
]

const NAV_JEFE_FUNDICION = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/productos',                      icon: Package,         label: 'Productos' },
  { to: '/movimientos',                    icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/transferencias',                 icon: Swap,    label: 'Transferencias' },
  { to: '/calidad',                        icon: SealCheck,      label: 'Calidad' },
  { to: '/mantenimiento',                  icon: Toolbox,          label: 'Mantenimiento' },
  { to: '/fundidas',                       icon: Flame,            label: 'Fundidas',  grupo: 'Fundición' },
  { to: '/moldeo',                         icon: Layers,           label: 'Moldeo',    grupo: 'Fundición' },
  { to: '/recogida',                       icon: TrayArrowDown,     label: 'Recogida',  grupo: 'Fundición' },
  { to: '/coquillada',                     icon: Disc,              label: 'Coquillada', grupo: 'Fundición' },
  { to: '/nomina/fundicion',               icon: Money,  label: 'Nómina',    grupo: 'Fundición' },
  { to: '/mecanizados/paquetes',           icon: TreeStructure,          label: 'BOM',       grupo: 'Fundición' }, // Paquetes de Fundición = máquinas del BOM
]

const NAV_JEFE_MECANIZADOS = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/mecanizados/registro',           icon: Wrench,           label: 'Mecanizado' },
  { to: '/transferencias',                 icon: Swap,    label: 'Transferencias' },
  { to: '/calidad',                        icon: SealCheck,      label: 'Calidad' },
  { to: '/mantenimiento',                  icon: Toolbox,          label: 'Mantenimiento' },
  { to: '/productos',                      icon: Package,         label: 'Productos' },
  { to: '/movimientos',                    icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
]

const NAV_JEFE_ENSAMBLE = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/ensamble',                       icon: ClipboardList,    label: 'Planillas' },
  { to: '/ensamble/seriales',              icon: Tag,              label: 'Máquinas' },
  { to: '/productos',                      icon: Package,         label: 'Productos' },
  { to: '/movimientos',                    icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/calidad',                        icon: SealCheck,      label: 'Calidad' },
  { to: '/mantenimiento',                  icon: Toolbox,          label: 'Mantenimiento' },
]

const NAV_OPERARIO = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/productos',                      icon: Package,         label: 'Productos' },
  { to: '/movimientos',                    icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
]

// Barra inferior móvil curada — prioriza las acciones más usadas por cada rol
const MOBILE_OPERARIO = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/productos',                      icon: Package,          label: 'Productos' },
]
const MOBILE_ALMACENISTA = [
  { to: '/dashboard',         icon: LayoutDashboard, label: 'Inicio' },
  { to: '/movimientos',       icon: History,        label: 'Historial' },
  { to: '/movimientos/nuevo', icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',           icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/productos',         icon: Package,          label: 'Productos' },
]
const MOBILE_JEFE_MECANIZADOS = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/mecanizados/registro',           icon: Wrench,          label: 'Mecanizado' },
  { to: '/transferencias',                 icon: Swap,   label: 'Transf.' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/calidad',                        icon: SealCheck,      label: 'Calidad' },
]
const MOBILE_JEFE_ENSAMBLE = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/ensamble',                       icon: ClipboardList,    label: 'Planillas' },
  { to: '/ensamble/seriales',              icon: Tag,              label: 'Máquinas' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/productos',                      icon: Package,          label: 'Productos' },
]
const MOBILE_JEFE_FUNDICION = [
  { to: '/dashboard',                      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/movimientos/nuevo',              icon: ArrowsLeftRight,      label: 'Movimiento' },
  { to: '/transferencias',                 icon: Swap,   label: 'Transferencias' },
  { to: '/pedidos',                        icon: ShoppingCart,     label: 'Pedidos' },
  { to: '/fundidas',                       icon: Flame,            label: 'Fundidas' },
  { to: '/calidad',                        icon: SealCheck,      label: 'Calidad' },
]

// Leonardo Cardozo: Jefe de Mantenimiento, Innovación y Diseño (pedido de Angie, 2026-11-24:
// Innovación visible y sin OF). Proyectos va de primero para que también salga en la barra del celular.
const NAV_JEFE_MANTENIMIENTO = [
  { to: '/dashboard',            icon: LayoutDashboard, label: 'Inicio' },
  { to: '/innovacion',           icon: Lightbulb,       label: 'Proyectos de innovación', corto: 'Proyectos' },
  { to: '/mantenimiento',        icon: Toolbox,         label: 'Equipos de planta', corto: 'Equipos' },
  { to: '/mecanizados/registro', icon: Wrench,          label: 'Registro de mecanizado', corto: 'Mecanizado' },
  { to: '/calidad',              icon: SealCheck,       label: 'Calidad' },
  { to: '/pedidos',              icon: ShoppingCart,    label: 'Pedidos' },
]
const MOBILE_JEFE_MANTENIMIENTO = [
  { to: '/dashboard',            icon: LayoutDashboard, label: 'Inicio' },
  { to: '/innovacion',           icon: Lightbulb,       label: 'Proyectos' },
  { to: '/mantenimiento',        icon: Toolbox,         label: 'Equipos' },
  { to: '/mecanizados/registro', icon: Wrench,          label: 'Mecanizado' },
  { to: '/pedidos',              icon: ShoppingCart,    label: 'Pedidos' },
]

const NAV_RRHH = [
  { to: '/dashboard',        icon: LayoutDashboard, label: 'Inicio' },
  { to: '/rrhh/empleados',   icon: UsersThree,   label: 'Colaboradores' },
  { to: '/rrhh/organigrama', icon: Network, label: 'Organigrama' },
  { to: '/rrhh/novedades',   icon: CalendarClock, label: 'Novedades' },
  { to: '/rrhh/calendario',  icon: CalendarDays,  label: 'Calendario' },
  { to: '/rrhh/nomina',      icon: Wallet,        label: 'Nómina' },
  { to: '/rrhh/desempeno',   icon: Target,        label: 'Desempeño' },
  // Bodega de Administración: dotación, papelería y aseo
  { to: '/rrhh/dotacion',     icon: Shirt,        label: 'Entregar dotación', grupo: 'Bodega Administración' },
  { to: '/productos',         icon: Package,      label: 'Productos',  grupo: 'Bodega Administración' },
  { to: '/movimientos/nuevo', icon: ArrowsLeftRight,  label: 'Movimiento', grupo: 'Bodega Administración' },
  { to: '/movimientos',       icon: History,    label: 'Historial',  grupo: 'Bodega Administración' },
  { to: '/pedidos',           icon: ShoppingCart, label: 'Pedidos',    grupo: 'Bodega Administración' },
]
const MOBILE_RRHH = [
  { to: '/dashboard',      icon: LayoutDashboard, label: 'Inicio' },
  { to: '/rrhh/empleados', icon: UsersThree,         label: 'Personas' },
  { to: '/rrhh/novedades', icon: CalendarClock, label: 'Novedades' },
  { to: '/rrhh/nomina',    icon: Wallet,        label: 'Nómina' },
  { to: '/pedidos',        icon: ShoppingCart,  label: 'Pedidos' },
]

const NAV_CONSULTOR = [
  { to: '/dashboard',   icon: Package,      label: 'Stock' },
  { to: '/movimientos', icon: History,    label: 'Historial' },
]
const MOBILE_CONSULTOR = [
  { to: '/dashboard',   icon: Package,      label: 'Stock' },
  { to: '/movimientos', icon: History,    label: 'Historial' },
]

const BADGE = {
  ADMIN:             { color: 'bg-feisen-rojo text-white',   label: 'Admin' },
  LOGISTICA:         { color: 'bg-feisen-azul text-white',   label: 'Logística' },
  ALMACENISTA:       { color: 'bg-emerald-600 text-white',   label: 'Almacenista' },
  OPERARIO:          { color: 'bg-teal-600 text-white',       label: 'Operario' },
  CONSULTOR:         { color: 'bg-gray-500 text-white',      label: 'Consultor' },
  JEFE_FUNDICION:    { color: 'bg-orange-600 text-white',    label: 'Jefe Fundición' },
  JEFE_MECANIZADOS:  { color: 'bg-purple-600 text-white',    label: 'Jefe Mecanizados' },
  JEFE_ENSAMBLE:     { color: 'bg-teal-600 text-white',      label: 'Jefe Ensamble' },
  RRHH:              { color: 'bg-pink-600 text-white',      label: 'Recursos Humanos' },
  JEFE_MANTENIMIENTO: { color: 'bg-slate-600 text-white',    label: 'Mantenimiento e Innovación' },
}

export default function Layout({ children }) {
  const { perfil, logout, esAdmin, esComercial, esLogistica, esAlmacenista, esOperario, esJefeFundicion, esJefeMecanizados, esJefeEnsamble, esConsultor, esRRHH, esAdminReal, rolPreview, setRolPreview, puedeRuta } = useAuth()
  const location  = useLocation()
  const navigate  = useNavigate()
  const [menuAbierto,   setMenuAbierto]   = useState(false)
  const [modalPwd,      setModalPwd]      = useState(false)
  const [formPwd,       setFormPwd]       = useState({ nueva: '', confirmar: '' })
  const [msgPwd,        setMsgPwd]        = useState(null)
  const [guardandoPwd,  setGuardandoPwd]  = useState(false)

  // Contador de Manuales en el menú: documentos por leer, trámites que le tocan y revisiones
  // vencidas (función manuales_mis_avisos). La pantalla de Manuales avisa con 'manuales-cambio'.
  const [avisosManuales, setAvisosManuales] = useState(0)
  const veManuales = puedeRuta('/manuales')
  useEffect(() => {
    if (!veManuales) return
    let vivo = true
    const cargar = () => supabase.rpc('manuales_mis_avisos').then(({ data }) => {
      const a = data?.[0]
      if (vivo && a) setAvisosManuales(a.por_leer + a.te_toca + a.revision_vencida)
    })
    cargar()
    window.addEventListener('manuales-cambio', cargar)
    return () => { vivo = false; window.removeEventListener('manuales-cambio', cargar) }
  }, [veManuales, perfil?.id])

  // Menú: el orden curado de cada rol, filtrado por sus permisos (Configuración › Permisos),
  // más los módulos que se le hayan dado y no estaban en su lista, agrupados por módulo.
  const esJefeMantenimiento = !esAdmin && (rolPreview || perfil?.rol) === 'JEFE_MANTENIMIENTO'
  const navBase = esAdmin          ? NAV_ADMIN
    : esLogistica        ? NAV_LOGISTICA
    : esAlmacenista      ? NAV_ALMACENISTA
    : esOperario         ? NAV_OPERARIO
    : esJefeFundicion    ? NAV_JEFE_FUNDICION
    : esJefeMecanizados  ? NAV_JEFE_MECANIZADOS
    : esJefeEnsamble     ? NAV_JEFE_ENSAMBLE
    : esConsultor        ? NAV_CONSULTOR
    : esRRHH             ? NAV_RRHH
    : esJefeMantenimiento ? NAV_JEFE_MANTENIMIENTO
    : []
  const permitido = item => item.to === '/dashboard' || puedeRuta(item.to)
  // Órdenes de fabricación a la mano para quien no es admin (jefes de área, comerciales, despachos):
  // va de segundo en el menú y en la barra inferior del celular, en vez de quedar al final en "Ventas".
  // Asesores y gerente de ventas no: para ellos Ventas es su módulo principal y va completo, primero.
  const itemOF = !esAdmin && !esComercial && puedeRuta('/of/ordenes') ? { to: '/of/ordenes', icon: Files, label: 'Órdenes de fabricación', corto: 'OF' } : null
  const propios = navBase.filter(permitido)
  // Alistar despachos (19/12/2026): lo que sale cada día, justo debajo de las OF
  const itemAlistar = itemOF && puedeRuta('/of/alistar') ? { to: '/of/alistar', icon: CalendarCheck, label: 'Alistar despachos', corto: 'Alistar' } : null
  if (itemOF && !propios.some(i => i.to === itemOF.to)) propios.splice(propios[0]?.to === '/dashboard' ? 1 : 0, 0, itemOF)
  if (itemAlistar && !propios.some(i => i.to === itemAlistar.to)) propios.splice(propios.findIndex(i => i.to === itemOF.to) + 1, 0, itemAlistar)
  const extras = esAdmin ? [] : NAV_ADMIN
    .filter(i => !i.abajo && i.to !== '/dashboard' && permitido(i) && !propios.some(p => p.to === i.to))
    .map(i => ({ to: i.to, icon: i.icon, label: i.label, grupo: i.modulo }))
  // Ventas: Inicio, luego el grupo Ventas y después Inventarios (solo su bodega de motores)
  if (esComercial) extras.sort((a, b) => (b.grupo === 'Ventas') - (a.grupo === 'Ventas'))
  const conInicio = !esAdmin && !esRRHH && !propios.some(i => i.to === '/dashboard')
  const navItems = [...(conInicio ? [{ to: '/dashboard', icon: LayoutDashboard, label: 'Inicio' }] : []), ...propios, ...extras]

  // Barra inferior móvil — curada para que las acciones clave siempre sean visibles
  const mobileCurada = (esOperario        ? MOBILE_OPERARIO
    : esAlmacenista      ? MOBILE_ALMACENISTA
    : esJefeFundicion    ? MOBILE_JEFE_FUNDICION
    : esJefeMecanizados  ? MOBILE_JEFE_MECANIZADOS
    : esJefeEnsamble     ? MOBILE_JEFE_ENSAMBLE
    : esConsultor        ? MOBILE_CONSULTOR
    : esRRHH             ? MOBILE_RRHH
    : esJefeMantenimiento ? MOBILE_JEFE_MANTENIMIENTO
    : []).filter(permitido)
  if (itemOF && mobileCurada.length) mobileCurada.splice(1, 0, itemOF, ...(itemAlistar ? [itemAlistar] : []))
  const mobileItems = mobileCurada.length >= 3 ? mobileCurada.slice(0, 6) : navItems.filter(i => !i.abajo).slice(0, 5)
  const badge    = BADGE[perfil?.rol] || { color: 'bg-gray-400 text-white', label: perfil?.rol }
  const { hayActualizacion, actualizar } = useUpdateAvailable()
  const [confirmarActualizar, setConfirmarActualizar] = useState(false)
  useEffect(() => { pantallaNueva(); setConfirmarActualizar(false) }, [location.pathname])
  // Si hay algo a medias que no quedaría como borrador, primero se pregunta
  function pedirActualizar() {
    setMenuAbierto(false)
    if (queHayAMedias() === 'riesgo') setConfirmarActualizar(true)
    else actualizar()
  }

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  async function cambiarPassword(e) {
    e.preventDefault()
    if (formPwd.nueva !== formPwd.confirmar) { setMsgPwd({ tipo: 'error', texto: 'Las contraseñas no coinciden.' }); return }
    if (formPwd.nueva.length < 6) { setMsgPwd({ tipo: 'error', texto: 'Mínimo 6 caracteres.' }); return }
    setGuardandoPwd(true)
    const { error } = await supabase.auth.updateUser({ password: formPwd.nueva })
    setGuardandoPwd(false)
    if (error) { setMsgPwd({ tipo: 'error', texto: error.message }); return }
    setMsgPwd({ tipo: 'exito', texto: '¡Contraseña actualizada!' })
    setFormPwd({ nueva: '', confirmar: '' })
    setTimeout(() => { setModalPwd(false); setMsgPwd(null) }, 1500)
  }

  // Activo: coincidencia exacta, o subruta (/fundidas/nueva, /rrhh/empleados/:id…) siempre que
  // ningún otro ítem del menú coincida exacto (así /analitica/fundicion no marca Analítica general)
  const esActivo = (to) => {
    const ruta = location.pathname
    if (to.includes('?')) return ruta + location.search === to
    if (ruta === to) return true
    if (to === '/reportes' && ruta.startsWith('/reportes')) return true
    return ruta.startsWith(to + '/') && !navItems.some(i => i.to === ruta)
  }
  const moduloActual = navItems.find(i => i.modulo && esActivo(i.to))?.modulo
  const [modulosAbiertos, setModulosAbiertos] = useState(() => new Set(moduloActual ? [moduloActual] : []))
  const toggleModulo = (m) => setModulosAbiertos(prev => {
    const n = new Set(prev)
    n.has(m) ? n.delete(m) : n.add(m)
    return n
  })

  const NavLink = ({ item, sub }) => {
    const activo = esActivo(item.to)
    return (
      <Link to={item.to} onClick={() => setMenuAbierto(false)}
        className={sub
          ? `relative flex items-center px-2.5 py-1.5 rounded-lg transition-colors text-[13px]
            ${activo
              ? 'text-feisen-azul font-semibold before:absolute before:-left-[9px] before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-feisen-azul'
              : 'text-feisen-texto-2 hover:bg-white hover:text-feisen-texto'}`
          : `flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-[13.5px]
            ${activo
              ? 'bg-white text-feisen-azul font-semibold ring-1 ring-feisen-borde'
              : 'text-gray-700 hover:bg-white hover:text-feisen-texto'}`}>
        {!sub && <item.icon size={18} weight="duotone" className={activo ? '' : 'text-gray-500'} />}
        <span className="truncate">{item.label}</span>
        {item.to === '/manuales' && avisosManuales > 0 && (
          <span aria-label={`${avisosManuales} pendientes`} className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-feisen-azul text-white text-[11px] font-semibold grid place-items-center tabular-nums">{avisosManuales}</span>
        )}
      </Link>
    )
  }

  // Ítems sueltos arriba; luego los módulos desplegables (Admin); luego los agrupados con título
  // (Fundición del Jefe de Fundición); al final los `abajo` (Configuración)
  const grupos  = [...new Set(navItems.filter(i => i.grupo).map(i => i.grupo))]
  const modulos = [...new Set(navItems.filter(i => i.modulo).map(i => i.modulo))]
  const abajo   = navItems.filter(i => i.abajo)
  const MenuNav = () => (
    <>
      <div className="space-y-0.5">
        {navItems.filter(i => !i.grupo && !i.modulo && !i.abajo).map(item => <NavLink key={item.to} item={item} />)}
      </div>
      {modulos.length > 0 && (
        <div className="pt-4 space-y-0.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-feisen-gris-medio px-3 pb-1.5">Módulos</p>
          {modulos.map(m => {
            const Icono   = MODULOS[m] || Package
            const abierto = modulosAbiertos.has(m)
            const tieneActivo = m === moduloActual
            return (
              <div key={m}>
                <button type="button" onClick={() => toggleModulo(m)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-[13.5px] hover:bg-white
                    ${abierto ? 'text-feisen-texto font-medium' : tieneActivo ? 'text-feisen-azul font-medium' : 'text-gray-700 hover:text-feisen-texto'}`}>
                  <Icono size={18} weight="duotone" className={abierto || tieneActivo ? 'text-feisen-azul' : 'text-gray-500'} />
                  <span className="flex-1 text-left truncate">{NOMBRE_EN_MENU[m] || m}</span>
                  {abierto ? <ChevronDown size={15} className="text-feisen-gris-medio" /> : <ChevronRight size={15} className="text-feisen-gris-medio" />}
                </button>
                {abierto && (
                  <div className="ml-[21px] pl-2 border-l border-feisen-borde space-y-px mt-0.5 mb-1.5">
                    {navItems.filter(i => i.modulo === m).map((item, n, lista) => (
                      <Fragment key={item.to}>
                        {item.seccion && item.seccion !== lista[n - 1]?.seccion &&
                          <p className={`px-2.5 pb-0.5 text-xs font-medium text-feisen-gris-medio ${n ? 'pt-3' : 'pt-1'}`}>{item.seccion}</p>}
                        <NavLink item={item} sub />
                      </Fragment>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {grupos.map(g => (
        <div key={g}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-feisen-gris-medio px-3 pt-5 pb-1.5">{g}</p>
          <div className="space-y-0.5">
            {navItems.filter(i => i.grupo === g).map(item => <NavLink key={item.to} item={item} />)}
          </div>
        </div>
      ))}
      {abajo.length > 0 && (
        <div className="border-t border-feisen-borde mt-4 pt-3 space-y-0.5">
          {abajo.map(item => <NavLink key={item.to} item={item} />)}
        </div>
      )}
    </>
  )

  const iniciales = perfil?.nombre?.trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0).toUpperCase()).join('') || '?'

  return (
    <div className="min-h-screen bg-feisen-fondo flex flex-col lg:flex-row">

      {/* SIDEBAR DESKTOP */}
      <aside className="hidden lg:flex flex-col w-60 bg-feisen-fondo border-r border-feisen-borde sticky top-0 self-start h-screen overflow-y-auto px-3 py-5">
        {/* Logo */}
        <div className="px-3 mb-6">
          <img src={logoFeisen} alt="Feisen" className="h-7 w-auto" />
          <p className="text-[11px] text-feisen-gris-medio mt-1.5">ERP · Inventarios</p>
        </div>

        {/* Nav */}
        <nav className="flex-1">
          <MenuNav />
        </nav>

        {/* Ver como (solo admin real) */}
        {esAdminReal && (
          <div className="border-t border-feisen-borde pt-3 mt-4 pb-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-feisen-gris-medio px-3 mb-1.5 flex items-center gap-1.5">
              <Eye size={12} /> Vista previa
            </p>
            <select
              value={rolPreview || ''}
              onChange={e => setRolPreview(e.target.value || null)}
              className="w-full border border-feisen-borde rounded-lg px-3 py-1.5 text-sm bg-white text-feisen-texto focus:outline-none focus:ring-2 focus:ring-feisen-azul"
            >
              <option value="">Mi vista (Admin)</option>
              <option value="LOGISTICA">Ver como Logística</option>
              <option value="ALMACENISTA">Ver como Almacenista</option>
              <option value="OPERARIO">Ver como Operario</option>
              <option value="CONSULTOR">Ver como Consultor</option>
              <option value="JEFE_FUNDICION">Ver como Jefe Fundición</option>
              <option value="JEFE_MECANIZADOS">Ver como Jefe Mecanizados</option>
              <option value="JEFE_ENSAMBLE">Ver como Jefe Ensamble</option>
              <option value="RRHH">Ver como Recursos Humanos</option>
            </select>
            {rolPreview && (
              <button onClick={() => setRolPreview(null)}
                className="w-full mt-1.5 text-xs text-feisen-rojo hover:underline text-center">
                Salir del modo vista
              </button>
            )}
          </div>
        )}

        {/* Perfil */}
        <div className="border-t border-feisen-borde pt-3 mt-4">
          <div className="flex items-center gap-2.5 px-3 mb-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${perfil?.rol === 'ADMIN' ? 'bg-feisen-rojo-suave text-feisen-rojo' : 'bg-feisen-azul-suave text-feisen-azul'}`}>
              <span className="font-semibold text-xs">{iniciales}</span>
            </div>
            <div className="overflow-hidden">
              <p className="font-semibold text-sm text-feisen-texto truncate">{perfil?.nombre}</p>
              <p className="text-[11px] text-feisen-gris-medio truncate">{badge.label}</p>
            </div>
          </div>
          <button onClick={() => { setFormPwd({ nueva: '', confirmar: '' }); setMsgPwd(null); setModalPwd(true) }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-feisen-texto-2 hover:bg-white transition-colors text-[13px]">
            <KeyRound size={15} strokeWidth={1.8} /> Cambiar contraseña
          </button>
          <button onClick={pedirActualizar}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-feisen-texto-2 hover:bg-white transition-colors text-[13px]">
            <RefreshCw size={15} strokeWidth={1.8} /> Actualizar app
          </button>
          <button onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-feisen-rojo hover:bg-feisen-rojo-suave transition-colors text-[13px]">
            <LogOut size={15} strokeWidth={1.8} /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* HEADER MÓVIL */}
      <header className="lg:hidden bg-white border-b border-feisen-borde px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <img src={logoFeisen} alt="Feisen" className="h-7 w-auto" />
        <div className="flex items-center gap-3">
          <span className="text-[11px] px-2 py-0.5 rounded-md font-medium bg-feisen-azul-suave text-feisen-azul">{badge.label}</span>
          <button onClick={() => setMenuAbierto(v => !v)} className="text-feisen-gris-oscuro p-1">
            {menuAbierto ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </header>

      {/* MENÚ MÓVIL */}
      {menuAbierto && (
        <div className="lg:hidden fixed inset-0 z-30 bg-white pt-16 px-4 pb-6 overflow-y-auto">
          <nav className="mb-6">
            <MenuNav />
          </nav>
          <div className="border-t border-feisen-borde pt-4 space-y-1">
            <button onClick={() => { setMenuAbierto(false); setFormPwd({ nueva: '', confirmar: '' }); setMsgPwd(null); setModalPwd(true) }}
              className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-gray-600 hover:bg-gray-100 font-medium">
              <KeyRound size={18} /> Cambiar contraseña
            </button>
            <button onClick={pedirActualizar}
              className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-gray-600 hover:bg-gray-100 font-medium">
              <RefreshCw size={18} /> Actualizar app
            </button>
            <button onClick={handleLogout}
              className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-feisen-rojo bg-red-50 font-medium">
              <LogOut size={18} /> Cerrar sesión
            </button>
          </div>
        </div>
      )}

      {/* CONTENIDO */}
      <main className="flex-1 min-w-0 p-4 lg:px-10 lg:py-8 pb-24 lg:pb-10">
        {rolPreview && (
          <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Eye size={16} className="text-amber-600 flex-shrink-0" />
              <p className="text-sm font-semibold text-amber-800">
                Modo vista: <span className="text-amber-900">{BADGE[rolPreview]?.label || rolPreview}</span>
              </p>
              <span className="text-xs text-amber-600">— Estás viendo la app como lo vería este perfil</span>
            </div>
            <button onClick={() => setRolPreview(null)}
              className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap">
              Salir
            </button>
          </div>
        )}
        <ErrorPantalla key={location.pathname}>{children}</ErrorPantalla>
      </main>

      {/* BARRA INFERIOR MÓVIL */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-feisen-borde pb-safe flex z-20">
        {mobileItems.map(item => {
          const activo = item.to.includes('?')
            ? location.pathname + location.search === item.to
            : location.pathname === item.to
          return (
            <Link key={item.to} to={item.to}
              className={`flex-1 flex flex-col items-center py-3 gap-1 transition-colors
                ${activo ? 'text-feisen-azul' : 'text-feisen-gris-medio'}`}>
              <item.icon size={20} weight="duotone" />
              <span className="text-xs font-medium leading-tight text-center">{item.corto || item.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* BANNER NUEVA VERSIÓN: espera a que la persona decida; no se recarga encima de lo que llena */}
      {(hayActualizacion || confirmarActualizar) && (
        <div className="fixed bottom-[calc(9.5rem_+_env(safe-area-inset-bottom,0px))] lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 z-50 lg:w-96">
          <div role="status" className="bg-feisen-azul text-white rounded-xl shadow-lg pl-4 pr-2 py-2 flex flex-wrap items-center gap-x-3">
            <p className="flex-1 min-w-[10rem] text-sm py-1">
              {confirmarActualizar
                ? 'Tienes algo sin guardar que se puede perder. ¿Actualizar ya?'
                : <><b className="font-semibold">Hay una versión nueva.</b> Actualiza cuando termines.</>}
            </p>
            {confirmarActualizar && (
              <button type="button" onClick={() => setConfirmarActualizar(false)}
                className="min-h-[44px] px-3 text-sm font-semibold rounded-lg hover:bg-white/10">Esperar</button>
            )}
            <button type="button" onClick={confirmarActualizar ? actualizar : pedirActualizar}
              className="min-h-[44px] px-3 ml-auto bg-white text-feisen-azul text-sm font-semibold rounded-lg hover:bg-blue-50">
              {confirmarActualizar ? 'Actualizar ya' : 'Actualizar'}
            </button>
          </div>
        </div>
      )}

      {/* MODAL CONTRASEÑA */}
      {modalPwd && (
        <Modal titulo="Cambiar contraseña" onCerrar={() => setModalPwd(false)}>
          <form onSubmit={cambiarPassword} className="space-y-4">
            {msgPwd && <Alerta tipo={msgPwd.tipo} mensaje={msgPwd.texto} />}
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Nueva contraseña *</label>
              <input required type="password" minLength={6} value={formPwd.nueva}
                onChange={e => setFormPwd(f => ({ ...f, nueva: e.target.value }))}
                placeholder="Mínimo 6 caracteres"
                className="w-full border border-feisen-borde rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Confirmar contraseña *</label>
              <input required type="password" minLength={6} value={formPwd.confirmar}
                onChange={e => setFormPwd(f => ({ ...f, confirmar: e.target.value }))}
                placeholder="Repite la contraseña"
                className="w-full border border-feisen-borde rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-feisen-azul" />
            </div>
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setModalPwd(false)}
                className="flex-1 border border-feisen-borde rounded-xl py-2.5 text-sm font-medium text-gray-600">Cancelar</button>
              <button type="submit" disabled={guardandoPwd}
                className="flex-1 bg-feisen-azul text-white rounded-xl py-2.5 text-sm font-semibold disabled:opacity-60">
                {guardandoPwd ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

import LeadsKommo from '../of/ventas/LeadsKommo'

// El CRM es el mismo tablero de leads de Kommo que está en Inicio › CRM (Angie pidió tenerlo en los dos lados)
export default function Crm() {
  return (
    <div className="space-y-4">
      <div className="min-h-[36px] flex items-center"><p className="text-xs text-gray-400">Marketing</p></div>
      <LeadsKommo />
    </div>
  )
}

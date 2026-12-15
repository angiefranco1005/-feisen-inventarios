import { X } from './iconos'

export default function Modal({ titulo, onCerrar, children }) {
  return (
    <div className="!mt-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 px-0 sm:px-4">
      <div role="dialog" aria-modal="true" aria-label={titulo} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl shadow-xl border border-feisen-borde max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-feisen-borde flex-shrink-0">
          <h3 className="font-semibold text-feisen-texto text-base">{titulo}</h3>
          <button onClick={onCerrar} className="text-feisen-gris-medio hover:text-feisen-gris-oscuro p-1">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {children}
        </div>
      </div>
    </div>
  )
}

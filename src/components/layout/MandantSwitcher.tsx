import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMandantStore, MANDANT_STYLE, HUB_ID, DEMO_ID } from '../../store/mandantStore'
import { wechsleMandant } from '../../lib/mandantHydrate'
import { useAuthStore } from '../../store/authStore'
import { useUseCasesStore } from '../../store/useCasesStore'
import { useStrategyStore } from '../../store/strategyStore'
import { useRiskStore } from '../../store/riskStore'
import { useGovernanceStore } from '../../store/governanceStore'
import { useEnablementStore } from '../../store/enablementStore'
import { useMeetingsStore } from '../../store/meetingsStore'
import { useWizardStore } from '../../store/wizardStore'

export default function MandantSwitcher() {
  const navigate = useNavigate()
  const { mandanten, activeId, addClient, removeClient } = useMandantStore()
  const eingeloggt = useAuthStore((s) => s.user !== null)
  const [open, setOpen] = useState(false)
  /** Mandant, zu dem gerade gewechselt wird — bei Kundenmandaten zieht das erst die Cloud. */
  const [wechseltZu, setWechseltZu] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  const resetCases  = useUseCasesStore((s) => s.resetStore)
  const initCases   = useUseCasesStore((s) => s.init)
  const initStrategy = useStrategyStore((s) => s.init)
  const initRisks    = useRiskStore((s) => s.init)
  const initGov      = useGovernanceStore((s) => s.init)
  const initEnable   = useEnablementStore((s) => s.init)
  const initMeetings = useMeetingsStore((s) => s.init)
  const initWizard   = useWizardStore((s) => s.init)

  const active = mandanten.find((m) => m.id === activeId) ?? mandanten[0]

  // Klick ausserhalb schliesst das Menü
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const reloadAll = () => {
    // Reihenfolge: erst Use Cases leeren, damit nichts vom alten Mandanten stehenbleibt
    resetCases()
    setTimeout(() => {
      initCases()
      initStrategy()
      initRisks()
      initGov()
      initEnable()
      initMeetings()
      initWizard()
    }, 0)
  }

  const switchTo = async (id: string) => {
    if (id === activeId) { setOpen(false); return }
    setWechseltZu(id)
    try {
      // Bei Kundenmandaten zieht das hier erst den Cloud-Stand, bevor
      // aktiviert wird — sonst zeigen die Stores kurz den alten,
      // lokal zwischengespeicherten Stand, bevor sie umspringen.
      await wechsleMandant(id)
      reloadAll()
    } finally {
      setWechseltZu(null)
      setOpen(false)
    }
  }


  const style = MANDANT_STYLE[active.type]

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 bg-white/10 hover:bg-white/15 rounded-lg pl-2.5 pr-2 py-1.5 transition-colors"
      >
        <span className="text-sm leading-none">{style.icon}</span>
        <div className="text-left">
          <p className="text-xs font-semibold text-white leading-tight max-w-[160px] truncate">{active.name}</p>
          <p className="text-[10px] text-white/50 leading-tight">{style.label}</p>
        </div>
        <svg className={`w-3.5 h-3.5 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`}
             fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-h-[80vh] overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50">
          <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Mandat wählen</p>

          {mandanten.map((m) => {
            const st = MANDANT_STYLE[m.type]
            const isActive = m.id === activeId
            return (
              <div key={m.id} className="group flex items-center">
                <button
                  onClick={() => switchTo(m.id)}
                  disabled={!!wechseltZu}
                  className={`flex-1 flex items-center gap-2.5 px-3 py-2 text-left transition-colors disabled:cursor-wait ${isActive ? 'bg-slate-50' : 'hover:bg-slate-50'}`}
                >
                  {wechseltZu === m.id ? (
                    <span className="w-4 h-4 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin flex-shrink-0" />
                  ) : (
                    <span className="text-base leading-none flex-shrink-0">{st.icon}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm leading-tight truncate ${isActive ? 'font-semibold text-slate-800' : 'text-slate-700'}`}>
                      {m.name}
                    </p>
                    {m.note && <p className="text-[11px] text-slate-400 leading-tight truncate">{m.note}</p>}
                  </div>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0 ${st.badge}`}>{st.label}</span>
                  {isActive && (
                    <svg className="w-4 h-4 text-blue-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                  )}
                </button>
                {m.id !== HUB_ID && m.id !== DEMO_ID && (
                  <button
                    onClick={() => {
                      if (confirm(`Mandat "${m.name}" mit allen Daten löschen? Das betrifft diesen Browser und, falls Sie angemeldet sind, auch die Datenbank.`)) {
                        removeClient(m.id)
                        reloadAll()
                      }
                    }}
                    title="Mandat löschen"
                    className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500 px-2 transition-all"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            )
          })}

          <div className="border-t border-slate-100 mt-1 pt-1">
            <button
              onClick={() => { setOpen(false); navigate('/mandant/neu') }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <span className="text-base leading-none">＋</span> Neue Firma anlegen (Interview)
            </button>
          </div>

          <p className="px-3 pt-1.5 pb-1 text-[10px] text-slate-400 leading-relaxed border-t border-slate-100 mt-1">
            {eingeloggt
              ? 'Kundenmandate liegen lokal und — solange Sie angemeldet sind — zusätzlich in der Datenbank, damit sie auf mehreren Geräten verfügbar sind. Zugriff nur mit gültiger Anmeldung.'
              : 'Kundenmandate werden ausschliesslich lokal in diesem Browser gespeichert. Angemeldet werden sie zusätzlich geräteübergreifend gesichert.'}
          </p>
        </div>
      )}
    </div>
  )
}

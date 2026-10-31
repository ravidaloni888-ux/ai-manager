import { ReactNode, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { IconBrain } from '../icons/NavIcons'
import { useAuthStore } from '../../store/authStore'
import { allMandanten, useMandantStore, DEMO_ID } from '../../store/mandantStore'
import { useUseCasesStore } from '../../store/useCasesStore'
import BetaRequestModal from './BetaRequestModal'
import MandantSwitcher from './MandantSwitcher'
import NavDropdown from './NavDropdown'

// Nachschlagen und eine neue Firma anlegen gehen auch ohne Anmeldung
const OHNE_ANMELDUNG = ['/chat', '/glossary', '/prompts', '/about', '/eu-ai-act', '/dsgvo', '/ethik', '/mandant/neu']

function AnmeldungNoetig() {
  const navigate = useNavigate()
  const setActive = useMandantStore((s) => s.setActive)
  const resetCases = useUseCasesStore((s) => s.resetStore)
  const initCases = useUseCasesStore((s) => s.init)

  const zurDemo = () => {
    resetCases()
    setActive(DEMO_ID)
    void initCases()
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-md">
        <h1 className="text-lg font-bold text-slate-800">Bitte anmelden</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Die Daten von „Die Beraterfirma“ sind nur nach der Anmeldung sichtbar.
          Ohne Anmeldung können Sie die Demo ansehen oder oben rechts eine Kundenfirma wählen.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500"
          >
            Anmelden
          </button>
          <button
            type="button"
            onClick={zurDemo}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
          >
            Demo ansehen
          </button>
        </div>
      </div>
    </div>
  )
}

interface AppShellProps {
  children: ReactNode
}

export default function AppShell({ children }: AppShellProps) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const signOut = useAuthStore((s) => s.signOut)
  const [showBeta, setShowBeta] = useState(false)
  const { pathname } = useLocation()
  const activeId = useMandantStore((s) => s.activeId)
  const istEigenesHaus = allMandanten().find((m) => m.id === activeId)?.type === 'internal'
  const gesperrt = !user && istEigenesHaus && !OHNE_ANMELDUNG.some((p) => pathname.startsWith(p))

  return (
    <div className="flex flex-col h-screen overflow-hidden" style={{ background: '#e8eff7' }}>
      {/* Top bar: Marke + Navigation als Dropdown + Mandant/Konto */}
      <header className="flex-shrink-0 flex items-center gap-4 px-4 py-3 no-print" style={{ background: '#1a2538' }}>
        <button
          type="button"
          onClick={() => navigate('/guide')}
          className="flex items-center gap-2.5 flex-shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
            <IconBrain />
          </div>
          <div className="text-left hidden sm:block">
            <p className="text-white font-semibold text-sm leading-tight">AI Manager</p>
            <p className="text-slate-400 text-xs">Release 1.0</p>
          </div>
        </button>

        <NavDropdown />

        <div className="ml-auto flex items-center gap-3">
          <MandantSwitcher />
          {!user ? (
            <>
              <button
                onClick={() => setShowBeta(true)}
                className="text-sm text-white/60 hover:text-white border border-white/20 hover:border-white/40 px-4 py-2 rounded-lg transition-colors"
              >
                Zugang anfragen
              </button>
              <button
                onClick={() => navigate('/login')}
                className="text-sm bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 py-2 rounded-lg transition-colors"
              >
                Anmelden
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 truncate max-w-[160px] hidden md:inline">{user.email}</span>
              <button onClick={() => signOut()} className="text-xs text-slate-400 hover:text-white transition-colors">
                Abmelden
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {gesperrt ? <AnmeldungNoetig /> : children}
        </div>
      </main>

      {showBeta && <BetaRequestModal onClose={() => setShowBeta(false)} />}
    </div>
  )
}

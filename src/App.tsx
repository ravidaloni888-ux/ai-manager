import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import DashboardPage from './pages/DashboardPage'
import ListPage from './pages/ListPage'
import CanvasPage from './pages/CanvasPage'
import SettingsPage from './pages/SettingsPage'
import GovernancePage from './pages/GovernancePage'
import EnablementPage from './pages/EnablementPage'
import MeetingsPage from './pages/MeetingsPage'
import RolesPage from './pages/RolesPage'
import MaturityPage from './pages/MaturityPage'
import AboutPage from './pages/AboutPage'
import StrategyPage from './pages/StrategyPage'
import RiskPage from './pages/RiskPage'
import RoiPage from './pages/RoiPage'
import RoadmapPage from './pages/RoadmapPage'
import VendorPage from './pages/VendorPage'
import StartPage from './pages/StartPage'
import GuidePage from './pages/GuidePage'
import MandantInterviewPage from './pages/MandantInterviewPage'
import QAPage from './pages/QAPage'
import GlossaryPage from './pages/GlossaryPage'
import ChatPage from './pages/ChatPage'
import PromptLibraryPage from './pages/PromptLibraryPage'
import DsgvoPage from './pages/DsgvoPage'
import EthikPage from './pages/EthikPage'
import EuAiActPage from './pages/EuAiActPage'
import DataGovernancePage from './pages/DataGovernancePage'
import ChangeManagementPage from './pages/ChangeManagementPage'
import StakeholderPage from './pages/StakeholderPage'
import LoginPage from './pages/LoginPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import { useUseCasesStore } from './store/useCasesStore'
import { useAuthStore } from './store/authStore'
import { getMandantType, useMandantStore, allMandanten } from './store/mandantStore'
import { migrateLegacyKeys } from './lib/mandantData'
import { synchronisiereBeimStart } from './lib/mandantHydrate'

function Spinner() {
  return (
    <div className="flex h-screen items-center justify-center" style={{ background: '#e8eff7' }}>
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-slate-500">Loading AI Manager…</p>
      </div>
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const authLoading = useAuthStore((s) => s.loading)
  // Nur das eigene Haus liegt in der Datenbank hinter der Anmeldung. Demo
  // speichert nichts, Kundenmandate liegen ohne Anmeldung nur im Browser.
  const activeId = useMandantStore((s) => s.activeId)
  const istEigenesHaus = allMandanten().find((m) => m.id === activeId)?.type === 'internal'
  if (authLoading) return <Spinner />
  if (!user && istEigenesHaus) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AppRoutes() {
  const initData = useUseCasesStore((s) => s.init)
  const dataLoading = useUseCasesStore((s) => s.loading)
  const initAuth = useAuthStore((s) => s.init)
  const authLoading = useAuthStore((s) => s.loading)
  const user = useAuthStore((s) => s.user)
  // Kundenmandate koennen seit dem letzten Besuch von einem anderen
  // Geraet aus geaendert worden sein. Erst abgleichen, dann die Seiten
  // rendern lassen -- sonst lesen sie beim Mounten den alten lokalen
  // Stand, bevor der Abgleich fertig ist.
  const [mandantSyncFertig, setMandantSyncFertig] = useState(false)

  useEffect(() => { migrateLegacyKeys() }, [])

  useEffect(() => {
    const unsub = initAuth()
    return unsub
  }, [initAuth])

  useEffect(() => {
    if (authLoading) return
    if (!user) { setMandantSyncFertig(true); return }
    synchronisiereBeimStart().finally(() => setMandantSyncFertig(true))
  }, [authLoading, user])

  useEffect(() => { if (mandantSyncFertig) initData() }, [initData, mandantSyncFertig])

  // Die Fälle des eigenen Hauses sind nur angemeldet lesbar: Nach dem Anmelden
  // neu laden, nach dem Abmelden nichts davon im Speicher lassen.
  const resetCases = useUseCasesStore((s) => s.resetStore)
  const userId = user?.id ?? null
  const letzterUser = useRef(userId)
  useEffect(() => {
    const gewechselt = letzterUser.current !== userId
    if (authLoading || !mandantSyncFertig) { letzterUser.current = userId; return }
    letzterUser.current = userId
    if (gewechselt && getMandantType() === 'internal') { resetCases(); void initData() }
  }, [userId, authLoading, mandantSyncFertig, resetCases, initData])

  if (authLoading || !mandantSyncFertig || dataLoading) return <Spinner />

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/*"
        element={
          <AppShell>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/use-cases" element={<ListPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/governance" element={<GovernancePage />} />
              <Route path="/enablement" element={<EnablementPage />} />
              <Route path="/meetings" element={<MeetingsPage />} />
              <Route path="/roles" element={<RolesPage />} />
              <Route path="/maturity" element={<MaturityPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/strategy" element={<StrategyPage />} />
              <Route path="/risk" element={<RiskPage />} />
              <Route path="/roi" element={<RoiPage />} />
              <Route path="/roadmap" element={<RoadmapPage />} />
              <Route path="/vendors" element={<VendorPage />} />
              <Route path="/start" element={<StartPage />} />
              <Route path="/guide" element={<GuidePage />} />
              <Route path="/mandant/neu" element={<MandantInterviewPage />} />
              <Route path="/qa" element={<QAPage />} />
              <Route path="/glossary" element={<GlossaryPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/prompts" element={<PromptLibraryPage />} />
              <Route path="/dsgvo" element={<DsgvoPage />} />
              <Route path="/ethik" element={<EthikPage />} />
              <Route path="/eu-ai-act" element={<EuAiActPage />} />
              <Route path="/data" element={<DataGovernancePage />} />
              <Route path="/change" element={<ChangeManagementPage />} />
              <Route path="/stakeholders" element={<StakeholderPage />} />
              <Route path="/canvas/new" element={<ProtectedRoute><CanvasPage /></ProtectedRoute>} />
              <Route path="/canvas/:id" element={<ProtectedRoute><CanvasPage /></ProtectedRoute>} />
            </Routes>
          </AppShell>
        }
      />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

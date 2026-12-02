import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { STEPS } from './StartPage'
import { useWizardStore, StepId, useActiveScope, deriveStepNotes } from '../store/wizardStore'
import { useProfil, useProfilStore, profilCount } from '../store/mandantProfil'
import { useUseCasesStore } from '../store/useCasesStore'
import { useMandantStore, MANDANT_STYLE } from '../store/mandantStore'
import { useIsDemo } from '../store/mandantStore'
import FaelleAuswahl, { erstePruefungOffen, pruefungenImUmfang, useAlleChecks } from '../components/start/FaelleAuswahl'
import CanvasPage from './CanvasPage'
import SchrittNotizen from '../components/start/SchrittNotizen'
import { SchrittFokusProvider } from '../lib/schrittFokus'

// ─────────────────────────────────────────────────────────────────────────
// Geführter Modus — Plan und Werkzeug auf einer Seite.
//
// Die Schiene links zeigt jederzeit, was erledigt ist und was ansteht; rechts
// wird das Werkzeug des aktuellen Schritts direkt eingebettet. Es gibt keinen
// Seitenwechsel, deshalb geht der Faden nicht verloren.
// ─────────────────────────────────────────────────────────────────────────

const StrategyPage         = lazy(() => import('./StrategyPage'))
const MaturityPage         = lazy(() => import('./MaturityPage'))
const DsgvoPage            = lazy(() => import('./DsgvoPage'))
const EthikPage            = lazy(() => import('./EthikPage'))
const EuAiActPage          = lazy(() => import('./EuAiActPage'))
const GovernancePage       = lazy(() => import('./GovernancePage'))
const StakeholderPage      = lazy(() => import('./StakeholderPage'))
const ListPage             = lazy(() => import('./ListPage'))
const RiskPage             = lazy(() => import('./RiskPage'))
const RoadmapPage          = lazy(() => import('./RoadmapPage'))
const RoiPage              = lazy(() => import('./RoiPage'))
const QAPage               = lazy(() => import('./QAPage'))
const DataGovernancePage   = lazy(() => import('./DataGovernancePage'))
const ChangeManagementPage = lazy(() => import('./ChangeManagementPage'))
const EnablementPage       = lazy(() => import('./EnablementPage'))

/** Welches Werkzeug gehört zu welchem Schritt? */
const TOOL: Record<StepId, React.LazyExoticComponent<() => JSX.Element>> = {
  'swot':           StrategyPage,
  'vision':         StrategyPage,
  'gap':            StrategyPage,
  'strategie':      StrategyPage,
  'maturity':       StrategyPage,
  'eu-act-basics':  EuAiActPage,
  'dsgvo':          DsgvoPage,
  'ethics':         EthikPage,
  'governance':     GovernancePage,
  'roles':          GovernancePage,
  'stakeholders':   StakeholderPage,
  'usecases':       ListPage,
  'data-quality':   ListPage,
  'score':          ListPage,
  'eu-act':         ListPage,
  'project-plan':   ListPage,
  'risks':          RiskPage,
  'roadmap':        RoadmapPage,
  'roi':            RoiPage,
  'qa':             QAPage,
  'data-integrity': DataGovernancePage,
  'change':         ChangeManagementPage,
  'enablement':     EnablementPage,
} as Record<StepId, React.LazyExoticComponent<() => JSX.Element>>

const LS_HINWEISE = 'ai_guide_hinweise_v1'

function hinweiseGemerkt(): boolean {
  try { return localStorage.getItem(LS_HINWEISE) === '1' } catch { return false }
}

/** Schritte, deren Eingaben im einzelnen Anwendungsfall stattfinden. */
const IM_FALL: StepId[] = ['usecases', 'data-quality', 'score', 'eu-act', 'project-plan']

export default function GuidePage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const activeId  = useMandantStore((s) => s.activeId)
  const mandanten = useMandantStore((s) => s.mandanten)
  const scope = useActiveScope()
  const { done, toggle, init } = useWizardStore()
  const profil = useProfil()
  const initProfil = useProfilStore((p) => p.init)
  const { useCases } = useUseCasesStore()
  const [hinweiseOffen, setHinweiseOffen] = useState(hinweiseGemerkt)
  const [phaseOffen, setPhaseOffen] = useState<string | null>(null)
  // Dorthin rendert der Fall seine Teile: Die linke Spalte bleibt immer die Navigation
  const [naviZiel, setNaviZiel] = useState<HTMLElement | null>(null)
  const istDemo = useIsDemo()

  // Der geführte Modus behält den Rahmen: Anlegen und Fallbearbeitung
  // laufen als Unterzustand in der URL, nicht als eigene Seite.
  const fallId = params.get('fall')
  const fallCheck = params.get('check') ?? ''
  const legtAn = params.get('neu') === '1'

  useEffect(() => { init(); initProfil() }, [activeId, init, initProfil])

  const mandant = mandanten.find((m) => m.id === activeId)

  // Die Schritte je Fall sind eine Arbeit an einer Stelle: In der Schiene
  // stehen sie als ein Eintrag. Die IDs bleiben, damit gespeicherter
  // Fortschritt, Umfangsvorlagen und alte Links weiter gelten.
  const fallSchritte = useMemo(
    () => STEPS.filter((s) => scope.includes(s.id) && IM_FALL.includes(s.id)),
    [scope],
  )
  const anker = fallSchritte[0]?.id
  const steps = useMemo(() => {
    const liste = STEPS.filter((s) => scope.includes(s.id) && s.kind !== 'read')
      .filter((s) => !IM_FALL.includes(s.id) || s.id === anker)
      .map((s) => s.id !== anker ? s : {
        ...s,
        title: 'Anwendungsfälle',
        description: 'Fälle erfassen und jeden bis zum To-do-Plan führen. Ein Klick auf eine Zelle öffnet genau diese Prüfung.',
        detail: fallSchritte.map((f) => f.detail).join(' '),
        eingaben: fallSchritte.flatMap((f) => f.eingaben ?? []),
        effort: '~1–2 Std. pro Fall',
        braucht: undefined,
      })
    return liste.map((s, i) => ({ ...s, num: i + 1 }))
  }, [scope, anker, fallSchritte])
  const hauptId = (id: StepId) => (IM_FALL.includes(id) && anker ? anker : id)
  const istErledigt = (id: StepId) =>
    id === anker ? fallSchritte.every((f) => done.has(f.id)) : done.has(id)

  const notes = deriveStepNotes({
    iso42001: profil.iso42001,
    faelle: useCases.length,
    hatHochrisiko: useCases.some((uc) => uc.euAiActRisk === 'High Risk' || uc.euAiActRisk === 'Unacceptable Risk'),
  })

  const pflicht = steps.filter((s) => !notes[s.id]?.entfaellt)
  const erledigt = pflicht.filter((s) => istErledigt(s.id)).length
  const gesamt   = pflicht.length
  const pct      = gesamt > 0 ? Math.round((erledigt / gesamt) * 100) : 0

  // Aktueller Schritt: aus der URL, sonst der erste offene
  const offen = pflicht.find((s) => !istErledigt(s.id))
  const urlStep = params.get('step') as StepId | null
  // Im Demo gilt bauartbedingt alles als erledigt — dort beginnt man vorn
  const current = steps.find((s) => urlStep && s.id === hauptId(urlStep)) ?? (istDemo ? steps[0] : offen) ?? pflicht[pflicht.length - 1] ?? steps[0]

  // Die Schiene zeigt nur die Phase des aktuellen Schritts ausgeklappt
  const aktuellePhase = current?.phase ?? null
  useEffect(() => { setPhaseOffen(aktuellePhase) }, [aktuellePhase])

  const { alleChecks } = useAlleChecks(fallId)

  // Ohne Schritt in der URL wüsste ein eingebettetes Werkzeug nicht, wo es
  // steht — die Strategieseite etwa fiele auf ihren Standardreiter zurück
  // und widerspräche der Markierung in der Schiene.
  useEffect(() => {
    if (!urlStep && current) setParams({ step: current.id }, { replace: true })
  }, [urlStep, current, setParams])

  const geheZu = (id: StepId) => {
    setParams({ step: id })   // fall/neu fallen dabei weg — bewusst
    document.querySelector('[data-guide-main]')?.scrollTo({ top: 0 })
  }

  if (!current) {
    return (
      <div className="p-6 max-w-2xl">
        <p className="text-sm text-slate-500">Für dieses Mandat ist kein Schritt im Umfang. Umfang im Einstieg anpassen.</p>
      </div>
    )
  }

  const idx      = steps.findIndex((s) => s.id === current.id)
  const vorher   = idx > 0 ? steps[idx - 1] : null
  const nachher  = idx >= 0 && idx < steps.length - 1 ? steps[idx + 1] : null
  const istFertig = istErledigt(current.id)
  const note     = notes[current.id]
  const Tool     = TOOL[current.id]

  // Erst der nächste offene Schritt nach diesem, dann ein früher ausgelassener
  const pflichtIdx = pflicht.findIndex((s) => s.id === current.id)
  const danach = istDemo
    ? nachher
    : pflicht.slice(pflichtIdx + 1).find((s) => !istErledigt(s.id))
      ?? pflicht.find((s) => s.id !== current.id && !istErledigt(s.id))
      ?? null

  const weiter = () => {
    if (!istDemo && !istFertig) {
      if (current.id === anker) fallSchritte.filter((f) => !done.has(f.id)).forEach((f) => toggle(f.id))
      else toggle(current.id)
    }
    if (danach) geheZu(danach.id)
    else navigate('/start')
  }

  // Warnt nur vor Schritten, die für dieses Mandat überhaupt gelten
  const fehlend = istDemo ? [] : [...new Set((current.braucht ?? []).map(hauptId))]
    .map((id) => pflicht.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => !!s && !istErledigt(s.id))

  // Der Schritt, aus dem die Prüfungen aufgerufen wurden, bleibt beim Hin und Her erhalten
  const fallStep: StepId = urlStep && IM_FALL.includes(urlStep) ? urlStep : current.id
  const pruefungen = pruefungenImUmfang(scope)
  const imFall = !!fallId || legtAn
  const fallIdx = useCases.findIndex((uc) => uc.id === fallId)
  const naechsterFall = fallId
    ? [...useCases.slice(fallIdx + 1), ...useCases.slice(0, Math.max(fallIdx, 0))]
        .map((uc) => ({ uc, teil: erstePruefungOffen(uc, alleChecks, pruefungen) }))
        .find((x) => x.teil)
    : undefined

  const phasen = steps.reduce<{ name: string; schritte: typeof steps }[]>((alle, s) => {
    const letzte = alle[alle.length - 1]
    if (letzte?.name === s.phase) letzte.schritte.push(s)
    else alle.push({ name: s.phase, schritte: [s] })
    return alle
  }, [])

  const hinweiseUmschalten = () => {
    const neu = !hinweiseOffen
    setHinweiseOffen(neu)
    try { localStorage.setItem(LS_HINWEISE, neu ? '1' : '0') } catch { /* nur Komfort */ }
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Im Fall zeigt die linke Spalte die Teile dieses Falls ── */}
      {imFall && (
        <aside className="w-64 flex-shrink-0 border-r border-slate-200 bg-white overflow-y-auto no-print">
          <div className="px-4 py-4 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setParams({ step: fallStep })}
              className="text-xs font-semibold text-slate-500 hover:text-slate-700"
            >
              ← Alle Fälle
            </button>
            <p className="mt-2 text-sm font-semibold text-slate-800 leading-snug">
              {legtAn ? 'Neuer Fall' : useCases.find((uc) => uc.id === fallId)?.title}
            </p>
          </div>
          <div ref={setNaviZiel} className="py-2" />
        </aside>
      )}

      {/* ── Schiene: der Plan ── */}
      {!imFall && (
      <aside className="w-64 flex-shrink-0 border-r border-slate-200 bg-white overflow-y-auto no-print">
        <div className="px-4 py-4 border-b border-slate-100">
          {mandant && (
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1">
              <span>{MANDANT_STYLE[mandant.type].icon}</span>
              {mandant.name}
            </p>
          )}
          {istDemo ? (
            <>
              <p className="text-sm font-semibold text-slate-800">Beispieldaten ansehen</p>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Hier wird nichts gespeichert und kein Fortschritt gezählt.
              </p>
              <button
                type="button"
                onClick={() => navigate('/mandant/neu')}
                className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-500"
              >
                Eigene Firma anlegen →
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-slate-800">
                {erledigt === gesamt ? '🎉 Alles erledigt' : `${erledigt} von ${gesamt} erledigt`}
              </p>
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                <div className="h-full rounded-full bg-blue-500 transition-all duration-500" style={{ width: `${pct}%` }} />
              </div>
              {profilCount(profil) < 4 && (
                <button
                  type="button"
                  onClick={() => navigate('/start')}
                  className="mt-2 text-[11px] font-semibold text-blue-600 hover:text-blue-500"
                >
                  Firmenprofil ergänzen ({profilCount(profil)}/4) →
                </button>
              )}
            </>
          )}
        </div>

        <nav className="py-1">
          {phasen.map((phase) => {
            const offenHier = phaseOffen === phase.name
            const zaehlbar = phase.schritte.filter((s) => !notes[s.id]?.entfaellt)
            const fertigHier = zaehlbar.filter((s) => istErledigt(s.id)).length
            return (
              <div key={phase.name}>
                <button
                  type="button"
                  aria-expanded={offenHier}
                  onClick={() => setPhaseOffen(offenHier ? null : phase.name)}
                  className="w-full flex items-center gap-2 px-4 pt-3 pb-1.5 text-left hover:bg-slate-50"
                >
                  <span className={`min-w-0 flex-1 text-[10px] font-bold uppercase tracking-widest ${
                    phase.name === current.phase ? 'text-slate-600' : 'text-slate-400'
                  }`}>
                    {phase.name}
                  </span>
                  {!istDemo && (
                    <span className="text-[10px] font-semibold text-slate-400 flex-shrink-0">
                      {fertigHier}/{zaehlbar.length}
                    </span>
                  )}
                  <svg className={`w-3 h-3 text-slate-300 flex-shrink-0 transition-transform ${offenHier ? 'rotate-180' : ''}`}
                       fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                  </svg>
                </button>
                {offenHier && phase.schritte.map((s) => {
                  const skipped = !!notes[s.id]?.entfaellt
                  const fertig  = !istDemo && istErledigt(s.id)
                  const aktiv   = s.id === current.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-current={aktiv ? 'step' : undefined}
                      onClick={() => geheZu(s.id)}
                      className={`w-full text-left flex items-start gap-2.5 px-4 py-1.5 transition-colors ${
                        aktiv ? 'bg-blue-50 border-l-2 border-blue-600' : 'border-l-2 border-transparent hover:bg-slate-50'
                      }`}
                    >
                      {/* Der Kreis zeigt immer den Status — gefüllter Haken heisst
                          erledigt, offener Ring heisst offen. „Aktiv" wird nur
                          über Hintergrund und Balken markiert, nie über den Kreis,
                          sonst verdeckt die Auswahl den Fortschritt. */}
                      <span
                        className={`w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] font-bold ${
                          fertig ? 'bg-green-500 text-white'
                          : skipped ? 'border-2 border-dashed border-slate-200 text-slate-300'
                          : aktiv ? 'border-2 border-blue-500 bg-white text-blue-600'
                          : 'border-2 border-slate-300 bg-white text-slate-500'
                        }`}
                      >
                        {fertig ? '✓' : skipped ? '–' : s.num}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-xs leading-snug mt-0.5 ${
                            skipped ? 'text-slate-300'
                            : aktiv ? 'font-semibold text-blue-800'
                            : fertig ? 'text-slate-500'
                            : 'text-slate-700'
                          }`}
                        >
                          {s.title}
                        </span>
                        {skipped && <span className="block text-[10px] text-slate-400">entfällt</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </nav>

        <div className="px-4 py-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => navigate('/start')}
            className="text-[11px] text-slate-400 hover:text-slate-600"
          >
            Übersicht &amp; Umfang →
          </button>
        </div>
      </aside>
      )}

      {/* ── Arbeitsfläche: das Werkzeug ───────────────────────────────── */}
      <div data-guide-main className="flex-1 overflow-y-auto">
        {/* Auftrag */}
        <div hidden={imFall} className="bg-white border-b border-slate-200 px-6 py-4">
          <div className="max-w-3xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">{current.phase}</p>
            <div className="flex items-start justify-between gap-4 mt-0.5">
              <h1 className="text-lg font-bold text-slate-800 leading-snug">{current.title}</h1>
              <span className="text-[10px] text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full whitespace-nowrap flex-shrink-0 mt-1">
                {current.effort}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">{current.description}</p>

            {note?.entfaellt && (
              <p className="text-[11px] text-slate-500 mt-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                <strong className="text-slate-600">Dieser Schritt entfällt.</strong> {note.grund}
              </p>
            )}
            {note?.hinweis && (
              <p className="text-[11px] text-amber-800 mt-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                {note.hinweis}
              </p>
            )}
            {fehlend.length > 0 && (
              <p className="text-[11px] text-amber-800 mt-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                Baut auf {fehlend.map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && ' und '}
                    <button type="button" onClick={() => geheZu(s.id)} className="font-semibold underline decoration-dotted hover:text-amber-900">
                      {s.title}
                    </button>
                  </span>
                ))} auf, das ist noch offen. Sie können trotzdem weitermachen.
              </p>
            )}

            <div className="mt-2 flex items-center gap-4 flex-wrap">
              <button
                type="button"
                aria-expanded={hinweiseOffen}
                onClick={hinweiseUmschalten}
                className="text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                {hinweiseOffen ? 'Hinweise ausblenden' : 'Was gehört hier hinein, und warum?'}
              </button>
              <button
                type="button"
                onClick={() => navigate(current.to)}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                Ganze Seite öffnen →
              </button>
            </div>

            {hinweiseOffen && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-2.5">
                {current.eingaben && (
                  <div>
                    <p className="text-xs font-semibold text-slate-700">Das tragen Sie hier ein</p>
                    <ul className="mt-1 space-y-0.5">
                      {current.eingaben.map((e) => (
                        <li key={e} className="flex items-start gap-2">
                          <span className="mt-1.5 w-1 h-1 rounded-full bg-slate-400 flex-shrink-0" />
                          <span className="text-xs text-slate-600 leading-relaxed">{e}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-700">Warum dieser Schritt</p>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">{current.detail}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bei Arbeit je Fall: Übersicht, Anlage und Bearbeitung — alles im Rahmen */}
        {IM_FALL.includes(current.id) ? (
          imFall ? (
            <div className="px-6 pt-3">
              {legtAn ? (
                <div className="pb-8">
                  <CanvasPage
                    eingebettet
                    naviZiel={naviZiel}
                    onAngelegt={(id) => setParams({ step: fallStep, fall: id, check: pruefungen[0] ?? 'grund' })}
                    onAbbrechen={() => setParams({ step: fallStep })}
                  />
                </div>
              ) : (
                <CanvasPage
                  key={fallId}
                  id={fallId ?? undefined}
                  eingebettet
                  fallModus={{
                    teil: fallCheck || null,
                    naviZiel,
                    pruefungen,
                    onTeil: (teil) => setParams({ step: fallStep, fall: fallId as string, check: teil }),
                    onVerlassen: () => setParams({ step: fallStep }),
                    naechsterFall: naechsterFall && {
                      titel: naechsterFall.uc.title,
                      waehlen: () => setParams({ step: fallStep, fall: naechsterFall.uc.id, check: naechsterFall.teil as string }),
                    },
                  }}
                />
              )}
            </div>
          ) : (
            <div className="pb-24">
              <FaelleAuswahl
                step={fallStep}
                umfang={scope}
                onNeu={() => setParams({ step: fallStep, neu: '1' })}
                onFallWaehlen={(id, teil) => setParams({ step: fallStep, fall: id, check: teil })}
              />
            </div>
          )
        ) : (
        <div className="pb-24">
          {current.notizen && (
            <div className="px-6 pt-5 max-w-3xl">
              <SchrittNotizen key={current.id} step={current.id} felder={current.notizen} />
            </div>
          )}
          <Suspense
            fallback={
              <div className="p-10 text-center text-sm text-slate-400">Werkzeug wird geladen…</div>
            }
          >
            <SchrittFokusProvider value={true}>
              {Tool ? <Tool /> : (
                <div className="p-6 text-sm text-slate-500">
                  Für diesen Schritt gibt es kein eingebettetes Werkzeug.
                </div>
              )}
            </SchrittFokusProvider>
          </Suspense>
        </div>
        )}

        {/* Fußleiste: weiter im Plan */}
        {/* Im Fall führt dessen eigene Fußleiste. „Erledigt“ hieße dort, der
            Programmschritt sei für alle Fälle fertig. */}
        {!imFall && (
        <div className="sticky bottom-0 border-t border-slate-200 bg-white/95 backdrop-blur px-6 py-3 flex items-center gap-3 no-print">
          <button
            type="button"
            disabled={!vorher}
            onClick={() => vorher && geheZu(vorher.id)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:text-slate-300 disabled:cursor-not-allowed"
          >
            ← Zurück
          </button>

          <span className="text-[11px] text-slate-400 ml-2 min-w-0 truncate">
            {danach ? <>Danach: {danach.title}</> : 'Letzter offener Schritt'}
          </span>

          <div className="ml-auto flex items-center gap-2">
            {nachher && !istDemo && (
              <button
                type="button"
                onClick={() => geheZu(nachher.id)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-700 px-3 py-2"
              >
                Später erledigen
              </button>
            )}
            {istDemo ? (
              danach && (
                <button
                  type="button"
                  onClick={weiter}
                  className="text-xs font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors"
                >
                  Weiter →
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={weiter}
                className={`text-xs font-semibold px-4 py-2 rounded-lg transition-colors ${
                  istFertig
                    ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    : 'bg-blue-600 text-white hover:bg-blue-500'
                }`}
              >
                {istFertig ? 'Erledigt ✓ — weiter' : 'Erledigt — weiter →'}
              </button>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  )
}

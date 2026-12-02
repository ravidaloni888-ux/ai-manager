import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { nanoid } from 'nanoid'
import { AIUseCase, DEPARTMENTS, STATUSES, Department, Status, EuAiActRisk } from '../../types'
import { BEWERTUNG_NEUTRAL, computePriorityScore, feasibilityStufe } from '../../lib/scoring'
import { useUseCasesStore } from '../../store/useCasesStore'
import { useProfil, useProfilStore } from '../../store/mandantProfil'
import type { Rolle, IsoZiel } from '../../store/mandantProfil'
import RiskClassCheck, { EMPTY_RISK_CLASS, TREE_NODES, riskFromResult } from '../assessments/RiskClassCheck'
import type { RiskClassState } from '../assessments/RiskClassCheck'
import { EMPTY_CHECKS, saveChecks } from '../compliance/CaseComplianceChecks'
import { Wahl, JA_NEIN } from '../ui/Pruefung'

// ─────────────────────────────────────────────────────────────────────────
// Fall-Anlage-Wizard: fragt beim Anlegen alles ab, was der To-do-Plan
// braucht — Rolle, Risikoklasse, Rahmenfragen, ISO 42001 — statt den
// Nutzer erst später über die Prüfungen zu schicken. Aus den Antworten
// entsteht direkt der Compliance-Projektplan im Fall.
// ─────────────────────────────────────────────────────────────────────────

type WStep = 'basics' | 'rolle' | 'risk' | 'iso' | 'summary'
const ORDER: WStep[] = ['basics', 'rolle', 'risk', 'iso', 'summary']
const STEP_LABEL: Record<WStep, string> = {
  basics: 'Grunddaten',
  rolle: 'Rolle & Rahmen',
  risk: 'Risikoklasse',
  iso: 'ISO 42001',
  summary: 'Anlegen',
}

const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white'
const labelCls = 'block text-xs font-semibold text-slate-600 mb-1'

/** Nur Formular im Schritt — die Erklärung liegt hinter diesem Link. */
function InfoLink({ to, label = 'Erklärung' }: { to: string; label?: string }) {
  return (
    <a href={to} target="_blank" rel="noreferrer"
      className="text-[11px] text-blue-600 hover:text-blue-500 underline decoration-dotted">
      {label} ↗
    </a>
  )
}

function JaNein({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return <Wahl breit optionen={JA_NEIN} wert={value} onWaehle={onChange} />
}

export default function NewCaseWizard({ onAngelegt, onAbbrechen, naviZiel }: { onAngelegt?: (id: string) => void; onAbbrechen?: () => void; naviZiel?: HTMLElement | null } = {}) {
  const navigate = useNavigate()
  const addUseCase = useUseCasesStore((s) => s.addUseCase)
  const profil = useProfil()
  const setProfil = useProfilStore((p) => p.set)

  const [step, setStep] = useState<WStep>('basics')
  const [saving, setSaving] = useState(false)

  // Grunddaten
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState<Department>('IT')
  const [status, setStatus] = useState<Status>('Idea')
  const [problem, setProblem] = useState('')

  // Rolle & Rahmen
  const [rolle, setRolle] = useState<Rolle | null>(profil.rolle ?? null)
  const [personalData, setPersonalData] = useState<boolean | null>(null)
  const [externalProvider, setExternalProvider] = useState<boolean | null>(null)
  const [hrContext, setHrContext] = useState<boolean | null>(null)

  // Risikoklasse
  const [riskClass, setRiskClass] = useState<RiskClassState>(EMPTY_RISK_CLASS)

  // ISO 42001
  const [iso, setIso] = useState<IsoZiel | null>(profil.iso42001 ?? null)

  // Was das Firmenprofil schon weiss, wird nicht erneut gefragt
  const [rolleAendern, setRolleAendern] = useState(false)
  const reihenfolge = ORDER.filter((s) => s !== 'iso' || profil.iso42001 === undefined)
  const idx = reihenfolge.indexOf(step)
  const euRisk: EuAiActRisk | undefined = riskFromResult(riskClass.resultId)
  const riskResult = riskClass.resultId ? TREE_NODES[riskClass.resultId]?.result ?? null : null

  const kannWeiter: Record<WStep, boolean> = {
    basics: title.trim().length > 0,
    rolle: rolle !== null && personalData !== null && externalProvider !== null && hrContext !== null,
    risk: riskClass.done,
    iso: iso !== null,
    summary: true,
  }

  const anlegen = async () => {
    if (saving) return
    setSaving(true)

    // Neu beantwortete Firmenfragen wandern ins Mandanten-Profil
    if (profil.rolle === undefined && rolle) setProfil({ rolle })
    if (profil.iso42001 === undefined && iso) setProfil({ iso42001: iso })

    const now = new Date().toISOString()
    const uc: AIUseCase = {
      id: nanoid(),
      title: title.trim(),
      department,
      status,
      businessProblem: problem.trim(),
      successMetrics: '',
      dataRequirements: '',
      aiApproach: 'Generative AI',
      technicalFeasibility: feasibilityStufe(BEWERTUNG_NEUTRAL),
      teamCompetencies: '',
      timeline: '3–6 Months',
      estimatedCostK: 0,
      expectedBenefitK: 0,
      // Bewertet wird erst nach der Datenprüfung, sonst ist die Machbarkeit geraten
      businessImpact: BEWERTUNG_NEUTRAL,
      feasibility: BEWERTUNG_NEUTRAL,
      strategicFit: BEWERTUNG_NEUTRAL,
      urgency: BEWERTUNG_NEUTRAL,
      priorityScore: computePriorityScore(BEWERTUNG_NEUTRAL, BEWERTUNG_NEUTRAL, BEWERTUNG_NEUTRAL, BEWERTUNG_NEUTRAL),
      euAiActRisk: euRisk,
      compliancePersonalData: personalData ?? undefined,
      createdAt: now,
      updatedAt: now,
    }
    addUseCase(uc)

    // Antworten als Fall-Prüfungen sichern, damit der Plan sie vorbelegt
    await saveChecks(uc.id, {
      ...EMPTY_CHECKS,
      riskClass,
      personendaten: personalData,
      avv: { external: externalProvider, personalData, avvExists: null },
      dsfa: hrContext !== null ? { employees: hrContext } : {},
    })

    // Im geführten Modus bleibt der Rahmen stehen — dann übernimmt der Aufrufer
    if (onAngelegt) onAngelegt(uc.id)
    else navigate(`/canvas/${uc.id}`)
  }

  return (
    <div className="space-y-5">
      <div>
        {onAngelegt ? (
          <h1 className="text-lg font-bold text-slate-800">{STEP_LABEL[step]}</h1>
        ) : (
          <h1 className="text-2xl font-bold text-slate-800">Neuen Anwendungsfall anlegen</h1>
        )}
        <p className="text-sm text-slate-500 mt-0.5">
          {reihenfolge.length} kurze Schritte — aus Ihren Antworten entsteht direkt der To-do-Plan für diesen Fall.
        </p>
      </div>

      {/* Im geführten Modus stehen die Schritte in der linken Spalte */}
      {naviZiel ? createPortal(
        <nav aria-label="Schritte der Anlage">
          {reihenfolge.map((s, i) => (
            <button
              key={s}
              type="button"
              disabled={i > idx}
              aria-current={s === step ? 'step' : undefined}
              onClick={() => i < idx && setStep(s)}
              className={`w-full flex items-center gap-2.5 px-4 py-1.5 text-left transition-colors disabled:cursor-default ${
                s === step ? 'bg-blue-50 border-l-2 border-blue-600' : 'border-l-2 border-transparent enabled:hover:bg-slate-50'
              }`}
            >
              <span aria-hidden className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                i < idx ? 'bg-green-500 text-white'
                : s === step ? 'border-2 border-blue-500 bg-white text-blue-600'
                : 'border-2 border-slate-300 bg-white text-slate-400'
              }`}>
                {i < idx ? '✓' : i + 1}
              </span>
              <span className={`min-w-0 flex-1 text-xs leading-snug ${s === step ? 'font-semibold text-blue-800' : i < idx ? 'text-slate-700' : 'text-slate-400'}`}>
                {STEP_LABEL[s]}
              </span>
            </button>
          ))}
        </nav>,
        naviZiel,
      ) : !onAngelegt && (
      <div className="flex items-center gap-1 flex-wrap">
        {reihenfolge.map((s, i) => (
          <div key={s} className="flex items-center gap-1">
            <button
              type="button"
              disabled={i > idx}
              onClick={() => i < idx && setStep(s)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                s === step ? 'bg-blue-600 text-white'
                : i < idx ? 'bg-green-100 text-green-700 hover:bg-green-200'
                : 'bg-slate-100 text-slate-400'
              }`}
            >
              <span>{i < idx ? '✓' : i + 1}</span>
              {STEP_LABEL[s]}
            </button>
            {i < reihenfolge.length - 1 && <span className="text-slate-300 text-xs">·</span>}
          </div>
        ))}
      </div>
      )}

      <div className="bg-white rounded-xl shadow-sm p-5 space-y-4">
        {step === 'basics' && (
          <>
            <div>
              <label className={labelCls}>Titel *</label>
              <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="z. B. Chatbot für den Kundenservice" autoFocus />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Abteilung</label>
                <select className={inputCls} value={department} onChange={(e) => setDepartment(e.target.value as Department)}>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Status</label>
                <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className={labelCls}>Welches Problem soll gelöst werden?</label>
              <textarea className={`${inputCls} resize-none`} rows={3} value={problem}
                onChange={(e) => setProblem(e.target.value)}
                placeholder="Kurz beschreiben, was heute schlecht läuft und was das System verbessern soll." />
            </div>
          </>
        )}

        {step === 'rolle' && (
          <>
            {profil.rolle && !rolleAendern ? (
              <p className="text-xs text-slate-600">
                Rolle laut Firmenprofil: <strong>{rolle === 'anbieter' ? 'Anbieter' : 'Betreiber'}</strong>
                <button type="button" onClick={() => setRolleAendern(true)} className="ml-2 font-semibold text-blue-600 hover:text-blue-500">
                  für diesen Fall ändern
                </button>
              </p>
            ) : (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className={`${labelCls} mb-0`}>Welche Rolle nimmt Ihr Haus bei diesem System ein?</label>
                <InfoLink to="/eu-ai-act" label="Was ist Anbieter/Betreiber?" />
              </div>
              <Wahl
                breit
                optionen={[
                  { wert: 'betreiber' as Rolle, label: 'Betreiber — wir setzen es ein' },
                  { wert: 'anbieter' as Rolle,  label: 'Anbieter — wir entwickeln/vertreiben es' },
                ]}
                wert={rolle}
                onWaehle={setRolle}
              />
              {profil.rolle === undefined && rolle && (
                <p className="text-[11px] text-slate-400 mt-1.5">Wird als Standard für dieses Mandat gemerkt.</p>
              )}
            </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className={`${labelCls} mb-0`}>Werden personenbezogene Daten verarbeitet?</label>
                <InfoLink to="/dsgvo" label="Was zählt dazu?" />
              </div>
              <JaNein value={personalData} onChange={setPersonalData} />
            </div>
            <div>
              <label className={labelCls}>Kommt ein externer Anbieter zum Einsatz (Cloud/API)?</label>
              <JaNein value={externalProvider} onChange={setExternalProvider} />
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className={`${labelCls} mb-0`}>Wird das System im HR-Kontext eingesetzt?</label>
                <InfoLink to="/dsgvo" label="Warum ist das wichtig?" />
              </div>
              <JaNein value={hrContext} onChange={setHrContext} />
            </div>
          </>
        )}

        {step === 'risk' && (
          <RiskClassCheck value={riskClass} onChange={(fn) => setRiskClass(fn)} />
        )}

        {step === 'iso' && (
          <>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className={`${labelCls} mb-0`}>Strebt das Unternehmen eine ISO-42001-Zertifizierung an?</label>
                <InfoLink to="/governance" label="Was ist ISO 42001?" />
              </div>
              <Wahl
                breit
                optionen={[
                  { wert: 'ja' as IsoZiel,      label: 'Ja' },
                  { wert: 'nein' as IsoZiel,    label: 'Nein' },
                  { wert: 'spaeter' as IsoZiel, label: 'Später entscheiden' },
                ]}
                wert={iso}
                onWaehle={setIso}
              />
              {profil.iso42001 !== undefined && (
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Aus dem Mandanten-Profil vorbelegt — hier ändern wirkt nur, wenn das Profil noch leer war.
                </p>
              )}
            </div>
          </>
        )}

        {step === 'summary' && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800">{title || '—'}</p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs text-slate-600">
              <p><span className="text-slate-400">Abteilung:</span> {department}</p>
              <p><span className="text-slate-400">Status:</span> {status}</p>
              <p><span className="text-slate-400">Rolle:</span> {rolle === 'anbieter' ? 'Anbieter' : 'Betreiber'}</p>
              <p><span className="text-slate-400">Risikoklasse:</span> {riskResult ? riskResult.name : '—'}</p>
              <p><span className="text-slate-400">Personendaten:</span> {personalData ? 'Ja' : 'Nein'}</p>
              <p><span className="text-slate-400">Externer Anbieter:</span> {externalProvider ? 'Ja' : 'Nein'}</p>
              <p><span className="text-slate-400">HR-Kontext:</span> {hrContext ? 'Ja' : 'Nein'}</p>
              <p><span className="text-slate-400">ISO 42001:</span> {iso === 'ja' ? 'Ja' : iso === 'nein' ? 'Nein' : 'Später'}</p>
            </div>
            {euRisk === 'Unacceptable Risk' && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                Achtung: Nach Ihren Antworten fällt das System unter die verbotenen Praktiken (Art. 5).
                Der Fall wird angelegt, damit die Entscheidung dokumentiert ist — umsetzen dürfen Sie ihn so nicht.
              </p>
            )}
            <p className="text-xs text-slate-500 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
              Beim Anlegen entsteht aus diesen Antworten automatisch der Compliance-Projektplan mit allen To-dos —
              Sie landen direkt im Fall.
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (idx > 0 ? setStep(reihenfolge[idx - 1]) : onAbbrechen ? onAbbrechen() : navigate('/use-cases'))}
          className="text-xs font-semibold text-slate-500 hover:text-slate-700 px-3 py-2"
        >
          ← {idx > 0 ? 'Zurück' : 'Abbrechen'}
        </button>
        <div className="ml-auto">
          {step !== 'summary' ? (
            <button
              type="button"
              disabled={!kannWeiter[step]}
              onClick={() => setStep(reihenfolge[idx + 1])}
              className="text-xs font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
            >
              Weiter →
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void anlegen()}
              className="text-xs font-semibold px-4 py-2 rounded-lg bg-green-600 text-white hover:bg-green-500 disabled:bg-slate-300 transition-colors"
            >
              {saving ? 'Wird angelegt…' : 'Fall anlegen & To-do-Plan erzeugen ✓'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

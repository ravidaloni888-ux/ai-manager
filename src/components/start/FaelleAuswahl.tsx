import { useEffect, useState } from 'react'
import { useUseCasesStore } from '../../store/useCasesStore'
import { getMandantType } from '../../store/mandantStore'
import { scopedGet } from '../../lib/mandantData'
import { loadAllCaseChecks } from '../../lib/supabase'
import { EMPTY_CHECKS } from '../compliance/CaseComplianceChecks'
import type { CaseChecks } from '../compliance/CaseComplianceChecks'
import { fallZellen } from '../../lib/fallstand'
import type { FallZelle } from '../../lib/fallstand'
import type { AIUseCase } from '../../types'
import type { StepId } from '../../store/wizardStore'

// ─────────────────────────────────────────────────────────────────────────
// Die Arbeit je Anwendungsfall auf einen Blick: Fälle als Zeilen, Prüfungen
// als Spalten. Ein Klick auf eine Zelle öffnet genau diese Prüfung im Fall.
// Der Stand kommt aus lib/fallstand.ts, derselben Quelle wie im Fall selbst.
// ─────────────────────────────────────────────────────────────────────────

const SPALTEN: { key: string; label: string; schritt: StepId }[] = [
  { key: 'datengrundlage', label: 'Daten',       schritt: 'data-quality' },
  { key: 'bewertung',      label: 'Bewertung',   schritt: 'score' },
  { key: 'risiko',         label: 'Risiko',      schritt: 'eu-act' },
  { key: 'datenschutz',    label: 'Datenschutz', schritt: 'eu-act' },
  { key: 'ethik',          label: 'Ethik',       schritt: 'eu-act' },
  { key: 'schwelle',       label: 'Schwelle',    schritt: 'eu-act' },
  { key: 'plan',           label: 'Plan',        schritt: 'project-plan' },
]

/** Prüfungen, die für dieses Mandat gelten, in Programmreihenfolge. */
export function pruefungenImUmfang(umfang: StepId[]): string[] {
  return SPALTEN.filter((s) => umfang.includes(s.schritt)).map((s) => s.key)
}

/** Stand aller Prüfungen aller Fälle des aktiven Mandanten. */
export function useAlleChecks(neuLaden: unknown) {
  const [alleChecks, setAlleChecks] = useState<Record<string, CaseChecks>>({})
  const [geladen, setGeladen] = useState(false)

  useEffect(() => {
    let aktiv = true
    const lokal = () => scopedGet<Record<string, CaseChecks>>('casechecks', {})

    if (getMandantType() === 'internal') {
      loadAllCaseChecks().then((remote) => {
        if (!aktiv) return
        // Lokales als Rückfall, falls die Tabelle noch nicht eingespielt ist
        setAlleChecks({ ...lokal(), ...(remote as Record<string, CaseChecks>) })
        setGeladen(true)
      })
    } else {
      setAlleChecks(lokal())
      setGeladen(true)
    }
    return () => { aktiv = false }
  }, [neuLaden])

  return { alleChecks, geladen }
}

export function zellenVon(uc: AIUseCase, alleChecks: Record<string, CaseChecks>) {
  // Gespeicherte Stände können Felder einer älteren Version nicht enthalten
  return fallZellen({ ...EMPTY_CHECKS, ...alleChecks[uc.id] }, uc.businessImpact)
}

/** Erste noch offene Prüfung eines Falls, sonst null. */
export function erstePruefungOffen(uc: AIUseCase, alleChecks: Record<string, CaseChecks>, pruefungen: string[]): string | null {
  const zellen = zellenVon(uc, alleChecks)
  // Der Plan zählt nicht als offen, sobald er erzeugt werden kann
  return pruefungen.find((k) => !zellen[k]?.done && !(k === 'plan' && zellen[k]?.begonnen)) ?? null
}

function Zelle({ z, label, onClick }: { z: FallZelle; label: string; onClick: () => void }) {
  const zustand = z.done ? (z.ton === 'stopp' ? 'gestoppt' : 'fertig') : z.begonnen ? 'begonnen' : 'offen'
  const klassen =
    z.done ? (z.ton === 'stopp' ? 'bg-red-500 text-white' : z.ton === 'warn' ? 'bg-orange-500 text-white' : 'bg-emerald-500 text-white')
    : z.begonnen ? 'bg-amber-100 text-amber-800 border border-amber-300'
    : 'border-2 border-slate-200 text-transparent group-hover:border-blue-400'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${zustand}${z.status ? `, ${z.status}` : ''}`}
      title={`${label}: ${z.status || zustand}`}
      className="group mx-auto flex h-9 w-full items-center justify-center rounded-md hover:bg-blue-50"
    >
      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${klassen}`}>
        {z.done ? (z.ton === 'stopp' ? '!' : '✓') : z.begonnen ? '…' : ''}
      </span>
    </button>
  )
}

interface Props {
  /** Hebt die Spalten des Programmschritts hervor, aus dem man kommt */
  step: StepId
  umfang: StepId[]
  onFallWaehlen: (id: string, teil: string) => void
  onNeu: () => void
}

export default function FaelleAuswahl({ step, umfang, onFallWaehlen, onNeu }: Props) {
  const { useCases } = useUseCasesStore()
  const { alleChecks, geladen } = useAlleChecks(step)

  const pruefungen = pruefungenImUmfang(umfang)
  const spalten = SPALTEN.filter((s) => pruefungen.includes(s.key))
  const offenAnzahl = useCases.filter((uc) => erstePruefungOffen(uc, alleChecks, pruefungen)).length
  // Offene Fälle zuerst, die Reihenfolge bleibt sonst stabil
  const sortiert = [...useCases].sort((a, b) =>
    Number(!erstePruefungOffen(a, alleChecks, pruefungen)) - Number(!erstePruefungOffen(b, alleChecks, pruefungen)))

  return (
    <div className="px-6 pt-5">
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <p className="text-sm font-semibold text-slate-800">
            {useCases.length} {useCases.length === 1 ? 'Fall' : 'Fälle'}
            {useCases.length > 0 && pruefungen.length > 0 && (
              <span className="font-normal text-slate-400"> · {offenAnzahl} mit offenen Prüfungen</span>
            )}
          </p>
          <button
            type="button"
            onClick={onNeu}
            className="ml-auto text-xs font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors"
          >
            + Neuer Fall
          </button>
        </div>

        {useCases.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">
            Noch kein Fall erfasst. Jede KI-Initiative gehört hier hinein, auch laufende und nur angedachte.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100">
                  <th scope="col" className="px-5 py-2 text-[11px] font-semibold text-slate-400">Fall</th>
                  {spalten.map((s) => (
                    <th
                      key={s.key}
                      scope="col"
                      className={`w-20 px-1 py-2 text-center text-[11px] font-semibold ${s.schritt === step ? 'text-blue-700' : 'text-slate-400'}`}
                    >
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortiert.map((uc) => {
                  const zellen = zellenVon(uc, alleChecks)
                  return (
                    <tr key={uc.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-1.5 min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => onFallWaehlen(uc.id, erstePruefungOffen(uc, alleChecks, pruefungen) ?? 'grund')}
                          className="block max-w-full text-left"
                        >
                          <span className="block truncate text-sm font-medium text-slate-800 hover:text-blue-700">{uc.title}</span>
                          <span className="block truncate text-[11px] text-slate-400">{uc.department} · {uc.status}</span>
                        </button>
                      </td>
                      {spalten.map((s) => (
                        <td key={s.key} className="px-1 py-1">
                          <Zelle
                            z={zellen[s.key]}
                            label={`${uc.title}, ${s.label}`}
                            onClick={() => onFallWaehlen(uc.id, s.key)}
                          />
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {useCases.length > 0 && pruefungen.length > 0 && (
          <p className="px-5 py-2.5 border-t border-slate-100 text-[11px] text-slate-400">
            ✓ fertig · … begonnen · ! gestoppt · leer: offen. Beim Plan heißt …: Er kann erzeugt werden, die Risikoklasse steht.
            {!geladen && ' Stand wird geladen…'}
          </p>
        )}
      </div>
    </div>
  )
}

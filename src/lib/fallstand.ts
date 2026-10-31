import type { CaseChecks, GroupKey } from '../components/compliance/CaseComplianceChecks'
import { VERFUEGBARKEIT_FRAGEN } from '../components/assessments/DatenverfuegbarkeitCheck'
import { resultName, riskFromResult } from '../components/assessments/RiskClassCheck'
import { EMPTY_SCHWELLE } from '../components/assessments/SchwellenwertCheck'
import type { Ton } from '../components/ui/Pruefung'
import { istBewertet } from './scoring'

// ─────────────────────────────────────────────────────────────────────────
// Der Stand der Prüfschritte eines Falls.
//
// Diese Berechnung stand vorher im Fall-Wizard selbst. Sie liegt hier,
// weil sie an zwei Stellen gebraucht wird: im Wizard, der sie anzeigt,
// und in der Signalableitung, die fallübergreifend zählt. Zweimal
// geschrieben würden beide irgendwann Verschiedenes behaupten.
//
// Reine Funktion — sie liest nur aus checks und schreibt nichts.
// ─────────────────────────────────────────────────────────────────────────

export interface GruppenStand {
  key: GroupKey
  title: string
  hint: string
  status: string
  ton: Ton
  done: boolean
}

/** Wie weit ist das Gate der Datengrundlage — null heisst: noch nicht fertig beantwortet. */
export function gateStand(checks: CaseChecks): { offen: boolean | null; beantwortet: number } {
  const antworten = checks.verfuegbarkeit?.antworten ?? {}
  const beantwortet = VERFUEGBARKEIT_FRAGEN.filter((f) => antworten[f.id]).length
  const offen: boolean | null =
    beantwortet < VERFUEGBARKEIT_FRAGEN.length ? null
      : !VERFUEGBARKEIT_FRAGEN.some((f) => f.hart && antworten[f.id] === 'nein')
  return { offen, beantwortet }
}

export function fallStand(checks: CaseChecks): GruppenStand[] {
  // Beantwortet zählt, nicht bejaht — ein „Nein" ist auch eine Antwort
  const dsCount =
    Object.keys(checks.dsfa).length +
    Object.keys(checks.art22).length +
    [checks.avv.external, checks.avv.personalData, checks.avv.avvExists].filter((v) => v !== null).length
  const dqCount = Object.values(checks.dataQuality.dims).filter((d) => d.rating !== null).length
  const { offen: gateOffen, beantwortet: dgCount } = gateStand(checks)

  // Nie direkt in TREE_NODES greifen — gespeicherte Stände können IDs aus
  // einer älteren Baumversion enthalten.
  const rcResult = checks.riskClass.done ? resultName(checks.riskClass.resultId) : ''
  const rcStufe = riskFromResult(checks.riskClass.resultId)

  const s = checks.schwelle ?? EMPTY_SCHWELLE
  const schwelleBeantwortet = [
    s.teurer !== null, !!s.begruendung.trim(), !!s.aendern.trim(), !!s.verwerfen.trim(),
  ].filter(Boolean).length
  const aufsichtFehlt = rcStufe === 'High Risk' && !s.verwerfen.trim()

  // Reihenfolge wie im KI-Programm: erst Datengrundlage, dann Recht, dann Plan.
  return [
    { key: 'datengrundlage', title: 'Datengrundlage',
      hint: `Erst das Gate aus ${VERFUEGBARKEIT_FRAGEN.length} Fragen, dann die sieben Qualitätsdimensionen`,
      status: gateOffen === null ? (dgCount ? `${dgCount}/${VERFUEGBARKEIT_FRAGEN.length} im Gate` : '')
        : gateOffen === false ? 'K.-o. — gestoppt'
        : dqCount ? `${dqCount}/7 bewertet` : 'Gate steht',
      ton: gateOffen === false ? 'stopp' : gateOffen === true && dqCount === 7 ? 'ok' : 'neutral',
      done: gateOffen === false || (gateOffen === true && dqCount === 7) },
    { key: 'risiko', title: 'EU AI Act — Risikoklasse',
      hint: 'Prüfpfad der Verordnung — meist 3–5 Fragen',
      status: rcResult,
      ton: rcStufe === 'Unacceptable Risk' ? 'stopp' : rcStufe === 'High Risk' ? 'warn' : rcStufe ? 'ok' : 'neutral',
      done: checks.riskClass.done },
    { key: 'datenschutz', title: 'Datenschutz',
      hint: 'DSFA-Pflicht · AVV · Art. 22',
      status: dsCount ? `${dsCount} beantwortet` : '',
      ton: 'neutral',
      done: checks.avv.external !== null && checks.avv.personalData !== null },
    { key: 'ethik', title: 'Ethik',
      hint: 'FAST-Bewertung des Vorhabens',
      status: checks.ethics.result ? checks.ethics.result.verdict : '',
      ton: checks.ethics.result?.verdict === 'JA' ? 'stopp'
        : checks.ethics.result?.verdict === 'UNKLAR' ? 'teils'
        : checks.ethics.result ? 'ok' : 'neutral',
      done: !!checks.ethics.result },
    { key: 'schwelle', title: 'Schwellenwert & Aufsicht',
      hint: 'Welcher Fehler ist teurer — und wer darf ein Ergebnis verwerfen?',
      // Der Grund gehört in den Status, nicht erst in den aufgeklappten
      // Schritt: In der Signalliste steht nur diese eine Zeile.
      status: aufsichtFehlt ? 'Hochrisiko — keine Aufsicht nach Art. 14 benannt'
        : schwelleBeantwortet ? `${schwelleBeantwortet}/4 entschieden` : '',
      // Hochrisiko ohne benannte Aufsicht ist keine Lücke, sondern ein
      // unerfüllter Art. 14. Nur das trägt bis in die Signalliste.
      ton: aufsichtFehlt ? 'stopp' : schwelleBeantwortet === 4 ? 'ok' : 'neutral',
      done: schwelleBeantwortet === 4 },
    { key: 'plan', title: 'To-do-Plan erstellen',
      hint: 'Compliance-Projektplan aus Profil und Prüfungen',
      status: '', ton: 'neutral', done: false },
  ]
}

export interface FallZelle {
  done: boolean
  /** Etwas ist beantwortet, aber der Teil ist noch nicht fertig */
  begonnen: boolean
  ton: Ton
  status: string
}

/**
 * Stand aller Prüfungen eines Falls je Schlüssel — für Matrix und Stepper,
 * damit beide dasselbe behaupten. Der To-do-Plan wird nicht gespeichert: Mehr
 * als „kann erzeugt werden" lässt sich über ihn nicht sagen, sobald die
 * Risikoklasse steht. Ein Häkchen wäre eine Behauptung.
 */
export function fallZellen(
  checks: CaseChecks,
  bewertung: { businessImpact?: number; feasibility?: number; strategicFit?: number; urgency?: number },
): Record<string, FallZelle> {
  const zellen: Record<string, FallZelle> = {}
  const stand = fallStand(checks)
  const risikoFertig = stand.find((g) => g.key === 'risiko')?.done ?? false
  for (const g of stand) {
    zellen[g.key] = g.key === 'plan'
      ? { done: false, begonnen: risikoFertig, ton: 'neutral', status: risikoFertig ? 'kann erzeugt werden' : '' }
      : { done: g.done, begonnen: !g.done && !!g.status, ton: g.ton, status: g.status }
  }
  const bewertet = istBewertet(bewertung)
  zellen.bewertung = { done: bewertet, begonnen: false, ton: 'neutral', status: bewertet ? `Geschäftsnutzen ${bewertung.businessImpact}/10` : '' }
  return zellen
}

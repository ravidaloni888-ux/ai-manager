import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useUseCasesStore } from '../store/useCasesStore'
import { getProfil, useProfilStore } from '../store/mandantProfil'
import { loadCaseChecks } from '../lib/supabase'
import { scopedGet, scopedSet } from '../lib/mandantData'
import { getMandantType } from '../store/mandantStore'

// ── Types ──────────────────────────────────────────────────────────────────

type RiskLevel = 'high' | 'limited' | 'minimal' | null
type AkteurRolle = 'anbieter' | 'betreiber' | null
type Step = 'form' | 'questions' | 'plan'

/** Nur die Felder, die der Plan aus den Fallprüfungen braucht. */
interface CaseChecksShape {
  avv?: { external: boolean | null; personalData: boolean | null }
  dsfa?: Record<string, boolean>
  personendaten?: boolean | null
  commercialOutput?: boolean | null
  notifiedBody?: boolean | null
  riskClass?: { done?: boolean }
}

function leseLokaleChecks(ucId: string): CaseChecksShape | null {
  const all = scopedGet<Record<string, CaseChecksShape>>('casechecks', {})
  return all[ucId] ?? null
}

interface FormData {
  name: string
  description: string
}

interface Answers {
  akteurRolle: AkteurRolle
  riskLevel: RiskLevel
  personalData: boolean | null
  hrContext: boolean | null
  externalProvider: boolean | null  // only relevant for Betreiber
  worksCouncil: boolean | null
  commercialOutput: boolean | null
  notifiedBody: boolean | null      // only relevant for Anbieter + High Risk
}

interface BoolQuestion {
  key: keyof Answers
  q: string
  sub?: string
  yes: string
  no: string
}

function getBoolQuestions(answers: Answers): BoolQuestion[] {
  const qs: BoolQuestion[] = [
    {
      key: 'personalData',
      q: 'Werden personenbezogene Daten verarbeitet?',
      sub: 'Namen, E-Mails, Mitarbeiterdaten, Kundenprofile, IP-Adressen — alles was einer Person zugeordnet werden kann.',
      yes: 'Ja, personenbezogene Daten', no: 'Nein, nur anonyme Daten',
    },
    {
      key: 'hrContext',
      q: 'Wird das System im HR-Kontext eingesetzt?',
      sub: 'Bewerbungsscreening, Leistungsbewertung, Kündigung, Monitoring von Mitarbeitenden.',
      yes: 'Ja, HR-Kontext', no: 'Nein',
    },
  ]
  if (answers.akteurRolle === 'betreiber') {
    qs.push({
      key: 'externalProvider',
      q: 'Kommt das KI-System von einem externen Anbieter?',
      sub: 'Cloud-Dienste (OpenAI, Microsoft Copilot, Google etc.) oder zugekaufte Software mit KI-Komponente.',
      yes: 'Ja, externer Anbieter', no: 'Nein, Eigenentwicklung durch uns',
    })
  }
  qs.push(
    {
      key: 'worksCouncil',
      q: 'Gibt es einen Betriebsrat im Unternehmen?',
      sub: '§87 BetrVG: Mitbestimmungspflicht bei technischen Überwachungseinrichtungen.',
      yes: 'Ja, Betriebsrat vorhanden', no: 'Nein',
    },
    {
      key: 'commercialOutput',
      q: 'Werden KI-generierte Inhalte kommerziell genutzt oder veröffentlicht?',
      sub: 'Texte, Bilder, Code oder andere Outputs die in Produkte oder Publikationen einfließen.',
      yes: 'Ja, Inhalte werden genutzt / veröffentlicht', no: 'Nein, nur interne Nutzung',
    },
  )
  if (answers.akteurRolle === 'anbieter' && answers.riskLevel === 'high') {
    qs.push({
      key: 'notifiedBody',
      q: 'Ist das System biometrisch oder unterliegt es sektoralen Harmonisierungsvorschriften?',
      sub: 'Biometrische Fernidentifizierung (Anhang III Nr. 1) oder KI als Sicherheitskomponente in Produkten unter MDR, Maschinenverordnung o.ä. → dann ist ein externer Notified Body (Anhang VII) Pflicht.',
      yes: 'Ja — Biometrie oder sektorale Vorschriften', no: 'Nein — Standard Hochrisiko (Anhang VI intern)',
    })
  }
  return qs
}

interface TodoItem {
  id: string
  text: string
  law?: string
  priority?: 'high' | 'medium'
  done: boolean
}

interface Phase {
  id: string
  title: string
  subtitle: string
  color: string
  bg: string
  border: string
  text: string
  items: TodoItem[]
}

// ── Plan Generator ─────────────────────────────────────────────────────────

function generatePlan(form: FormData, answers: Answers): Phase[] {
  const { akteurRolle, riskLevel, personalData, hrContext, externalProvider, worksCouncil, commercialOutput, notifiedBody } = answers
  const isHighRisk = riskLevel === 'high'
  const isLimited = riskLevel === 'limited'
  const isAnbieter = akteurRolle === 'anbieter'
  const isBetreiber = akteurRolle === 'betreiber'

  // ── Phase 1: Rechtliche & Compliance-Prüfung ──────────────────────────────

  const phase1: TodoItem[] = [
    { id: 'p1_risk', text: 'Risikoklasse nach EU AI Act formal einordnen und dokumentieren (Art. 6 + Anhang III)', law: 'Art. 6 EU AI Act', priority: 'high', done: false },

    // ── Anbieter-spezifisch ──
    ...(isAnbieter && isHighRisk ? [
      { id: 'p1_a_qms', text: 'Qualitätsmanagementsystem (QMS) aufbauen (Art. 17) — Verantwortlichkeiten, Prozesse, Ressourcen, Risikobehandlung', law: 'Art. 17 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(isAnbieter && isHighRisk ? [
      { id: 'p1_a_data', text: 'Datenverwaltungspraktiken festlegen (Art. 10) — Trainings-, Validierungs- und Testdaten, Qualitätskriterien, Bias-Prüfung vor Training', law: 'Art. 10 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p1_a_techdoku', text: 'Technische Dokumentation nach Anhang IV erstellen (Art. 11) — Systembeschreibung, Architektur, Designentscheidungen, Performance-Metriken', law: 'Art. 11 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p1_a_transparency', text: 'Transparenzanforderungen ins Design einbauen (Art. 13) — Betreiber muss System interpretieren und korrekt einsetzen können', law: 'Art. 13 EU AI Act', done: false },
      { id: 'p1_a_oversight', text: 'Menschliche Aufsicht ins System einbauen (Art. 14) — Override-Mechanismus, Kill-Switch, Monitoring-Schnittstelle für Betreiber', law: 'Art. 14 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p1_a_robustness', text: 'Genauigkeit, Robustheit und Cybersicherheit sicherstellen (Art. 15) — Leistungsgrenzen dokumentieren, Angriffsvektoren analysieren', law: 'Art. 15 EU AI Act', done: false },
      { id: 'p1_a_konf_weg', text: `Konformitätsbewertungsverfahren wählen: ${notifiedBody ? 'Anhang VII — Notified Body erforderlich (Biometrie / sektorale Vorschriften MDR etc.)' : 'Anhang VI — internes Verfahren (Regelfall Hochrisiko)'}`, law: 'Art. 43 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p1_a_konf', text: 'Konformitätsbewertung durchführen — alle 8 Anforderungen (Art. 9–15, 17) nachweislich erfüllen', law: 'Art. 43 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p1_a_erklaerung', text: 'EU-Konformitätserklärung (Art. 47) erstellen und von zeichnungsberechtigter Person unterzeichnen lassen', law: 'Art. 47 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(isAnbieter && isLimited ? [
      { id: 'p1_a_art50', text: 'Transparenzpflicht Art. 50 Abs. 1 im System verankern — KI muss sich vor Interaktion als KI kennzeichnen', law: 'Art. 50 EU AI Act', priority: 'high' as const, done: false },
    ] : []),

    // ── Betreiber-spezifisch ──
    ...(isBetreiber ? [
      { id: 'p1_b_rolle', text: 'Betreiberpflichten Art. 26 vollständig klären — Nutzung nur wie vom Anbieter vorgesehen, Änderungen am Zweck = neue Anbieterrolle', law: 'Art. 26 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(isBetreiber && isHighRisk ? [
      { id: 'p1_b_fria', text: 'FRIA (Grundrechte-Folgenabschätzung Art. 27) prüfen — Pflicht für öffentliche Stellen bei Hochrisiko-KI; empfohlen für alle High-Risk-Betreiber', law: 'Art. 27 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(isBetreiber && isHighRisk ? [
      { id: 'p1_b_tech', text: 'Technische Dokumentation und EU-Konformitätserklärung vom Anbieter anfordern und prüfen (Art. 13 Abs. 1 lit. b)', law: 'Art. 13 EU AI Act', done: false },
    ] : []),
    ...(isBetreiber && isLimited ? [
      { id: 'p1_b_art50', text: 'Prüfen ob Anbieter Art. 50-Kennzeichnung (KI als KI erkennbar) korrekt implementiert hat — ggf. nachfordern', law: 'Art. 50 EU AI Act', priority: 'high' as const, done: false },
    ] : []),

    // ── Gemeinsam ──
    ...(personalData ? [
      { id: 'p1_rechtsgrundlage', text: 'Rechtsgrundlage für Datenverarbeitung prüfen (Art. 6 DSGVO / §26 BDSG)', law: 'Art. 6 DSGVO', priority: 'high' as const, done: false },
      { id: 'p1_dsfa', text: 'DSFA-Pflicht prüfen (Art. 35 DSGVO) — bei systematischer Verarbeitung, Profiling oder Hochrisiko-KI', law: 'Art. 35 DSGVO', priority: 'high' as const, done: false },
    ] : []),
    ...(hrContext ? [
      { id: 'p1_art22', text: 'Art. 22 DSGVO prüfen — automatisierte Entscheidung mit erheblicher Wirkung?', law: 'Art. 22 DSGVO', priority: 'high' as const, done: false },
      { id: 'p1_betrvg', text: '§87 BetrVG: Mitbestimmungspflicht klären — Betriebsrat vor Einführung einbinden', law: '§87 BetrVG', priority: 'high' as const, done: false },
    ] : []),
    ...(worksCouncil && !hrContext ? [
      { id: 'p1_betrvg_gen', text: 'Betriebsrat informieren — prüfen ob Mitbestimmungsrecht besteht (§87 BetrVG)', law: '§87 BetrVG', done: false },
    ] : []),
    { id: 'p1_dreistufen', text: 'Offene Rechtsfragen nach Dreistufenmodell eskalieren (DSB → Fachanwalt → Behörde)', done: false },
  ]

  // ── Phase 2: Technische & Organisatorische Vorbereitung ───────────────────

  const phase2: TodoItem[] = [
    // ── Anbieter-spezifisch ──
    ...(isAnbieter && isHighRisk ? [
      { id: 'p2_a_logging', text: 'Logging-System aufbauen (Art. 12) — automatische Protokollierung: Eingabe, Ausgabe, Zeitstempel, System-Version. Aufbewahrung mind. 6 Monate. Pseudonymisierung direkte Personenbezüge.', law: 'Art. 12 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p2_a_instructions', text: 'Gebrauchsanweisung für Betreiber erstellen (Art. 13 Abs. 3) — Zweck, Grenzen, Monitoring-Hinweise, Kontaktdaten Anbieter', law: 'Art. 13 EU AI Act', priority: 'high' as const, done: false },
    ] : []),

    // ── Betreiber-spezifisch ──
    ...(isBetreiber && externalProvider && personalData ? [
      { id: 'p2_b_avv', text: 'AVV mit KI-Anbieter abschließen (Art. 28 DSGVO) — Pflicht wenn personenbezogene Daten verarbeitet werden', law: 'Art. 28 DSGVO', priority: 'high' as const, done: false },
    ] : []),
    ...(isBetreiber && externalProvider ? [
      { id: 'p2_b_vertrag', text: 'Vertrag auf KI-Act-Klauseln prüfen: Anbieter-Pflichten, Haftung, Zugang zu technischer Dokumentation, Vorfallmeldepflichten', done: false },
      { id: 'p2_b_drittland', text: 'Drittlandtransfer prüfen — Serverstandort klären, ggf. SCCs (Art. 46 DSGVO) oder Data Privacy Framework nötig', law: 'Art. 46 DSGVO', done: false },
    ] : []),
    ...(isBetreiber ? [
      { id: 'p2_b_info', text: 'Beschäftigte und ihre Vertretung informieren — über Ob und Wie des KI-Einsatzes, bevor die KI in Betrieb geht (Art. 26 Abs. 6)', law: 'Art. 26 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p2_b_aufsicht', text: 'Aufsichtsperson benennen (Art. 26 Abs. 2) — wer überwacht den Einsatz, wer darf eingreifen?', law: 'Art. 26 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(isBetreiber && isHighRisk ? [
      { id: 'p2_b_logs', text: 'Logs vom Anbieter-System aufbewahren (Art. 26 Abs. 5) — mind. 6 Monate, Zugriff bei Vorfällen sicherstellen', law: 'Art. 26 EU AI Act', done: false },
    ] : []),

    // ── Gemeinsam ──
    { id: 'p2_schulung', text: 'Schulung für alle Nutzer planen — KI-Kompetenz nach Art. 4 EU AI Act nachweisen', law: 'Art. 4 EU AI Act', priority: 'high' as const, done: false },
    { id: 'p2_register', text: 'KI-System ins interne KI-Register aufnehmen', done: false },
    ...(personalData ? [
      { id: 'p2_verzeichnis', text: 'Verzeichnis der Verarbeitungstätigkeiten (VVT) aktualisieren (Art. 30 DSGVO)', law: 'Art. 30 DSGVO', done: false },
    ] : []),
  ]

  // ── Phase 3: Pilotbetrieb ─────────────────────────────────────────────────

  const phase3: TodoItem[] = [
    { id: 'p3_scope', text: 'Pilotscope definieren — welche Nutzer, welche Daten, welcher Zeitraum', done: false },
    { id: 'p3_monitoring', text: 'Monitoring-Prozess aufsetzen: Wer prüft Outputs wie häufig?', priority: 'medium' as const, done: false },
    { id: 'p3_schwellwerte', text: 'Schwellwerte definieren: Klassifikationsgenauigkeit < 90 % → Untersuchung; < 85 % → Deaktivierung; Drift > 0,3 → Re-Training-Prüfung', priority: 'high' as const, done: false },

    // ── Anbieter-spezifisch ──
    ...(isAnbieter && isHighRisk ? [
      { id: 'p3_a_bias', text: 'Bias-Prüfung der Trainingsdaten (Art. 10 Abs. 2) — Historical Bias, Representation Bias, Measurement Bias', law: 'Art. 10 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p3_a_pmm_plan', text: 'Post-Market-Monitoring-Plan (Art. 72) entwickeln — welche Metriken, Erfassungsintervall, Reporting-Empfänger, Eskalationspfade', law: 'Art. 72 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p3_a_drift', text: 'Verhaltens-Baseline dokumentieren — Ausgangszustand für spätere Drift-Erkennung (Datendrift, Konzeptdrift, Lerndrift)', done: false },
    ] : []),

    // ── Betreiber-spezifisch ──
    ...(isBetreiber && isHighRisk ? [
      { id: 'p3_b_inputdaten', text: 'Inputdaten auf Relevanz und Repräsentativität prüfen (Art. 26 Abs. 4) — keine ungeeigneten Daten in das System einspeisen', law: 'Art. 26 EU AI Act', done: false },
      { id: 'p3_b_bias', text: 'Bias bei Inputs und Outputs beobachten — systematische Benachteiligung von Gruppen erkennen und melden', priority: 'high' as const, done: false },
    ] : []),

    // ── Gemeinsam ──
    { id: 'p3_feedback', text: 'Feedback-Kanal für Nutzer einrichten — Meldung von Fehlern und Auffälligkeiten', done: false },
    { id: 'p3_vorfall', text: 'Vorfallsprotokoll anlegen — schwerwiegende Fehler und Beinahe-Vorfälle dokumentieren', done: false },
    ...(isHighRisk ? [
      { id: 'p3_meldung', text: 'Meldeprozess für schwerwiegende Vorfälle einrichten: intern → Bundesnetzagentur. Fristen: 2 Tage (krit. Infrastruktur), 10 Tage (Tod), 15 Tage (sonstige). Beinahe-Vorfälle ebenfalls meldepflichtig.', law: 'Art. 73 EU AI Act', priority: 'high' as const, done: false },
    ] : []),
    ...(commercialOutput ? [
      { id: 'p3_urhg', text: 'Urheberrecht klären: KI-generierte Inhalte kennzeichnen, Schutzfähigkeit prüfen (§44b UrhG)', law: '§44b UrhG', done: false },
    ] : []),
  ]

  // ── Phase 4: Rollout & laufender Betrieb ──────────────────────────────────

  const phase4: TodoItem[] = [
    { id: 'p4_schulung_abschluss', text: 'Schulungen abschließen und Teilnahme für Art. 4-Nachweis dokumentieren', law: 'Art. 4 EU AI Act', priority: 'high' as const, done: false },

    // ── Anbieter-spezifisch ──
    ...(isAnbieter && isHighRisk ? [
      { id: 'p4_a_ce', text: 'CE-Kennzeichnung anbringen (Art. 48) — Pflicht vor Inverkehrbringen oder Inbetriebnahme', law: 'Art. 48 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p4_a_eu_db', text: 'Hochrisiko-KI in EU-Datenbank registrieren (Art. 49 Abs. 1) — vor Inverkehrbringen', law: 'Art. 49 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p4_a_pmm', text: 'Post-Market-Monitoring-System aktiv betreiben (Art. 72) — Logs sammeln, Drift analysieren, Incidents melden', law: 'Art. 72 EU AI Act', priority: 'high' as const, done: false },
      { id: 'p4_a_logs', text: 'Logs min. 6 Monate aufbewahren (Art. 12) — regelmäßige Prüfung, Aufbewahrungsfristen sicherstellen', law: 'Art. 12 EU AI Act', done: false },
      { id: 'p4_a_aenderung', text: 'Prozess für wesentliche Änderungen definieren (Art. 43 Abs. 4) — neue Konformitätsbewertung auslösen wenn Systemverhalten sich grundlegend ändert', law: 'Art. 43 EU AI Act', done: false },
    ] : []),
    ...(isAnbieter ? [
      { id: 'p4_a_markt', text: 'Marktüberwachungsbehörde auf Anfrage unterstützen — technische Dokumentation, Logs, Zugänge bereitstellen (Art. 74)', law: 'Art. 74 EU AI Act', done: false },
    ] : []),

    // ── Betreiber-spezifisch ──
    ...(isBetreiber && isHighRisk ? [
      { id: 'p4_b_eu_db', text: 'Registrierung in EU-Datenbank als Betreiber prüfen (Art. 49 Abs. 2) — bestimmte Betreiber müssen sich ebenfalls registrieren', law: 'Art. 49 EU AI Act', done: false },
      { id: 'p4_b_pmm', text: 'PMM-Bericht an Anbieter: Auffälligkeiten, Vorfälle und Systemverhalten strukturiert zurückmelden (Art. 72 Abs. 4)', law: 'Art. 72 EU AI Act', done: false },
    ] : []),
    ...(isBetreiber ? [
      { id: 'p4_b_anbieter_kontakt', text: 'Anbieter bei schwerwiegenden Vorfällen unverzüglich informieren — Anbieter-Meldepflicht wird dadurch ausgelöst (Art. 73)', law: 'Art. 73 EU AI Act', priority: 'high' as const, done: false },
    ] : []),

    // ── Gemeinsam ──
    { id: 'p4_reporting', text: 'Reporting-Rhythmus mit Geschäftsführung festlegen (Quartalsreport KI-Governance)', done: false },
    ...(worksCouncil ? [
      { id: 'p4_br_update', text: 'Betriebsrat über Rollout informieren — laufende Mitbestimmung sicherstellen', law: '§87 BetrVG', done: false },
    ] : []),
    { id: 'p4_review', text: `Jahresreview: Use Case "${form.name}" — noch aktuell, noch konform, Rolle noch korrekt?`, done: false },
  ]

  return [
    {
      id: 'phase1',
      title: 'Phase 1 — Rechtliche & Compliance-Prüfung',
      subtitle: isAnbieter
        ? 'Anbieter: QMS, Technische Dokumentation, Konformitätsbewertung vorbereiten'
        : 'Betreiber: Pflichten Art. 26 klären, FRIA, Anbieter-Dokumentation prüfen',
      color: 'bg-blue-600', bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700',
      items: phase1,
    },
    {
      id: 'phase2',
      title: 'Phase 2 — Technische & Organisatorische Vorbereitung',
      subtitle: isAnbieter
        ? 'Anbieter: Logging, Gebrauchsanweisung, Schulungen — vor Markteinführung'
        : 'Betreiber: Verträge, Mitarbeiter-Info, Aufsichtsperson — vor Pilot',
      color: 'bg-amber-500', bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700',
      items: phase2,
    },
    {
      id: 'phase3',
      title: 'Phase 3 — Pilotbetrieb',
      subtitle: isAnbieter
        ? 'Anbieter: Bias-Prüfung, PMM-Plan, Baseline — im kontrollierten Betrieb'
        : 'Betreiber: Inputdaten-Kontrolle, Monitoring, Vorfallsmeldung',
      color: 'bg-violet-600', bg: 'bg-violet-50', border: 'border-violet-200', text: 'text-violet-700',
      items: phase3,
    },
    {
      id: 'phase4',
      title: 'Phase 4 — Rollout & laufender Betrieb',
      subtitle: isAnbieter
        ? 'Anbieter: CE-Kennzeichnung, EU-DB-Registrierung, PMM-System, Marktüberwachung'
        : 'Betreiber: EU-DB prüfen, Vorfälle melden, PMM-Berichte an Anbieter',
      color: 'bg-green-600', bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700',
      items: phase4,
    },
  ]
}

// ── Posten, die in Standard-Projektplänen fehlen ───────────────────────────
//
// Bewusst getrennt von den vier Phasen oben. Die dortigen Punkte sind
// Aufgaben, die man abhakt. Diese vier sind Budgetpositionen: Sie fehlen
// nicht, weil jemand sie vergisst zu tun, sondern weil sie in der
// Kostenplanung nicht auftauchen — und später als Überschreitung
// erscheinen.

export const VERGESSENE_POSTEN = [
  {
    titel: 'Datenbeschaffung und -aufbereitung als eigene Phase',
    kurz: 'nicht als Teilaufgabe der Entwicklung',
    text: 'In der Praxis der aufwendigste Posten überhaupt. Wer ihn unter „Entwicklung" '
      + 'verbucht, plant den grössten Anteil des Vorhabens als Nebensache.',
  },
  {
    titel: 'Experimentierphase mit offenem Ausgang',
    kurz: 'ein Ergebnis kann sein, dass es nicht geht',
    text: 'Wer dafür kein Budget vorsieht, hat keinen Proof of Concept, sondern eine '
      + 'Pflichtübung — das Ergebnis steht dann vorher fest.',
  },
  {
    titel: 'Laufende Überwachung und Nachtraining',
    kurz: 'Dauerposten im Betriebsbudget, nicht Gewährleistung',
    text: 'Ein Modell altert, ohne dass jemand den Code anfasst. Als Gewährleistungsfall '
      + 'gebucht, läuft der Posten irgendwann aus — das System läuft weiter.',
  },
  {
    titel: 'Geordnete Außerbetriebnahme',
    kurz: 'was mit Modell, Daten und Protokollen geschieht',
    text: 'Diese Phase steht in jedem Lebenszyklusstandard und in fast keinem Projektplan. '
      + 'Sie entscheidet, ob Nachweispflichten nach der Ablösung noch erfüllbar sind.',
  },
]

// ── Law URL helper ─────────────────────────────────────────────────────────

function getLawUrl(law: string): string | null {
  const l = law.toLowerCase()
  if (l.includes('eu ai act') || l.includes('anhang')) {
    return 'https://eur-lex.europa.eu/legal-content/DE/TXT/HTML/?uri=CELEX:32024R1689'
  }
  if (l.includes('dsgvo')) {
    return 'https://eur-lex.europa.eu/legal-content/DE/TXT/HTML/?uri=CELEX:32016R0679'
  }
  if (l.includes('bdsg')) {
    return 'https://www.gesetze-im-internet.de/bdsg_2018/'
  }
  if (l.includes('betrvg')) {
    return 'https://www.gesetze-im-internet.de/betrvg/'
  }
  if (l.includes('urhg')) {
    return 'https://www.gesetze-im-internet.de/urhg/'
  }
  return null
}

// ── Risk Detector ──────────────────────────────────────────────────────────

interface RiskDetection {
  level: RiskLevel
  reason: string
  law: string
  detail?: string
}

function detectRisk(name: string, description: string): RiskDetection | null {
  const text = (name + ' ' + description).toLowerCase()

  // Unacceptable Risk (Art. 5) — shown as high risk with warning
  const unacceptable: { kw: string[]; reason: string; detail: string }[] = [
    {
      kw: ['social scoring', 'soziales scoring', 'bürger bewerten', 'sozialkreditsystem'],
      reason: 'Verdacht: Verbotenes KI-System — Soziales Scoring',
      detail: 'Soziales Scoring durch staatliche Stellen ist nach EU AI Act verboten.',
    },
    {
      kw: ['emotion erkennen', 'emotion detection', 'emotionserkennung arbeitsplatz', 'gefühle erkennen mitarbeiter', 'gefühle erkennen schüler'],
      reason: 'Verdacht: Verbotenes KI-System — Emotionserkennung',
      detail: 'Emotionserkennung am Arbeitsplatz oder in Bildungseinrichtungen ist verboten.',
    },
    {
      kw: ['unterschwellig manipul', 'subliminal'],
      reason: 'Verdacht: Verbotenes KI-System — Unterschwellige Manipulation',
      detail: 'Unterschwellige Techniken zur Verhaltensmanipulation sind verboten.',
    },
  ]

  for (const cat of unacceptable) {
    if (cat.kw.some((k) => text.includes(k))) {
      return { level: 'high', reason: cat.reason, law: 'Art. 5 EU AI Act', detail: cat.detail }
    }
  }

  // High Risk — Anhang III
  const highRisk: { kw: string[]; reason: string; law: string; detail: string }[] = [
    {
      kw: ['biometri', 'gesichtserkennung', 'face recognition', 'fingerabdruck', 'iris-scan', 'ganganalyse'],
      reason: 'Hohes Risiko erkannt: Biometrische Identifizierung',
      law: 'Anhang III Nr. 1 EU AI Act',
      detail: 'Biometrische Identifizierung oder Kategorisierung natürlicher Personen ist Hochrisiko-KI.',
    },
    {
      kw: ['krankenhaus', 'radiologie', 'ct-', 'röntgen', 'mrt', 'diagnose', 'patient', 'medizinisch', 'klinik', 'medizinprodukt', 'onkologie', 'pathologie', 'healthcare', 'befund', 'behandlungsplan', 'therapie'],
      reason: 'Hohes Risiko erkannt: Medizin / Patientenversorgung',
      law: 'Art. 6 Abs. 1 EU AI Act i.V.m. MDR',
      detail: 'KI als Sicherheitskomponente in Medizinprodukten oder zur Unterstützung klinischer Entscheidungen ist Hochrisiko. MDR/IVDR-Konformität und ggf. Notified Body erforderlich.',
    },
    {
      kw: ['epa', 'elektronische patientenakte', 'patientendaten'],
      reason: 'Hohes Risiko erkannt: Verarbeitung von Patientendaten (EPA)',
      law: 'Art. 6 Abs. 1 EU AI Act i.V.m. MDR',
      detail: 'KI-Systeme, die auf die Elektronische Patientenakte zugreifen und klinische oder administrative Entscheidungen treffen, gelten als Hochrisiko.',
    },
    {
      kw: ['bewerbung', 'lebenslauf', 'cv ', 'resume', 'recruiting', 'rekrutier', 'personalentscheid', 'kündigung', 'beförderung', 'attrition', 'mitarbeiter screening', 'hr-', 'human resources'],
      reason: 'Hohes Risiko erkannt: HR / Beschäftigung',
      law: 'Anhang III Nr. 4 EU AI Act',
      detail: 'KI für Einstellung, Beförderung, Kündigung oder Überwachung von Beschäftigten ist Hochrisiko. Betriebsrat einbinden (§87 BetrVG), DSFA prüfen (Art. 35 DSGVO).',
    },
    {
      kw: ['kredit', 'kreditwürdig', 'bonität', 'kreditvergabe', 'darlehen', 'finanzier', 'credit scoring', 'credit risk', 'kreditrisik'],
      reason: 'Hohes Risiko erkannt: Kreditvergabe / Finanzdienstleistungen',
      law: 'Anhang III Nr. 5 EU AI Act',
      detail: 'KI zur Beurteilung der Kreditwürdigkeit oder Kreditvergabe ist Hochrisiko. Betrifft auch Scoring-Systeme, die Zugang zu wesentlichen Dienstleistungen beeinflussen.',
    },
    {
      kw: ['betrug', 'fraud', 'betrugserkennung', 'fraud detection', 'zahlungsausfall'],
      reason: 'Hohes Risiko erkannt: Betrugserkennung im Finanzbereich',
      law: 'Anhang III Nr. 5 EU AI Act',
      detail: 'Betrugserkennung mit direkten Auswirkungen auf Personen (Kontosperrung, Ablehnung) ist Hochrisiko-KI.',
    },
    {
      kw: ['sozialleistung', 'bürgergeld', 'hartz', 'sozialhilfe', 'arbeitslosengeld', 'notaufnahme', 'rettung', 'emergency service'],
      reason: 'Hohes Risiko erkannt: Wesentliche öffentliche Dienstleistungen',
      law: 'Anhang III Nr. 5 EU AI Act',
      detail: 'KI bei der Vergabe von Sozialleistungen oder im Notfalleinsatz ist Hochrisiko.',
    },
    {
      kw: ['polizei', 'strafverfolgung', 'kriminalität vorhersage', 'predictive policing', 'verdächtig', 'law enforcement'],
      reason: 'Hohes Risiko erkannt: Strafverfolgung',
      law: 'Anhang III Nr. 6 EU AI Act',
      detail: 'KI in der Strafverfolgung — z.B. zur Vorhersage von Straftaten oder Täterprofilierung — ist Hochrisiko.',
    },
    {
      kw: ['migration', 'asyl', 'visa', 'grenzkon', 'aufenthalts', 'border control'],
      reason: 'Hohes Risiko erkannt: Migration / Grenzkontrolle',
      law: 'Anhang III Nr. 7 EU AI Act',
      detail: 'KI in Migration, Asyl- oder Visaverfahren und Grenzkontrollen ist Hochrisiko.',
    },
    {
      kw: ['gericht', 'urteil', 'rechtsprechung', 'strafmaß', 'richter', 'justiz', 'legal judgment'],
      reason: 'Hohes Risiko erkannt: Rechtspflege',
      law: 'Anhang III Nr. 8 EU AI Act',
      detail: 'KI zur Unterstützung von Richtern oder in der Strafjustiz ist Hochrisiko.',
    },
    {
      kw: ['studienplatzvergabe', 'hochschulzulassung', 'abitur', 'prüfungsauswertung', 'student admission', 'noten automatisch', 'bildungseinrichtung bewertung'],
      reason: 'Hohes Risiko erkannt: Bildung / Prüfungswesen',
      law: 'Anhang III Nr. 3 EU AI Act',
      detail: 'KI zur Zulassung, Bewertung oder Überwachung in Bildungseinrichtungen ist Hochrisiko.',
    },
  ]

  for (const cat of highRisk) {
    if (cat.kw.some((k) => text.includes(k))) {
      return { level: 'high', reason: cat.reason, law: cat.law, detail: cat.detail }
    }
  }

  // Limited Risk (Art. 50)
  const limitedRisk: { kw: string[]; reason: string; law: string; detail: string }[] = [
    {
      kw: ['chatbot', 'chat bot', 'virtueller assistent', 'sprachassistent', 'konversations', 'fragen beantwort', 'ihre fragen', 'dialog-system', 'voice bot'],
      reason: 'Begrenztes Risiko: Konversations-KI / Chatbot',
      law: 'Art. 50 Abs. 1 EU AI Act',
      detail: 'Chatbots und KI-Systeme im Dialog mit Menschen müssen sich als KI kennzeichnen. Nutzer sind vor Interaktionsbeginn zu informieren.',
    },
    {
      kw: ['texte generier', 'text generier', 'inhalte generier', 'content generier', 'zusammenfassung', 'meeting summary', 'protokoll', 'brief erstell', 'gpt', 'llm', 'sprachmodell', 'generative', 'deepfake', 'bild generier', 'video generier'],
      reason: 'Begrenztes Risiko: Generative KI / Synthesized Content',
      law: 'Art. 50 Abs. 2 EU AI Act',
      detail: 'KI-generierte Texte, Bilder oder Videos müssen als synthetisch gekennzeichnet werden (Ausnahme: offensichtlich kreative Werke).',
    },
    {
      kw: ['sentiment', 'stimmungsanalyse', 'kundenbewertung analyse', 'social media analyse', 'review analyse'],
      reason: 'Begrenztes Risiko: Stimmungsanalyse / NLP',
      law: 'Art. 50 EU AI Act',
      detail: 'Reine Analysetools ohne direkte Entscheidungswirkung auf Personen sind in der Regel begrenztes oder minimales Risiko.',
    },
  ]

  for (const cat of limitedRisk) {
    if (cat.kw.some((k) => text.includes(k))) {
      return { level: 'limited', reason: cat.reason, law: cat.law, detail: cat.detail }
    }
  }

  return null
}

// ── Components ─────────────────────────────────────────────────────────────

function QuestionCard({
  question, sub, yes, no, onAnswer,
}: {
  question: string; sub?: string; yes: string; no: string; onAnswer: (val: boolean) => void
}) {
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-slate-800 leading-snug">{question}</p>
        {sub && <p className="text-xs text-blue-600 mt-1">{sub}</p>}
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={() => onAnswer(true)}
          className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-slate-800 text-white hover:bg-slate-700 transition-colors">
          {yes}
        </button>
        <button type="button" onClick={() => onAnswer(false)}
          className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors">
          {no}
        </button>
      </div>
    </div>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────

function euAiActRiskToLevel(risk?: string): RiskLevel {
  if (risk === 'High Risk' || risk === 'Unacceptable Risk') return 'high'
  if (risk === 'Limited Risk') return 'limited'
  if (risk === 'Minimal Risk') return 'minimal'
  return null
}


const LEERE_ANTWORTEN: Answers = {
  akteurRolle: null,
  riskLevel: null,
  personalData: null,
  hrContext: null,
  externalProvider: null,
  worksCouncil: null,
  commercialOutput: null,
  notifiedBody: null,
}

/** Index der nächsten unbeantworteten Frage, oder -1 wenn alles beantwortet ist. */
function naechsteOffeneFrage(a: Answers, ab = 0): number {
  if (ab <= 0 && a.akteurRolle === null) return 0
  if (ab <= 1 && a.riskLevel === null) return 1
  const bqs = getBoolQuestions(a)
  for (let i = 0; i < bqs.length; i++) {
    if (2 + i >= ab && a[bqs[i].key] === null) return 2 + i
  }
  return -1
}

// Häkchen, Begründungen und Antworten des Plans bleiben am Fall. Eine Aufgabenliste,
// die beim Verlassen alles vergisst, ist keine.
const PLAN_BUCKET = 'planstand'
interface PlanStand {
  antworten: Partial<Answers>
  erledigt: Record<string, boolean>
  notizen: Record<string, string>
}
const LEERER_STAND: PlanStand = { antworten: {}, erledigt: {}, notizen: {} }

function lesePlanStand(ucId: string): PlanStand {
  return { ...LEERER_STAND, ...scopedGet<Record<string, PlanStand>>(PLAN_BUCKET, {})[ucId] }
}

/** „Titel — Erläuterung": Der Titel trägt die Aufgabe, der Rest erklärt sie. */
function teileAufgabe(text: string): { titel: string; detail?: string } {
  const i = text.indexOf(' — ')
  return i < 0 ? { titel: text } : { titel: text.slice(0, i), detail: text.slice(i + 3) }
}

function offeneFragen(a: Answers): number {
  const bool = getBoolQuestions(a).filter((q) => a[q.key] === null).length
  return bool + (a.akteurRolle === null ? 1 : 0) + (a.riskLevel === null ? 1 : 0)
}

export function ProjectPlanContent({ ucid, imFall = false }: { ucid?: string | null; imFall?: boolean }) {
  const { useCases } = useUseCasesStore()
  const setProfil = useProfilStore((p) => p.set)
  const [step, setStep] = useState<Step>('form')
  const [form, setForm] = useState<FormData>({ name: '', description: '' })
  const [answers, setAnswers] = useState<Answers>(LEERE_ANTWORTEN)
  const [qIndex, setQIndex] = useState(0)
  const [plan, setPlan] = useState<Phase[] | null>(null)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [showNote, setShowNote] = useState<Record<string, boolean>>({})
  const [phaseOffen, setPhaseOffen] = useState<string | null>(null)
  const [risikoBelegt, setRisikoBelegt] = useState(false)
  const [standGeladen, setStandGeladen] = useState(false)

  // Vorbelegen aus Mandanten-Profil und den Prüfungen am Anwendungsfall —
  // gefragt wird nur noch, was dort nicht schon beantwortet wurde.
  useEffect(() => {
    if (!ucid) return
    const uc = useCases.find((u) => u.id === ucid)
    if (!uc) return
    setForm({ name: uc.title, description: uc.businessProblem ?? '' })

    let aktiv = true
    const profil = getProfil()

    const uebernehmen = (checks: CaseChecksShape | null) => {
      if (!aktiv) return
      const avv = checks?.avv
      const dsfa = checks?.dsfa
      const merged: Answers = {
        ...LEERE_ANTWORTEN,
        akteurRolle:      profil.rolle ?? null,
        worksCouncil:     profil.betriebsrat ?? null,
        riskLevel:        euAiActRiskToLevel(uc.euAiActRisk),
        // checks.personendaten ist die Grundfrage aus dem Fall-Wizard —
        // unabhängig davon, ob ein externer Anbieter beteiligt ist. Der
        // frühere Fallback auf uc.compliancePersonalData war sachlich
        // falsch: das Feld sagt "Nachweis erfüllt", nicht "Personendaten
        // verarbeitet" — ein intern entwickeltes System mit Kundendaten
        // wäre damit fälschlich als "nein" durchgegangen.
        personalData:     checks?.personendaten ?? null,
        externalProvider: avv?.external ?? null,
        hrContext:        dsfa?.employees ?? null,
        commercialOutput: checks?.commercialOutput ?? null,
        notifiedBody:     checks?.notifiedBody ?? null,
      }
      // Was der Fall nicht weiss, kommt aus den Antworten vom letzten Mal
      const stand = lesePlanStand(ucid)
      for (const k of Object.keys(stand.antworten) as (keyof Answers)[]) {
        if (merged[k] === null) (merged as unknown as Record<string, unknown>)[k] = stand.antworten[k] ?? null
      }
      setChecked(stand.erledigt)
      setNotes(stand.notizen)
      setRisikoBelegt(!!checks?.riskClass?.done)
      setStandGeladen(true)
      setAnswers(merged)
      const i = naechsteOffeneFrage(merged)
      if (i < 0) {
        // Alles schon aus Profil und Prüfungen bekannt — Plan direkt erzeugen
        setPlan(generatePlan({ name: uc.title, description: uc.businessProblem ?? '' }, merged))
        setStep('plan')
        return
      }
      setQIndex(i)
      setStep('questions')
    }

    const type = getMandantType()
    if (type === 'internal') {
      loadCaseChecks(ucid).then((r) => uebernehmen((r as CaseChecksShape) ?? leseLokaleChecks(ucid)))
    } else {
      uebernehmen(leseLokaleChecks(ucid))
    }
    return () => { aktiv = false }
  }, [ucid, useCases])

  useEffect(() => {
    if (!ucid || !standGeladen || getMandantType() === 'demo') return
    const alle = scopedGet<Record<string, PlanStand>>(PLAN_BUCKET, {})
    scopedSet(PLAN_BUCKET, { ...alle, [ucid]: { antworten: answers, erledigt: checked, notizen: notes } })
  }, [ucid, standGeladen, answers, checked, notes])

  // Die Einstufung ist im Prüfbaum dokumentiert: Das muss niemand ein zweites Mal abhaken
  const istErledigt = (id: string) => !!checked[id] || (id === 'p1_risk' && risikoBelegt)
  const istBelegt = (id: string) => id === 'p1_risk' && risikoBelegt

  const alleAufgaben = plan?.flatMap((p) => p.items) ?? []
  const totalItems = alleAufgaben.length
  const doneCount = alleAufgaben.filter((i) => istErledigt(i.id)).length
  const progress = totalItems > 0 ? Math.round((doneCount / totalItems) * 100) : 0
  const offeneAufgaben = alleAufgaben.filter((i) => !istErledigt(i.id))
  const naechste = offeneAufgaben.find((i) => i.priority === 'high') ?? offeneAufgaben[0]
  const naechstePhase = plan?.find((p) => p.items.some((i) => i.id === naechste?.id))?.id ?? null
  // Ohne eigene Wahl ist die Phase mit der nächsten Aufgabe offen
  const offenePhase = phaseOffen === 'keine' ? null : phaseOffen ?? naechstePhase

  const toggleItem = (id: string) => {
    if (istBelegt(id)) return
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const startQuestions = () => {
    if (!form.name.trim()) return
    const i = naechsteOffeneFrage(answers)
    if (i < 0) { weiter(answers, 0); return }
    setQIndex(i)
    setStep('questions')
  }

  /** Zur nächsten offenen Frage — oder Plan erzeugen, wenn keine mehr offen ist. */
  const weiter = (next: Answers, ab: number) => {
    setAnswers(next)
    const i = naechsteOffeneFrage(next, ab)
    if (i >= 0) { setQIndex(i); return }
    setPlan(generatePlan(form, next))
    setShowNote({})
    setStep('plan')
  }

  // Rolle und Betriebsrat gelten für die ganze Firma, nicht nur für diesen Fall
  const answerRolle = (rolle: AkteurRolle) => {
    if (rolle && getMandantType() !== 'demo') setProfil({ rolle })
    weiter({ ...answers, akteurRolle: rolle }, 1)
  }
  const answerRisk  = (level: RiskLevel)  => weiter({ ...answers, riskLevel: level }, 2)
  const answerBool  = (key: keyof Answers, val: boolean) => {
    if (key === 'worksCouncil' && getMandantType() !== 'demo') setProfil({ betriebsrat: val })
    weiter({ ...answers, [key]: val }, qIndex + 1)
  }

  const reset = () => {
    setStep('form')
    setForm({ name: '', description: '' })
    setAnswers({ akteurRolle: null, riskLevel: null, personalData: null, hrContext: null, externalProvider: null, worksCouncil: null, commercialOutput: null, notifiedBody: null })
    setQIndex(0)
    setPlan(null)
    setChecked({})
    setNotes({})
    setShowNote({})
  }

  const goBack = () => {
    if (step === 'plan') {
      const bqs = getBoolQuestions(answers)
      setStep('questions')
      setQIndex(1 + bqs.length)  // last bool question index
    } else if (step === 'questions') {
      if (qIndex === 0) {
        if (!imFall) setStep('form')
      } else {
        setQIndex(qIndex - 1)
      }
    }
  }

  const boolQuestions = getBoolQuestions(answers)

  return (
    <div className={imFall ? 'space-y-4' : 'p-6 space-y-6'}>
      {/* Header */}
      <div hidden={imFall} className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Projektplan-Generator</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Use Case eingeben → Fragen beantworten → maßgeschneiderter Compliance-Projektplan
          </p>
        </div>
        {step !== 'form' && (
          <button type="button" onClick={reset}
            className="text-xs border border-slate-200 text-slate-500 hover:bg-slate-50 px-3 py-1.5 rounded-lg transition-colors">
            Neu starten
          </button>
        )}
      </div>

      {/* Progress indicator — im Fall führt dessen Stepper */}
      <div hidden={imFall} className="flex items-center gap-3">
        {(['form', 'questions', 'plan'] as Step[]).map((s, i) => {
          const isCompleted = (step === 'questions' && s === 'form') || (step === 'plan' && s !== 'plan')
          const isClickable = isCompleted || (step === 'plan' && s === 'questions')
          return (
            <div key={s} className="flex items-center gap-3">
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => {
                  if (s === 'form') { setStep('form') }
                  else if (s === 'questions') { setStep('questions'); setQIndex(1 + getBoolQuestions(answers).length) }
                }}
                className={`flex items-center gap-2 ${isClickable ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  step === s ? 'bg-blue-600 text-white' :
                  isCompleted ? 'bg-green-500 text-white' :
                  'bg-slate-100 text-slate-400'
                }`}>
                  {isCompleted && (s as string) !== 'plan' ? '✓' : i + 1}
                </div>
                <span className={`text-xs font-medium ${step === s ? 'text-slate-800' : isCompleted ? 'text-green-600 underline-offset-2' : 'text-slate-400'}`}>
                  {s === 'form' ? 'Use Case' : s === 'questions' ? 'Fragen' : 'Projektplan'}
                </span>
              </button>
              {i < 2 && <div className={`h-px w-8 ${isCompleted ? 'bg-green-400' : 'bg-slate-200'}`} />}
            </div>
          )
        })}
      </div>

      {/* Step 1: Form */}
      {step === 'form' && !imFall && (
        <div className="bg-white rounded-xl shadow-sm px-6 py-6 space-y-5 max-w-xl">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Use Case Name *</label>
            <input
              type="text"
              placeholder="z.B. KI-gestütztes Bewerbungsscreening"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Kurzbeschreibung <span className="text-slate-400 normal-case font-normal">(optional)</span></label>
            <textarea
              placeholder="Was soll das System tun? Wer nutzt es? Welche Entscheidungen trifft es?"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
            />
          </div>
          <button type="button"
            onClick={startQuestions}
            disabled={!form.name.trim()}
            className="w-full py-3 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            Weiter → Fragen beantworten
          </button>
        </div>
      )}

      {/* Step 2: Questions */}
      {step === 'questions' && (
        <div className="space-y-4 max-w-xl">
          <div hidden={imFall} className="bg-white rounded-xl shadow-sm px-5 py-4">
            <p className="text-xs text-slate-500">Use Case</p>
            <p className="text-sm font-semibold text-slate-800">{form.name}</p>
          </div>

          {/* Progress dots + back */}
          <div className="flex items-center justify-between">
            {imFall ? (
              <p className="text-xs text-slate-500">
                {offeneFragen(answers) === 1 ? 'Noch eine Frage' : `Noch ${offeneFragen(answers)} Fragen`}, dann steht der Plan.
              </p>
            ) : (
            <div className="flex items-center gap-2">
              {Array.from({ length: 2 + boolQuestions.length }, (_, i) => (
                <div key={i} className={`w-2 h-2 rounded-full transition-colors ${
                  i < qIndex ? 'bg-green-500' : i === qIndex ? 'bg-blue-600' : 'bg-slate-200'
                }`} />
              ))}
              <span className="text-xs text-slate-400 ml-1">Frage {qIndex + 1} von {2 + boolQuestions.length}</span>
            </div>
            )}
            <button
              hidden={imFall && qIndex === 0}
              type="button"
              onClick={goBack}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
              Zurück
            </button>
          </div>

          {/* Q0: Akteurrolle */}
          {qIndex === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">In welcher Rolle setzt ihr das KI-System ein?</p>
                <p className="text-xs text-slate-500 mt-1">Das ist die wichtigste Weichenstellung im EU AI Act — Anbieter und Betreiber haben grundlegend verschiedene Pflichten (Art. 3 Nr. 3/4).</p>
              </div>
              <div className="space-y-2">
                <button type="button" onClick={() => answerRolle('anbieter')}
                  className="w-full flex items-start gap-4 px-4 py-4 border-2 border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-xl text-left transition-colors group">
                  <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg flex-shrink-0 mt-0.5">🏭</div>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-slate-800">Anbieter <span className="text-xs font-normal text-blue-600 ml-1">Art. 3 Nr. 3 EU AI Act</span></p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">Wir <strong>entwickeln</strong> das KI-System selbst und bringen es in Verkehr oder nehmen es in Betrieb — als Produkt oder interne Lösung.</p>
                    <p className="text-[10px] text-blue-600 mt-1.5 font-medium">Pflichten: QMS · Technische Dokumentation · Konformitätsbewertung · CE-Kennzeichnung · EU-DB-Registrierung</p>
                  </div>
                  <svg className="w-4 h-4 text-slate-400 mt-1 flex-shrink-0 group-hover:text-blue-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                </button>
                <button type="button" onClick={() => answerRolle('betreiber')}
                  className="w-full flex items-start gap-4 px-4 py-4 border-2 border-violet-200 bg-violet-50 hover:bg-violet-100 rounded-xl text-left transition-colors group">
                  <div className="w-10 h-10 rounded-full bg-violet-600 text-white flex items-center justify-center text-lg flex-shrink-0 mt-0.5">🏢</div>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-slate-800">Betreiber <span className="text-xs font-normal text-violet-600 ml-1">Art. 3 Nr. 4 EU AI Act</span></p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">Wir <strong>nutzen</strong> ein KI-System — zugekauft oder eigenentwickelt — unter eigener Verantwortung in unserem Kontext.</p>
                    <p className="text-[10px] text-violet-600 mt-1.5 font-medium">Pflichten: Art. 26 Nutzungspflichten · FRIA Art. 27 · Menschliche Aufsicht · Beschäftigte informieren · Vorfälle melden</p>
                  </div>
                  <svg className="w-4 h-4 text-slate-400 mt-1 flex-shrink-0 group-hover:text-violet-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                </button>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">Tipp: Wer ein bestehendes KI-System wesentlich verändert (Zweck oder Funktion), wechselt in die Anbieterrolle.</p>
            </div>
          )}

          {/* Q1: Risikoklasse */}
          {qIndex === 1 && (() => {
            const detected = detectRisk(form.name, form.description)
            const detectedUrl = detected ? getLawUrl(detected.law) : null
            return (
              <div className="space-y-3">
                {/* Auto-detection banner */}
                {detected && (
                  <div className={`rounded-xl border px-4 py-3 space-y-2 ${
                    detected.level === 'high' ? 'bg-orange-50 border-orange-300' :
                    detected.level === 'limited' ? 'bg-amber-50 border-amber-300' :
                    'bg-green-50 border-green-300'
                  }`}>
                    <div className="flex items-start gap-2">
                      <span className="text-sm">🔍</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-800">{detected.reason}</p>
                        {detected.detail && (
                          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{detected.detail}</p>
                        )}
                        {detectedUrl ? (
                          <a href={detectedUrl} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-600 hover:text-blue-800 underline underline-offset-2 mt-1">
                            {detected.law}
                            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>
                          </a>
                        ) : (
                          <p className="text-[11px] font-mono text-slate-500 mt-1">{detected.law}</p>
                        )}
                      </div>
                      <button type="button"
                        onClick={() => answerRisk(detected.level)}
                        className={`flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
                          detected.level === 'high' ? 'bg-orange-500 hover:bg-orange-600 text-white' :
                          detected.level === 'limited' ? 'bg-amber-500 hover:bg-amber-600 text-white' :
                          'bg-green-600 hover:bg-green-700 text-white'
                        }`}
                      >
                        Übernehmen →
                      </button>
                    </div>
                  </div>
                )}

                {/* Manual selection */}
                <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Welche Risikoklasse hat das KI-System?</p>
                    <p className="text-xs text-blue-600 mt-1">
                      {detected ? 'Erkennung oben bestätigen oder manuell korrigieren:' : 'Keine automatische Erkennung — bitte manuell wählen:'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {[
                      {
                        level: 'high' as RiskLevel,
                        label: 'Hohes Risiko',
                        sub: 'Anhang III — HR, Kredit, Medizin, Bildung, Strafverfolgung etc.',
                        color: detected?.level === 'high'
                          ? 'border-orange-400 bg-orange-100 ring-2 ring-orange-300'
                          : 'border-orange-300 bg-orange-50 hover:bg-orange-100',
                      },
                      {
                        level: 'limited' as RiskLevel,
                        label: 'Begrenztes Risiko',
                        sub: 'Chatbots, KI-generierte Inhalte — Art. 50 Transparenzpflicht',
                        color: detected?.level === 'limited'
                          ? 'border-amber-400 bg-amber-100 ring-2 ring-amber-300'
                          : 'border-amber-300 bg-amber-50 hover:bg-amber-100',
                      },
                      {
                        level: 'minimal' as RiskLevel,
                        label: 'Minimales Risiko',
                        sub: 'Spam-Filter, Empfehlungssysteme, interne Tools ohne Personenbezug',
                        color: detected?.level === 'minimal'
                          ? 'border-green-400 bg-green-100 ring-2 ring-green-300'
                          : 'border-green-300 bg-green-50 hover:bg-green-100',
                      },
                    ].map((opt) => (
                      <button type="button" key={opt.level} onClick={() => answerRisk(opt.level)}
                        className={`w-full flex items-start gap-3 px-4 py-3 border rounded-lg text-left transition-colors ${opt.color}`}>
                        <div className="flex-1">
                          <p className="text-sm font-semibold text-slate-800">{opt.label}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{opt.sub}</p>
                        </div>
                        <svg className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          })()}

          {qIndex >= 2 && (() => {
            const q = boolQuestions[qIndex - 2]
            if (!q) return null
            return (
              <QuestionCard
                question={q.q}
                sub={q.sub}
                yes={q.yes}
                no={q.no}
                onAnswer={(val) => answerBool(q.key, val)}
              />
            )
          })()}
        </div>
      )}

      {/* Step 3: Plan */}
      {step === 'plan' && plan && (
        <div className="space-y-6">
          {/* Stand und nächste Aufgabe */}
          <div className="bg-white rounded-xl border border-slate-200 px-5 py-4 space-y-3">
            <div className="flex items-center gap-3">
              <p className="text-sm font-bold text-slate-800 flex-shrink-0">{doneCount} von {totalItems} erledigt</p>
              <div className="h-1.5 flex-1 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${progress}%` }} />
              </div>
              <button type="button" onClick={goBack} className="text-xs text-slate-400 hover:text-slate-600 flex-shrink-0">
                Antworten ändern
              </button>
            </div>
            {naechste && (
              <p className="text-sm text-slate-700">
                <span className="text-xs font-semibold text-slate-400 mr-2">Als Nächstes</span>
                {teileAufgabe(naechste.text).titel}
              </p>
            )}
            <p className="text-[11px] text-slate-400">
              {[
                answers.akteurRolle === 'anbieter' ? 'Anbieter' : 'Betreiber',
                answers.riskLevel === 'high' ? 'Hohes Risiko' : answers.riskLevel === 'limited' ? 'Begrenztes Risiko' : 'Minimales Risiko',
                answers.personalData && 'Personenbezogene Daten',
                answers.hrContext && 'HR-Kontext',
                answers.externalProvider && 'Externer Anbieter',
                answers.worksCouncil && 'Betriebsrat',
                answers.commercialOutput && 'Kommerzielle Outputs',
                answers.notifiedBody && 'Notified Body',
              ].filter(Boolean).join(' · ')}
            </p>
          </div>

          {/* Phasen: Nur eine ist offen, die anderen zeigen ihren Stand */}
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            {plan.map((phase, phaseIdx) => {
              const phaseDone = phase.items.filter((item) => istErledigt(item.id)).length
              const komplett = phaseDone === phase.items.length
              const offen = offenePhase === phase.id
              // Wichtiges zuerst, sonst bleibt die Reihenfolge des Plans
              const aufgaben = [...phase.items].sort((x, y) =>
                Number(y.priority === 'high') - Number(x.priority === 'high'))
              return (
                <div key={phase.id}>
                  <button
                    type="button"
                    aria-expanded={offen}
                    onClick={() => setPhaseOffen(offen ? 'keine' : phase.id)}
                    className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-slate-50 transition-colors"
                  >
                    <span className={`w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-bold ${
                      komplett ? 'bg-emerald-500 text-white' : offen ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {komplett ? '✓' : phaseIdx + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-800">{phase.title.replace(/^Phase \d+ — /, '')}</span>
                      {offen && <span className="block text-[11px] text-slate-400 mt-0.5">{phase.subtitle}</span>}
                    </span>
                    <span className="text-xs font-semibold text-slate-400 flex-shrink-0">{phaseDone}/{phase.items.length}</span>
                    <svg className={`w-4 h-4 text-slate-300 flex-shrink-0 transition-transform ${offen ? 'rotate-180' : ''}`}
                         fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>

                  {offen && (
                    <div className="border-t border-slate-100 divide-y divide-slate-50">
                      {aufgaben.map((item) => {
                        const lawUrl = item.law ? getLawUrl(item.law) : null
                        const noteVisible = showNote[item.id]
                        const noteText = notes[item.id] ?? ''
                        const erledigt = istErledigt(item.id)
                        const { titel, detail } = teileAufgabe(item.text)
                        return (
                          <div key={item.id} className="group px-5 py-2.5 hover:bg-slate-50/60 transition-colors">
                            <div className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                id={`aufgabe-${item.id}`}
                                checked={erledigt}
                                disabled={istBelegt(item.id)}
                                onChange={() => toggleItem(item.id)}
                                className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-slate-300 accent-emerald-600 cursor-pointer disabled:cursor-default"
                              />
                              <div className="min-w-0 flex-1">
                                <label htmlFor={`aufgabe-${item.id}`} className={`block text-sm leading-snug cursor-pointer ${
                                  erledigt ? 'text-slate-400' : 'text-slate-800'
                                }`}>
                                  {titel}
                                  {item.priority === 'high' && !erledigt && (
                                    <span className="ml-2 text-[10px] font-semibold text-red-600">wichtig</span>
                                  )}
                                </label>
                                {detail && !erledigt && <p className="text-xs text-slate-500 leading-relaxed mt-0.5">{detail}</p>}
                                {istBelegt(item.id) && <p className="text-[11px] text-slate-400 mt-0.5">Belegt durch die Prüfung der Risikoklasse.</p>}

                                <div className="mt-1 flex items-center gap-3 flex-wrap">
                                  {item.law && (
                                    lawUrl ? (
                                      <a href={lawUrl} target="_blank" rel="noopener noreferrer"
                                         className="text-[10px] text-slate-400 hover:text-blue-600 underline underline-offset-2">
                                        {item.law}
                                      </a>
                                    ) : (
                                      <span className="text-[10px] text-slate-400">{item.law}</span>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setShowNote((p) => ({ ...p, [item.id]: !p[item.id] }))}
                                    className={`text-[10px] transition-colors ${
                                      noteText ? 'text-amber-700' : 'text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-slate-600'
                                    }`}
                                  >
                                    {noteText ? 'Begründung' : '+ Begründung'}
                                  </button>
                                </div>

                                {noteVisible && (
                                  <textarea
                                    aria-label={`Begründung zu ${titel}`}
                                    value={noteText}
                                    onChange={(e) => setNotes((p) => ({ ...p, [item.id]: e.target.value }))}
                                    placeholder="z. B. warum diese Anforderung nicht zutrifft"
                                    rows={2}
                                    className="mt-1.5 w-full text-xs px-3 py-2 border border-amber-200 bg-amber-50 rounded-lg text-slate-700 resize-none focus:outline-none focus:ring-2 focus:ring-amber-300"
                                  />
                                )}
                                {!noteVisible && noteText && (
                                  <p className="mt-1 text-[11px] text-amber-800">{noteText}</p>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Steht bewusst nach den Phasen und sieht anders aus: Das oben
              sind Aufgaben, die man abhakt — das hier sind Budgetposten,
              die man einplant. Als Häkchen getarnt wären sie erledigt,
              sobald jemand sie gelesen hat. */}
          <details className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <summary className="px-5 py-3 cursor-pointer text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Fürs Budget: vier Posten, die in Standard-Projektplänen fehlen
            </summary>
            <div className="px-5 py-4 border-t border-slate-100">
              <p className="text-xs text-slate-600 leading-relaxed mb-4">
                Übersetzt in die Sprache der Projektplanung: Diese Positionen sind typischerweise
                nicht eingeplant — und erscheinen später als Budgetüberschreitung.
              </p>
              <div className="space-y-3">
                {VERGESSENE_POSTEN.map((p, i) => (
                  <div key={p.titel} className="flex gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center mt-0.5">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-slate-800 leading-snug">
                        {p.titel}
                        <span className="font-normal text-slate-500"> — {p.kurz}</span>
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed mt-0.5">{p.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </details>

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-4">
            <p className="text-xs text-slate-500 leading-relaxed">
              <span className="font-semibold text-slate-600">Hinweis:</span> Dieser Plan dient der Orientierung und ersetzt keine Rechtsberatung. Offene Rechtsfragen nach dem Dreistufenmodell eskalieren — DSB oder Fachanwalt einschalten.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default function ProjectPlanPage() {
  const [searchParams] = useSearchParams()
  const ucid = searchParams.get('ucid')
  return <ProjectPlanContent ucid={ucid} />
}

import { useMandantStore, allMandanten } from '../store/mandantStore'
import { hydrateProfil } from '../store/mandantProfil'
import { pullNeuereBuckets, pullMandantenliste } from './mandantSync'
import { applyRemoteBucket } from './mandantData'

// ─────────────────────────────────────────────────────────────────────────
// Die einzige Stelle, die Mandantenliste, Profil und Bucket-Daten
// gemeinsam kennt.
//
// mandantStore.ts und mandantProfil.ts kennen sich bereits gegenseitig
// (das Profil braucht die aktive Mandanten-ID). Eine Orchestrierung, die
// beide zugleich anspricht, gehört deshalb nicht in eine von beiden —
// das hätte einen Kreisimport erzeugt. Diese Datei steht bewusst darüber:
// sie importiert von beiden, aber niemand importiert von ihr zurück.
// ─────────────────────────────────────────────────────────────────────────

/** Holt die Bucket-Daten und das Profil eines Kundenmandanten aus der Cloud. */
export async function hydrateMandant(mandantId: string): Promise<void> {
  const [neuer] = await Promise.all([
    pullNeuereBuckets(mandantId),
    hydrateProfil(mandantId),
  ])
  for (const b of neuer) applyRemoteBucket(mandantId, b.bucket, b.data)
}

/**
 * Wechselt den aktiven Mandanten. Bei einem Kundenmandanten wird vorher
 * die Cloud abgefragt — sonst zeigt die Oberfläche kurz den alten,
 * lokal zwischengespeicherten Stand, bevor sie umspringt.
 */
export async function wechsleMandant(id: string): Promise<void> {
  const typ = allMandanten().find((m) => m.id === id)?.type
  if (typ === 'client') await hydrateMandant(id)
  useMandantStore.getState().setActive(id)
}

/**
 * Beim App-Start: die Kundenliste abgleichen — sonst weiß ein zweites
 * Gerät nicht einmal, dass ein Kunde existiert, egal wie aktuell dessen
 * Daten in der Cloud sind. Ist gerade ein Kundenmandant aktiv, wird der
 * zusätzlich sofort aktualisiert.
 *
 * Läuft ins Leere, wenn niemand angemeldet ist — siehe lib/mandantSync.ts.
 */
export async function synchronisiereBeimStart(): Promise<void> {
  const remote = await pullMandantenliste()
  if (remote?.length) useMandantStore.getState().mergeRemoteClients(remote)

  const activeId = useMandantStore.getState().activeId
  const activeTyp = allMandanten().find((m) => m.id === activeId)?.type
  if (activeTyp === 'client') await hydrateMandant(activeId)
}

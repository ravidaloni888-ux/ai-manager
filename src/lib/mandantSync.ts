import { supabase } from './supabase'
import type { Mandant } from '../store/mandantStore'
import { useAuthStore } from '../store/authStore'

// ─────────────────────────────────────────────────────────────────────────
// Kundenmandate über Geräte hinweg — nur wenn angemeldet.
//
// Diese Datei spricht ausschließlich mit Supabase und kennt keine
// Bucket-Bedeutungen (was "casechecks" oder "_profil" enthält, ist ihr
// egal). Absichtlich getrennt von lib/mandantData.ts: scopedSet ruft
// pushBucket von hier auf, und ein Import in die andere Richtung hätte
// einen Zyklus erzeugt.
//
// Fehlt die Tabelle (Migration noch nicht eingespielt) oder ist niemand
// angemeldet, laufen alle Funktionen still leer — der lokale Pfad bleibt
// unverändert die Wahrheit. Das ist kein Kompromiss, sondern Absicht:
// ohne Anmeldung soll weiterhin nichts den Browser verlassen.
// ─────────────────────────────────────────────────────────────────────────

const TABLE = 'mandant_data'
/** Sonderfall statt echtem Mandanten: hier liegt die Liste der Kundenmandate selbst. */
const META_ID = '_meta'
const LISTE_BUCKET = 'mandantenliste'

function eingeloggt(): boolean {
  return useAuthStore.getState().user !== null
}

// ── Lokale Sync-Zeiten — separat von den eigentlichen Bucket-Daten,
//    damit das Nachschlagen hier keinen weiteren Push auslöst. ───────────

function syncZeitenKey(mandantId: string): string {
  return `m_${mandantId}_synczeiten`
}

function leseSyncZeiten(mandantId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(syncZeitenKey(mandantId))
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch { return {} }
}

function merkeSyncZeit(mandantId: string, bucket: string, iso: string): void {
  try {
    const z = leseSyncZeiten(mandantId)
    z[bucket] = iso
    localStorage.setItem(syncZeitenKey(mandantId), JSON.stringify(z))
  } catch {}
}

// ── Ein Bucket ────────────────────────────────────────────────────────

/**
 * Schreibt einen Bucket in die Cloud — nicht abgewartet, Fehler werden
 * verworfen. Der lokale Stand ist bereits geschrieben, bevor das hier
 * aufgerufen wird; misslingt der Push, bleibt nur der nächste Gerätewechsel
 * ohne diesen einen Stand, nichts geht lokal verloren.
 */
export function pushBucket(mandantId: string, bucket: string, value: unknown, istClient: boolean): void {
  if (!istClient || !eingeloggt()) return
  const jetzt = new Date().toISOString()
  merkeSyncZeit(mandantId, bucket, jetzt)
  void supabase
    .from(TABLE)
    .upsert({ mandant_id: mandantId, bucket, data: value as object, updated_at: jetzt })
    .then(() => {})
}

export interface GezogenerBucket { bucket: string; data: unknown; updatedAt: string }

/** Ein einzelner Bucket, oder null wenn nicht vorhanden / nicht berechtigt. */
export async function pullBucket(mandantId: string, bucket: string): Promise<GezogenerBucket | null> {
  if (!eingeloggt()) return null
  const { data, error } = await supabase
    .from(TABLE)
    .select('bucket, data, updated_at')
    .eq('mandant_id', mandantId)
    .eq('bucket', bucket)
    .maybeSingle()
  if (error || !data) return null
  merkeSyncZeit(mandantId, bucket, data.updated_at as string)
  return { bucket, data: data.data, updatedAt: data.updated_at as string }
}

/**
 * Alle Buckets eines Mandanten, gefiltert auf das, was lokal noch nicht
 * mindestens ebenso aktuell ist. Wer den lokalen Stand seit dem letzten
 * Push selbst geändert hat, wird hier nicht überschrieben — die Änderung
 * geht beim nächsten Schreiben ohnehin hoch.
 */
export async function pullNeuereBuckets(mandantId: string): Promise<GezogenerBucket[]> {
  if (!eingeloggt()) return []
  const { data, error } = await supabase
    .from(TABLE)
    .select('bucket, data, updated_at')
    .eq('mandant_id', mandantId)
  if (error || !data) return []

  const zeiten = leseSyncZeiten(mandantId)
  const neuer: GezogenerBucket[] = []
  for (const row of data) {
    const lokal = zeiten[row.bucket]
    if (lokal && lokal >= row.updated_at) continue
    merkeSyncZeit(mandantId, row.bucket, row.updated_at as string)
    neuer.push({ bucket: row.bucket, data: row.data, updatedAt: row.updated_at as string })
  }
  return neuer
}

/** Löscht alle Cloud-Daten eines Mandanten — Gegenstück zu removeClient. */
export function loescheMandant(mandantId: string): void {
  if (!eingeloggt()) return
  void supabase.from(TABLE).delete().eq('mandant_id', mandantId).then(() => {})
}

// ── Die Mandantenliste selbst ────────────────────────────────────────
//
// Ohne das hier bliebe ein zweites Gerät blind: Kundenmandate stehen
// heute nur lokal in ai_mandanten_v1. Ein frisches Gerät hätte nichts,
// das man anklicken könnte, selbst wenn die Bucket-Daten längst in der
// Cloud lägen.

export function pushMandantenliste(kunden: Mandant[]): void {
  if (!eingeloggt()) return
  const jetzt = new Date().toISOString()
  void supabase
    .from(TABLE)
    .upsert({ mandant_id: META_ID, bucket: LISTE_BUCKET, data: kunden as unknown as object, updated_at: jetzt })
    .then(() => {})
}

/** Die zuletzt bekannte Kundenliste aus der Cloud, oder null. */
export async function pullMandantenliste(): Promise<Mandant[] | null> {
  if (!eingeloggt()) return null
  const { data, error } = await supabase
    .from(TABLE)
    .select('data')
    .eq('mandant_id', META_ID)
    .eq('bucket', LISTE_BUCKET)
    .maybeSingle()
  if (error || !data) return null
  return data.data as unknown as Mandant[]
}

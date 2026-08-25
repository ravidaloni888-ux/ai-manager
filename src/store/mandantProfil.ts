import { create } from 'zustand'
import { getActiveMandantId, getMandantType, useMandantStore } from './mandantStore'
import { pushBucket, pullBucket } from '../lib/mandantSync'

// Eigener Bucket-Name, unabhängig von scopedGet/scopedSet: Das Profil
// liegt lokal als eine einzige Karte aller Mandanten (readAll), nicht als
// Datei je Mandant wie die übrigen Buckets. Für die Cloud-Synchronisation
// spielt das keine Rolle — dort zählt nur mandantId + Bucket-Name.
const PROFIL_BUCKET = '_profil'

// ─────────────────────────────────────────────────────────────────────────
// Eigenschaften, die für die ganze Organisation gelten — nicht je Fall.
//
// Sie steuern, welche Schritte im Assistenten überhaupt greifen, und füllen
// den Projektplan, damit er nicht bei jedem Anwendungsfall dasselbe fragt.
// ─────────────────────────────────────────────────────────────────────────

export type Rolle = 'betreiber' | 'anbieter'
export type IsoZiel = 'ja' | 'nein' | 'spaeter'
export type Branche = 'sonstige' | 'medizin' | 'finanzen' | 'oeffentlich'

export interface MandantProfil {
  rolle?: Rolle
  betriebsrat?: boolean
  iso42001?: IsoZiel
  branche?: Branche
}

export const EMPTY_PROFIL: MandantProfil = {}

const LS_KEY = 'ai_mandant_profile_v1'

function readAll(): Record<string, MandantProfil> {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? (JSON.parse(raw) as Record<string, MandantProfil>) : {}
  } catch { return {} }
}

export function getProfil(mandantId = getActiveMandantId()): MandantProfil {
  return readAll()[mandantId] ?? EMPTY_PROFIL
}

/** Wie viele der vier Angaben sind gemacht? */
export function profilCount(p: MandantProfil): number {
  return [p.rolle, p.betriebsrat, p.iso42001, p.branche].filter((v) => v !== undefined).length
}

interface ProfilStore {
  profile: Record<string, MandantProfil>
  init: () => void
  set: (patch: Partial<MandantProfil>) => void
}

export const useProfilStore = create<ProfilStore>()((set, get) => ({
  profile: readAll(),

  init: () => set({ profile: readAll() }),

  set: (patch) => {
    const id = getActiveMandantId()
    const eigenes = { ...(get().profile[id] ?? {}), ...patch }
    const next = { ...get().profile, [id]: eigenes }
    try { localStorage.setItem(LS_KEY, JSON.stringify(next)) } catch {}
    set({ profile: next })
    pushBucket(id, PROFIL_BUCKET, eigenes, getMandantType() === 'client')
  },
}))

/**
 * Holt das Profil eines Kundenmandanten aus der Cloud und schreibt es
 * lokal ein, wenn es dort neuer ist. Ohne das bliebe ein Mandant auf
 * einem zweiten Gerät ohne Rolle, Betriebsrat & Co. — genau die Angaben,
 * aus denen sich der Projektplan speist.
 */
export async function hydrateProfil(mandantId: string): Promise<void> {
  const gezogen = await pullBucket(mandantId, PROFIL_BUCKET)
  if (!gezogen) return
  const all = readAll()
  all[mandantId] = gezogen.data as MandantProfil
  try { localStorage.setItem(LS_KEY, JSON.stringify(all)) } catch {}
  useProfilStore.setState({ profile: all })
}

/** Reaktives Profil des aktiven Mandanten. */
export function useProfil(): MandantProfil {
  const activeId = useMandantStore((s) => s.activeId)
  const profile = useProfilStore((s) => s.profile)
  return profile[activeId] ?? EMPTY_PROFIL
}

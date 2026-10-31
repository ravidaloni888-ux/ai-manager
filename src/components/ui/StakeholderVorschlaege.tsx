import { scopedGet } from '../../lib/mandantData'

export const STAKEHOLDER_LISTE = 'stakeholder-namen'

/** Vorschläge aus der Stakeholder-Analyse; Freitext bleibt möglich. */
export default function StakeholderVorschlaege() {
  const namen = [...new Set(
    scopedGet<{ name?: string }[]>('stakeholders', []).map((s) => s.name?.trim()).filter(Boolean),
  )] as string[]
  return (
    <datalist id={STAKEHOLDER_LISTE}>
      {namen.map((n) => <option key={n} value={n} />)}
    </datalist>
  )
}

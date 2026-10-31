import { useState } from 'react'
import { scopedGet, scopedSet } from '../../lib/mandantData'
import { getMandantType } from '../../store/mandantStore'

// Für Schritte, deren Seite nur erklärt: Hier wird festgehalten, was das Haus
// daraus entscheidet. Sonst bliebe „Das tragen Sie hier ein“ ein leeres Versprechen.

const BUCKET = 'schrittnotizen'
type Notizen = Record<string, Record<string, string>>

export interface NotizFeld { key: string; label: string; platzhalter: string }

export default function SchrittNotizen({ step, felder }: { step: string; felder: NotizFeld[] }) {
  const demo = getMandantType() === 'demo'
  const [werte, setWerte] = useState<Record<string, string>>(
    () => scopedGet<Notizen>(BUCKET, {})[step] ?? {},
  )

  const speichern = () => {
    if (!demo) scopedSet(BUCKET, { ...scopedGet<Notizen>(BUCKET, {}), [step]: werte })
  }

  return (
    <section className="bg-white rounded-xl shadow-sm p-5 space-y-3">
      <p className="text-sm font-semibold text-slate-800">Ihre Festlegung</p>
      {felder.map((f) => (
        <div key={f.key}>
          <label htmlFor={`notiz-${f.key}`} className="block text-xs font-semibold text-slate-600 mb-1">{f.label}</label>
          <textarea
            id={`notiz-${f.key}`}
            rows={2}
            value={werte[f.key] ?? ''}
            placeholder={f.platzhalter}
            onChange={(e) => setWerte({ ...werte, [f.key]: e.target.value })}
            onBlur={speichern}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      ))}
      {demo && <p className="text-[11px] text-slate-400">Im Demo-Mandanten wird nichts gespeichert.</p>}
    </section>
  )
}

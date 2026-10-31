import { useState, useMemo } from 'react'
import { useImSchritt } from '../lib/schrittFokus'
import { useNavigate } from 'react-router-dom'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ResponsiveContainer, Legend,
} from 'recharts'
import { useUseCasesStore } from '../store/useCasesStore'
import { getMandantType } from '../store/mandantStore'
import { scopedGet, scopedSet } from '../lib/mandantData'

// Die grobe Zahl in der Bewertung kennt nur Investition und Nutzen. Erst hier,
// nach den Prüfungen, kommen Compliance und laufender Betrieb dazu.
interface RoiAnnahmen { complianceK: number; laufendK: number }

const BUCKET = 'roiannahmen'
const LEER: RoiAnnahmen = { complianceK: 0, laufendK: 0 }

function leseAnnahmen(ucId?: string): RoiAnnahmen {
  if (!ucId) return LEER
  return scopedGet<Record<string, RoiAnnahmen>>(BUCKET, {})[ucId] ?? LEER
}

function merkeAnnahmen(ucId: string, a: RoiAnnahmen) {
  if (getMandantType() === 'demo') return
  scopedSet(BUCKET, { ...scopedGet<Record<string, RoiAnnahmen>>(BUCKET, {}), [ucId]: a })
}

const zahl = (n: number) => n.toLocaleString('de-DE')

export default function RoiPage() {
  const imSchritt = useImSchritt()
  const { useCases, updateUseCase } = useUseCasesStore()
  const navigate = useNavigate()

  const [selectedId, setSelectedId] = useState(useCases[0]?.id ?? '')
  const selected = useCases.find((uc) => uc.id === selectedId) ?? useCases[0]

  const [costK, setCostK]       = useState(selected?.estimatedCostK ?? 0)
  const [benefitK, setBenefitK] = useState(selected?.expectedBenefitK ?? 0)
  const [annahmen, setAnnahmen] = useState<RoiAnnahmen>(() => leseAnnahmen(selected?.id))
  const [horizonYr, setHorizon] = useState(3)

  // Investition und Nutzen gehören dem Fall: Was hier geändert wird, gilt auch dort
  const inFallUebernehmen = () => {
    if (!selected || (selected.estimatedCostK === costK && selected.expectedBenefitK === benefitK)) return
    updateUseCase({ ...selected, estimatedCostK: costK, expectedBenefitK: benefitK, updatedAt: new Date().toISOString() })
  }

  const aendereAnnahme = (feld: keyof RoiAnnahmen, wert: number) => {
    const neu = { ...annahmen, [feld]: Math.max(0, wert) }
    setAnnahmen(neu)
    if (selected) merkeAnnahmen(selected.id, neu)
  }

  // When user switches use case, reset inputs to that case's values
  const handleSelect = (id: string) => {
    const uc = useCases.find((u) => u.id === id)
    if (!uc) return
    setSelectedId(id)
    setCostK(uc.estimatedCostK)
    setBenefitK(uc.expectedBenefitK)
    setAnnahmen(leseAnnahmen(id))
  }

  const months = horizonYr * 12
  const monthlyBenefit = benefitK / 12
  const monthlyRunning = annahmen.laufendK / 12
  const einmalig = costK + annahmen.complianceK

  // Kumulierte Kosten und Nutzen je Monat — der Schnittpunkt ist der Break-even
  const chartData = useMemo(() => {
    return Array.from({ length: months + 1 }, (_, m) => ({
      month: m,
      label: m === 0 ? 'Start' : `M${m}`,
      investment: +(einmalig + monthlyRunning * m).toFixed(1),
      cumBenefit: +(monthlyBenefit * m).toFixed(1),
    }))
  }, [einmalig, monthlyRunning, monthlyBenefit, months])

  // Amortisation gibt es nur, wenn der Nutzen die laufenden Kosten übersteigt
  const monthlyNet = monthlyBenefit - monthlyRunning
  const paybackMonth = monthlyNet > 0 ? Math.ceil(einmalig / monthlyNet) : null
  const paybackWithinHorizon = paybackMonth !== null && paybackMonth <= months

  const totalBenefit = benefitK * horizonYr
  const totalCost = einmalig + annahmen.laufendK * horizonYr
  const roi = totalCost > 0 ? Math.round(((totalBenefit - totalCost) / totalCost) * 100) : 0
  const netValue = totalBenefit - totalCost

  const risiko = selected?.euAiActRisk
  const hochrisikoOhneKosten = risiko === 'High Risk' && annahmen.complianceK === 0

  const roiColor = roi >= 100 ? 'text-green-600' : roi >= 0 ? 'text-amber-600' : 'text-red-600'

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      {/* Header */}
      <div hidden={imSchritt}>
        <h1 className="text-2xl font-bold text-slate-800">ROI-Rechner</h1>
        <p className="text-sm text-slate-500 mt-0.5">Mit Ihren Anwendungsfällen verknüpft: Annahmen anpassen und die Rendite sehen.</p>
      </div>

      {/* Use case selector */}
      <div className="bg-white rounded-xl shadow-md p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Anwendungsfall</label>
          <div className="flex items-center gap-3">
            <select
              value={selectedId}
              onChange={(e) => handleSelect(e.target.value)}
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {useCases.map((uc) => (
                <option key={uc.id} value={uc.id}>{uc.title}</option>
              ))}
            </select>
            {selected && (
              <button
                onClick={() => navigate(`/canvas/${selected.id}`)}
                className="text-xs text-blue-600 hover:text-blue-800 font-semibold whitespace-nowrap"
              >
                Fall öffnen →
              </button>
            )}
          </div>
        </div>

        {/* Annahmen */}
        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Investition (T€)</label>
            <input
              type="number"
              min={0}
              value={costK}
              onBlur={inFallUebernehmen}
              onChange={(e) => setCostK(Math.max(0, Number(e.target.value)))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">einmalig, wird im Fall gespeichert</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Compliance (T€)</label>
            <input
              type="number"
              min={0}
              value={annahmen.complianceK}
              onChange={(e) => aendereAnnahme('complianceK', Number(e.target.value))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">einmalig, z. B. DSFA, Dokumentation</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Laufende Kosten (T€/Jahr)</label>
            <input
              type="number"
              min={0}
              value={annahmen.laufendK}
              onChange={(e) => aendereAnnahme('laufendK', Number(e.target.value))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">Betrieb, Lizenzen, Aufsicht</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Jahresnutzen (T€)</label>
            <input
              type="number"
              min={0}
              value={benefitK}
              onBlur={inFallUebernehmen}
              onChange={(e) => setBenefitK(Math.max(0, Number(e.target.value)))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">pro Jahr, wird im Fall gespeichert</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-600">Zeitraum</span>
          <div className="flex gap-1.5">
            {[1, 2, 3, 5].map((y) => (
              <button
                key={y}
                onClick={() => setHorizon(y)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  horizonYr === y
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
                }`}
              >
                {y} J.
              </button>
            ))}
          </div>
        </div>

        {risiko === 'Unacceptable Risk' && (
          <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-relaxed">
            Dieser Fall ist als verbotene Praktik eingestuft (Art. 5 EU AI Act). Eine Rendite ändert daran nichts:
            Umgesetzt werden darf er so nicht.
          </p>
        )}
        {hochrisikoOhneKosten && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
            Dieser Fall ist als Hochrisiko eingestuft, aber es sind keine Compliance-Kosten eingetragen.
            Die Rendite fällt dadurch vermutlich zu hoch aus. Die Aufgaben stehen im To-do-Plan des Falls.
          </p>
        )}
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Die Zahl in der Bewertung eines Falls ist bewusst grob und kennt nur Investition und Nutzen. Diese Rechnung
          ist die belastbarere und kann deshalb niedriger ausfallen.
          {getMandantType() === 'demo' && ' Im Demo-Mandanten wird nichts gespeichert.'}
        </p>
      </div>

      {/* Result cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-md p-4 space-y-1">
          <p className="text-xs text-slate-500">ROI über {horizonYr} {horizonYr === 1 ? 'Jahr' : 'Jahre'}</p>
          <p className={`text-3xl font-bold ${roiColor}`}>{roi}%</p>
          <p className="text-xs text-slate-400">auf {zahl(totalCost)} T€ Gesamtkosten</p>
        </div>
        <div className="bg-white rounded-xl shadow-md p-4 space-y-1">
          <p className="text-xs text-slate-500">Nettowert</p>
          <p className={`text-3xl font-bold ${netValue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {zahl(netValue)} T€
          </p>
          <p className="text-xs text-slate-400">Nutzen minus alle Kosten</p>
        </div>
        <div className="bg-white rounded-xl shadow-md p-4 space-y-1">
          <p className="text-xs text-slate-500">Amortisation</p>
          {einmalig === 0 ? (
            <p className="text-3xl font-bold text-slate-400">—</p>
          ) : paybackMonth === null ? (
            <>
              <p className="text-3xl font-bold text-red-600">nie</p>
              <p className="text-xs text-slate-400">laufende Kosten ≥ Nutzen</p>
            </>
          ) : paybackWithinHorizon ? (
            <>
              <p className="text-3xl font-bold text-blue-600">
                {paybackMonth < 12 ? `${paybackMonth} Mon.` : `${zahl(Math.round(paybackMonth / 1.2) / 10)} J.`}
              </p>
              <p className="text-xs text-slate-400">
                {paybackMonth >= 12
                  ? `${paybackMonth} Monate`
                  : 'im ersten Jahr'}
              </p>
            </>
          ) : (
            <>
              <p className="text-3xl font-bold text-amber-500">über {Math.ceil(paybackMonth / 12) - 1} J.</p>
              <p className="text-xs text-slate-400">außerhalb des Zeitraums</p>
            </>
          )}
        </div>
        <div className="bg-white rounded-xl shadow-md p-4 space-y-1">
          <p className="text-xs text-slate-500">Gesamtnutzen</p>
          <p className="text-3xl font-bold text-slate-800">{zahl(totalBenefit)} T€</p>
          <p className="text-xs text-slate-400">über {horizonYr} {horizonYr === 1 ? 'Jahr' : 'Jahre'}</p>
        </div>
      </div>

      {/* Break-even chart */}
      <div className="bg-white rounded-xl shadow-md p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-700">Break-even</h3>
          {paybackWithinHorizon && paybackMonth !== null && (
            <span className="text-xs font-semibold text-green-700 bg-green-50 px-2.5 py-1 rounded-full">
              Break-even in Monat {paybackMonth}
            </span>
          )}
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={chartData} margin={{ left: 10, right: 10, top: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="benefitGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#22c55e" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#22c55e" stopOpacity={0}   />
              </linearGradient>
              <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}    />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10 }}
              interval={Math.floor(months / 6)}
            />
            <YAxis
              tick={{ fontSize: 11 }}
              tickFormatter={(v) => `${zahl(v)} T€`}
            />
            <Tooltip
              formatter={(v: number, name: string) => [
                `${zahl(v)} T€`,
                name === 'investment' ? 'Kosten kumuliert' : 'Nutzen kumuliert',
              ]}
              labelFormatter={(l) => `${l}`}
            />
            <Legend
              formatter={(v) => v === 'investment' ? 'Kosten kumuliert' : 'Nutzen kumuliert'}
              iconType="circle"
              iconSize={8}
            />
            {paybackWithinHorizon && paybackMonth !== null && (
              <ReferenceLine
                x={`M${paybackMonth}`}
                stroke="#22c55e"
                strokeDasharray="4 3"
                label={{ value: 'Break-even', position: 'top', fontSize: 10, fill: '#16a34a' }}
              />
            )}
            <Area type="monotone" dataKey="investment" stroke="#3b82f6" strokeWidth={2} fill="url(#costGrad)"    dot={false} />
            <Area type="monotone" dataKey="cumBenefit" stroke="#22c55e" strokeWidth={2} fill="url(#benefitGrad)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

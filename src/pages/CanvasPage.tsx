import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useUseCasesStore } from '../store/useCasesStore'
import CanvasForm from '../components/canvas/CanvasForm'
import type { FallModus } from '../components/canvas/CanvasForm'
import NewCaseWizard from '../components/canvas/NewCaseWizard'

interface Props {
  /** Im geführten Modus kommt die ID nicht aus der Route, sondern als Wert */
  id?: string
  /** Welche Prüfung soll aufgeklappt und angesprungen werden? */
  check?: string
  /** Eingebettet: kein eigener Seitenrahmen, der Rahmen kommt vom Aufrufer */
  eingebettet?: boolean
  /** Was nach dem Anlegen geschehen soll — sonst wird zum Canvas navigiert */
  onAngelegt?: (id: string) => void
  /** Abbrechen im ersten Schritt der Anlage */
  onAbbrechen?: () => void
  /** Geführter Modus: Stepper statt Akkordeon */
  fallModus?: FallModus
  /** Linke Spalte des geführten Modus für die Schritte der Anlage */
  naviZiel?: HTMLElement | null
}

export default function CanvasPage({ id: idProp, check: checkProp, eingebettet, onAngelegt, onAbbrechen, fallModus, naviZiel }: Props = {}) {
  const routeParams = useParams<{ id: string }>()
  const [params] = useSearchParams()
  const getById = useUseCasesStore((s) => s.getById)

  const id = idProp ?? routeParams.id
  const existing = id && id !== 'new' ? getById(id) : undefined

  // Aus dem geführten Modus kommend: an die passende Stelle springen.
  // „bewertung" ist der eigene Canvas-Block, alles andere der Fall-Wizard.
  const check = checkProp ?? params.get('check')
  // An der ID hängen, nicht am Objekt — sonst setzt jeder Store-Schreibvorgang
  // den Effekt neu auf und der Timer kommt nie zum Zug.
  const gefunden = !!existing
  useEffect(() => {
    if (!check || !gefunden || fallModus) return
    const ziel = check === 'bewertung' ? 'bewertung' : 'fall-wizard'

    // Die Unterkomponenten rendern verzögert — auf das Element warten,
    // statt auf eine feste Frist zu hoffen.
    let versuche = 0
    const timer = window.setInterval(() => {
      const el = document.getElementById(ziel)
      if (el) {
        // kein 'smooth': wird bei reduzierter Bewegung teils komplett ignoriert
        el.scrollIntoView({ block: 'start' })
        window.clearInterval(timer)
      } else if (++versuche > 30) {
        window.clearInterval(timer)
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [check, gefunden, id, fallModus])

  // Neu anlegen läuft über den Wizard — der fragt alles ab, was der Plan braucht
  if (!existing) {
    return (
      <div className={eingebettet ? 'max-w-4xl mx-auto' : 'p-6 max-w-3xl mx-auto'}>
        <NewCaseWizard onAngelegt={onAngelegt} onAbbrechen={onAbbrechen} naviZiel={naviZiel} />
      </div>
    )
  }

  return (
    <div className={eingebettet ? (fallModus ? 'max-w-4xl mx-auto' : 'max-w-4xl') : 'p-6 max-w-4xl mx-auto'}>
      {/* Der To-do-Plan lebt im Fall-Wizard — kein eigener Block mehr */}
      <CanvasForm existing={existing} fallModus={fallModus} />
    </div>
  )
}

import { createContext, useContext } from 'react'

// Im geführten Modus trägt der Schritt Titel und Erklärung schon selbst.
// Eingebettete Seiten blenden dann Überschrift und Kennzahlen aus, damit die
// Eingabe nicht unter die sichtbare Fläche rutscht. Speichern-Knöpfe bleiben.
const SchrittFokus = createContext(false)

export const SchrittFokusProvider = SchrittFokus.Provider
export const useImSchritt = () => useContext(SchrittFokus)

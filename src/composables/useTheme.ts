import type { Ref } from 'vue'
import { applyTheme, parseTheme, readTheme, writeTheme } from '../utils/theme'
import type { ThemeChoice } from '../utils/theme'

/** Returns the storage of the browser. The getter can throw, and the server has no storage. */
export function themeStorage(): Storage | null {
  if (!import.meta.client) return null
  try {
    return window.localStorage
  } catch {
    // The browser blocks the storage.
    return null
  }
}

/** Returns the theme choice of this visit and the functions that change it. */
export function useTheme(): {
  choice: Ref<ThemeChoice>
  isVisitOnly: Ref<boolean>
  setTheme: (choice: ThemeChoice) => void
  syncFromDom: () => void
  syncFromStorage: () => void
} {
  const choice = useState<ThemeChoice>('theme-choice', () => 'system')
  const isVisitOnly = useState('theme-visit-only', () => false)

  function setTheme(next: ThemeChoice) {
    applyTheme(document.documentElement, next)
    // With the storage blocked, a reload gives System, so that choice is not for this visit only.
    isVisitOnly.value = writeTheme(themeStorage, next) === 'visit-only' && readTheme(themeStorage) !== next
    choice.value = next
  }

  // Reads the page and not the storage, so the select agrees with the page when the storage is blocked.
  function syncFromDom() {
    choice.value = parseTheme(document.documentElement.dataset.theme)
  }

  function syncFromStorage() {
    const stored = readTheme(themeStorage)
    applyTheme(document.documentElement, stored)
    choice.value = stored
    isVisitOnly.value = false
  }

  return { choice, isVisitOnly, setTheme, syncFromDom, syncFromStorage }
}

export const THEME_KEY = 'splitbill.theme'
export type ThemeChoice = 'system' | 'light' | 'dark'

// Accepts only the exact stored values, so no other text goes to the DOM.
export function parseTheme(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function readTheme(storage: () => Storage | null): ThemeChoice {
  try {
    return parseTheme(storage()?.getItem(THEME_KEY))
  } catch {
    // The browser blocks the storage.
    return 'system'
  }
}

// System is the default, so it removes the key and writes no value.
export function writeTheme(storage: () => Storage | null, choice: ThemeChoice): 'saved' | 'visit-only' {
  try {
    const store = storage()
    if (!store) return 'visit-only'
    if (choice === 'system') store.removeItem(THEME_KEY)
    else store.setItem(THEME_KEY, choice)
    return 'saved'
  } catch {
    // The browser blocks the storage.
    return 'visit-only'
  }
}

export function applyTheme(root: Pick<HTMLElement, 'dataset'>, choice: ThemeChoice): void {
  if (choice === 'light') root.dataset.theme = 'light'
  else if (choice === 'dark') root.dataset.theme = 'dark'
  else delete root.dataset.theme
}

// Runs in the head before the first paint. It never removes the attribute, because Nuxt can run it
// again on the client, after a choice that the storage did not keep.
export const THEME_SCRIPT =
  `try{var t=localStorage.getItem('${THEME_KEY}'),d=document.documentElement.dataset;` +
  `if(t==='light')d.theme='light';else if(t==='dark')d.theme='dark'}catch(e){}`

import { useTheme } from '../composables/useTheme'
import { THEME_KEY } from '../utils/theme'

export default defineNuxtPlugin(() => {
  const { isVisitOnly, syncFromStorage } = useTheme()

  // Another tab can change the theme. A null key shows that it cleared the storage.
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY || event.key === null) syncFromStorage()
  })

  // A tab from the back/forward cache missed the storage events.
  // A choice that the browser cannot store must stay for this visit.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !isVisitOnly.value) syncFromStorage()
  })
})

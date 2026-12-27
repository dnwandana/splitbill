import type { Ref } from 'vue'
import type { Analytics, ConsentAnswer, ConsentState, SyncSource } from '../utils/analytics'

/** Returns the statistics of this visit. `analytics` is null on the server and with no id. */
export function useVisitStats(): {
  analytics: Analytics | null
  isConfigured: boolean
  state: Ref<ConsentState | null>
  isVisitOnly: Ref<boolean>
  answer: (answer: ConsentAnswer) => void
  sync: (source: SyncSource) => void
} {
  const nuxtApp = useNuxtApp()
  // Only the browser knows the answer, so the server and the first client render have no state.
  const state = useState<ConsentState | null>('consent-state', () => null)
  // The storage does not hold this answer, so it must stay when the user opens the page again.
  const isVisitOnly = useState('count-visit-only', () => false)

  // Read $analytics at each call. The plugin calls this composable before it provides the value.
  function answer(next: ConsentAnswer) {
    const analytics = nuxtApp.$analytics
    if (!analytics) return
    isVisitOnly.value = analytics.answer(next) === 'visit-only'
    state.value = analytics.state()
  }

  function sync(source: SyncSource) {
    const analytics = nuxtApp.$analytics
    if (!analytics) return
    state.value = analytics.sync(source)
    // A different tab stored its answer, so the answer of this visit is gone.
    if (source === 'storage') isVisitOnly.value = false
  }

  return {
    analytics: nuxtApp.$analytics ?? null,
    isConfigured: Boolean(useRuntimeConfig().public.umamiWebsiteId),
    state,
    isVisitOnly,
    answer,
    sync
  }
}

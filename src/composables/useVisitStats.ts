import type { Analytics } from '../utils/analytics'

/** Returns the statistics of this visit. `analytics` is null on the server and with no id. */
export function useVisitStats(): { analytics: Analytics | null; isConfigured: boolean } {
  return {
    analytics: useNuxtApp().$analytics ?? null,
    isConfigured: Boolean(useRuntimeConfig().public.umamiWebsiteId)
  }
}

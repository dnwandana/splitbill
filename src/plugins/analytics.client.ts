import { useVisitStats } from '../composables/useVisitStats'
import { CONSENT_KEY, createAnalytics, DISABLED_KEY } from '../utils/analytics'
import type { Analytics } from '../utils/analytics'
import type { UmamiPayload } from '../utils/umami-filter'

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Record<string, string>) => void }
    umamiBeforeSend?: (type: string, payload: UmamiPayload) => UmamiPayload | null
  }
}

// Returns true when Umami finds its opt-out. An empty value is not an opt-out.
function hasOptOut(): boolean {
  try {
    return Boolean(window.localStorage.getItem(DISABLED_KEY))
  } catch {
    return false
  }
}

export default defineNuxtPlugin(() => {
  const { umamiWebsiteId, umamiDomain } = useRuntimeConfig().public
  if (!umamiWebsiteId) return { provide: { analytics: null as Analytics | null } }

  const { sync } = useVisitStats()
  let started = false
  const analytics = createAnalytics({
    onEnable: loadWhenReady,
    storage: () => {
      try {
        return window.localStorage
      } catch {
        return null
      }
    },
    send: () => (window.umami ? (name, data) => window.umami?.track(name, data) : null),
    search: () => location.search
  })
  // The tracker looks for this name at each send, also at the first page view.
  window.umamiBeforeSend = analytics.beforeSend

  // A busy browser can hold an idle callback for many seconds, and the visitor can leave before.
  function loadWhenReady() {
    onNuxtReady(loadTracker, { timeout: 1000 })
  }

  // The tracker loads only after "Yes", so no request goes to Umami before the answer.
  function loadTracker() {
    if (started || analytics.state() !== 'yes') return
    started = true
    const script = document.createElement('script')
    const attributes = {
      'src': '/scripts/umami.js',
      'data-website-id': umamiWebsiteId,
      'data-domains': umamiDomain,
      'data-exclude-search': 'true',
      'data-exclude-hash': 'true',
      'data-performance': 'true',
      'data-before-send': 'umamiBeforeSend'
    }
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value)
    script.addEventListener('load', () => {
      if (!hasOptOut()) return analytics.ready()
      // Umami reads the opt-out when it runs, and then never starts. The next "Yes" adds it again.
      started = false
      // A second run keeps an old object, and the old object sends the URL of the first run.
      delete window.umami
    })
    // The next "Yes" or the next read of the answer tries again.
    script.addEventListener('error', () => {
      started = false
      script.remove()
    })
    document.head.append(script)
  }

  loadWhenReady()

  // Another tab can change the answer. A null key shows that it cleared the storage.
  window.addEventListener('storage', (event) => {
    if (event.key === CONSENT_KEY || event.key === DISABLED_KEY || event.key === null)
      sync('storage')
  })

  // A tab from the back/forward cache missed the storage events.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) sync('pageshow')
  })

  return { provide: { analytics: analytics as Analytics | null } }
})

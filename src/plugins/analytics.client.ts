import { createAnalytics } from '../utils/analytics'
import type { Analytics } from '../utils/analytics'
import type { UmamiPayload } from '../utils/umami-filter'

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Record<string, string>) => void }
    umamiBeforeSend?: (type: string, payload: UmamiPayload) => UmamiPayload | null
    doNotTrack?: string
  }
  interface Navigator {
    readonly globalPrivacyControl?: boolean
  }
}

const isSet = (signal: unknown) => signal === 1 || signal === '1' || signal === 'yes'

export default defineNuxtPlugin(() => {
  const { umamiWebsiteId, umamiDomain } = useRuntimeConfig().public
  if (!umamiWebsiteId) return { provide: { analytics: null as Analytics | null } }

  let started = false
  const analytics = createAnalytics({
    onEnable: () => onNuxtReady(loadTracker),
    storage: () => {
      try {
        return window.localStorage
      } catch {
        return null
      }
    },
    doNotTrack: () => isSet(window.doNotTrack) || isSet(navigator.doNotTrack),
    globalPrivacyControl: () => navigator.globalPrivacyControl === true,
    send: () => (window.umami ? (name, data) => window.umami?.track(name, data) : null),
    search: () => location.search
  })
  // The tracker looks for this name at each send, also at the first page view.
  window.umamiBeforeSend = analytics.beforeSend

  // With a saved opt-out, Umami skips its navigation listeners at startup.
  function loadTracker() {
    if (started || analytics.state() === 'off') return
    started = true
    const script = document.createElement('script')
    const attributes = {
      'src': '/scripts/umami.js',
      'data-website-id': umamiWebsiteId,
      'data-domains': umamiDomain,
      'data-exclude-search': 'true',
      'data-exclude-hash': 'true',
      'data-performance': 'true',
      'data-do-not-track': 'true',
      'data-before-send': 'umamiBeforeSend'
    }
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value)
    script.addEventListener('load', () => analytics.ready())
    document.head.append(script)
  }

  onNuxtReady(loadTracker)
  window.addEventListener('storage', (event) => {
    if (event.key === 'umami.disabled' || event.key === null) onNuxtReady(loadTracker)
  })

  return { provide: { analytics: analytics as Analytics | null } }
})

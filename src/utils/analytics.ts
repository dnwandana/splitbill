import type { AnalyticsEvent } from './analytics-events.ts'
import { allowedQuery, filterPayload } from './umami-filter.ts'
import type { UmamiPayload } from './umami-filter.ts'

export type ConsentState = 'ask' | 'yes' | 'no' | 'blocked'
export type ConsentAnswer = 'yes' | 'no'
export type SyncSource = 'mount' | 'storage' | 'pageshow'

export const CONSENT_KEY = 'splitbill.consent'
// The Umami tracker reads this key too, and it stops for each value that is not empty.
export const DISABLED_KEY = 'umami.disabled'

export interface AnalyticsEnv {
  onEnable?: () => void
  storage: () => Storage | null
  send: () => ((name: string, data?: Record<string, string>) => void) | null
  search: () => string
}

export interface Analytics {
  track(event: AnalyticsEvent): void
  ready(): void
  beforeSend(type: string, payload: UmamiPayload): UmamiPayload | null
  state(): ConsentState
  answer(answer: ConsentAnswer): 'saved' | 'visit-only'
  sync(source: SyncSource): ConsentState
}

const QUEUE_LIMIT = 20

export function createAnalytics(env: AnalyticsEnv): Analytics {
  // Holds "No" when the browser could not store the answer.
  let noInMemory = false
  let isReady = false
  let queue: AnalyticsEvent[] = []
  // The app can change the URL before the answer. These tags are for the first page view only.
  let savedTags: string | null = allowedQuery(env.search())

  // Reads the keys on each call, so "No" in one tab also stops the other tabs.
  function state(): ConsentState {
    try {
      const storage = env.storage()
      if (!storage) return 'blocked'
      const disabled = storage.getItem(DISABLED_KEY)
      const consent = storage.getItem(CONSENT_KEY)
      if (noInMemory || disabled) return 'no'
      return consent === 'yes' ? 'yes' : 'ask'
    } catch {
      return 'blocked'
    }
  }

  function send(event: AnalyticsEvent) {
    try {
      env.send()?.(event.name, 'data' in event ? event.data : undefined)
    } catch {
      // A blocked or broken tracker must not stop the app.
    }
  }

  // Empties the queue first, so no event goes out two times.
  function sendQueue() {
    const waiting = queue
    queue = []
    waiting.forEach(send)
  }

  function apply(next: ConsentState) {
    if (next === 'no' || next === 'blocked') {
      queue = []
      savedTags = ''
    } else if (next === 'yes') {
      env.onEnable?.()
      if (isReady) sendQueue()
    }
  }

  function storeYes(): boolean {
    try {
      const storage = env.storage()
      if (!storage) return false
      storage.setItem(CONSENT_KEY, 'yes')
      storage.removeItem(DISABLED_KEY)
      return true
    } catch {
      return false
    }
  }

  function storeNo(): boolean {
    let isSaved = false
    try {
      const storage = env.storage()
      if (storage) {
        storage.setItem(DISABLED_KEY, '1')
        isSaved = true
      }
    } catch {
      // The caller holds "No" in memory.
    }
    // An old "Yes" must go away, also after a failed write.
    try {
      env.storage()?.removeItem(CONSENT_KEY)
    } catch {
      // "No" has priority over an old "Yes".
    }
    return isSaved
  }

  const firstState = state()
  if (firstState === 'no' || firstState === 'blocked') savedTags = ''

  return {
    state,

    track(event) {
      try {
        const current = state()
        if (current === 'no' || current === 'blocked') queue = []
        else if (current === 'yes' && isReady) send(event)
        else if (queue.length < QUEUE_LIMIT) queue.push(event)
      } catch {
        // The tracking must not stop the app.
      }
    },

    ready() {
      isReady = true
      const current = state()
      if (current === 'yes') sendQueue()
      else if (current !== 'ask') queue = []
    },

    beforeSend(type, payload) {
      try {
        if (state() !== 'yes') return null
        const isPageView = type === 'event' && !payload.name
        if (!isPageView || savedTags === null) return filterPayload(type, payload, env.search())
        const tags = savedTags
        savedTags = null
        return filterPayload(type, payload, tags)
      } catch {
        return null
      }
    },

    answer(answer) {
      const isSaved = answer === 'yes' ? storeYes() : storeNo()
      noInMemory = !isSaved
      apply(state())
      return isSaved ? 'saved' : 'visit-only'
    },

    sync(source) {
      // A storage event is an answer from a different tab, and it replaces the held answer.
      if (source === 'storage') noInMemory = false
      const next = state()
      apply(next)
      return next
    }
  }
}

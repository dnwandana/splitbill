import type { AnalyticsEvent } from './analytics-events.ts'
import { filterPayload } from './umami-filter.ts'
import type { UmamiPayload } from './umami-filter.ts'

export type CountingState = 'on' | 'off' | 'browser'

export interface AnalyticsEnv {
  onEnable?: () => void
  storage: () => Storage | null
  doNotTrack: () => boolean
  globalPrivacyControl: () => boolean
  send: () => ((name: string, data?: Record<string, string>) => void) | null
  search: () => string
}

export interface Analytics {
  track(event: AnalyticsEvent): void
  ready(): void
  beforeSend(type: string, payload: UmamiPayload): UmamiPayload | null
  state(): CountingState
  setCounting(on: boolean): 'saved' | 'visit-only'
}

// The Umami tracker reads this key too, and it stops for each value that is not empty.
const KEY = 'umami.disabled'
const QUEUE_LIMIT = 20

export function createAnalytics(env: AnalyticsEnv): Analytics {
  // Keeps "Off" for this visit when the browser blocks the storage.
  let offInMemory = false
  let isReady = false
  let queue: AnalyticsEvent[] = []

  function storedValue(): string | null {
    try {
      return env.storage()?.getItem(KEY) ?? null
    } catch {
      return null
    }
  }

  function state(): CountingState {
    if (env.doNotTrack() || env.globalPrivacyControl()) return 'browser'
    return offInMemory || storedValue() ? 'off' : 'on'
  }

  // Reads the key on each call, so "Off" in one tab also stops the other tabs.
  function isCountingAllowed(): boolean {
    return state() === 'on'
  }

  function send(event: AnalyticsEvent) {
    try {
      env.send()?.(event.name, 'data' in event ? event.data : undefined)
    } catch {
      // A blocked or broken tracker must not stop the app.
    }
  }

  return {
    state,

    track(event) {
      try {
        if (!isCountingAllowed()) queue = []
        else if (isReady) send(event)
        else if (queue.length < QUEUE_LIMIT) queue.push(event)
      } catch {
        // A read of the browser signals failed, so the event does not go out.
      }
    },

    ready() {
      isReady = true
      const waiting = queue
      queue = []
      try {
        if (isCountingAllowed()) waiting.forEach(send)
      } catch {
        // A read of the browser signals failed, so the events do not go out.
      }
    },

    beforeSend(type, payload) {
      try {
        return isCountingAllowed() ? filterPayload(type, payload, env.search()) : null
      } catch {
        return null
      }
    },

    setCounting(on) {
      offInMemory = !on
      if (!on) queue = []
      try {
        const storage = env.storage()
        if (!storage) return 'visit-only'
        if (on) storage.removeItem(KEY)
        else storage.setItem(KEY, '1')
      } catch {
        return 'visit-only'
      }
      if (on && isCountingAllowed()) env.onEnable?.()
      return 'saved'
    }
  }
}

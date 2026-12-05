import {
  createError,
  getRequestHeader,
  setResponseHeader,
  type H3Event
} from 'h3'
import { clientIp } from './client-ip.ts'
import { MAX_REQUEST_BYTES } from './parse-limits.ts'
import { isParseCapacityFull, parseBusyError } from './parse-inflight.ts'
import {
  consumeRateLimit,
  sweepRateLimitStore,
  type RateLimitConfig
} from './rate-limit.ts'

export interface ParseAdmissionOptions {
  store: Map<string, number[]>
  config: RateLimitConfig
  trustProxy: boolean
  isCapacityFull: () => boolean
  now: () => number
}

const SWEEP_THRESHOLD = 10_000
const SWEEP_INTERVAL_MS = 60_000

/** The event context key of the refund for an admitted request. */
const REFUND_KEY = 'parseAdmissionRefund'

/**
 * Gives back the rate-limit budget that the admission of this request used.
 * The handler calls it when it returns 503, because a busy server must not
 * use the caller's budget. A second call does nothing.
 */
export function refundParseAdmission(event: H3Event): void {
  const refund = event.context[REFUND_KEY] as (() => void) | undefined
  event.context[REFUND_KEY] = undefined
  refund?.()
}

/**
 * Returns the `onRequest` hook that admits or rejects a parse request.
 * The order is 413, 503, then 429. The 413 and the 503 come first, so that
 * they use none of the caller's rate-limit budget.
 */
export function createParseAdmission(
  options: ParseAdmissionOptions
): (event: H3Event) => void {
  const { store, config, trustProxy, isCapacityFull } = options
  // The sweep state is per instance, so that each test gets a clean state.
  let lastSweepAt = Number.NEGATIVE_INFINITY

  return (event: H3Event) => {
    const declared = Number(getRequestHeader(event, 'content-length') || 0)
    if (declared > MAX_REQUEST_BYTES) {
      // Else Node reads the full declared body on the kept-alive connection.
      setResponseHeader(event, 'Connection', 'close')
      throw createError({
        statusCode: 413,
        statusMessage: 'Payload Too Large',
        message: 'File size cannot exceed 10MB'
      })
    }

    if (isCapacityFull()) throw parseBusyError(event)

    const key = clientIp(event, trustProxy)
    const now = options.now()

    // The sweep is O(N). It runs only for a large store, at most once per
    // interval.
    if (
      store.size > SWEEP_THRESHOLD &&
      now - lastSweepAt >= SWEEP_INTERVAL_MS
    ) {
      sweepRateLimitStore(store, now)
      lastSweepAt = now
    }

    const result = consumeRateLimit(store, key, now, config)
    if (!result.allowed) {
      setResponseHeader(event, 'Retry-After', result.retryAfter)
      throw createError({
        statusCode: 429,
        statusMessage: 'Too Many Requests',
        message: 'Too many requests — please wait a moment and try again'
      })
    }

    event.context[REFUND_KEY] = () => {
      const timestamps = store.get(key) ?? []
      const index = timestamps.lastIndexOf(now)
      if (index !== -1) timestamps.splice(index, 1)
    }
  }
}

export const parseAdmission = createParseAdmission({
  store: new Map<string, number[]>(),
  config: {
    perMin: Number(process.env.RATE_LIMIT_PER_MIN) || 5,
    perHour: Number(process.env.RATE_LIMIT_PER_HOUR) || 20
  },
  // Trust X-Forwarded-For only behind nginx. A direct client can set the
  // header.
  trustProxy: process.env.TRUST_PROXY === 'true',
  isCapacityFull: isParseCapacityFull,
  now: Date.now
})

import { createError, setResponseHeader, type H3Error, type H3Event } from 'h3'

const DEFAULT_MAX_INFLIGHT = 3

/**
 * Returns the maximum number of parses that can run at the same time.
 * An unset value gives the default. An invalid value gives the default and one warning.
 */
export function resolveMaxInflight(
  raw: string | undefined,
  warn: (message: string) => void = console.warn
): number {
  if (raw === undefined || raw === '') return DEFAULT_MAX_INFLIGHT
  const value = Number(raw)
  if (Number.isInteger(value) && value >= 1) return value
  warn(
    `PARSE_MAX_INFLIGHT must be an integer of 1 or more. The value "${raw}" is not valid. ` +
      `The server uses ${DEFAULT_MAX_INFLIGHT}.`
  )
  return DEFAULT_MAX_INFLIGHT
}

export interface ParseInflight {
  isFull(): boolean
  tryAcquire(): boolean
  release(): void
  active(): number
}

/** Returns a counter of the parses in flight, capped at `max`. */
export function createParseInflight(max: number): ParseInflight {
  let count = 0
  return {
    isFull: () => count >= max,
    tryAcquire() {
      if (count >= max) return false
      count += 1
      return true
    },
    release() {
      // A second release (for example, from a cleanup path) must not free a slot that is in use.
      if (count > 0) count -= 1
    },
    active: () => count
  }
}

// One counter for the process. The admission hook and the parse handler share it.
const inflight = createParseInflight(resolveMaxInflight(process.env.PARSE_MAX_INFLIGHT))

export function isParseCapacityFull(): boolean {
  return inflight.isFull()
}

export function tryAcquireParseSlot(): boolean {
  return inflight.tryAcquire()
}

export function releaseParseSlot(): void {
  inflight.release()
}

/**
 * Sets `Retry-After: 5` on the event and returns the 503 for a full parse capacity.
 * The caller throws the error, so that the admission hook and the handler send the same response.
 */
export function parseBusyError(event: H3Event): H3Error {
  setResponseHeader(event, 'Retry-After', 5)
  return createError({
    statusCode: 503,
    statusMessage: 'Service Unavailable',
    message: 'The receipt service is busy — please try again in a few seconds'
  })
}

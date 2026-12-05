import { getRequestHeader, type H3Event } from 'h3'

/**
 * Returns the client IP that keys the rate limit.
 *
 * The client sets the first X-Forwarded-For entries, so they are not safe.
 * nginx overwrites (or appends to) the header, so only the last entry comes
 * from a party that the app trusts. Thus this function does not use
 * `getRequestIP`, which returns the first entry.
 */
export function clientIp(event: H3Event, trustProxy: boolean): string {
  if (trustProxy) {
    const header = getRequestHeader(event, 'x-forwarded-for') ?? ''
    const entries = header
      .split(',')
      .map(entry => entry.trim())
      .filter(entry => entry.length > 0)
    const last = entries.at(-1)
    if (last) return last
  }
  return event.node.req.socket?.remoteAddress || 'unknown'
}

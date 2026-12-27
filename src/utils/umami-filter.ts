export type UmamiPayload = {
  url?: string
  name?: string
  [key: string]: unknown
}

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']

// A person writes the link. A value must not hold a sentence, an email address, or a URL.
const SAFE_VALUE = /^[\w.~-]{1,64}$/

// Returns the query with only the safe campaign tags, or an empty string.
export function allowedQuery(search: string): string {
  const params = new URLSearchParams(search)
  const pairs: string[] = []

  for (const key of UTM_KEYS) {
    const value = params.get(key)
    if (value !== null && SAFE_VALUE.test(value)) pairs.push(`${key}=${value}`)
  }
  if (params.get('googsrc') === 'ai-uk') pairs.push('googsrc=ai-uk')

  // URLSearchParams.toString() changes "~" to "%7E", so this code joins the pairs as text.
  return pairs.length > 0 ? `?${pairs.join('&')}` : ''
}

// The tracker removes the full query from a page view, and the UTM report needs these tags.
export function filterPayload(type: string, payload: UmamiPayload, search: string): UmamiPayload {
  if (type !== 'event' || payload.name || !payload.url) return payload

  try {
    const url = new URL(payload.url)
    url.search = allowedQuery(search)
    return { ...payload, url: url.href }
  } catch {
    // The tracker calls this function through a hook, and the hook must not throw.
    return payload
  }
}

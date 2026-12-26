import type { ParseRequest } from '../composables/receiptParse.ts'
import type { Receipt } from '../types/receipt.ts'

/** Sends the photo to the parse route. An error has the status of the reply. */
export const requestParse: ParseRequest = async (photo, signal) => {
  const body = new FormData()
  // A fixed name keeps the name of the user's file in the browser.
  body.append('receipt', photo, 'receipt.jpg')

  const response = await fetch('/api/parse', { method: 'POST', body, signal })
  if (response.ok) {
    // A proxy can reply with a page that is not JSON.
    const reply = await response.json().catch(() => null) as { data?: { receipt?: Receipt } } | null
    if (reply?.data?.receipt) return reply.data.receipt
  }
  throw Object.assign(new Error('The receipt parse failed'), { status: response.status })
}

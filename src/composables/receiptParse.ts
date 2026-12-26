import { shallowRef, type Ref } from 'vue'
import { parseFailureReason, type ParseFailureReason } from '../utils/parse-error.ts'
import type { Receipt } from '../types/receipt.ts'

export type ParseState =
  | { status: 'idle' }
  | { status: 'reading', startedAt: number }
  | { status: 'done' }
  | { status: 'failed', reason: ParseFailureReason }

export type ParseRequest = (photo: Blob, signal: AbortSignal) => Promise<Receipt>

export interface ReceiptParseDeps {
  request: ParseRequest
  shrink: (file: File) => Promise<Blob>
  now: () => number
  timeoutMs: number
  onDone: (receipt: Receipt, seconds: number) => void
  onFailed: (reason: ParseFailureReason) => void
}

/** Creates the object that owns the parse of one photo at a time. */
export function createReceiptParse(deps: ReceiptParseDeps) {
  const state = shallowRef<ParseState>({ status: 'idle' })
  // Each stop changes the number, so a late reply of an old run changes nothing.
  let run = 0
  let file: File | null = null
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function stop() {
    run += 1
    clearTimeout(timer)
    controller?.abort()
  }

  function fail(reason: ParseFailureReason) {
    clearTimeout(timer)
    state.value = { status: 'failed', reason }
    deps.onFailed(reason)
  }

  async function start(next: File): Promise<void> {
    const { status } = state.value
    if (next === file && (status === 'reading' || status === 'done')) return

    stop()
    const own = run
    const { signal } = controller = new AbortController()
    const startedAt = deps.now()
    file = next
    state.value = { status: 'reading', startedAt }
    timer = setTimeout(() => {
      // Stop before the callback, because the callback can start a new run.
      stop()
      fail('timeout')
    }, deps.timeoutMs)

    let photo: Blob
    try {
      photo = await deps.shrink(next)
    } catch {
      if (own === run) fail('not-readable')
      return
    }
    if (own !== run) return

    let receipt: Receipt
    try {
      receipt = await deps.request(photo, signal)
    } catch (error) {
      if (own === run) fail(parseFailureReason((error as { status?: number }).status))
      return
    }
    if (own !== run) return
    if (receipt.items.length === 0) return fail('not-readable')

    clearTimeout(timer)
    state.value = { status: 'done' }
    deps.onDone(receipt, Math.round((deps.now() - startedAt) / 1000))
  }

  async function retry(): Promise<void> {
    if (state.value.status === 'failed' && file) await start(file)
  }

  function cancel() {
    stop()
    file = null
    state.value = { status: 'idle' }
  }

  return { state: state as Readonly<Ref<ParseState>>, start, retry, cancel }
}

import {
  computed,
  inject,
  ref,
  shallowRef,
  type ComputedRef,
  type InjectionKey,
  type Ref
} from 'vue'
import {
  createReceiptParse,
  type ParseRequest,
  type ParseState
} from './receiptParse.ts'
import {
  itemsRange,
  peopleRange,
  secondsRange,
  type AnalyticsEvent
} from '../utils/analytics-events.ts'
import {
  assignEveryone,
  changeWeight,
  clearItem,
  reindexAfterItemRemoval,
  reindexAfterParticipantRemoval,
  isUnequal,
  splitEqually,
  togglePerson,
  unassignedItems,
  type ItemAssignments
} from '../utils/assignments.ts'
import { currencyDigits, formatCurrencyAmount } from '../utils/currency.ts'
import {
  cleanReceipt,
  compareTotals,
  isValidReceipt,
  type TotalsCheck
} from '../utils/receipt-check.ts'
import { checkPhoto, type PhotoProblem } from '../utils/shrink-photo.ts'
import { splitBill, type BillSplit } from '../utils/split.ts'
import type { BillFacts } from '../utils/steps.ts'
import type { Receipt, ReceiptItem } from '../types/receipt.ts'

const MAX_PEOPLE = 20
const MAX_NAME_LENGTH = 40
const PARSE_TIMEOUT_MS = 60_000

export interface BillDeps {
  request: ParseRequest
  shrink: (file: File) => Promise<Blob>
  track: (event: AnalyticsEvent) => void
  now?: () => number
  timeoutMs?: number
}

export type NameResult = 'ok' | 'empty' | 'too-long' | 'duplicate' | 'full'

export interface BillContext {
  photo: Readonly<Ref<File | null>>
  photoProblem: Ref<PhotoProblem | null>
  isManual: Readonly<Ref<boolean>>
  people: Readonly<Ref<string[]>>
  /** The text of the field "Add a name". It stays when the person leaves the People page. */
  newName: Ref<string>
  receipt: Readonly<Ref<Receipt | null>>
  printedTotal: Readonly<Ref<number | null>>
  assignments: Readonly<Ref<ItemAssignments>>
  parse: Readonly<Ref<ParseState>>
  locale: Ref<string>
  currency: Ref<string>
  isShared: Readonly<Ref<boolean>>
  billVersion: Readonly<Ref<number>>
  digits: ComputedRef<number>
  format: (amount: number) => string
  split: ComputedRef<BillSplit>
  unassigned: ComputedRef<number[]>
  totals: ComputedRef<TotalsCheck>
  facts: ComputedRef<BillFacts>
  /** A receipt with 1 or more items exists. */
  hasItems: ComputedRef<boolean>
  /** Returns false and sets `photoProblem` when the photo is not permitted. */
  choosePhoto(file: File, source: 'camera' | 'file'): boolean
  /** Starts the parse. It does nothing when this photo is read already. */
  readPhoto(): void
  retryPhoto(): void
  startManual(): void
  addPerson(name: string): NameResult
  renamePerson(index: number, name: string): NameResult
  removePerson(index: number): void
  restart(): void
  addLine(): void
  updateLine(index: number, patch: Partial<ReceiptItem>): void
  removeLine(index: number): void
  setTax(tax: number): void
  addDifferenceToTax(): void
  dropIncludedTax(): void
  /** Cleans the receipt. Returns true when it is valid. */
  finishReview(): boolean
  toggle(item: number, person: number): void
  everyone(item: number): void
  clear(item: number): void
  weigh(item: number, person: number, delta: 1 | -1): void
  equalize(item: number): void
  /** Sends the event of the step one time for each bill. */
  completeStep(step: 'people' | 'review' | 'assign'): void
  markShared(method: 'sheet' | 'copy', target: 'everyone' | 'person'): void
}

/** Creates the state of one bill. The state is only in memory. */
export function createBillState(deps: BillDeps): BillContext {
  // Each change replaces the value, so shallow refs are sufficient.
  const photo = shallowRef<File | null>(null)
  const people = shallowRef<string[]>([])
  const newName = ref('')
  const receipt = shallowRef<Receipt | null>(null)
  const assignments = shallowRef<ItemAssignments>({})
  const printedTotal = ref<number | null>(null)
  const photoProblem = ref<PhotoProblem | null>(null)
  const isManual = ref(false)
  const isShared = ref(false)
  const billVersion = ref(0)
  const isEdited = ref(false)
  const locale = ref('en-US')
  const currency = ref('USD')
  const sentSteps = new Set<'people' | 'review' | 'assign'>()

  function setReceipt(next: Receipt) {
    receipt.value = next
    assignments.value = Object.fromEntries(
      next.items.map((_, index) => [index, {}])
    )
  }

  const reader = createReceiptParse({
    request: deps.request,
    shrink: deps.shrink,
    now: deps.now ?? Date.now,
    timeoutMs: deps.timeoutMs ?? PARSE_TIMEOUT_MS,
    onDone(result, seconds) {
      setReceipt(result)
      // The parser gives 0 when it cannot read the total.
      printedTotal.value = result.total || null
      deps.track({
        name: 'parse-success',
        data: {
          seconds: secondsRange(seconds),
          items: itemsRange(result.items.length)
        }
      })
    },
    onFailed(reason) {
      deps.track({ name: 'parse-failed', data: { reason } })
    }
  })

  const digits = computed(() => currencyDigits(currency.value))
  const hasItems = computed(() => (receipt.value?.items.length ?? 0) > 0)
  const unassigned = computed(() =>
    receipt.value
      ? unassignedItems(assignments.value, receipt.value.items.length)
      : []
  )
  const split = computed<BillSplit>(() =>
    receipt.value
      ? splitBill(
          receipt.value,
          people.value.length,
          assignments.value,
          digits.value
        )
      : { people: [], total: 0 }
  )
  const totals = computed<TotalsCheck>(() =>
    receipt.value
      ? compareTotals(receipt.value, printedTotal.value, digits.value)
      : { kind: 'none' }
  )
  const facts = computed<BillFacts>(() => ({
    hasPhoto: photo.value !== null,
    isManual: isManual.value,
    isStarted: isManual.value || reader.state.value.status !== 'idle',
    peopleCount: people.value.length,
    isRead:
      receipt.value !== null &&
      (isManual.value || reader.state.value.status === 'done'),
    receiptIsValid: isValidReceipt(receipt.value),
    allAssigned: hasItems.value && unassigned.value.length === 0
  }))

  function clearBill() {
    // Stop the parse first, so that a late reply cannot fill the empty bill.
    reader.cancel()
    billVersion.value += 1
    photo.value = null
    receipt.value = null
    assignments.value = {}
    printedTotal.value = null
    isShared.value = false
    photoProblem.value = null
    isManual.value = false
    isEdited.value = false
    sentSteps.clear()
  }

  function choosePhoto(file: File, source: 'camera' | 'file'): boolean {
    const problem = checkPhoto(file)
    if (problem) {
      photoProblem.value = problem
      deps.track({
        name: 'parse-failed',
        data: { reason: problem === 'type' ? 'not-readable' : 'too-large' }
      })
      return false
    }
    clearBill()
    photo.value = file
    deps.track({ name: 'photo-selected', data: { source } })
    return true
  }

  function startManual() {
    clearBill()
    isManual.value = true
    setReceipt({
      items: [{ name: '', quantity: 1, price: 0 }],
      tax: 0,
      total: 0
    })
    deps.track({ name: 'manual-started' })
  }

  /** Checks a trimmed name. `own` is the index of the renamed person, or -1 for a new person. */
  function checkName(name: string, own: number): NameResult {
    if (!name) return 'empty'
    // Array.from counts an emoji one time.
    if (Array.from(name).length > MAX_NAME_LENGTH) return 'too-long'
    const lower = name.toLowerCase()
    if (
      people.value.some(
        (other, i) => i !== own && other.toLowerCase() === lower
      )
    )
      return 'duplicate'
    if (own < 0 && people.value.length >= MAX_PEOPLE) return 'full'
    return 'ok'
  }

  function addPerson(name: string): NameResult {
    const trimmed = name.trim()
    const result = checkName(trimmed, -1)
    if (result === 'ok') people.value = [...people.value, trimmed]
    return result
  }

  function renamePerson(index: number, name: string): NameResult {
    const trimmed = name.trim()
    const result = checkName(trimmed, index)
    if (result === 'ok') people.value = people.value.with(index, trimmed)
    return result
  }

  function removePerson(index: number) {
    people.value = people.value.filter((_, i) => i !== index)
    let next = reindexAfterParticipantRemoval(assignments.value, index)
    // Old equal weights above 1 give the next person a smaller share.
    for (const item of Object.keys(next).map(Number)) {
      if (!isUnequal(next, item)) next = splitEqually(next, item)
    }
    assignments.value = next
  }

  function editReceipt(next: Receipt) {
    receipt.value = next
    isEdited.value = true
  }

  function addLine() {
    const current = receipt.value
    if (!current) return
    assignments.value = { ...assignments.value, [current.items.length]: {} }
    editReceipt({
      ...current,
      items: [...current.items, { name: '', quantity: 1, price: 0 }]
    })
  }

  function updateLine(index: number, patch: Partial<ReceiptItem>) {
    const current = receipt.value
    const item = current?.items[index]
    if (!current || !item) return
    editReceipt({
      ...current,
      items: current.items.with(index, { ...item, ...patch })
    })
  }

  function removeLine(index: number) {
    const current = receipt.value
    if (!current?.items[index]) return
    assignments.value = reindexAfterItemRemoval(assignments.value, index)
    editReceipt({
      ...current,
      items: current.items.filter((_, i) => i !== index)
    })
  }

  function setTax(tax: number) {
    if (receipt.value) editReceipt({ ...receipt.value, tax })
  }

  function addDifferenceToTax() {
    if (!receipt.value || totals.value.kind !== 'higher') return
    const scale = 10 ** digits.value
    // The button shows this difference, so the tax must get the same amount.
    setTax(
      Math.round((receipt.value.tax + totals.value.difference) * scale) / scale
    )
  }

  function dropIncludedTax() {
    if (totals.value.kind === 'tax-included') setTax(0)
  }

  function finishReview(): boolean {
    if (!receipt.value) return false
    const { receipt: clean, removed } = cleanReceipt(receipt.value)
    if (!isValidReceipt(clean)) return false
    receipt.value = clean
    // Start at the highest index, so that the lower indexes stay correct.
    for (const index of removed.toReversed()) {
      assignments.value = reindexAfterItemRemoval(assignments.value, index)
    }
    return true
  }

  function completeStep(step: 'people' | 'review' | 'assign') {
    if (sentSteps.has(step)) return
    sentSteps.add(step)
    if (step === 'people') {
      deps.track({
        name: 'people-done',
        data: { people: peopleRange(people.value.length) }
      })
    } else if (step === 'review') {
      deps.track({
        name: 'review-done',
        data: { edited: isEdited.value ? 'yes' : 'no' }
      })
    } else {
      deps.track({ name: 'assign-done' })
    }
  }

  return {
    photo,
    photoProblem,
    isManual,
    people,
    newName,
    receipt,
    printedTotal,
    assignments,
    parse: reader.state,
    locale,
    currency,
    isShared,
    billVersion,
    digits,
    format: (amount) =>
      formatCurrencyAmount(amount, locale.value, currency.value),
    split,
    unassigned,
    totals,
    facts,
    hasItems,
    choosePhoto,
    readPhoto() {
      if (photo.value) void reader.start(photo.value)
    },
    retryPhoto() {
      void reader.retry()
    },
    startManual,
    addPerson,
    renamePerson,
    removePerson,
    restart() {
      clearBill()
      people.value = []
      newName.value = ''
      deps.track({ name: 'split-restarted' })
    },
    addLine,
    updateLine,
    removeLine,
    setTax,
    addDifferenceToTax,
    dropIncludedTax,
    finishReview,
    toggle(item, person) {
      assignments.value = togglePerson(assignments.value, item, person)
    },
    everyone(item) {
      assignments.value = assignEveryone(
        assignments.value,
        item,
        people.value.length
      )
    },
    clear(item) {
      assignments.value = clearItem(assignments.value, item)
    },
    weigh(item, person, delta) {
      assignments.value = changeWeight(assignments.value, item, person, delta)
    },
    equalize(item) {
      assignments.value = splitEqually(assignments.value, item)
    },
    completeStep,
    markShared(method, target) {
      isShared.value = true
      deps.track({ name: 'split-shared', data: { method, target } })
    }
  }
}

export const BillKey: InjectionKey<BillContext> = Symbol('bill')

export function useBill(): BillContext {
  const bill = inject(BillKey)
  if (!bill) throw new Error('useBill() needs the state that app.vue provides')
  return bill
}

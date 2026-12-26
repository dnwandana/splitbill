import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createBillState, type BillDeps } from './useBill.ts'
import type { AnalyticsEvent } from '../utils/analytics-events.ts'
import type { Receipt } from '../types/receipt.ts'

const sample = (): Receipt => ({
  items: [
    { name: 'Nasi Goreng Special', quantity: 2, price: 45 },
    { name: 'Chicken Satay', quantity: 1, price: 38 },
    { name: 'Iced Lemon Tea', quantity: 3, price: 12 },
    { name: 'Fried Tofu', quantity: 1, price: 24 }
  ],
  tax: 18.8,
  total: 206.8
})
const photo = (name = 'a.png', type = 'image/png') => new File(['x'], name, { type })
const settle = () => wait(5)

function setup(deps: Partial<BillDeps> = {}) {
  const events: AnalyticsEvent[] = []
  const bill = createBillState({
    request: async () => sample(),
    shrink: async (file) => file,
    track: (event) => events.push(event),
    now: () => 0,
    timeoutMs: 1_000,
    ...deps
  })
  return { bill, events }
}

/** Returns a bill with a read receipt and the people Ana and Ben. */
async function readBill(deps: Partial<BillDeps> = {}) {
  const result = setup(deps)
  result.bill.choosePhoto(photo(), 'file')
  result.bill.addPerson('Ana')
  result.bill.addPerson('Ben')
  result.bill.readPhoto()
  await settle()
  return result
}

test('a new bill is empty', () => {
  const { bill } = setup()
  assert.deepEqual(bill.people.value, [])
  assert.equal(bill.receipt.value, null)
  assert.equal(bill.hasItems.value, false)
  assert.deepEqual(bill.totals.value, { kind: 'none' })
  assert.deepEqual(bill.split.value, { people: [], total: 0 })
  assert.deepEqual(bill.facts.value, {
    hasPhoto: false, isManual: false, isStarted: false, peopleCount: 0,
    isRead: false, receiptIsValid: false, allAssigned: false
  })
})

test('a read photo gives the receipt, the printed total, and two events', async () => {
  let ms = 0
  const { bill, events } = await readBill({ now: () => ms, request: async () => { ms = 7_000; return sample() } })
  assert.deepEqual(bill.receipt.value, sample())
  assert.equal(bill.printedTotal.value, 206.8)
  assert.deepEqual(bill.totals.value, { kind: 'equal' })
  assert.deepEqual(bill.unassigned.value, [0, 1, 2, 3])
  assert.deepEqual(bill.facts.value, {
    hasPhoto: true, isManual: false, isStarted: true, peopleCount: 2,
    isRead: true, receiptIsValid: true, allAssigned: false
  })
  assert.deepEqual(events, [
    { name: 'photo-selected', data: { source: 'file' } },
    { name: 'parse-success', data: { seconds: '6-10', items: '1-5' } }
  ])
})

test('a new photo clears the bill at once and keeps the people', async () => {
  const { bill } = await readBill()
  assert.equal(bill.choosePhoto(photo('b.png'), 'camera'), true)
  assert.equal(bill.photo.value?.name, 'b.png')
  assert.equal(bill.receipt.value, null)
  assert.equal(bill.printedTotal.value, null)
  assert.deepEqual(bill.assignments.value, {})
  assert.equal(bill.isShared.value, false)
  assert.deepEqual(bill.parse.value, { status: 'idle' })
  assert.equal(bill.facts.value.isStarted, false)
  assert.deepEqual(bill.people.value, ['Ana', 'Ben'])
})

test('a photo with a problem sends parse-failed and changes nothing else', async () => {
  const { bill, events } = await readBill()
  const before = bill.photo.value
  events.length = 0
  assert.equal(bill.choosePhoto(photo('a.heic', 'image/heic'), 'file'), false)
  assert.equal(bill.photoProblem.value, 'type')
  const large = photo()
  Object.defineProperty(large, 'size', { value: 25 * 1024 * 1024 + 1 })
  assert.equal(bill.choosePhoto(large, 'file'), false)
  assert.equal(bill.photoProblem.value, 'size')
  assert.equal(bill.photo.value, before)
  assert.deepEqual(bill.receipt.value, sample())
  assert.deepEqual(bill.parse.value, { status: 'done' })
  assert.deepEqual(events, [
    { name: 'parse-failed', data: { reason: 'not-readable' } },
    { name: 'parse-failed', data: { reason: 'too-large' } }
  ])
  bill.choosePhoto(photo('b.png'), 'file')
  assert.equal(bill.photoProblem.value, null)
})

test('readPhoto sends the same photo one time', async () => {
  let calls = 0
  const { bill } = await readBill({ request: async () => { calls += 1; return sample() } })
  bill.readPhoto()
  await settle()
  assert.equal(calls, 1)
})

test('a failed parse sends its reason, and a retry can succeed', async () => {
  let calls = 0
  const { bill, events } = await readBill({
    request: async () => {
      calls += 1
      if (calls === 1) throw Object.assign(new Error('failed'), { status: 503 })
      return sample()
    }
  })
  assert.deepEqual(bill.parse.value, { status: 'failed', reason: 'busy' })
  assert.deepEqual(events.at(-1), { name: 'parse-failed', data: { reason: 'busy' } })
  assert.deepEqual(bill.people.value, ['Ana', 'Ben'])
  bill.retryPhoto()
  await settle()
  assert.deepEqual(bill.receipt.value, sample())
})

test('startManual makes one empty line, stops the parse, and keeps the people', async () => {
  const { bill, events } = setup({ request: async () => { await wait(5); return sample() } })
  bill.choosePhoto(photo(), 'file')
  bill.addPerson('Ana')
  bill.readPhoto()
  bill.startManual()
  await wait(20)
  assert.deepEqual(bill.receipt.value, { items: [{ name: '', quantity: 1, price: 0 }], tax: 0, total: 0 })
  assert.equal(bill.photo.value, null)
  assert.equal(bill.printedTotal.value, null)
  assert.equal(bill.isManual.value, true)
  assert.deepEqual(bill.parse.value, { status: 'idle' })
  assert.equal(bill.facts.value.isRead, true)
  assert.equal(bill.facts.value.receiptIsValid, false)
  assert.deepEqual(bill.people.value, ['Ana'])
  assert.deepEqual(events.at(-1), { name: 'manual-started' })
  assert.equal(events.some((event) => event.name === 'parse-success'), false)
})

test('a photo after manual entry ends the manual entry', () => {
  const { bill } = setup()
  bill.startManual()
  bill.choosePhoto(photo(), 'file')
  assert.equal(bill.isManual.value, false)
  assert.equal(bill.receipt.value, null)
})

test('addPerson trims the name and rejects a wrong one', () => {
  const { bill } = setup()
  assert.equal(bill.addPerson('  Ana '), 'ok')
  assert.deepEqual(bill.people.value, ['Ana'])
  assert.equal(bill.addPerson('   '), 'empty')
  assert.equal(bill.addPerson('aNA'), 'duplicate')
  assert.equal(bill.addPerson('x'.repeat(41)), 'too-long')
  assert.equal(bill.addPerson('x'.repeat(40)), 'ok')
  // An emoji is 2 UTF-16 units, but it counts as 1 character.
  assert.equal(bill.addPerson('😀'.repeat(40)), 'ok')
})

test('person 21 does not fit', () => {
  const { bill } = setup()
  for (let n = 1; n <= 20; n++) assert.equal(bill.addPerson(`Person ${n}`), 'ok')
  assert.equal(bill.addPerson('One more'), 'full')
  assert.equal(bill.people.value.length, 20)
})

test('renamePerson ignores the own name and rejects the name of another person', () => {
  const { bill } = setup()
  bill.addPerson('Ana')
  bill.addPerson('Ben')
  assert.equal(bill.renamePerson(0, 'ANA'), 'ok')
  assert.equal(bill.renamePerson(0, 'ben'), 'duplicate')
  assert.equal(bill.renamePerson(0, ' '), 'empty')
  assert.deepEqual(bill.people.value, ['ANA', 'Ben'])
})

test('removePerson can remove the last person', () => {
  const { bill } = setup()
  bill.addPerson('Ana')
  bill.removePerson(0)
  assert.deepEqual(bill.people.value, [])
})

test('restart clears the bill and the people, and keeps the currency', async () => {
  const { bill, events } = await readBill()
  bill.currency.value = 'IDR'
  bill.restart()
  assert.deepEqual(bill.people.value, [])
  assert.equal(bill.photo.value, null)
  assert.equal(bill.receipt.value, null)
  assert.equal(bill.isManual.value, false)
  assert.deepEqual(bill.parse.value, { status: 'idle' })
  assert.equal(bill.currency.value, 'IDR')
  assert.deepEqual(events.at(-1), { name: 'split-restarted' })
})

test('a printed total of 0 counts as not read', async () => {
  const { bill } = await readBill({ request: async () => ({ ...sample(), total: 0 }) })
  assert.equal(bill.printedTotal.value, null)
  assert.deepEqual(bill.totals.value, { kind: 'none' })
})

test('format and digits follow the currency', () => {
  const { bill } = setup()
  assert.equal(bill.format(62.7), '$62.70')
  assert.equal(bill.digits.value, 2)
  bill.currency.value = 'JPY'
  assert.equal(bill.digits.value, 0)
})

test('an edit keeps the printed total and changes the comparison', async () => {
  const { bill } = await readBill()
  bill.updateLine(1, { price: 30 })
  assert.equal(bill.receipt.value?.items[1]?.price, 30)
  assert.equal(bill.printedTotal.value, 206.8)
  assert.equal(bill.totals.value.kind, 'higher')
})

test('addDifferenceToTax makes the two totals equal', async () => {
  const { bill } = await readBill({ request: async () => ({ ...sample(), total: 210 }) })
  assert.equal(bill.totals.value.kind, 'higher')
  bill.addDifferenceToTax()
  assert.equal(bill.receipt.value?.tax, 22)
  assert.deepEqual(bill.totals.value, { kind: 'equal' })
})

test('dropIncludedTax sets the tax to 0', async () => {
  const { bill } = await readBill({ request: async () => ({ ...sample(), total: 188 }) })
  assert.deepEqual(bill.totals.value, { kind: 'tax-included' })
  bill.dropIncludedTax()
  assert.equal(bill.receipt.value?.tax, 0)
  assert.deepEqual(bill.totals.value, { kind: 'equal' })
})

test('a removed line moves the assignments of the lines below it', async () => {
  const { bill } = await readBill()
  bill.toggle(0, 0)
  bill.toggle(2, 1)
  bill.removeLine(1)
  assert.equal(bill.receipt.value?.items.length, 3)
  assert.deepEqual(bill.assignments.value[0], { 0: 1 })
  assert.deepEqual(bill.assignments.value[1], { 1: 1 })
})

test('an edit with a wrong index or with no receipt does nothing', async () => {
  const empty = setup().bill
  empty.addLine()
  empty.updateLine(0, { price: 1 })
  empty.removeLine(0)
  empty.setTax(1)
  assert.equal(empty.receipt.value, null)

  const { bill, events } = await readBill()
  const before = bill.receipt.value
  bill.updateLine(4, { price: 1 })
  bill.removeLine(-1)
  bill.addDifferenceToTax()
  bill.dropIncludedTax()
  assert.equal(bill.receipt.value, before)
  events.length = 0
  bill.completeStep('review')
  assert.deepEqual(events, [{ name: 'review-done', data: { edited: 'no' } }])
})

test('each edit of the receipt marks the bill as edited', async () => {
  const cases: [number, (bill: ReturnType<typeof setup>['bill']) => void][] = [
    [206.8, (bill) => bill.addLine()],
    [206.8, (bill) => bill.removeLine(0)],
    [206.8, (bill) => bill.setTax(5)],
    [210, (bill) => bill.addDifferenceToTax()],
    [188, (bill) => bill.dropIncludedTax()]
  ]
  for (const [total, edit] of cases) {
    const { bill, events } = await readBill({ request: async () => ({ ...sample(), total }) })
    edit(bill)
    events.length = 0
    bill.completeStep('review')
    assert.deepEqual(events, [{ name: 'review-done', data: { edited: 'yes' } }])
  }
})

test('addLine adds an empty line with nobody on it', async () => {
  const { bill } = await readBill()
  bill.addLine()
  assert.deepEqual(bill.receipt.value?.items[4], { name: '', quantity: 1, price: 0 })
  assert.deepEqual(bill.assignments.value[4], {})
})

test('finishReview removes empty lines, names a line, and re-indexes', async () => {
  const { bill, events } = await readBill({
    request: async () => ({
      items: [
        { name: '', quantity: 1, price: 0 },
        { name: 'Chicken Satay', quantity: 1, price: 38 },
        { name: '', quantity: 1, price: 0 },
        { name: '', quantity: 1, price: 24 }
      ],
      tax: 0,
      total: 62
    })
  })
  bill.toggle(1, 0)
  bill.toggle(3, 1)
  assert.equal(bill.finishReview(), true)
  assert.equal(bill.receipt.value?.items.length, 2)
  assert.match(bill.receipt.value?.items[1]?.name ?? '', /^Item \d+$/)
  assert.deepEqual(bill.assignments.value[0], { 0: 1 })
  assert.deepEqual(bill.assignments.value[1], { 1: 1 })
  assert.equal(bill.facts.value.allAssigned, true)
  // The cleaning is not an edit of the user.
  events.length = 0
  bill.completeStep('review')
  assert.deepEqual(events, [{ name: 'review-done', data: { edited: 'no' } }])
})

test('finishReview keeps the lines when no valid receipt stays', () => {
  const { bill } = setup()
  bill.startManual()
  assert.equal(bill.finishReview(), false)
  assert.equal(bill.receipt.value?.items.length, 1)
})

test('a currency change keeps an edited amount, and the shares add up', async () => {
  const { bill } = await readBill()
  bill.updateLine(0, { price: 45.55 })
  for (const item of [0, 1, 2, 3]) bill.everyone(item)
  for (const [currency, digits] of [['USD', 2], ['JPY', 0], ['IDR', 0]] as const) {
    bill.currency.value = currency
    assert.equal(bill.digits.value, digits)
    assert.equal(bill.receipt.value?.items[0]?.price, 45.55)
    const minor = (amount: number) => Math.round(amount * 10 ** digits)
    const { people, total } = bill.split.value
    assert.equal(people.reduce((sum, person) => sum + minor(person.total), 0), minor(total))
    for (const person of people) {
      const lines = person.lines.reduce((sum, line) => sum + minor(line.amount), 0)
      assert.equal(lines + minor(person.tax), minor(person.total))
      assert.ok(Math.abs(person.total * 10 ** digits - minor(person.total)) < 1e-6)
    }
  }
})

test('the assignment actions change one item', async () => {
  const { bill } = await readBill()
  bill.everyone(0)
  assert.deepEqual(bill.assignments.value[0], { 0: 1, 1: 1 })
  bill.weigh(0, 1, 1)
  assert.deepEqual(bill.assignments.value[0], { 0: 1, 1: 2 })
  bill.equalize(0)
  assert.deepEqual(bill.assignments.value[0], { 0: 1, 1: 1 })
  bill.toggle(0, 0)
  assert.deepEqual(bill.assignments.value[0], { 1: 1 })
  bill.clear(0)
  assert.deepEqual(bill.unassigned.value, [0, 1, 2, 3])
})

test('each done event goes one time for each bill', async () => {
  const { bill, events } = await readBill()
  const finish = () => {
    for (const step of ['people', 'review', 'assign'] as const) bill.completeStep(step)
  }
  events.length = 0
  finish()
  finish()
  assert.deepEqual(events, [
    { name: 'people-done', data: { people: '1-2' } },
    { name: 'review-done', data: { edited: 'no' } },
    { name: 'assign-done' }
  ])
  bill.startManual()
  events.length = 0
  bill.updateLine(0, { name: 'Tea', price: 12 })
  finish()
  assert.equal(events.length, 3)
  assert.deepEqual(events[1], { name: 'review-done', data: { edited: 'yes' } })
})

test('markShared sets the mark and sends each share', async () => {
  const { bill, events } = await readBill()
  events.length = 0
  bill.markShared('copy', 'person')
  bill.markShared('sheet', 'everyone')
  assert.equal(bill.isShared.value, true)
  assert.deepEqual(events, [
    { name: 'split-shared', data: { method: 'copy', target: 'person' } },
    { name: 'split-shared', data: { method: 'sheet', target: 'everyone' } }
  ])
  bill.choosePhoto(photo('b.png'), 'file')
  assert.equal(bill.isShared.value, false)
})

test('addDifferenceToTax adds the difference of the button, also with a part of a cent', async () => {
  const { bill } = await readBill({
    request: async () => ({ items: [{ name: 'Cheese', quantity: 0.5, price: 3.25 }], tax: 0, total: 2 })
  })
  assert.deepEqual(bill.totals.value, { kind: 'higher', difference: 0.37 })
  bill.addDifferenceToTax()
  assert.equal(bill.receipt.value?.tax, 0.37)
  assert.deepEqual(bill.totals.value, { kind: 'equal' })
})

test('a removed person leaves no old weight for the last person of an item', async () => {
  const { bill } = await readBill()
  bill.toggle(0, 0)
  bill.toggle(0, 1)
  bill.weigh(0, 0, 1)
  assert.deepEqual(bill.assignments.value[0], { 0: 2, 1: 1 })
  bill.removePerson(1)
  assert.deepEqual(bill.assignments.value[0], { 0: 1 })
})

test('a removed person leaves no old weights when the other shares are equal', async () => {
  const { bill } = await readBill()
  bill.addPerson('Chloe')
  bill.everyone(0)
  bill.weigh(0, 0, 1)
  bill.weigh(0, 1, 1)
  assert.deepEqual(bill.assignments.value[0], { 0: 2, 1: 2, 2: 1 })
  bill.removePerson(2)
  assert.deepEqual(bill.assignments.value[0], { 0: 1, 1: 1 })
})

test('a removed person keeps the unequal shares of the other people', async () => {
  const { bill } = await readBill()
  bill.addPerson('Chloe')
  bill.everyone(0)
  bill.weigh(0, 0, 1)
  bill.removePerson(2)
  assert.deepEqual(bill.assignments.value[0], { 0: 2, 1: 1 })
})

test('a typed name stays for a new photo, and restart clears it', () => {
  const { bill } = setup()
  bill.newName.value = 'Ben'
  bill.choosePhoto(photo(), 'file')
  assert.equal(bill.newName.value, 'Ben')
  bill.restart()
  assert.equal(bill.newName.value, '')
})

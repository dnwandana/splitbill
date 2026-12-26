import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allocateMinor,
  splitBill
} from './split.ts'
import type { BillSplit } from './split.ts'
import type { Receipt } from '../types/receipt.ts'

// Nasi for Ana and Ben, Satay for Ben, Tea for all three, Tofu for Chloe.
const sample: Receipt = {
  items: [
    { name: 'Nasi Goreng Special', quantity: 2, price: 45 },
    { name: 'Chicken Satay', quantity: 1, price: 38 },
    { name: 'Iced Lemon Tea', quantity: 3, price: 12 },
    { name: 'Fried Tofu', quantity: 1, price: 24 }
  ],
  tax: 18.8,
  total: 206.8
}
const sampleRows = {
  0: { 0: 1, 1: 1 },
  1: { 1: 1 },
  2: { 0: 1, 1: 1, 2: 1 },
  3: { 2: 1 }
}
const totalsOf = (split: BillSplit) => split.people.map((p) => p.total)
const linesOf = (split: BillSplit) =>
  split.people.map((p) => p.lines.map((line) => line.amount))

test('allocateMinor gives the left units to the largest remainders', () => {
  assert.deepEqual(allocateMinor(100, [1, 1, 1]), [34, 33, 33])
  assert.deepEqual(allocateMinor(10, [2, 1]), [7, 3])
  assert.deepEqual(allocateMinor(5, [0, 1, 1]), [0, 3, 2])
  assert.deepEqual(allocateMinor(0, [0, 0]), [0, 0])
  assert.deepEqual(allocateMinor(0, []), [])
})

test('splitBill: the sample receipt', () => {
  const split = splitBill(sample, 3, sampleRows, 2)
  assert.deepEqual(totalsOf(split), [62.7, 104.5, 39.6])
  assert.equal(split.total, 206.8)
  assert.deepEqual(split.people.map((p) => p.tax), [5.7, 9.5, 3.6])
  assert.deepEqual(split.people[0], {
    index: 0,
    lines: [
      { itemIndex: 0, name: 'Nasi Goreng Special', weight: 1, totalWeight: 2, amount: 45 },
      { itemIndex: 2, name: 'Iced Lemon Tea', weight: 1, totalWeight: 3, amount: 12 }
    ],
    tax: 5.7,
    total: 62.7
  })
})

const bill = (count: number, price: number, quantity = 1): Receipt => ({
  items: Array.from({ length: count }, () => ({ name: 'Item', quantity, price })),
  tax: 0,
  total: 0
})

test('splitBill: 3 items of 10.01 for 2 people, USD, no tax', () => {
  const both = { 0: 1, 1: 1 }
  const split = splitBill(bill(3, 10.01), 2, { 0: both, 1: both, 2: both }, 2)
  assert.deepEqual(totalsOf(split), [15.02, 15.01])
  assert.deepEqual(linesOf(split), [[5.01, 5.01, 5], [5.01, 5, 5]])
  assert.deepEqual(split.people.map((p) => p.tax), [0, 0])
  assert.equal(split.total, 30.03)
})

test('splitBill: JPY 101 x 3 for 2 people', () => {
  const split = splitBill(bill(1, 101, 3), 2, { 0: { 0: 1, 1: 1 } }, 0)
  assert.deepEqual(totalsOf(split), [152, 151])
  assert.deepEqual(linesOf(split), [[152], [151]])
  assert.equal(split.total, 303)
})

test('splitBill: IDR 25,000 x 8 for 3 people', () => {
  const split = splitBill(bill(1, 25000, 8), 3, { 0: { 0: 1, 1: 1, 2: 1 } }, 0)
  assert.deepEqual(totalsOf(split), [66667, 66667, 66666])
  assert.equal(split.total, 200000)
})

test('splitBill: weights 2 to 1', () => {
  const split = splitBill(bill(1, 10), 2, { 0: { 0: 2, 1: 1 } }, 2)
  assert.deepEqual(totalsOf(split), [6.67, 3.33])
  assert.deepEqual(
    split.people.map((p) => [p.lines[0]!.weight, p.lines[0]!.totalWeight]),
    [[2, 3], [1, 3]]
  )
})

test('splitBill: a partial assignment counts only the assigned items', () => {
  const split = splitBill(sample, 3, { 1: { 1: 1 } }, 2)
  assert.deepEqual(totalsOf(split), [0, 41.8, 0])
  assert.equal(split.people[1]!.tax, 3.8)
  assert.deepEqual(split.people[0]!.lines, [])
  assert.equal(split.total, 41.8)
})

test('splitBill: a subtotal of 0 gives the tax to nobody', () => {
  const split = splitBill({ ...bill(1, 0), tax: 5 }, 1, { 0: { 0: 1 } }, 2)
  assert.equal(split.total, 0)
  assert.equal(split.people[0]!.tax, 0)
})

test('splitBill: lines and totals add up for 900 generated bills', () => {
  let seed = 42
  const next = (max: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * max)
  }
  for (let run = 0; run < 900; run++) {
    const digits = [0, 2, 3][run % 3]!
    const factor = 10 ** digits
    const people = 1 + next(20)
    const items = Array.from({ length: 1 + next(12) }, (_, i) => ({
      name: `Item ${i + 1}`,
      quantity: 1 + next(5),
      price: next(100_000) / factor
    }))
    const receipt = { items, tax: next(3) * (next(5_000) / factor), total: 0 }
    const rows: Record<number, Record<number, number>> = {}
    items.forEach((_, item) => {
      const row: Record<number, number> = { [next(people)]: 1 + next(99) }
      for (let k = next(people); k > 0; k--) row[next(people)] = 1 + next(3)
      rows[item] = row
    })
    const split = splitBill(receipt, people, rows, digits)
    const minor = (amount: number) => Math.round(amount * factor)
    let sum = 0
    for (const person of split.people) {
      const amounts = [...person.lines.map((line) => line.amount), person.tax]
      assert.ok(amounts.every((amount) => amount >= 0), `run ${run}: negative`)
      assert.equal(
        amounts.reduce((s, amount) => s + minor(amount), 0),
        minor(person.total),
        `run ${run}: lines of person ${person.index}`
      )
      sum += minor(person.total)
    }
    const cost = items.reduce((s, i) => s + minor(i.price) * i.quantity, 0)
    assert.equal(sum, minor(split.total), `run ${run}: people`)
    if (cost > 0) assert.equal(sum, cost + minor(receipt.tax), `run ${run}: bill`)
  }
})

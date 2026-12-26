import test from 'node:test'
import assert from 'node:assert/strict'
import type { Receipt, ReceiptItem } from '../types/receipt.ts'
import {
  cleanReceipt,
  compareTotals,
  computedTotal,
  isValidReceipt,
  receiptSubtotal,
  roundedTotal
} from './receipt-check.ts'
import { splitBill } from './split.ts'

const item = (over: Partial<ReceiptItem> = {}): ReceiptItem => ({
  name: 'Tea',
  quantity: 1,
  price: 10,
  ...over
})
const receipt = (items: ReceiptItem[], tax = 0): Receipt => ({
  items,
  tax,
  total: 0
})
const sample = receipt(
  [
    item({ name: 'Nasi Goreng Special', quantity: 2, price: 45 }),
    item({ name: 'Chicken Satay', price: 38 }),
    item({ name: 'Iced Lemon Tea', quantity: 3, price: 12 }),
    item({ name: 'Fried Tofu', price: 24 })
  ],
  18.8
)

test('receiptSubtotal and computedTotal ignore the total of the receipt', () => {
  assert.equal(receiptSubtotal(sample), 188)
  assert.equal(computedTotal(sample), 206.8)
})

test('isValidReceipt needs a subtotal above 0 and only valid lines', () => {
  assert.equal(isValidReceipt(sample), true)
  assert.equal(isValidReceipt(receipt([item(), item({ price: 0 })])), true)
  assert.equal(isValidReceipt(null), false)
  assert.equal(isValidReceipt(receipt([])), false)
  assert.equal(isValidReceipt(receipt([item({ price: 0 })], 5)), false)
  for (const bad of [
    { name: ' ' },
    { quantity: 0 },
    { quantity: 10_001 },
    { quantity: NaN },
    { price: -1 },
    { price: 1e9 + 1 }
  ]) {
    assert.equal(
      isValidReceipt(receipt([item(), item(bad)])),
      false,
      JSON.stringify(bad)
    )
  }
  assert.equal(isValidReceipt(receipt([item()], -1)), false)
  assert.equal(isValidReceipt(receipt([item()], NaN)), false)
})

test('cleanReceipt removes empty lines and gives a name to a line with a price', () => {
  const input = receipt(
    [
      item({ name: ' Tea ' }),
      item({ name: '', price: 0 }),
      item({ name: '  ', price: 5 }),
      item({ name: 'Free water', price: 0 }),
      item({ name: ' ', price: 0 })
    ],
    2
  )
  const before = structuredClone(input)
  assert.deepEqual(cleanReceipt(input), {
    receipt: receipt(
      [
        item(),
        item({ name: 'Item 2', price: 5 }),
        item({ name: 'Free water', price: 0 })
      ],
      2
    ),
    removed: [1, 4]
  })
  assert.deepEqual(input, before)
})

test('compareTotals: no printed total gives none', () => {
  assert.deepEqual(compareTotals(sample, null, 2), { kind: 'none' })
  assert.deepEqual(compareTotals(sample, 0, 2), { kind: 'none' })
})

test('compareTotals: equal in minor units', () => {
  assert.deepEqual(compareTotals(sample, 206.8, 2), { kind: 'equal' })
  // 0.1 * 3 is 0.30000000000000004 in floating point
  const tenths = receipt([item({ quantity: 3, price: 0.1 })])
  assert.deepEqual(compareTotals(tenths, 0.3, 2), { kind: 'equal' })
})

test('compareTotals: the printed total equals the items, and a tax exists', () => {
  assert.deepEqual(compareTotals(sample, 188, 2), { kind: 'tax-included' })
  // with no tax, the same number is the correct total
  assert.deepEqual(compareTotals({ ...sample, tax: 0 }, 188, 2), {
    kind: 'equal'
  })
})

test('compareTotals: higher and lower give the difference', () => {
  assert.deepEqual(compareTotals(sample, 210, 2), {
    kind: 'higher',
    difference: 3.2
  })
  assert.deepEqual(compareTotals(sample, 200, 2), {
    kind: 'lower',
    difference: 6.8
  })
  const yen = receipt([item({ price: 303 })])
  assert.deepEqual(compareTotals(yen, 333, 0), { kind: 'higher', difference: 30 })
})

test('roundedTotal removes the floating-point noise, as the split does', () => {
  const receipt = { items: [item({ quantity: 0.011, price: 5 })], tax: 0, total: 0 }
  assert.equal(roundedTotal(receipt, 2), 0.06)
  assert.equal(splitBill(receipt, 1, { 0: { 0: 1 } }, 2).total, 0.06)
})

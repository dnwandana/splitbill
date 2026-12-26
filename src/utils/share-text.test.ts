import test from 'node:test'
import assert from 'node:assert/strict'
import type { BillSplit, ShareLine } from './split.ts'
import { billShareText, lineFraction, personShareText } from './share-text.ts'

const labels = {
  names: ['Ana', 'Ben', 'Chloe'],
  format: (amount: number) => `$${amount.toFixed(2)}`
}
const line = (over: Partial<ShareLine> = {}): ShareLine => ({
  itemIndex: 0,
  name: 'Nasi Goreng Special',
  weight: 1,
  totalWeight: 2,
  amount: 45,
  ...over
})
const ana = {
  index: 0,
  lines: [
    line(),
    line({ itemIndex: 2, name: 'Iced Lemon Tea', totalWeight: 3, amount: 12 })
  ],
  tax: 5.7,
  total: 62.7
}
const split: BillSplit = {
  people: [
    ana,
    { index: 1, lines: [], tax: 9.5, total: 104.5 },
    { index: 2, lines: [], tax: 3.6, total: 39.6 }
  ],
  total: 206.8
}

test('billShareText gives the exact text with tax', () => {
  assert.equal(
    billShareText(split, labels, true),
    `Bill split, $206.80 with tax and service

Ana: $62.70
Ben: $104.50
Chloe: $39.60

Split with splitbill.wandana.dev`
  )
})

test('billShareText: with no tax, the first line ends after the amount', () => {
  const [first] = billShareText(split, labels, false).split('\n')
  assert.equal(first, 'Bill split, $206.80')
})

test('personShareText gives the exact text with tax', () => {
  assert.equal(
    personShareText(ana, labels),
    `Ana, your share is $62.70

Nasi Goreng Special (1/2): $45.00
Iced Lemon Tea (1/3): $12.00
Tax and service: $5.70`
  )
})

test('personShareText: no tax line for a tax of 0, no fraction for one person', () => {
  const share = {
    index: 1,
    lines: [line({ name: 'Chicken Satay', totalWeight: 1, amount: 38 })],
    tax: 0,
    total: 38
  }
  assert.equal(
    personShareText(share, labels),
    'Ben, your share is $38.00\n\nChicken Satay: $38.00'
  )
})

test('the texts keep names and items as typed', () => {
  const names = ['Zoë 🍜', 'محمد', '<b>Bo</b> & Co']
  const text = billShareText(split, { ...labels, names }, true)
  for (const name of names) assert.ok(text.includes(`\n${name}: $`), name)
  const share = { ...ana, lines: [line({ name: '<i>Soup</i> & 🍞' })] }
  assert.ok(personShareText(share, labels).includes('<i>Soup</i> & 🍞 (1/2): $45.00'))
})

test('lineFraction is the weight over the sum of the weights', () => {
  assert.equal(lineFraction(line()), '1/2')
  assert.equal(lineFraction(line({ weight: 2, totalWeight: 3 })), '2/3')
  assert.equal(lineFraction(line({ weight: 1, totalWeight: 1 })), null)
  assert.equal(lineFraction(line({ weight: 3, totalWeight: 3 })), null)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { itemsRange, peopleRange, secondsRange } from './analytics-events.ts'
import type { AnalyticsEvent } from './analytics-events.ts'

test('secondsRange rounds to whole seconds, then gives the range', () => {
  const cases: [number, string][] = [
    [0, '0-5'],
    [5.4, '0-5'],
    [5.5, '6-10'],
    [10.4, '6-10'],
    [11, '11-20'],
    [20.4, '11-20'],
    [20.5, '21+'],
    [60, '21+']
  ]
  for (const [value, range] of cases) {
    assert.equal(secondsRange(value), range, `${value} s`)
  }
})

test('itemsRange gives the range at each edge', () => {
  assert.deepEqual([1, 5, 6, 10, 11, 20, 21, 200].map(itemsRange), [
    '1-5',
    '1-5',
    '6-10',
    '6-10',
    '11-20',
    '11-20',
    '21+',
    '21+'
  ])
})

test('peopleRange gives the range at each edge', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9, 20].map(peopleRange), [
    '1-2',
    '1-2',
    '3-4',
    '3-4',
    '5-8',
    '5-8',
    '9+',
    '9+'
  ])
})

// The typecheck fails when the union has a name more or a name fewer.
test('the union has exactly 9 names', () => {
  const names: Record<AnalyticsEvent['name'], true> = {
    'photo-selected': true,
    'manual-started': true,
    'parse-success': true,
    'parse-failed': true,
    'people-done': true,
    'review-done': true,
    'assign-done': true,
    'split-shared': true,
    'split-restarted': true
  }
  assert.equal(Object.keys(names).length, 9)
})

// `npm run typecheck` is the check here: each line below must be a type error.
test('the union permits no free text', () => {
  const rejected: AnalyticsEvent[] = [
    // @ts-expect-error an exact count is not a range
    { name: 'people-done', data: { people: '7' } },
    // @ts-expect-error a file name is not permitted data
    { name: 'photo-selected', data: { source: 'file', file: 'a.jpg' } },
    // @ts-expect-error an old event name is not in the union
    { name: 'currency_change' }
  ]
  assert.equal(rejected.length, 3)
})

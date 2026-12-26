import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  reindexAfterParticipantRemoval,
  reindexAfterItemRemoval,
  MAX_WEIGHT,
  togglePerson,
  assignEveryone,
  clearItem,
  changeWeight,
  splitEqually,
  isUnequal,
  unassignedItems
} from './assignments.ts'

test('reindexAfterParticipantRemoval drops the removed participant', () => {
  const result = reindexAfterParticipantRemoval({ 0: { 0: 1, 1: 2 } }, 0)
  assert.deepEqual(result, { 0: { 0: 2 } }) // participant 1 shifts down to 0
})

test('reindexAfterParticipantRemoval shifts only higher indices', () => {
  const result = reindexAfterParticipantRemoval({ 0: { 0: 1, 2: 3 } }, 1)
  assert.deepEqual(result, { 0: { 0: 1, 1: 3 } }) // p0 stays, p2 -> p1
})

test('reindexAfterParticipantRemoval preserves all item keys', () => {
  const result = reindexAfterParticipantRemoval({ 0: { 1: 1 }, 1: {} }, 0)
  assert.deepEqual(result, { 0: { 0: 1 }, 1: {} })
})

test('reindexAfterItemRemoval drops the removed item and shifts higher items', () => {
  const result = reindexAfterItemRemoval({ 0: { 0: 1 }, 1: { 0: 2 }, 2: { 1: 3 } }, 1)
  assert.deepEqual(result, { 0: { 0: 1 }, 1: { 1: 3 } }) // item2 -> item1
})

test('reindexAfterItemRemoval keeps items before the removed index', () => {
  const result = reindexAfterItemRemoval({ 0: { 0: 1 }, 1: { 0: 2 } }, 1)
  assert.deepEqual(result, { 0: { 0: 1 } })
})

test('togglePerson adds with weight 1, and removes at any weight', () => {
  const start = { 0: { 0: 3 } }
  assert.deepEqual(togglePerson(start, 0, 1), { 0: { 0: 3, 1: 1 } })
  assert.deepEqual(togglePerson(start, 0, 0), { 0: {} })
  assert.deepEqual(togglePerson(start, 2, 1), { 0: { 0: 3 }, 2: { 1: 1 } })
  assert.deepEqual(start, { 0: { 0: 3 } })
})

test('assignEveryone gives each person weight 1', () => {
  assert.deepEqual(assignEveryone({ 0: { 1: 5 }, 1: { 0: 2 } }, 0, 3), {
    0: { 0: 1, 1: 1, 2: 1 },
    1: { 0: 2 }
  })
})

test('clearItem removes all people from one item', () => {
  assert.deepEqual(clearItem({ 0: { 0: 1, 1: 2 }, 1: { 0: 2 } }, 0), {
    0: {},
    1: { 0: 2 }
  })
})

test('changeWeight changes the weight by 1', () => {
  const start = { 0: { 0: 1, 1: 2 } }
  assert.deepEqual(changeWeight(start, 0, 0, 1), { 0: { 0: 2, 1: 2 } })
  assert.deepEqual(changeWeight(start, 0, 1, -1), { 0: { 0: 1, 1: 1 } })
  assert.deepEqual(start, { 0: { 0: 1, 1: 2 } })
})

test('changeWeight: minus at weight 1 removes the person', () => {
  assert.deepEqual(changeWeight({ 0: { 0: 1, 1: 2 } }, 0, 0, -1), {
    0: { 1: 2 }
  })
})

test('changeWeight stops at MAX_WEIGHT', () => {
  assert.equal(MAX_WEIGHT, 99)
  assert.deepEqual(changeWeight({ 0: { 0: 98 } }, 0, 0, 1), { 0: { 0: 99 } })
  assert.deepEqual(changeWeight({ 0: { 0: 99 } }, 0, 0, 1), { 0: { 0: 99 } })
})

test('changeWeight ignores a person who is not on the item', () => {
  assert.deepEqual(changeWeight({ 0: { 0: 1 } }, 0, 1, 1), { 0: { 0: 1 } })
  assert.deepEqual(changeWeight({}, 0, 1, -1), {})
})

test('splitEqually sets each weight back to 1', () => {
  assert.deepEqual(splitEqually({ 0: { 0: 3, 2: 2 }, 1: { 0: 4 } }, 0), {
    0: { 0: 1, 2: 1 },
    1: { 0: 4 }
  })
})

test('isUnequal is true only when two weights differ', () => {
  const rows = { 0: { 0: 1, 1: 2 }, 1: { 0: 2, 1: 2 }, 2: { 0: 3 }, 3: {} }
  assert.equal(isUnequal(rows, 0), true)
  assert.equal(isUnequal(rows, 1), false)
  assert.equal(isUnequal(rows, 2), false)
  assert.equal(isUnequal(rows, 3), false)
  assert.equal(isUnequal(rows, 9), false)
})

test('unassignedItems lists the items with no person', () => {
  assert.deepEqual(unassignedItems({ 0: { 0: 1 }, 1: {} }, 4), [1, 2, 3])
  assert.deepEqual(unassignedItems({ 0: { 0: 1 } }, 1), [])
  assert.deepEqual(unassignedItems({}, 0), [])
})

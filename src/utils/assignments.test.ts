import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  reindexAfterParticipantRemoval,
  reindexAfterItemRemoval,
  assignItemToParticipant,
  pruneBlankParticipants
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

test('assignItemToParticipant defaults quantity to 1', () => {
  const result = assignItemToParticipant({}, 0, 2)
  assert.deepEqual(result, { 0: { 2: 1 } })
})

test('assignItemToParticipant does not overwrite an existing quantity', () => {
  const start = { 0: { 2: 5 } }
  const result = assignItemToParticipant(start, 0, 2)
  assert.deepEqual(result, { 0: { 2: 5 } })
})

test('pruneBlankParticipants removes blank Ben and keeps Ana', () => {
  const result = pruneBlankParticipants(['Ana', ''], {
    0: { 0: 2, 1: 1 },
    1: { 1: 1 }
  })
  assert.deepEqual(result, {
    participants: ['Ana'],
    assignments: { 0: { 0: 2 }, 1: {} },
    removed: [1]
  })
})

test('pruneBlankParticipants re-indexes rows after a blank row in the middle', () => {
  const result = pruneBlankParticipants(['Ana', '', 'Cy'], {
    0: { 0: 1, 1: 1, 2: 3 },
    1: { 2: 1 }
  })
  assert.deepEqual(result, {
    participants: ['Ana', 'Cy'],
    assignments: { 0: { 0: 1, 1: 3 }, 1: { 1: 1 } },
    removed: [1]
  })
})

test('pruneBlankParticipants handles several blank rows', () => {
  const result = pruneBlankParticipants(['', 'Ana', '', 'Ben'], {
    0: { 0: 4, 1: 1, 3: 2 }
  })
  assert.deepEqual(result, {
    participants: ['Ana', 'Ben'],
    assignments: { 0: { 0: 1, 1: 2 } },
    removed: [0, 2]
  })
})

test('pruneBlankParticipants keeps one empty row when all rows are blank', () => {
  const result = pruneBlankParticipants(['', '  '], {
    0: { 0: 1, 1: 2 },
    1: { 1: 1 }
  })
  assert.deepEqual(result, {
    participants: [''],
    assignments: { 0: {}, 1: {} },
    removed: [0, 1]
  })
})

test('pruneBlankParticipants changes nothing when no row is blank', () => {
  const result = pruneBlankParticipants(['Ana', 'Ben'], { 0: { 0: 1, 1: 1 } })
  assert.deepEqual(result, {
    participants: ['Ana', 'Ben'],
    assignments: { 0: { 0: 1, 1: 1 } },
    removed: []
  })
})

test('pruneBlankParticipants treats a whitespace-only name as blank', () => {
  const result = pruneBlankParticipants(['Ana', ' \t '], { 0: { 0: 1, 1: 1 } })
  assert.deepEqual(result, {
    participants: ['Ana'],
    assignments: { 0: { 0: 1 } },
    removed: [1]
  })
})

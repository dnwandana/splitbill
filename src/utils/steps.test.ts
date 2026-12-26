import test from 'node:test'
import assert from 'node:assert/strict'
import { displayProgress, previousStep, resolveStep, stepNumber } from './steps.ts'
import type { BillFacts, Step } from './steps.ts'

const NOTHING: BillFacts = {
  hasPhoto: false,
  isManual: false,
  isStarted: false,
  peopleCount: 0,
  isRead: false,
  receiptIsValid: false,
  allAssigned: false
}
const FULL: BillFacts = {
  hasPhoto: true,
  isManual: false,
  isStarted: true,
  peopleCount: 3,
  isRead: true,
  receiptIsValid: true,
  allAssigned: true
}
const MANUAL: BillFacts = { ...FULL, hasPhoto: false, isManual: true }
const STEPS: Step[] = ['start', 'photo', 'people', 'review', 'assign', 'results']

test('resolveStep: with no bill, each step gives the start page', () => {
  for (const step of STEPS) assert.equal(resolveStep(step, NOTHING), 'start')
})

test('resolveStep: with a full bill, each step gives itself', () => {
  for (const step of STEPS) assert.equal(resolveStep(step, FULL), step)
})

test('resolveStep: an unknown value gives the start page', () => {
  for (const value of [undefined, null, '', 'Photo', 'toString', 3, ['photo']]) {
    assert.equal(resolveStep(value, FULL), 'start', String(value))
  }
})

test('resolveStep: a missing condition gives the last step that is open', () => {
  const cases: [Partial<BillFacts>, Step][] = [
    [{ isStarted: false }, 'photo'],
    [{ peopleCount: 0 }, 'people'],
    [{ isRead: false }, 'people'],
    [{ receiptIsValid: false }, 'review'],
    [{ allAssigned: false }, 'assign']
  ]
  for (const [change, expected] of cases) {
    assert.equal(
      resolveStep('results', { ...FULL, ...change }),
      expected,
      JSON.stringify(change)
    )
  }
})

test('resolveStep never goes past the requested step', () => {
  assert.equal(resolveStep('people', FULL), 'people')
  assert.equal(resolveStep('start', FULL), 'start')
})

test('resolveStep: manual entry has no photo step', () => {
  assert.equal(resolveStep('photo', MANUAL), 'start')
  assert.equal(resolveStep('people', MANUAL), 'people')
  assert.equal(resolveStep('results', MANUAL), 'results')
  assert.equal(resolveStep('review', { ...MANUAL, peopleCount: 0 }), 'people')
})

test('stepNumber counts from photo to results', () => {
  assert.deepEqual(STEPS.map(stepNumber), [null, 1, 2, 3, 4, 5])
})

test('photo progress counts Photo through Results', () => {
  assert.deepEqual(
    STEPS.map((step) => displayProgress(step, false)),
    [
      null,
      { current: 1, total: 5 },
      { current: 2, total: 5 },
      { current: 3, total: 5 },
      { current: 4, total: 5 },
      { current: 5, total: 5 }
    ]
  )
})

test('manual progress starts with People and omits Photo', () => {
  assert.deepEqual(
    STEPS.map((step) => displayProgress(step, true)),
    [
      null,
      null,
      { current: 1, total: 4 },
      { current: 2, total: 4 },
      { current: 3, total: 4 },
      { current: 4, total: 4 }
    ]
  )
})

test('previousStep goes one step back', () => {
  const back = (isManual: boolean) =>
    STEPS.map((step) => previousStep(step, isManual))
  assert.deepEqual(back(false), [
    'start',
    'start',
    'photo',
    'people',
    'review',
    'assign'
  ])
  assert.equal(previousStep('people', true), 'start')
  assert.equal(previousStep('review', true), 'people')
})

export type Step = 'start' | 'photo' | 'people' | 'review' | 'assign' | 'results'

export interface BillFacts {
  hasPhoto: boolean
  isManual: boolean
  /** The parse is not idle, or the entry is by hand. */
  isStarted: boolean
  peopleCount: number
  /** A receipt exists, and the parse is done or the entry is by hand. */
  isRead: boolean
  receiptIsValid: boolean
  allAssigned: boolean
}

const STEPS: readonly Step[] = ['start', 'photo', 'people', 'review', 'assign', 'results']

// Manual entry has no photo, so `people` does not need the conditions of `photo`.
const canReview = (facts: BillFacts) => facts.isStarted && facts.peopleCount > 0 && facts.isRead
const canAssign = (facts: BillFacts) => canReview(facts) && facts.receiptIsValid

const IS_OPEN: Record<Step, (facts: BillFacts) => boolean> = {
  start: () => true,
  photo: (facts) => facts.hasPhoto,
  people: (facts) => facts.isStarted,
  review: canReview,
  assign: canAssign,
  results: (facts) => canAssign(facts) && facts.allAssigned
}

/** Returns the requested step, or the last step before it whose conditions are true. */
export function resolveStep(requested: unknown, facts: BillFacts): Step {
  const last = STEPS.indexOf(requested as Step)
  return STEPS.slice(0, last + 1).findLast((step) => IS_OPEN[step](facts)) ?? 'start'
}

/** Returns the number of the step, from 1 (photo), or null for the start page. */
export function stepNumber(step: Step): number | null {
  return STEPS.indexOf(step) || null
}

/** Returns the position of the step in the visible sequence, or null before it. */
export function displayProgress(
  step: Step,
  isManual: boolean
): { current: number, total: number } | null {
  const first = STEPS.indexOf(isManual ? 'people' : 'photo')
  const index = STEPS.indexOf(step)
  if (index < first) return null
  return { current: index - first + 1, total: STEPS.length - first }
}

/** Returns the step that Back opens. */
export function previousStep(step: Step, isManual: boolean): Step {
  if (isManual && step === 'people') return 'start'
  return STEPS[STEPS.indexOf(step) - 1] ?? 'start'
}

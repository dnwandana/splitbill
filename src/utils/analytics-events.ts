import type { ParseFailureReason } from './parse-error.ts'

export type SecondsRange = '0-5' | '6-10' | '11-20' | '21+'
export type ItemsRange = '1-5' | '6-10' | '11-20' | '21+'
export type PeopleRange = '1-2' | '3-4' | '5-8' | '9+'

// The data holds only fixed values. Thus no name, item, amount, or file name can go to Umami.
export type AnalyticsEvent =
  | { name: 'photo-selected'; data: { source: 'camera' | 'file' } }
  | { name: 'manual-started' }
  | { name: 'parse-success'; data: { seconds: SecondsRange; items: ItemsRange } }
  | { name: 'parse-failed'; data: { reason: ParseFailureReason } }
  | { name: 'people-done'; data: { people: PeopleRange } }
  | { name: 'review-done'; data: { edited: 'yes' | 'no' } }
  | { name: 'assign-done' }
  | {
      name: 'split-shared'
      data: { method: 'sheet' | 'copy'; target: 'everyone' | 'person' }
    }
  | { name: 'split-restarted' }

export function secondsRange(value: number): SecondsRange {
  // The measured time has a fraction.
  const seconds = Math.round(value)
  if (seconds <= 5) return '0-5'
  if (seconds <= 10) return '6-10'
  if (seconds <= 20) return '11-20'
  return '21+'
}

export function itemsRange(value: number): ItemsRange {
  if (value <= 5) return '1-5'
  if (value <= 10) return '6-10'
  if (value <= 20) return '11-20'
  return '21+'
}

export function peopleRange(value: number): PeopleRange {
  if (value <= 2) return '1-2'
  if (value <= 4) return '3-4'
  if (value <= 8) return '5-8'
  return '9+'
}

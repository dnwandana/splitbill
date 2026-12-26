import test from 'node:test'
import assert from 'node:assert/strict'
import { createAnalytics } from './analytics.ts'
import type { AnalyticsEnv } from './analytics.ts'

function memoryStorage() {
  const map = new Map<string, string>()
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key)
  } as unknown as Storage
  return { map, storage }
}
function setup(over: Partial<AnalyticsEnv> = {}) {
  const { map, storage } = memoryStorage()
  const sent: [string, Record<string, string> | undefined][] = []
  const analytics = createAnalytics({
    storage: () => storage,
    doNotTrack: () => false,
    globalPrivacyControl: () => false,
    send: () => (name, data) => void sent.push([name, data]),
    search: () => '',
    ...over
  })
  return { analytics, map, sent }
}
const EVENT = { name: 'assign-done' } as const
const TYPES = ['event', 'performance', 'identify', 'error']
const PAYLOAD = { url: 'https://splitbill.wandana.dev/' }
const SIGNALS: Partial<AnalyticsEnv>[] = [
  { doNotTrack: () => true },
  { globalPrivacyControl: () => true }
]

test('events wait for ready(), and then go out in order', () => {
  const { analytics, sent } = setup()
  analytics.track({ name: 'manual-started' })
  analytics.track({ name: 'people-done', data: { people: '3-4' } })
  assert.deepEqual(sent, [])
  analytics.ready()
  const queued = [['manual-started', undefined], ['people-done', { people: '3-4' }]]
  assert.deepEqual(sent, queued)
  analytics.track(EVENT)
  assert.deepEqual(sent, [...queued, ['assign-done', undefined]])
  analytics.ready()
  assert.equal(sent.length, 3)
})

test('the queue holds 20 events', () => {
  const { analytics, sent } = setup()
  for (let i = 0; i < 25; i++) analytics.track(EVENT)
  analytics.ready()
  assert.equal(sent.length, 20)
})

test('the queue goes away when counting is off', () => {
  const { analytics, sent } = setup()
  analytics.track(EVENT)
  analytics.setCounting(false)
  analytics.setCounting(true)
  analytics.ready()
  assert.deepEqual(sent, [])
})

test('Off in a different tab stops the queue and the next events', () => {
  const { analytics, map, sent } = setup()
  analytics.track(EVENT)
  map.set('umami.disabled', '1')
  analytics.ready()
  analytics.track(EVENT)
  assert.deepEqual(sent, [])
})

test('Off writes 1, and On removes the key', () => {
  const { analytics, map } = setup()
  assert.equal(analytics.setCounting(false), 'saved')
  assert.deepEqual([...map], [['umami.disabled', '1']])
  assert.equal(analytics.state(), 'off')
  assert.equal(analytics.setCounting(true), 'saved')
  assert.equal(map.size, 0)
  assert.equal(analytics.state(), 'on')
})

test('Do Not Track and Global Privacy Control win', () => {
  for (const signal of SIGNALS) {
    const { analytics, sent } = setup(signal)
    assert.equal(analytics.state(), 'browser')
    analytics.setCounting(true)
    assert.equal(analytics.state(), 'browser')
    analytics.track(EVENT)
    analytics.ready()
    analytics.track(EVENT)
    assert.deepEqual(sent, [])
  }
})

test('beforeSend returns null for each type when counting is not permitted', () => {
  const off = setup()
  off.analytics.setCounting(false)
  for (const { analytics } of [...SIGNALS.map(signal => setup(signal)), off]) {
    for (const type of TYPES) assert.equal(analytics.beforeSend(type, PAYLOAD), null, type)
  }
})

test('beforeSend filters a page view when counting is on', () => {
  const { analytics } = setup({ search: () => '?utm_source=chat&x=1' })
  assert.equal(
    analytics.beforeSend('event', PAYLOAD)?.url,
    'https://splitbill.wandana.dev/?utm_source=chat'
  )
  assert.deepEqual(analytics.beforeSend('performance', PAYLOAD), PAYLOAD)
})

test('blocked storage keeps Off for this visit', () => {
  const fail = () => {
    throw new Error('blocked')
  }
  const broken = { getItem: fail, setItem: fail, removeItem: fail } as unknown as Storage
  for (const storage of [() => null, fail, () => broken]) {
    const { analytics, sent } = setup({ storage })
    assert.equal(analytics.state(), 'on')
    assert.equal(analytics.setCounting(false), 'visit-only')
    assert.equal(analytics.state(), 'off')
    assert.equal(analytics.beforeSend('event', PAYLOAD), null)
    analytics.track(EVENT)
    analytics.ready()
    analytics.track(EVENT)
    assert.deepEqual(sent, [])
    analytics.setCounting(true)
    assert.equal(analytics.state(), 'on')
  }
})

test('track never throws', () => {
  const fail = () => {
    throw new Error('blocked')
  }
  for (const send of [() => null, fail, () => fail]) {
    const { analytics } = setup({ send })
    assert.doesNotThrow(() => {
      analytics.track(EVENT)
      analytics.ready()
      analytics.track(EVENT)
    })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { CONSENT_KEY, DISABLED_KEY, createAnalytics } from './analytics.ts'
import type { AnalyticsEnv } from './analytics.ts'

type Entries = [string, string][]
const YES: Entries = [['splitbill.consent', 'yes']]
const OFF: Entries = [['umami.disabled', '1']]
const fail = () => {
  throw new Error('blocked')
}

function memoryStorage(entries: Entries = []) {
  const map = new Map<string, string>(entries)
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key)
  } as unknown as Storage
  return { map, storage }
}
function setup(over: Partial<AnalyticsEnv> = {}, entries: Entries = [], methods: Partial<Storage> = {}) {
  const { map, storage } = memoryStorage(entries)
  const working = { ...storage, ...methods } as Storage
  const sent: [string, Record<string, string> | undefined][] = []
  const enabled = { count: 0 }
  const analytics = createAnalytics({
    onEnable: () => void enabled.count++,
    storage: () => working,
    send: () => (name, data) => void sent.push([name, data]),
    search: () => '',
    ...over
  })
  return { analytics, map, sent, enabled }
}
const EVENT = { name: 'assign-done' } as const
const TYPES = ['event', 'performance', 'identify', 'error']
const PAYLOAD = { url: 'https://splitbill.wandana.dev/' }

test('events wait for ready(), and then go out in order', () => {
  const { analytics, sent } = setup({}, YES)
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

test('the queue goes away after No', () => {
  const { analytics, sent } = setup()
  analytics.track(EVENT)
  analytics.answer('no')
  analytics.answer('yes')
  analytics.ready()
  assert.deepEqual(sent, [])
})

test('No in a different tab stops the queue and the next events', () => {
  const { analytics, map, sent } = setup({}, YES)
  analytics.track(EVENT)
  map.set('umami.disabled', '1')
  analytics.ready()
  analytics.track(EVENT)
  assert.deepEqual(sent, [])
  // The tab also deleted its earlier events, so a new "Yes" does not send them.
  map.delete('umami.disabled')
  analytics.sync('storage')
  assert.deepEqual(sent, [])
})

test('an event after No in a different tab empties the queue', () => {
  const { analytics, map, sent } = setup({}, YES)
  analytics.track(EVENT)
  map.set('umami.disabled', '1')
  analytics.track(EVENT)
  map.delete('umami.disabled')
  analytics.ready()
  assert.deepEqual(sent, [])
})

test('ready() before the answer keeps the queue for Yes', () => {
  const { analytics, sent } = setup()
  analytics.track(EVENT)
  analytics.ready()
  assert.deepEqual(sent, [])
  analytics.answer('yes')
  assert.deepEqual(sent, [['assign-done', undefined]])
})

test('beforeSend returns null for each type in each state except yes', () => {
  for (const { analytics } of [setup(), setup({}, OFF), setup({ storage: () => null }, YES)]) {
    for (const type of TYPES) assert.equal(analytics.beforeSend(type, PAYLOAD), null, type)
  }
})

test('beforeSend filters a page view in the state yes', () => {
  const { analytics } = setup({ search: () => '?utm_source=chat&x=1' }, YES)
  assert.equal(
    analytics.beforeSend('event', PAYLOAD)?.url,
    'https://splitbill.wandana.dev/?utm_source=chat'
  )
  assert.deepEqual(analytics.beforeSend('performance', PAYLOAD), PAYLOAD)
})

test('track never throws', () => {
  for (const send of [() => null, fail, () => fail]) {
    const { analytics } = setup({ send }, YES)
    assert.doesNotThrow(() => {
      analytics.track(EVENT)
      analytics.ready()
      analytics.track(EVENT)
    })
  }
})

test('the stored values give the state', () => {
  assert.equal(CONSENT_KEY, 'splitbill.consent')
  assert.equal(DISABLED_KEY, 'umami.disabled')
  const cases: [Entries, string][] = [
    [[], 'ask'],
    [YES, 'yes'],
    [OFF, 'no'],
    [[...YES, ...OFF], 'no'],
    [[['umami.disabled', 'x']], 'no'],
    [[['umami.disabled', '']], 'ask'],
    [[['splitbill.consent', 'YES']], 'ask'],
    [[['splitbill.consent', '1']], 'ask']
  ]
  for (const [entries, state] of cases)
    assert.equal(setup({}, entries).analytics.state(), state, JSON.stringify(entries))
})

test('each answer writes its key first, and then removes the other key', () => {
  const calls: string[] = []
  const { map, storage } = memoryStorage(OFF)
  const analytics = createAnalytics({
    storage: () =>
      ({
        getItem: (key: string) => storage.getItem(key),
        setItem: (key: string, value: string) => {
          calls.push(`set ${key}`)
          storage.setItem(key, value)
        },
        removeItem: (key: string) => {
          calls.push(`remove ${key}`)
          storage.removeItem(key)
        }
      }) as unknown as Storage,
    send: () => null,
    search: () => ''
  })
  assert.equal(analytics.answer('yes'), 'saved')
  assert.deepEqual([...map], YES)
  assert.equal(analytics.state(), 'yes')
  assert.equal(analytics.answer('no'), 'saved')
  assert.deepEqual([...map], OFF)
  assert.equal(analytics.state(), 'no')
  assert.deepEqual(calls, [
    'set splitbill.consent',
    'remove umami.disabled',
    'set umami.disabled',
    'remove splitbill.consent'
  ])
})

test('a failed Yes gives no for this visit', () => {
  const failedWrite = setup({}, [], { setItem: fail })
  assert.equal(failedWrite.analytics.answer('yes'), 'visit-only')
  assert.equal(failedWrite.analytics.state(), 'no')
  assert.equal(failedWrite.enabled.count, 0)

  const failedRemoval = setup({}, OFF, { removeItem: fail })
  assert.equal(failedRemoval.analytics.answer('yes'), 'visit-only')
  failedRemoval.map.delete('umami.disabled')
  assert.equal(failedRemoval.analytics.state(), 'no')
  assert.equal(failedRemoval.enabled.count, 0)
})

test('a failed write of No still removes an old Yes, and only a storage event drops the answer', () => {
  const { analytics, map } = setup({}, YES, { setItem: fail })
  assert.equal(analytics.answer('no'), 'visit-only')
  assert.equal(map.size, 0)
  assert.equal(analytics.state(), 'no')
  assert.equal(analytics.sync('mount'), 'no')
  assert.equal(analytics.sync('pageshow'), 'no')
  assert.equal(analytics.sync('storage'), 'ask')
})

test('No is saved when only the removal of an old Yes fails', () => {
  const { analytics } = setup({}, YES, { removeItem: fail })
  assert.equal(analytics.answer('no'), 'saved')
  assert.equal(analytics.state(), 'no')
})

test('blocked storage sends nothing, also after Yes', () => {
  const broken = { getItem: fail, setItem: fail, removeItem: fail } as unknown as Storage
  for (const storage of [() => null, fail, () => broken]) {
    const { analytics, sent, enabled } = setup({ storage })
    assert.equal(analytics.state(), 'blocked')
    analytics.track(EVENT)
    for (const answer of ['yes', 'no'] as const) {
      assert.equal(analytics.answer(answer), 'visit-only')
      assert.equal(analytics.state(), 'blocked')
    }
    analytics.track(EVENT)
    analytics.ready()
    assert.equal(analytics.beforeSend('event', PAYLOAD), null)
    assert.deepEqual(sent, [])
    assert.equal(enabled.count, 0)
  }
})

test('the first 20 events wait for the answer, and Yes sends them', () => {
  const { analytics, sent } = setup()
  for (let i = 0; i < 20; i++) analytics.track(EVENT)
  for (let i = 0; i < 5; i++) analytics.track({ name: 'manual-started' })
  assert.deepEqual(sent, [])
  analytics.answer('yes')
  assert.deepEqual(sent, [])
  analytics.ready()
  assert.deepEqual(sent, Array.from({ length: 20 }, () => ['assign-done', undefined]))
})

test('Yes calls onEnable, and the other states do not', () => {
  const { analytics, enabled } = setup()
  analytics.sync('mount')
  analytics.answer('no')
  assert.equal(enabled.count, 0)
  analytics.answer('yes')
  assert.equal(enabled.count, 1)
  analytics.sync('pageshow')
  assert.equal(enabled.count, 2)
})

test('No from a different tab empties the queue', () => {
  const { analytics, map, sent } = setup()
  analytics.track(EVENT)
  map.set('umami.disabled', '1')
  assert.equal(analytics.sync('storage'), 'no')
  map.delete('umami.disabled')
  map.set('splitbill.consent', 'yes')
  assert.equal(analytics.sync('storage'), 'yes')
  analytics.ready()
  assert.deepEqual(sent, [])
})

test('Yes from a different tab sends the queue at once when the tracker is ready', () => {
  const { analytics, map, sent, enabled } = setup({}, YES)
  analytics.ready()
  map.clear()
  assert.equal(analytics.sync('storage'), 'ask')
  analytics.track(EVENT)
  assert.deepEqual(sent, [])
  map.set('splitbill.consent', 'yes')
  assert.equal(analytics.sync('storage'), 'yes')
  assert.deepEqual(sent, [['assign-done', undefined]])
  assert.equal(enabled.count, 1)
})

test('the first page view uses the saved tags, and later page views use the live query', () => {
  let query = '?utm_source=chat&x=1'
  const { analytics } = setup({ search: () => query })
  query = '?step=people'
  assert.equal(analytics.beforeSend('event', PAYLOAD), null)
  analytics.answer('yes')
  const named = { ...PAYLOAD, name: 'assign-done' }
  assert.deepEqual(analytics.beforeSend('event', named), named)
  assert.deepEqual(analytics.beforeSend('performance', PAYLOAD), PAYLOAD)
  assert.equal(analytics.beforeSend('event', PAYLOAD)?.url, `${PAYLOAD.url}?utm_source=chat`)
  assert.equal(analytics.beforeSend('event', PAYLOAD)?.url, PAYLOAD.url)
  query = '?utm_source=mail'
  assert.equal(analytics.beforeSend('event', PAYLOAD)?.url, `${PAYLOAD.url}?utm_source=mail`)
})

test('No deletes the saved tags, also when the URL still has them', () => {
  const search = () => '?utm_source=chat'
  const answered = setup({ search })
  answered.analytics.answer('no')
  const stored = setup({ search }, OFF)
  for (const { analytics } of [answered, stored]) {
    analytics.answer('yes')
    assert.equal(analytics.beforeSend('event', PAYLOAD)?.url, PAYLOAD.url)
  }
})

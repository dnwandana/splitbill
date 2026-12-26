import test from 'node:test'
import assert from 'node:assert/strict'
import { filterPayload } from './umami-filter.ts'

const SITE = 'https://splitbill.wandana.dev/'
const url = (search: string) => filterPayload('event', { url: SITE }, search).url

test('filterPayload puts only the permitted campaign tags back', () => {
  assert.equal(url('?utm_source=chat&step=people&name=Ana'), `${SITE}?utm_source=chat`)
  assert.equal(
    url('?utm_content=e&utm_term=d&utm_campaign=c&utm_medium=b&utm_source=a'),
    `${SITE}?utm_source=a&utm_medium=b&utm_campaign=c&utm_term=d&utm_content=e`
  )
  assert.equal(url('?googsrc=ai-uk'), `${SITE}?googsrc=ai-uk`)
  assert.equal(url('?googsrc=other'), SITE)
})

test('filterPayload drops a value that is not a short plain tag', () => {
  for (const value of ['ana%40example.com', 'two%20words', 'https%3A%2F%2Fa.b', 'x'.repeat(65), ''])
    assert.equal(url(`?utm_source=${value}`), SITE)
  assert.equal(url(`?utm_source=${'x'.repeat(64)}`), `${SITE}?utm_source=${'x'.repeat(64)}`)
  assert.equal(url('?utm_source=a~b'), `${SITE}?utm_source=a~b`)
})

test('filterPayload changes page views only, and it does not throw', () => {
  const named = { url: SITE, name: 'assign-done' }
  assert.deepEqual(filterPayload('event', named, '?utm_source=chat'), named)
  assert.deepEqual(filterPayload('performance', { url: SITE }, '?utm_source=chat'), { url: SITE })
  assert.deepEqual(filterPayload('event', { url: '::' }, '?utm_source=chat'), { url: '::' })
  assert.deepEqual(filterPayload('event', {}, '?utm_source=chat'), {})
})

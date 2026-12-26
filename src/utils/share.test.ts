import test from 'node:test'
import assert from 'node:assert/strict'
import { copyText, shareText } from './share.ts'

type Nav = Pick<Navigator, 'share' | 'clipboard'>

// `fail` holds the error name for each function that must reject
function fakeNav(fail: { share?: string; copy?: string } = {}) {
  const calls: string[] = []
  const run = (label: string, name?: string) => {
    calls.push(label)
    if (name) return Promise.reject(new DOMException('no', name))
    return Promise.resolve()
  }
  const nav = {
    share: (data: ShareData) => run(`share ${data.text}`, fail.share),
    clipboard: { writeText: (text: string) => run(`copy ${text}`, fail.copy) }
  } as unknown as Nav
  return { nav, calls }
}

test('shareText uses the share sheet and does not copy', async () => {
  const { nav, calls } = fakeNav()
  assert.equal(await shareText('Hi', nav), 'sheet')
  assert.deepEqual(calls, ['share Hi'])
})

test('shareText: a closed or an open sheet gives cancelled and copies nothing', async () => {
  for (const name of ['AbortError', 'InvalidStateError']) {
    const { nav, calls } = fakeNav({ share: name })
    assert.equal(await shareText('Hi', nav), 'cancelled', name)
    assert.deepEqual(calls, ['share Hi'], name)
  }
})

test('shareText copies after another share error', async () => {
  const { nav, calls } = fakeNav({ share: 'NotAllowedError' })
  assert.equal(await shareText('Hi', nav), 'copy')
  assert.deepEqual(calls, ['share Hi', 'copy Hi'])
})

test('shareText copies when the browser has no share sheet', async () => {
  const { nav } = fakeNav()
  const noShare = { clipboard: nav.clipboard } as unknown as Nav
  assert.equal(await shareText('Hi', noShare), 'copy')
})

test('shareText gives failed when the share and the copy fail', async () => {
  const { nav } = fakeNav({ share: 'DataError', copy: 'NotAllowedError' })
  assert.equal(await shareText('Hi', nav), 'failed')
  // a page without HTTPS has no share and no clipboard
  assert.equal(await shareText('Hi', {} as unknown as Nav), 'failed')
})

test('copyText gives copy or failed, and never rejects', async () => {
  assert.equal(await copyText('Hi', fakeNav().nav), 'copy')
  assert.equal(
    await copyText('Hi', fakeNav({ copy: 'NotAllowedError' }).nav),
    'failed'
  )
  assert.equal(await copyText('Hi', {} as unknown as Nav), 'failed')
})

test('a late share failure cannot copy a replaced bill', async () => {
  const { nav, calls } = fakeNav({ share: 'DataError' })
  let current = true
  const pending = shareText('Hi', nav, () => current)
  current = false
  assert.equal(await pending, 'cancelled')
  assert.deepEqual(calls, ['share Hi'])
})

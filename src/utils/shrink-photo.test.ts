import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPhoto, fitPhoto } from './shrink-photo.ts'

const MAX = 25 * 1024 * 1024

test('checkPhoto accepts JPEG, PNG, and WebP up to 25 MB', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(checkPhoto({ type, size: MAX }), null, type)
  }
})

test('checkPhoto rejects another type', () => {
  for (const type of ['image/heic', 'image/gif', 'image/svg+xml', 'application/pdf', '']) {
    assert.equal(checkPhoto({ type, size: 1000 }), 'type', type)
  }
})

test('checkPhoto rejects a file above 25 MB, and checks the type first', () => {
  assert.equal(checkPhoto({ type: 'image/jpeg', size: MAX + 1 }), 'size')
  assert.equal(checkPhoto({ type: 'image/heic', size: MAX + 1 }), 'type')
})

test('fitPhoto never scales up', () => {
  assert.deepEqual(fitPhoto(800, 600), { width: 800, height: 600 })
  assert.deepEqual(fitPhoto(2000, 2000), { width: 2000, height: 2000 })
  assert.deepEqual(fitPhoto(4096, 900), { width: 4096, height: 900 })
})

test('fitPhoto keeps 4 megapixels or less', () => {
  assert.deepEqual(fitPhoto(4000, 3000), { width: 2309, height: 1732 })
  assert.deepEqual(fitPhoto(3000, 4000), { width: 1732, height: 2309 })
})

test('fitPhoto keeps a long, narrow receipt sharp', () => {
  assert.deepEqual(fitPhoto(900, 8192), { width: 450, height: 4096 })
})

test('fitPhoto respects both limits, the ratio, and a minimum of 1 px', () => {
  for (const [width, height] of [
    [8064, 6048],
    [12000, 9000],
    [5000, 1000],
    [1000, 5001],
    [1, 20000]
  ] as const) {
    const fit = fitPhoto(width, height)
    const label = `${width} x ${height}`
    assert.ok(fit.width * fit.height <= 4_000_000, label)
    assert.ok(Math.max(fit.width, fit.height) <= 4096, label)
    assert.ok(Math.min(fit.width, fit.height) >= 1, label)
    assert.ok(Number.isInteger(fit.width) && Number.isInteger(fit.height), label)
    // one pixel of rounding on each side
    assert.ok(
      Math.abs(fit.width * height - fit.height * width) <= width + height ||
        fit.width === 1,
      label
    )
  }
})

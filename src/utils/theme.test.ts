import test from 'node:test'
import assert from 'node:assert/strict'
import { THEME_KEY, THEME_SCRIPT, applyTheme, parseTheme, readTheme, writeTheme } from './theme.ts'
import type { ThemeChoice } from './theme.ts'

function memoryStorage(start?: string) {
  const map = new Map<string, string>()
  if (start !== undefined) map.set(THEME_KEY, start)
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key)
  } as unknown as Storage
  return { map, storage }
}
const fail = () => {
  throw new Error('blocked')
}
const INVALID = ['system', 'DARK', ' dark', 'dark" x="', '']

test('the key is splitbill.theme', () => {
  assert.equal(THEME_KEY, 'splitbill.theme')
})

test('only light and dark are valid', () => {
  assert.equal(parseTheme('light'), 'light')
  assert.equal(parseTheme('dark'), 'dark')
  for (const value of [...INVALID, null, undefined, 1, true, {}, ['dark']]) {
    assert.equal(parseTheme(value), 'system', String(value))
  }
})

test('the default is System', () => {
  assert.equal(readTheme(() => memoryStorage().storage), 'system')
})

test('a read gives the stored choice, and System for each other value', () => {
  assert.equal(readTheme(() => memoryStorage('light').storage), 'light')
  assert.equal(readTheme(() => memoryStorage('dark').storage), 'dark')
  for (const value of INVALID) {
    assert.equal(readTheme(() => memoryStorage(value).storage), 'system', value)
  }
})

test('a storage that is blocked on read gives System', () => {
  const broken = { getItem: fail, setItem: fail, removeItem: fail } as unknown as Storage
  for (const storage of [() => null, fail, () => broken]) {
    assert.equal(readTheme(storage), 'system')
  }
})

test('Light and Dark write the key, and System removes it', () => {
  const { map, storage } = memoryStorage()
  assert.equal(writeTheme(() => storage, 'light'), 'saved')
  assert.deepEqual([...map], [['splitbill.theme', 'light']])
  assert.equal(writeTheme(() => storage, 'dark'), 'saved')
  assert.deepEqual([...map], [['splitbill.theme', 'dark']])
  assert.equal(writeTheme(() => storage, 'system'), 'saved')
  assert.equal(map.size, 0)
  // System on an empty storage writes nothing.
  assert.equal(writeTheme(() => storage, 'system'), 'saved')
  assert.equal(map.size, 0)
})

test('a storage that reads but throws on write gives visit-only', () => {
  const { storage } = memoryStorage('light')
  const readOnly = { getItem: storage.getItem, setItem: fail, removeItem: fail } as unknown as Storage
  for (const choice of ['light', 'dark', 'system'] as ThemeChoice[]) {
    assert.equal(writeTheme(() => readOnly, choice), 'visit-only', choice)
  }
  assert.equal(readTheme(() => readOnly), 'light')
})

test('a storage that is null or throws gives visit-only', () => {
  for (const storage of [() => null, fail]) {
    assert.equal(writeTheme(storage, 'dark'), 'visit-only')
    assert.equal(writeTheme(storage, 'system'), 'visit-only')
  }
})

test('applyTheme sets the attribute for Light and Dark, and removes it for System', () => {
  const root = { dataset: {} as DOMStringMap }
  applyTheme(root, 'light')
  assert.deepEqual(root.dataset, { theme: 'light' })
  applyTheme(root, 'dark')
  assert.deepEqual(root.dataset, { theme: 'dark' })
  applyTheme(root, 'system')
  assert.equal('theme' in root.dataset, false)
  applyTheme(root, 'system')
  assert.equal('theme' in root.dataset, false)
})

// Runs the script text with a false localStorage and a false document.
function runScript(getItem: (key: string) => string | null, dataset: Record<string, string> = {}) {
  const keys: string[] = []
  const localStorage = {
    getItem(key: string) {
      keys.push(key)
      return getItem(key)
    }
  }
  const document = { documentElement: { dataset } }
  new Function('localStorage', 'document', THEME_SCRIPT)(localStorage, document)
  return { dataset, keys }
}

test('the head script sets the attribute only for light and dark', () => {
  assert.deepEqual(runScript(() => 'light').dataset, { theme: 'light' })
  assert.deepEqual(runScript(() => 'dark').dataset, { theme: 'dark' })
  for (const value of ['DARK', ' dark', 'dark" x="', '', null]) {
    assert.deepEqual(runScript(() => value).dataset, {}, String(value))
  }
  assert.deepEqual(runScript(fail).dataset, {})
})

test('the head script reads only the theme key', () => {
  assert.deepEqual(runScript(() => 'dark').keys, ['splitbill.theme'])
})

test('the head script is idempotent, and it does not remove a theme of this visit', () => {
  const { dataset } = runScript(() => 'dark')
  assert.deepEqual(runScript(() => 'dark', dataset).dataset, { theme: 'dark' })
  // Nuxt can run the script again after a choice that the storage did not keep.
  assert.deepEqual(runScript(() => null, { theme: 'light' }).dataset, { theme: 'light' })
  assert.deepEqual(runScript(fail, { theme: 'light' }).dataset, { theme: 'light' })
})

test('the head script text holds the key one time, and has no < character', () => {
  assert.equal(THEME_SCRIPT.includes('<'), false)
  assert.equal(THEME_SCRIPT.split(THEME_KEY).length, 2)
  assert.equal(THEME_SCRIPT.includes('\n'), false)
})

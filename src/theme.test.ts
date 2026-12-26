import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

type Tokens = Record<string, string>
const readAsset = (name: string) =>
  fs.readFileSync(path.join(process.cwd(), 'src/assets', name), 'utf8')
const css = readAsset('theme.css')

const LIGHT: Tokens = {
  background: '#e9e4da',
  card: '#fffdf8', popover: '#fffdf8',
  foreground: '#26221c', 'card-foreground': '#26221c', 'popover-foreground': '#26221c',
  'accent-foreground': '#26221c', 'secondary-foreground': '#26221c',
  'muted-foreground': '#6a6357',
  primary: '#a84a2d', 'primary-foreground': '#ffffff',
  border: '#bdb4a2', input: '#877d69',
  accent: '#f1ebdf', muted: '#f1ebdf', secondary: '#f1ebdf',
  destructive: '#9b2c1a', success: '#2f6a35', ring: '#26221c',
  'person-1-bg': '#d9e1e6', 'person-1-fg': '#35505f',
  'person-2-bg': '#ecd8cb', 'person-2-fg': '#7a4029',
  'person-3-bg': '#e4d8df', 'person-3-fg': '#6a4259',
  'person-4-bg': '#dfe1cb', 'person-4-fg': '#4f5626',
  'person-5-bg': '#eddfbd', 'person-5-fg': '#6b4e12',
  'person-6-bg': '#d3e2dc', 'person-6-fg': '#2c5a4e',
  'person-7-bg': '#dcdae6', 'person-7-fg': '#4b4768',
  'person-8-bg': '#e2dacd', 'person-8-fg': '#564a3a'
}
const DARK: Tokens = {
  background: '#171512',
  card: '#262320', popover: '#262320',
  foreground: '#ece6da', 'card-foreground': '#ece6da', 'popover-foreground': '#ece6da',
  'accent-foreground': '#ece6da', 'secondary-foreground': '#ece6da',
  'muted-foreground': '#a79f90',
  primary: '#e58a69', 'primary-foreground': '#1d120c',
  border: '#5a5347', input: '#857c6b',
  accent: '#332e29', muted: '#332e29', secondary: '#332e29',
  destructive: '#eea08d', success: '#9cc7a0', ring: '#ece6da',
  'person-1-bg': '#2f3c44', 'person-1-fg': '#b9cdd8',
  'person-2-bg': '#46332a', 'person-2-fg': '#e6b9a3',
  'person-3-bg': '#40323b', 'person-3-fg': '#d9b9cb',
  'person-4-bg': '#383a28', 'person-4-fg': '#cdd1a4',
  'person-5-bg': '#41361f', 'person-5-fg': '#e0c88f',
  'person-6-bg': '#2a3d38', 'person-6-fg': '#a9cfc3',
  'person-7-bg': '#363447', 'person-7-fg': '#c6c2e0',
  'person-8-bg': '#3b352c', 'person-8-fg': '#d3c6b2'
}

// Returns the hex tokens of the first `:root` block after `start`.
function rootTokens(start: number): Tokens {
  const open = css.indexOf('{', css.indexOf(':root', start))
  const block = css.slice(open, css.indexOf('}', open))
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!])
  )
}
const light = rootTokens(0)
const dark = rootTokens(css.indexOf('@media (prefers-color-scheme: dark)'))

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

test('theme.css has the exact tokens for light and dark', () => {
  assert.deepEqual(light, LIGHT)
  assert.deepEqual(dark, DARK)
})

const billBlock =
  css.match(/@media\s*\(prefers-color-scheme: light\)\s*\{\s*\.bill-view\s*\{([^}]*)\}/)?.[1] ?? ''
const billLight = {
  ...light,
  ...Object.fromEntries([...billBlock.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]))
}
test('bill views apply the table palette in light mode', () => {
  assert.equal(billLight.background, '#f6f2e6')
  assert.equal(billLight.card, '#fffef8')
  assert.equal(billLight.foreground, '#183c32')
  assert.equal(billLight['card-foreground'], '#183c32')
  assert.equal(billLight.primary, '#b43819')
  assert.equal(billLight['primary-foreground'], '#ffffff')
  assert.match(css, /\.bill-view h1\s*\{[^}]*font-family:\s*Georgia,[^}]*serif;/)
  for (const component of ['Bill/Start', 'StepShell']) {
    const vue = fs.readFileSync(path.join(process.cwd(), 'src/components', component + '.vue'), 'utf8')
    assert.match(vue, /<main\b[^>]*class="[^"]*\bbill-view\b/)
  }
})

for (const [scheme, tokens, personMinimum] of [
  ['light', light, 5.8],
  ['bill light', billLight, 5.8],
  // The spec rounds pair 2's contrast ratio from 6.698 to 6.7.
  ['dark', dark, 6.69],
  ['bill dark', dark, 6.69]
] as const) {
  const atLeast = (minimum: number, front: string, back: string) => {
    const ratio = contrast(tokens[front]!, tokens[back]!)
    assert.ok(ratio >= minimum, `${front} on ${back}: ${ratio.toFixed(2)}`)
  }

  test(`${scheme}: each text color has 4.5:1 or more`, () => {
    for (const back of ['background', 'card', 'accent']) {
      for (const front of ['foreground', 'muted-foreground', 'primary', 'destructive', 'success']) {
        atLeast(4.5, front, back)
      }
    }
    atLeast(4.5, 'primary-foreground', 'primary')
  })

  test(`${scheme}: control edges and the focus ring have 3:1 or more`, () => {
    for (const back of ['background', 'card', 'accent']) {
      atLeast(3, 'input', back)
      atLeast(3, 'ring', back)
    }
    // Check the switch thumb against both track colors.
    atLeast(3, 'card', 'input')
    atLeast(3, 'card', 'primary')
  })

  test(`${scheme}: each person pair has ${personMinimum}:1 or more`, () => {
    for (let n = 1; n <= 8; n++) atLeast(personMinimum, `person-${n}-fg`, `person-${n}-bg`)
  })
}

test('theme.css maps each token inline, and has no .dark class', () => {
  assert.ok(css.includes('@theme inline {'))
  assert.doesNotMatch(css, /@theme\s*\{/)
  for (const name of Object.keys(LIGHT)) {
    assert.ok(css.includes(`--color-${name}: var(--${name});`), name)
  }
  assert.doesNotMatch(css, /@custom-variant dark|\.dark\b|var\(--color-/)
  assert.match(css, /color-scheme: light dark;/)
})

test('theme.css has the variants that Reka UI needs', () => {
  for (const name of ['data-checked', 'data-unchecked', 'data-horizontal', 'data-vertical']) {
    assert.ok(css.includes(`@custom-variant ${name} {`), name)
  }
})

test('theme.css has the paper, 8 person tints, and the reduced motion rule', () => {
  assert.match(css, /@layer components \{[\s\S]*\.paper \{[^}]*mask: conic-gradient\(/)
  for (let n = 1; n <= 8; n++) assert.ok(css.includes(`.person-tint[data-person='${n}']`))
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'))
})

test('main.css imports Tailwind, the animations, and the theme first', () => {
  assert.ok(
    readAsset('main.css').startsWith(
      "@import 'tailwindcss';\n@import 'tw-animate-css';\n@import './theme.css';\n"
    )
  )
})

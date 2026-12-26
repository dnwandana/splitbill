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

const HEX = '#[0-9a-f]{6}'

// Returns the declarations of the first block that starts with `opener`.
function blockOf(opener: string): string {
  const at = css.indexOf(opener)
  assert.notEqual(at, -1, `theme.css has no ${opener}`)
  const open = at + opener.length
  return css.slice(open, css.indexOf('}', open))
}

// Returns the light value of each `--name: light-dark(#light, var(--dark-name));` line.
function lightTokens(block: string): Tokens {
  const pairs = [
    ...block.matchAll(
      new RegExp(`--([\\w-]+):\\s*light-dark\\((${HEX}),\\s*var\\(--dark-([\\w-]+)\\)\\);`, 'g')
    )
  ]
  for (const pair of pairs) assert.equal(pair[3], pair[1], `--${pair[1]} uses --dark-${pair[3]}`)
  return Object.fromEntries(pairs.map((pair) => [pair[1]!, pair[2]!]))
}

const rootBlock = blockOf(':root {')
const light = lightTokens(rootBlock)
const dark: Tokens = Object.fromEntries(
  [...rootBlock.matchAll(new RegExp(`--dark-([\\w-]+):\\s*(${HEX});`, 'g'))].map((m) => [m[1]!, m[2]!])
)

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

// The first `.bill-view {` block is the palette. `body:has(.bill-view) {` does not match.
const billTokens = lightTokens(blockOf('.bill-view {'))
const billLight = { ...light, ...billTokens }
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
  assert.equal(Object.keys(billTokens).length, 19)
  assert.match(css, /body:has\(\.bill-view\)\s*\{\s*background-color: light-dark\(#f6f2e6, var\(--dark-background\)\);\s*\}/)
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

// Returns the source files below `dir`, without the unit tests.
function sourceFiles(dir: string): string[] {
  return (fs.readdirSync(path.join(process.cwd(), dir), { recursive: true }) as string[])
    .map((name) => path.join(dir, name))
    .filter((file) => /\.(vue|ts|css)$/.test(file) && !file.endsWith('.test.ts'))
}
const readSource = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8')

test('the data-theme attribute forces a theme, and print uses the light colors', () => {
  const lightRule = css.search(/:root\[data-theme=["']light["']\]\s*\{\s*color-scheme: light;\s*\}/)
  const darkRule = css.search(/:root\[data-theme=["']dark["']\]\s*\{\s*color-scheme: dark;\s*\}/)
  const printRule = css.search(
    /@media print\s*\{\s*:root\[data-theme\]\s*\{\s*color-scheme: light;\s*\}\s*\}/
  )
  assert.notEqual(lightRule, -1)
  assert.notEqual(darkRule, -1)
  // The print rule has the same specificity, so it must come last.
  assert.ok(printRule > lightRule && printRule > darkRule)
  assert.equal(css.match(/color-scheme:/g)?.length, 4)
})

test('only theme.css sets color-scheme, and no source file reads the system theme', () => {
  assert.doesNotMatch(css, /prefers-color-scheme/)
  for (const file of sourceFiles('src/components')) {
    assert.doesNotMatch(readSource(file), /prefers-color-scheme/, file)
  }
  for (const file of sourceFiles('src')) {
    if (file === path.join('src/assets', 'theme.css')) continue
    assert.doesNotMatch(readSource(file), /(?<!prefers-)color-scheme/, file)
  }
})

test('the landing shadows are tokens of theme.css', () => {
  assert.ok(
    rootBlock.includes('--landing-dish-shadow: light-dark(rgb(53 27 16 / 0.18), rgb(0 0 0 / 0.35));')
  )
  assert.ok(
    rootBlock.includes('--landing-paper-shadow: light-dark(rgb(43 37 25 / 0.14), rgb(0 0 0 / 0.35));')
  )
  const start = readSource('src/components/Bill/Start.vue')
  assert.ok(start.includes('filter: drop-shadow(0 8px 10px var(--landing-dish-shadow));'))
  assert.ok(start.includes('filter: drop-shadow(4px 10px 14px var(--landing-paper-shadow));'))
  assert.equal(css.match(/light-dark\(/g)?.length, 35 + 19 + 1 + 2)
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

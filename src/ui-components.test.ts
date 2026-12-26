import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('package.json has the four UI packages with exact versions', () => {
  const pkg = JSON.parse(readRepoFile('package.json')) as {
    dependencies: Record<string, string>
    devDependencies: Record<string, string>
  }
  assert.equal(pkg.dependencies['reka-ui'], '2.12.0')
  assert.equal(pkg.dependencies.cn, '0.5.2')
  assert.equal(pkg.dependencies['@vueuse/core'], '14.4.0')
  assert.equal(pkg.dependencies['class-variance-authority'], '0.7.1')
  const all = { ...pkg.dependencies, ...pkg.devDependencies }
  for (const name of [
    '@lucide/vue',
    'shadcn-nuxt',
    'shadcn-vue',
    '@nuxtjs/color-mode',
    'vaul-vue'
  ]) {
    assert.equal(all[name], undefined, name)
  }
})

test('components.json uses the style reka-nova and the aliases of the project', () => {
  const config = JSON.parse(readRepoFile('components.json')) as {
    style: string
    tailwind: { css: string }
    aliases: Record<string, string>
  }
  assert.equal(config.style, 'reka-nova')
  assert.equal(config.tailwind.css, 'src/assets/main.css')
  assert.equal(config.aliases.ui, '@/components/ui')
  assert.equal(config.aliases.utils, '@/lib/utils')
})

test('nuxt.config.ts keeps ui/ out of the auto-import and covers the safe area', () => {
  const config = readRepoFile('nuxt.config.ts')
  assert.match(
    config,
    /components: \[\{ path: '~\/components', ignore: \['ui\/\*\*'\] \}\]/
  )
  assert.ok(
    config.includes(
      "viewport: 'width=device-width, initial-scale=1, viewport-fit=cover'"
    )
  )
})

const UI_DIR = path.join(process.cwd(), 'src/components/ui')
const ui = (relPath: string) => readRepoFile(`src/components/ui/${relPath}`)
const uiFiles = () =>
  fs.existsSync(UI_DIR)
    ? fs
        .readdirSync(UI_DIR, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.(vue|ts)$/.test(name))
    : []

test('ui: no file has a class or an import that the design forbids', () => {
  assert.ok(uiFiles().length > 0, 'src/components/ui has no files')
  const forbidden: [RegExp, string][] = [
    [/@lucide\/vue/, 'the icon package'],
    [/ring-ring\/\d/, 'a focus ring that is not solid'],
    [/\bring-3\b/, 'the default ring'],
    [/aria-invalid:ring/, 'an error ring that hides the focus ring'],
    [/-input\/\d/, 'an opacity on --input'],
    [/\bdark:/, 'a dark: class'],
    [/md:text-sm/, 'a small text in a field on wide screens'],
    [/border-border/, 'the edge of decoration on a control'],
    [/transition-all|translate-y-px|zoom-(in|out)|animate-accordion/, 'a movement'],
    [/@\/styles\//, 'an import path of the registry']
  ]
  for (const file of uiFiles()) {
    for (const [pattern, reason] of forbidden) {
      assert.doesNotMatch(ui(file), pattern, `${file} has ${reason}`)
    }
  }
})

const SOLID_RING =
  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

test('ui: each form control has the solid ring with an offset', () => {
  for (const file of [
    'button/index.ts',
    'input/Input.vue',
    'native-select/NativeSelect.vue',
    'switch/Switch.vue'
  ]) {
    assert.ok(ui(file).includes(SOLID_RING), file)
  }
})

test('ui: button sizes are 44 px or more, and outline has the control edge', () => {
  const button = ui('button/index.ts')
  assert.match(button, /default: 'min-h-11 /)
  assert.match(button, /sm: 'min-h-11 /)
  assert.match(button, /lg: 'min-h-\[50px\] /)
  assert.match(button, /icon: 'size-11'/)
  assert.doesNotMatch(button, /'?(xs|icon-xs|icon-sm|icon-lg)'?: '/)
  assert.match(button, /outline: 'border-input /)
})

test('ui: fields are 44 px high and use 16 px text at each width', () => {
  for (const file of ['input/Input.vue', 'native-select/NativeSelect.vue']) {
    assert.match(ui(file), /\bh-11\b/, file)
    assert.match(ui(file), /\btext-base\b/, file)
    assert.match(ui(file), /\bborder-input\b/, file)
    assert.doesNotMatch(ui(file), /\bh-[78]\b/, file)
  }
})

test('ui: the switch has a 44 px target and an edge color that is solid', () => {
  const source = ui('switch/Switch.vue')
  assert.match(source, /\bh-11\b/)
  assert.ok(source.includes('data-checked:before:bg-primary'))
  assert.ok(source.includes('data-unchecked:before:bg-input'))
})

test('ui: the toggle never hides the color of the person', () => {
  const toggle = ui('toggle/index.ts')
  assert.doesNotMatch(toggle, /\bbg-/)
  assert.doesNotMatch(toggle, /hover:/)
  assert.match(toggle, /data-\[state=off\]:text-muted-foreground/)
  assert.match(toggle, /data-\[state=on\]:border-current/)
  assert.match(toggle, /min-h-11 min-w-11/)
  assert.match(toggle, /rounded-full/)
  assert.match(toggle, /border-input/)
})

test('ui: the toggle group wraps, and has a space between its items', () => {
  assert.match(ui('toggle-group/ToggleGroup.vue'), /spacing: 2,/)
  assert.match(ui('toggle-group/ToggleGroup.vue'), /flex-wrap/)
  assert.doesNotMatch(ui('toggle-group/ToggleGroupItem.vue'), /spacing=0/)
})

test('ui: the triggers of the display components have the solid ring', () => {
  for (const file of ['toggle/index.ts', 'accordion/AccordionTrigger.vue']) {
    assert.ok(ui(file).includes(SOLID_RING), file)
  }
  assert.match(ui('accordion/AccordionTrigger.vue'), /min-h-11/)
})

test('ui: the accordion content does not cut a focus ring', () => {
  assert.doesNotMatch(ui('accordion/AccordionContent.vue'), /overflow-hidden/)
})

test('ui: the dialog closes with a 44 px button and scrolls on a low window', () => {
  const content = ui('dialog/DialogContent.vue')
  assert.match(content, /size="icon"/)
  assert.match(content, /max-h-\[calc\(100dvh-2rem\)\]/)
  assert.match(content, /overflow-y-auto/)
  assert.ok(content.includes('<span class="sr-only">Close</span>'))
  assert.ok(!uiFiles().includes('dialog/DialogScrollContent.vue'))
})

test('ui: the folders are the 13 components of the design', () => {
  assert.deepEqual(fs.readdirSync(UI_DIR).sort(), [
    'accordion',
    'alert',
    'button',
    'dialog',
    'field',
    'input',
    'label',
    'native-select',
    'progress',
    'separator',
    'switch',
    'toggle',
    'toggle-group'
  ])
})

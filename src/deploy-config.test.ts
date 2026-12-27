import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('nginx: the parse limit uses the prefix location /api/parse', () => {
  const conf = readRepoFile('nginx.conf')
  assert.match(conf, /^\s*location \/api\/parse \{/m)
  assert.doesNotMatch(conf, /location\s*=\s*\/api\/parse/)
  assert.doesNotMatch(conf, /location\s+\/api\/\s*\{/)
})

test('nginx: the parse location answers 429 when the edge limit trips', () => {
  const conf = readRepoFile('nginx.conf')
  assert.match(
    conf,
    /location \/api\/parse \{[^}]*limit_req_status 429;[^}]*\}/
  )
})

test('nginx: the body cap is 11m, above the app cap', () => {
  const conf = readRepoFile('nginx.conf')
  assert.match(conf, /client_max_body_size 11m;/)
})

test('nginx: both proxy locations overwrite X-Forwarded-For with $remote_addr', () => {
  const conf = readRepoFile('nginx.conf')
  assert.match(
    conf,
    /location \/api\/parse \{[^}]*proxy_set_header X-Forwarded-For \$remote_addr;[^}]*\}/
  )
  assert.match(
    conf,
    /location \/ \{[^}]*proxy_set_header X-Forwarded-For \$remote_addr;[^}]*\}/
  )
  assert.ok(!conf.includes('$proxy_add_x_forwarded_for'))
})

test('compose: TRUST_PROXY and the rate limits come from the env with defaults', () => {
  const compose = readRepoFile('docker-compose.yml')
  assert.ok(compose.includes('- TRUST_PROXY=${TRUST_PROXY:-true}'))
  assert.ok(compose.includes('- RATE_LIMIT_PER_MIN=${RATE_LIMIT_PER_MIN:-5}'))
  assert.ok(
    compose.includes('- RATE_LIMIT_PER_HOUR=${RATE_LIMIT_PER_HOUR:-20}')
  )
  assert.doesNotMatch(compose, /- TRUST_PROXY=true$/m)
})

// returns the lines of one compose service, up to the next service or top-level key
function composeService(yaml: string, name: string): string {
  const header = `\n  ${name}:\n`
  const start = yaml.indexOf(header)
  assert.notEqual(start, -1, `compose service ${name} is missing`)
  const rest = yaml.slice(start + header.length)
  const end = rest.search(/\n {0,2}\S/)
  return end === -1 ? rest : rest.slice(0, end)
}

test('compose: the splitbill service has a memory limit, a heap flag, and the in-flight cap', () => {
  const app = composeService(readRepoFile('docker-compose.yml'), 'splitbill')
  assert.match(app, /^ {4}mem_limit: 1g$/m)
  assert.ok(app.includes('- NODE_OPTIONS=--max-old-space-size=512'))
  assert.ok(app.includes('- PARSE_MAX_INFLIGHT=${PARSE_MAX_INFLIGHT:-3}'))
})

test('compose (local): the dev server binds to 127.0.0.1 only', () => {
  const local = readRepoFile('docker-compose.local.yml')
  assert.ok(local.includes("'127.0.0.1:3000:3000'"))
  assert.doesNotMatch(local, /['"]3000:3000['"]/)
})

test('.env.example documents PARSE_MAX_INFLIGHT and the TRUST_PROXY rules', () => {
  const env = readRepoFile('.env.example')
  assert.match(env, /^# PARSE_MAX_INFLIGHT=3$/m)
  assert.ok(env.includes('rightmost X-Forwarded-For entry'))
  assert.ok(env.includes('Do not set TRUST_PROXY=false behind nginx'))
})

const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://gateway.umami.is; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"

// Returns the body of each `location { ... }` block, with comments removed.
function nginxLocationBodies(conf: string): string[] {
  const text = conf.replace(/#.*$/gm, '')
  const bodies: string[] = []
  const opener = /\blocation\b[^{]*\{/g
  while (opener.exec(text) !== null) {
    let depth = 1
    let i = opener.lastIndex
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') depth--
      i++
    }
    bodies.push(text.slice(opener.lastIndex, i - 1))
  }
  return bodies
}

// Returns the 443 server block. Only that server sends the pages.
function nginxHttpsServer(conf: string): string {
  const start = conf.indexOf('listen 443')
  assert.notEqual(start, -1, 'nginx.conf has no 443 server')
  return conf.slice(start)
}

test('the app sends the 4 security headers for each path, in production only', () => {
  const config = readRepoFile('nuxt.config.ts')
  const block = config.slice(config.indexOf('$production:'))
  assert.match(
    block,
    /^\$production: \{\s*routeRules: \{\s*'\/\*\*': \{\s*headers: \{/
  )
  for (const line of [
    `"${CSP}"`,
    "'X-Frame-Options': 'SAMEORIGIN'",
    "'X-Content-Type-Options': 'nosniff'",
    "'Referrer-Policy': 'strict-origin-when-cross-origin'"
  ])
    assert.ok(block.includes(line), `nuxt.config.ts has no ${line}`)
  assert.equal(config.match(/routeRules/g)?.length, 1)
})

test('nginx sends HSTS only, because the app sends the other headers', () => {
  const conf = readRepoFile('nginx.conf')
  const headers = [...conf.matchAll(/^\s*add_header (\S+)/gm)].map((m) => m[1])
  assert.deepEqual(headers, ['Strict-Transport-Security'])
  assert.ok(
    nginxHttpsServer(conf).includes(
      'add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;'
    )
  )
})

// A location with its own add_header drops every server-level header.
test('nginx has no add_header inside a location block', () => {
  const bodies = nginxLocationBodies(readRepoFile('nginx.conf'))
  assert.ok(bodies.length >= 2)
  for (const body of bodies) {
    assert.ok(!/\badd_header\b/.test(body), `add_header in location: ${body}`)
  }
})

test('nuxt.config.ts links no external font host', () => {
  const config = readRepoFile('nuxt.config.ts')
  for (const host of [
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'api.fontshare.com'
  ]) {
    assert.ok(!config.includes(host), `nuxt.config.ts still names ${host}`)
  }
})

test('.dockerignore keeps secrets and non-build folders out of the context', () => {
  const lines = readRepoFile('.dockerignore')
    .split('\n')
    .map((line) => line.trim())
  for (const entry of [
    'ssl/',
    '**/*.pem',
    '**/*.crt',
    '**/*.key',
    'security-audit/',
    'docs/',
    'splitbill-video/',
    'test-results/',
    'playwright-report/',
    '.superpowers/',
    '.claude/',
    '.agents/'
  ]) {
    assert.ok(lines.includes(entry), `.dockerignore has no line ${entry}`)
  }
})

test('Dockerfile runner stage copies no node_modules from the deps stage', () => {
  const dockerfile = readRepoFile('Dockerfile')
  const runnerAt = dockerfile.indexOf('AS runner')
  assert.notEqual(runnerAt, -1, 'Dockerfile has no runner stage')
  const runner = dockerfile.slice(runnerAt)
  assert.ok(
    !runner.includes('COPY --from=deps'),
    'runner stage copies from deps'
  )
  assert.ok(
    runner.includes(
      'COPY --from=builder --chown=nuxtjs:nodejs /app/.output ./.output'
    ),
    'runner stage does not copy .output'
  )
})

test('nginx sends no WebSocket upgrade headers and no 24 h timeout', () => {
  const conf = readRepoFile('nginx.conf')
  assert.ok(!conf.includes('Upgrade'), 'nginx.conf still sets Upgrade')
  assert.ok(
    !conf.includes("Connection 'upgrade'"),
    "nginx.conf still sets Connection 'upgrade'"
  )
  assert.ok(
    !conf.includes('proxy_cache_bypass'),
    'nginx.conf still sets proxy_cache_bypass'
  )
  assert.ok(!conf.includes('86400'), 'nginx.conf still has a 86400 s timeout')
})

test('both nginx proxy locations clear Connection and time out after 60 s', () => {
  const conf = readRepoFile('nginx.conf')
  const https = conf.slice(conf.indexOf('listen 443'))
  const parse = https.match(/location \/api\/parse \{[^}]*\}/)?.[0]
  const root = https.match(/location \/ \{[^}]*\}/)?.[0]
  for (const [label, block] of [
    ['/api/parse', parse],
    ['/', root]
  ] as const) {
    assert.ok(block, `443 server has no location ${label}`)
    assert.ok(
      block.includes('proxy_set_header Connection "";'),
      `${label}: no empty Connection header`
    )
    assert.ok(
      block.includes('proxy_read_timeout 60s;'),
      `${label}: no 60s read timeout`
    )
  }
})

test('nginx port 80 answers /healthz and redirects everything else', () => {
  const conf = readRepoFile('nginx.conf')
  const http = conf.slice(
    conf.indexOf('listen 80;'),
    conf.indexOf('listen 443')
  )
  const healthz = http.match(/location = \/healthz \{[^}]*\}/)?.[0]
  assert.ok(healthz, 'port-80 server has no location = /healthz')
  assert.ok(healthz.includes('return 200'), '/healthz does not return 200')
  const root = http.match(/location \/ \{[^}]*\}/)?.[0]
  assert.ok(root, 'port-80 server has no location /')
  assert.ok(
    root.includes('return 301 https://$host$request_uri;'),
    'port-80 location / does not redirect'
  )
})

test('compose nginx healthcheck targets /healthz on 127.0.0.1', () => {
  const compose = readRepoFile('docker-compose.yml')
  assert.ok(
    compose.includes('http://127.0.0.1/healthz'),
    'healthcheck does not use http://127.0.0.1/healthz'
  )
  assert.ok(!compose.includes('/health"'), 'healthcheck still targets /health')
})

test('umami: nuxt.config.ts puts the id in runtimeConfig.public', () => {
  const config = readRepoFile('nuxt.config.ts')
  const block = config.slice(config.indexOf('runtimeConfig:'))
  assert.match(
    block,
    /^runtimeConfig:\s*\{\s*public:\s*\{[^}]*umamiWebsiteId: process\.env\.UMAMI_WEBSITE_ID \|\| ''/
  )
  assert.ok(!config.includes('import.meta.env.UMAMI_WEBSITE_ID'))
})

test('umami: nuxt.config.ts has no static Umami script', () => {
  assert.ok(!readRepoFile('nuxt.config.ts').includes('cloud.umami.is'))
})

test('umami: the plugin adds the local script after hydration, only with an id', () => {
  const plugin = readRepoFile('src/plugins/analytics.client.ts')
  assert.match(plugin, /if \(!umamiWebsiteId\) \{?\s*return/)
  assert.match(plugin, /onNuxtReady\(/)
  assert.ok(plugin.includes("'/scripts/umami.js'"))
  for (const [name, value] of [
    ['data-website-id', 'umamiWebsiteId'],
    ['data-domains', 'umamiDomain'],
    ['data-exclude-search', "'true'"],
    ['data-exclude-hash', "'true'"],
    ['data-performance', "'true'"],
    ['data-before-send', "'umamiBeforeSend'"]
  ])
    assert.ok(plugin.includes(`'${name}': ${value}`), `${name} is missing`)
  // The app asks each visitor, so the browser signals have no effect.
  for (const text of ['data-do-not-track', 'doNotTrack', 'globalPrivacyControl'])
    assert.ok(!plugin.includes(text), `the plugin still has ${text}`)
})

test('umami: no file loads the tracker of the cloud', () => {
  for (const file of ['src/app.vue', 'src/plugins/analytics.client.ts', 'nuxt.config.ts'])
    assert.ok(!readRepoFile(file).includes('cloud.umami.is'), file)
})

test('umami: .env.example leaves the id empty, so a copy loads no script', () => {
  const env = readRepoFile('.env.example')
  assert.match(env, /^UMAMI_WEBSITE_ID=$/m)
})

test('umami: compose maps UMAMI_WEBSITE_ID to the run-time variable', () => {
  const compose = readRepoFile('docker-compose.yml')
  assert.ok(
    compose.includes('- NUXT_PUBLIC_UMAMI_WEBSITE_ID=${UMAMI_WEBSITE_ID}')
  )
  assert.ok(!compose.includes('- UMAMI_WEBSITE_ID='))
})

test('umami: the local tracker is the checked copy', () => {
  const bytes = fs.readFileSync(
    path.join(process.cwd(), 'public/scripts/umami.js')
  )
  assert.equal(
    crypto.createHash('sha256').update(bytes).digest('hex'),
    'ecbd9e7fc3deedc225125d237c7cc43835341313ab8b4d79435f66bba35b37c0'
  )
})

test('public files are in the folder that Nuxt serves', () => {
  assert.match(readRepoFile('nuxt.config.ts'), /rel: 'icon'[^}]*href: '\/favicon\.svg'/)
  for (const file of ['public/favicon.svg', 'public/favicon.ico', 'public/robots.txt'])
    assert.ok(
      fs.existsSync(path.join(process.cwd(), file)),
      `${file} is missing`
    )
  assert.ok(!fs.existsSync(path.join(process.cwd(), 'src/public')))
})

test('umami: the domain is a setting with the live site as the default', () => {
  const config = readRepoFile('nuxt.config.ts')
  const block = config.slice(config.indexOf('runtimeConfig:'))
  assert.match(
    block,
    /^runtimeConfig:\s*\{\s*public:\s*\{[^}]*umamiDomain: 'splitbill\.wandana\.dev'/
  )
  assert.match(
    readRepoFile('.env.example'),
    /^# NUXT_PUBLIC_UMAMI_DOMAIN=splitbill\.wandana\.dev$/m
  )
  assert.ok(
    readRepoFile('docker-compose.yml').includes(
      '- NUXT_PUBLIC_UMAMI_DOMAIN=${NUXT_PUBLIC_UMAMI_DOMAIN:-splitbill.wandana.dev}'
    )
  )
})

test('app.vue does not use the wrapper of @nuxt/ui', () => {
  const app = readRepoFile('src/app.vue')
  assert.ok(!app.includes('UApp'))
  assert.match(app, /<template>\s*<NuxtPage \/>\s*<ConsentBar \/>\s*<\/template>/)
})

interface PackageFile {
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
}

test('package.json has the exact target versions', () => {
  const pkg = JSON.parse(readRepoFile('package.json')) as PackageFile
  const runtime = {
    nuxt: '4.7.1',
    vue: '3.5.48',
    'vue-router': '5.7.5',
    zod: '4.6.7'
  }
  const development = {
    '@nuxt/eslint': '1.17.0',
    '@nuxt/fonts': '1.2.2',
    '@tailwindcss/vite': '4.3.5',
    '@types/node': '24.19.5',
    eslint: '10.17.0',
    h3: '1.15.11',
    tailwindcss: '4.3.5',
    'tw-animate-css': '1.5.0',
    typescript: '6.0.3',
    'vue-tsc': '3.4.3'
  }
  for (const [name, version] of Object.entries(runtime)) {
    assert.equal(pkg.dependencies[name], version, name)
  }
  for (const [name, version] of Object.entries(development)) {
    assert.equal(pkg.devDependencies[name], version, name)
  }
  for (const [name, version] of Object.entries({
    ...pkg.dependencies,
    ...pkg.devDependencies
  })) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${name} has no exact version`)
  }
})

test('package.json has only the permitted runtime packages', () => {
  const pkg = JSON.parse(readRepoFile('package.json')) as PackageFile
  const permitted = [
    '@vueuse/core',
    'class-variance-authority',
    'cn',
    'nuxt',
    'reka-ui',
    'vue',
    'vue-router',
    'zod'
  ]
  for (const name of Object.keys(pkg.dependencies)) {
    assert.ok(permitted.includes(name), `${name} is not permitted`)
  }
  for (const name of [
    '@nuxt/ui',
    'nitro',
    '@lucide/vue',
    'shadcn-nuxt',
    '@nuxtjs/color-mode'
  ]) {
    assert.equal(pkg.devDependencies[name], undefined, name)
  }
})

test('nuxt.config.ts registers Tailwind and the fonts directly', () => {
  const config = readRepoFile('nuxt.config.ts')
  assert.ok(config.includes("import tailwindcss from '@tailwindcss/vite'"))
  assert.match(config, /modules: \['@nuxt\/eslint', '@nuxt\/fonts'\]/)
  assert.match(config, /vite: \{\s*plugins: \[tailwindcss\(\)\]\s*\}/)
  assert.ok(!config.includes('@nuxt/ui'))
})

test('nuxt.config.ts puts the theme script in the head, and keeps the CSS minify step of Vite', () => {
  const config = readRepoFile('nuxt.config.ts')
  assert.ok(config.includes("import { THEME_SCRIPT } from './src/utils/theme'"))
  const head = config.slice(config.indexOf('app: {'))
  assert.match(head, /^app: \{\s*head: \{/)
  assert.match(head, /script:\s*\[\s*\{\s*key: 'theme',\s*textContent: THEME_SCRIPT\s*\}\s*\]/)
  // The key name exists only in src/utils/theme.ts.
  assert.ok(!config.includes('splitbill.theme'))
  // The CSS minify step rewrites light-dark() for browsers that do not have it.
  assert.doesNotMatch(config, /cssMinify|cssTarget/)
})

test('.npmrc has the four protection rules', () => {
  const lines = readRepoFile('.npmrc')
    .split('\n')
    .map((line) => line.trim())
  for (const rule of [
    'min-release-age=7',
    'save-exact=true',
    'strict-allow-scripts=true',
    'allow-git=none'
  ]) {
    assert.ok(lines.includes(rule), `.npmrc has no line ${rule}`)
  }
})

test('package.json denies the known install scripts and pins the engines', () => {
  const pkg = JSON.parse(readRepoFile('package.json')) as {
    allowScripts: Record<string, boolean>
    engines: Record<string, string>
  }
  assert.deepEqual(pkg.allowScripts, { esbuild: false, fsevents: false })
  assert.deepEqual(pkg.engines, { node: '^24.15.0', npm: '>=11.17.0' })
})

test('each package with an install script is in allowScripts', () => {
  const lock = JSON.parse(readRepoFile('package-lock.json')) as {
    packages: Record<string, { hasInstallScript?: boolean }>
  }
  const names = Object.entries(lock.packages)
    .filter(([place, entry]) => place !== '' && entry.hasInstallScript)
    .map(([place]) => place.split('node_modules/').pop())
  assert.deepEqual([...new Set(names)].sort(), ['esbuild', 'fsevents'])
})

test('vercel.json installs without scripts', () => {
  const vercel = JSON.parse(readRepoFile('vercel.json')) as {
    installCommand: string
  }
  assert.equal(
    vercel.installCommand,
    'npm ci --ignore-scripts && npx --no-install nuxt prepare'
  )
})

const NODE_IMAGE = /node:24\.24\.0-alpine@sha256:[0-9a-f]{64}/

test('Dockerfile pins one node image in its three stages', () => {
  const dockerfile = readRepoFile('Dockerfile')
  const images = [...dockerfile.matchAll(/^FROM (\S+) AS \w+$/gm)].map(
    (match) => match[1] ?? ''
  )
  assert.equal(images.length, 3)
  assert.equal(new Set(images).size, 1)
  assert.match(images[0] ?? '', NODE_IMAGE)
})

test('Dockerfile installs with the npm rules and without scripts', () => {
  const dockerfile = readRepoFile('Dockerfile')
  assert.ok(dockerfile.includes('COPY package.json package-lock.json .npmrc ./'))
  assert.match(dockerfile, /^RUN npm ci --ignore-scripts$/m)
  assert.doesNotMatch(dockerfile, /^RUN npm ci$/m)
})

test('compose (local): the dev server uses the pinned image and installs first', () => {
  const local = readRepoFile('docker-compose.local.yml')
  const image = readRepoFile('Dockerfile').match(NODE_IMAGE)?.[0]
  assert.ok(image)
  assert.ok(local.includes(`image: ${image}`))
  assert.ok(local.includes('command: sh -c "npm ci && npm run dev"'))
})

test('compose: the nginx image has a version and a digest', () => {
  const nginx = composeService(readRepoFile('docker-compose.yml'), 'nginx')
  assert.match(nginx, /image: nginx:1\.30\.9-alpine@sha256:[0-9a-f]{64}$/m)
})

test('nginx turns on http2 with its own directive', () => {
  const conf = readRepoFile('nginx.conf')
  assert.match(conf, /^\s*listen 443 ssl;$/m)
  assert.match(conf, /^\s*http2 on;$/m)
  assert.ok(!conf.includes('ssl http2'))
})

test('nuxt.config.ts tries again when the font server does not answer', () => {
  assert.match(
    readRepoFile('nuxt.config.ts'),
    /globalThis\.fetch = retryFetch\(globalThis\.fetch, 'cdn\.fontshare\.com'\)/
  )
})

test('the guides use the same example model as the environment template', () => {
  const model = readRepoFile('.env.example').match(/^COMPLETION_MODEL=(.+)$/m)?.[1]
  assert.ok(model)
  for (const path of ['README.md', 'AGENTS.md']) {
    assert.ok(readRepoFile(path).includes('COMPLETION_MODEL=' + model), path)
  }
})

test('the guides describe the saved color theme', () => {
  for (const file of ['README.md', 'AGENTS.md']) {
    assert.ok(readRepoFile(file).includes('splitbill.theme'), file)
  }
  assert.ok(!readRepoFile('AGENTS.md').includes('There is no theme button'))
  assert.ok(!readRepoFile('README.md').includes('The colors follow the system setting.'))
})

test('the guides describe the answer about the statistics', () => {
  for (const file of ['README.md', 'AGENTS.md']) {
    const guide = readRepoFile(file)
    assert.ok(guide.includes('splitbill.consent'), file)
    assert.ok(guide.includes('umami.disabled'), file)
    assert.ok(!guide.includes('only for "Off"'), file)
  }
  assert.ok(!readRepoFile('README.md').includes('obeys Do Not Track'))
  assert.ok(readRepoFile('AGENTS.md').includes('--consent-h'))
  assert.ok(readRepoFile('.env.example').includes('only after the visitor selects "Yes"'))
})

test('no component uses the wide prop of the step frame', () => {
  const dir = 'src/components'
  const files = fs
    .readdirSync(path.join(process.cwd(), dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.vue'))
  assert.ok(files.length > 0)
  for (const file of files) {
    const source = readRepoFile(path.join(dir, file))
    assert.doesNotMatch(source, /<StepShell\b[^>]*\swide\b/, file)
    assert.doesNotMatch(source, /\bwide\?:/, file)
  }
})

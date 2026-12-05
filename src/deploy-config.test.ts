import test from 'node:test'
import assert from 'node:assert/strict'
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
  "default-src 'self'; script-src 'self' 'unsafe-inline' https://cloud.umami.is; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://gateway.umami.is; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"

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

test('nginx sends the baseline CSP with always from the 443 server', () => {
  const https = nginxHttpsServer(readRepoFile('nginx.conf'))
  assert.ok(
    https.includes(`add_header Content-Security-Policy "${CSP}" always;`)
  )
})

test('nginx sends Referrer-Policy with always from the 443 server', () => {
  const https = nginxHttpsServer(readRepoFile('nginx.conf'))
  assert.ok(
    https.includes(
      'add_header Referrer-Policy "strict-origin-when-cross-origin" always;'
    )
  )
})

test('nginx drops X-XSS-Protection and keeps X-Frame-Options', () => {
  const conf = readRepoFile('nginx.conf')
  assert.ok(!conf.includes('X-XSS-Protection'))
  assert.ok(conf.includes('add_header X-Frame-Options "SAMEORIGIN" always;'))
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

test('umami: app.vue adds the script only when the id is set', () => {
  const app = readRepoFile('src/app.vue')
  assert.match(
    app,
    /if \(umamiWebsiteId\) \{\s*useHead\(\{[\s\S]*'https:\/\/cloud\.umami\.is\/script\.js'[\s\S]*'data-website-id': umamiWebsiteId[\s\S]*\}\)\s*\}/
  )
  // exactly one useHead call, so no script is added outside the guard
  assert.equal(app.match(/useHead\(/g)?.length, 1)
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

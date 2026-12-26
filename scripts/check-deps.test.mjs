import test from 'node:test'
import assert from 'node:assert/strict'
import {
  auditAdvisories,
  auditProblems,
  auditResult,
  lockedPackages,
  lockfileProblems,
  malwareFindings,
  queryOsv,
  runChecks,
  signatureResult
} from './check-deps.mjs'

const entry = (name, version, more = {}) => ({
  version,
  resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`,
  integrity: 'sha512-abc',
  ...more
})
const lock = (packages) => ({ packages: { '': { name: 'app' }, ...packages } })

test('lockfile: good entries, a scope, an alias, and a bundled entry pass', () => {
  const good = lock({
    'node_modules/zod': entry('zod', '4.6.7'),
    'node_modules/@nuxt/kit': entry('@nuxt/kit', '4.7.1'),
    'node_modules/a/node_modules/zod': entry('zod', '3.0.0'),
    'node_modules/alias': entry('real', '1.0.0', { name: 'real' }),
    'node_modules/b/node_modules/inside': { version: '1.0.0', inBundle: true }
  })
  assert.deepEqual(lockfileProblems(good), [])
})

test('lockfile: a wrong host, name, version, or a missing hash fails', () => {
  const zod = entry('zod', '4.6.7')
  for (const bad of [
    { ...zod, resolved: 'https://evil.example/zod/-/zod-4.6.7.tgz' },
    { ...zod, resolved: 'https://registry.npmjs.org.evil.example/zod/-/zod-4.6.7.tgz' },
    { ...zod, resolved: 'git+ssh://git@github.com/colinhacks/zod.git#abc' },
    { ...zod, resolved: undefined },
    { ...zod, resolved: 'https://registry.npmjs.org/zodd/-/zodd-4.6.7.tgz' },
    { ...zod, version: '4.6.6' },
    { ...zod, integrity: undefined },
    // npm ignores this flag when the parent does not bundle the package.
    { ...zod, inBundle: true, resolved: 'https://evil.example/zod/-/zod-4.6.7.tgz' }
  ]) {
    const problems = lockfileProblems(lock({ 'node_modules/zod': bad }))
    assert.equal(problems.length, 1)
    assert.match(problems[0], /node_modules\/zod/)
  }
})

test('lockedPackages: gives each name and version one time', () => {
  const found = lockedPackages(
    lock({
      'node_modules/zod': entry('zod', '4.6.7'),
      'node_modules/a/node_modules/zod': entry('zod', '4.6.7'),
      'node_modules/alias': entry('real', '1.0.0', { name: 'real' })
    })
  )
  assert.deepEqual(found, [
    { name: 'zod', version: '4.6.7' },
    { name: 'real', version: '1.0.0' }
  ])
})

test('queryOsv: sends names and versions only, and follows the page token', async () => {
  const bodies = []
  const fakeFetch = async (url, init) => {
    assert.equal(url, 'https://api.osv.dev/v1/querybatch')
    bodies.push(JSON.parse(init.body))
    const results =
      bodies.length === 1
        ? [{ vulns: [{ id: 'GHSA-1' }], next_page_token: 'p2' }, {}]
        : [{ vulns: [{ id: 'MAL-2026-1' }] }]
    return { ok: true, status: 200, json: async () => ({ results }) }
  }
  const packages = [
    { name: 'zod', version: '4.6.7' },
    { name: 'vue', version: '3.5.48' }
  ]
  const query = (name, version) => ({ package: { name, ecosystem: 'npm' }, version })
  assert.deepEqual(await queryOsv(packages, fakeFetch), [
    { package: 'zod@4.6.7', id: 'GHSA-1' },
    { package: 'zod@4.6.7', id: 'MAL-2026-1' }
  ])
  assert.deepEqual(bodies, [
    { queries: [query('zod', '4.6.7'), query('vue', '3.5.48')] },
    { queries: [{ ...query('zod', '4.6.7'), page_token: 'p2' }] }
  ])
})

test('queryOsv: a failed request rejects, so it never counts as clean', async () => {
  const packages = [{ name: 'zod', version: '4.6.7' }]
  await assert.rejects(queryOsv(packages, async () => ({ ok: false, status: 503 })), /503/)
})

test('malwareFindings: only an id that starts with MAL- counts', () => {
  const found = [
    { package: 'a@1.0.0', id: 'GHSA-1' },
    { package: 'b@1.0.0', id: 'MAL-2026-1' }
  ]
  assert.deepEqual(malwareFindings(found), ['b@1.0.0: MAL-2026-1'])
})

const advisory = { id: 'GHSA-aaaa-bbbb-cccc', name: 'tar', severity: 'high' }

test('auditAdvisories: gives each advisory one time, and ignores the package links', () => {
  const via = {
    name: 'tar',
    severity: 'high',
    url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc'
  }
  const report = {
    vulnerabilities: { tar: { via: [via] }, giget: { via: ['tar', via] } }
  }
  assert.deepEqual(auditAdvisories(report), [advisory])
})

test('auditProblems: a listed finding passes until its end date', () => {
  const allowed = { id: advisory.id, reason: 'Build tool only.', until: '2027-03-25' }
  assert.deepEqual(auditProblems([advisory], [allowed], '2027-03-25'), [])
  assert.match(auditProblems([advisory], [allowed], '2027-03-26')[0], /end date/)
  assert.match(auditProblems([advisory], [], '2027-01-01')[0], /GHSA-aaaa-bbbb-cccc/)
  assert.match(auditProblems([], [{ ...allowed, reason: '' }], '2027-01-01')[0], /reason/)
})

test('signatureResult: a bad signature is a problem, and an unclear output rejects', () => {
  const good = { ok: true, stdout: 'audited 3 packages\n\n3 packages have verified registry signatures\n', stderr: '' }
  assert.deepEqual(signatureResult(good, 5), { problems: [], passed: '3 of 5 signatures checked' })
  const bad = { ok: false, stdout: '1 package has an invalid registry signature:\n\nzod@4.6.7', stderr: '' }
  assert.match(signatureResult(bad, 5).problems[0], /zod@4\.6\.7/)
  assert.throws(() => signatureResult({ ok: false, stdout: '', stderr: 'npm did not end' }, 5), /did not end/)
  assert.throws(() => signatureResult({ ok: true, stdout: 'a new text', stderr: '' }, 5), /a new text/)
})

test('auditResult: only a report with findings data counts', () => {
  const report = { vulnerabilities: { zod: { via: [{ name: 'zod', severity: 'low', url: 'https://x/GHSA-1' }] } } }
  const output = (value) => ({ stdout: JSON.stringify(value), stderr: '' })
  assert.match(auditResult(output(report), [], '2027-01-01').problems[0], /GHSA-1/)
  assert.deepEqual(auditResult(output({ vulnerabilities: {} }), [], '2027-01-01').problems, [])
  assert.throws(() => auditResult(output({ message: 'no registry' }), [], '2027-01-01'), /no registry/)
  assert.throws(() => auditResult({ stdout: '', stderr: 'offline' }, [], '2027-01-01'), /offline/)
})

test('runChecks: a problem and a check that could not run are both a failure', async () => {
  const good = async () => ({ problems: [], passed: 'fine' })
  const lines = []
  const log = (line) => lines.push(line)
  assert.equal(await runChecks({ A: good }, log), true)
  assert.equal(await runChecks({ A: async () => ({ problems: ['bad'] }), B: good }, log), false)
  assert.equal(await runChecks({ A: async () => { throw new Error('offline') } }, log), false)
  assert.deepEqual(lines, ['A: fine', 'A: failed: bad', 'B: fine', 'A: could not check (offline)'])
})

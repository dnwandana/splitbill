import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const REGISTRY = 'https://registry.npmjs.org'
const OSV_URL = 'https://api.osv.dev/v1/querybatch'
const OSV_BATCH = 1000
const OSV_TIMEOUT_MS = 30_000
const NPM_TIMEOUT_MS = 120_000

const installed = lock => Object.entries(lock.packages).filter(([path]) => path !== '')
const packageName = (path, entry) => entry.name ?? path.split('node_modules/').pop()

/** @param {{ packages: Record<string, object> }} lock @returns {string[]} one text for each bad entry */
export function lockfileProblems(lock) {
  const problems = []
  for (const [path, entry] of installed(lock)) {
    // A bundled entry is inside the tarball of its parent, so it has no URL and no hash.
    // With a URL, npm can download the entry, so the flag alone is not sufficient.
    if (entry.inBundle && !entry.resolved) continue
    const name = packageName(path, entry)
    const url = `${REGISTRY}/${name}/-/${name.split('/').pop()}-${entry.version}.tgz`
    const faults = []
    if (entry.resolved !== url) faults.push(`resolved is not ${url}`)
    if (!entry.integrity) faults.push('integrity is missing')
    if (faults.length) problems.push(`${path}: ${faults.join(', ')}`)
  }
  return problems
}

/** @returns {{ name: string, version: string }[]} each name and version one time, without the root entry */
export function lockedPackages(lock) {
  const found = new Map()
  for (const [path, entry] of installed(lock)) {
    const name = packageName(path, entry)
    found.set(`${name}@${entry.version}`, { name, version: entry.version })
  }
  return [...found.values()]
}

/** Follows next_page_token. Rejects on a network error or a status that is not 2xx.
 * @returns {Promise<{ package: string, id: string }[]>} all reported ids; package is "name@version" */
export async function queryOsv(packages, fetchFn = fetch) {
  const found = []
  let queries = packages.map(({ name, version }) => ({ package: { name, ecosystem: 'npm' }, version }))
  while (queries.length) {
    const next = []
    for (let start = 0; start < queries.length; start += OSV_BATCH) {
      const batch = queries.slice(start, start + OSV_BATCH)
      const response = await fetchFn(OSV_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ queries: batch }),
        signal: AbortSignal.timeout(OSV_TIMEOUT_MS)
      })
      if (!response.ok) throw new Error(`OSV answered with status ${response.status}`)
      const { results } = await response.json()
      // A short reply would leave packages without a check.
      if (results?.length !== batch.length) throw new Error('OSV did not answer each query')
      results.forEach(({ vulns = [], next_page_token: token }, index) => {
        const query = batch[index]
        for (const { id } of vulns) found.push({ package: `${query.package.name}@${query.version}`, id })
        if (token) next.push({ ...query, page_token: token })
      })
    }
    queries = next
  }
  return found
}

/** @param {{ package: string, id: string }[]} found @returns {string[]} the reports with an id that starts with MAL- */
export function malwareFindings(found) {
  return found.filter(({ id }) => id.startsWith('MAL-')).map(report => `${report.package}: ${report.id}`)
}

/** @param {object} report the JSON of `npm audit --json`
 * @returns {{ id: string, name: string, severity: string }[]} each advisory one time */
export function auditAdvisories(report) {
  const advisories = new Map()
  for (const { via } of Object.values(report.vulnerabilities)) {
    for (const item of via) {
      // A text in `via` is only a link to another package of the report.
      if (typeof item === 'string') continue
      const id = item.url.split('/').pop()
      advisories.set(id, { id, name: item.name, severity: item.severity })
    }
  }
  return [...advisories.values()]
}

/** @param {{ id: string, reason: string, until: string }[]} allowlist @param {string} today YYYY-MM-DD */
export function auditProblems(advisories, allowlist, today) {
  const problems = []
  for (const { id, reason, until } of allowlist) {
    if (!reason) problems.push(`${id} has no reason`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) problems.push(`${id} has no end date`)
    else if (until < today) problems.push(`${id} is after its end date ${until}`)
  }
  const listed = new Set(allowlist.map(entry => entry.id))
  for (const { id, name, severity } of advisories) {
    if (!listed.has(id)) problems.push(`${id} (${name}, ${severity}) is not in the allow list`)
  }
  return problems
}

const root = fileURLToPath(new URL('..', import.meta.url))
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'))

/** Runs npm and resolves also for an exit code that is not 0. */
function runNpm(args) {
  return new Promise((resolve) => {
    execFile('npm', args, { cwd: root, timeout: NPM_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({
        ok: !error,
        stdout,
        stderr: error?.killed ? `npm did not end in ${NPM_TIMEOUT_MS / 1000} s` : stderr
      }))
  })
}

const firstLine = text => text.trim().split('\n')[0] || 'npm gave no output'

async function checkLockfile() {
  const lock = await readJson('../package-lock.json')
  const problems = lockfileProblems(lock)
  const count = installed(lock).filter(([, entry]) => !entry.inBundle).length
  return { problems, passed: `${count} entries point to the npm registry` }
}

async function checkMalware() {
  const packages = lockedPackages(await readJson('../package-lock.json'))
  const problems = malwareFindings(await queryOsv(packages))
  return { problems, passed: `no reported malware in ${packages.length} packages` }
}

/** Reads the output of `npm audit signatures`. Throws when the output does not show a result. */
export function signatureResult({ ok, stdout, stderr }, total) {
  const output = `${stdout}\n${stderr}`
  if (!ok && /(invalid|missing) (registry signature|attestation)/.test(output)) {
    return { problems: [output.trim().replace(/\s*\n\s*/g, ' ')] }
  }
  const count = output.match(/(\d+) packages? (?:has a |have )verified registry signature/)?.[1]
  if (!ok || !count) throw new Error(firstLine(stderr || stdout))
  return { problems: [], passed: `${count} of ${total} signatures checked` }
}

async function checkSignatures() {
  const total = installed(await readJson('../package-lock.json')).length
  return signatureResult(await runNpm(['audit', 'signatures']), total)
}

/** Reads the output of `npm audit --json`. Throws when the output has no report. */
export function auditResult({ stdout, stderr }, allowlist, today) {
  let report
  try {
    report = JSON.parse(stdout)
  } catch {
    throw new Error(firstLine(stderr || stdout))
  }
  if (!report.vulnerabilities) throw new Error(report.message || firstLine(stderr))
  const advisories = auditAdvisories(report)
  return {
    problems: auditProblems(advisories, allowlist, today),
    passed: `${advisories.length} known findings, all in the allow list`
  }
}

async function checkAudit() {
  const allowlist = await readJson('./audit-allowlist.json')
  // The exit code is 1 when there are findings, so only the output tells if the audit ran.
  return auditResult(await runNpm(['audit', '--json']), allowlist, new Date().toISOString().slice(0, 10))
}

/** Runs each check and prints one line for it. Returns true when all checks pass. */
export async function runChecks(checks, log = console.log) {
  let isGood = true
  for (const [label, check] of Object.entries(checks)) {
    try {
      const { problems, passed } = await check()
      if (problems.length) isGood = false
      log(`${label}: ${problems.length ? `failed: ${problems.join('; ')}` : passed}`)
    } catch (error) {
      isGood = false
      log(`${label}: could not check (${error.cause?.message || error.message})`)
    }
  }
  return isGood
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const checks = { Lockfile: checkLockfile, Malware: checkMalware, Signatures: checkSignatures, Audit: checkAudit }
  if (!(await runChecks(checks))) process.exitCode = 1
}

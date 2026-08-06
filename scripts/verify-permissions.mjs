/**
 * Prove that the permissions patch changes SPEED and nothing else.
 *
 * This one guards a SECURITY BOUNDARY, so the bar is higher than for the schema map. A wrong answer here does
 * not make a screen slow; it grants or denies access. Three things follow from that:
 *
 *   - The comparison is on the RAW `getEntityPermissions` output, never the sanitized one. `sanitizePermissions`
 *     collapses an all-true tree to `true`, which would hide every difference for an admin and make the whole
 *     exercise vacuous.
 *   - It runs for principals that receive DENIALS, not only the admin who receives everything. A patch that
 *     leaked `true` everywhere would sail through an admin-only check.
 *   - It compares every leaf by path and names the ones that moved, instead of reporting a boolean.
 *
 * If you are adopting the patch in your own project, run this against YOUR config — that is the only run that
 * tells you anything about your access rules.
 *
 * Run: pnpm verify:permissions
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { count, ms, PAYLOAD_DIST, stageVariants } from './lib/variants.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const modules = path.resolve(here, '../node_modules')

const { getPayload } = await import('payload')
const config = await (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config })

const perms = stageVariants({
  entry: 'populateFieldPermissions.js',
  packageDir: path.join(modules, 'payload'),
  patchFile: path.resolve(here, '../patches/payload.patch'),
  relDir: PAYLOAD_DIST,
})

const { getEntityPermissions: stock } = await import(perms.stockUrl('getEntityPermissions.js'))
const { getEntityPermissions: patched } = await import(perms.patchedUrl('getEntityPermissions.js'))

/**
 * Chosen so that every access rule in this config denies at least one of them: the collection-level rules on
 * `layouts`, the field-level rule on `layouts.adminNote`, and the unauthenticated path.
 */
const principals = [
  { label: 'admin', user: { id: 1, collection: 'users', email: 'admin@example.com', role: 'admin' } },
  { label: 'editor', user: { id: 2, collection: 'users', email: 'editor@example.com', role: 'editor' } },
  { label: 'no role', user: { id: 3, collection: 'users', email: 'nobody@example.com', role: undefined } },
  { label: 'anonymous', user: null },
]

const req = (user) => ({
  context: {},
  headers: new Headers(),
  i18n: { language: 'en', t: (key) => key },
  locale: undefined,
  payload,
  payloadAPI: 'local',
  t: (key) => key,
  user,
})

/**
 * Timestamps are blanked before comparison.
 *
 * An access rule that builds a `Where` containing `something <= new Date()` legitimately differs between two
 * calls milliseconds apart. Left in, that shows up as a difference caused by the harness rather than the patch.
 */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
const normalise = (value) =>
  value instanceof Date ? '<timestamp>' : typeof value === 'string' && ISO.test(value) ? '<timestamp>' : value

/** Every leaf of a permissions tree, flattened to `path -> value`, so a difference can be named. */
const flatten = (value, prefix, out) => {
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    out.set(prefix, normalise(value))
    return out
  }
  for (const key of Object.keys(value).sort()) {
    flatten(value[key], prefix ? `${prefix}.${key}` : key, out)
  }
  return out
}

let comparisons = 0
let failures = 0
const adminRows = []
console.log('')

for (const { label, user } of principals) {
  for (const entity of payload.config.collections) {
    const operations = ['create', 'read', 'update', 'delete', ...(entity.versions ? ['readVersions'] : [])]
    const args = () => ({
      blockReferencesPermissions: {},
      entity,
      entityType: 'collection',
      fetchData: false,
      operations,
      req: req(user),
    })

    const t0 = performance.now()
    const a = await stock(args())
    const stockMs = performance.now() - t0

    const t1 = performance.now()
    const b = await patched(args())
    const patchedMs = performance.now() - t1

    const fa = flatten(a, '', new Map())
    const fb = flatten(b, '', new Map())
    const keys = new Set([...fa.keys(), ...fb.keys()])

    const diffs = []
    for (const key of keys) {
      const va = fa.get(key)
      const vb = fb.get(key)
      if (va === vb) {
        continue
      }
      if (typeof va === 'object' && typeof vb === 'object' && JSON.stringify(va) === JSON.stringify(vb)) {
        continue
      }
      diffs.push(`${key}: ${JSON.stringify(va)} -> ${JSON.stringify(vb)}`)
    }

    // A run where nothing is ever denied would prove nothing, so the denials are counted and reported.
    const denied = [...fa.values()].filter((v) => v === false).length

    comparisons += 1
    if (label === 'admin') {
      adminRows.push({ patchedMs, slug: entity.slug, stockMs, leaves: keys.size })
    }

    if (diffs.length) {
      failures += 1
      console.log(`  ✗ ${label.padEnd(10)} / ${entity.slug.padEnd(10)} ${diffs.length} DIFFERENCES / ${keys.size} leaves`)
      for (const d of diffs.slice(0, 5)) {
        console.log(`        ${d}`)
      }
    } else {
      console.log(
        `  ✓ ${label.padEnd(10)} / ${entity.slug.padEnd(10)} ${count(keys.size).padStart(9)} leaves identical` +
          (denied ? `   (${count(denied)} denied)` : ''),
      )
    }
  }
}

perms.cleanup()

console.log(`\n  ${comparisons} comparisons, ${failures} with differences\n`)
console.log('  COST OF ONE CALL (admin principal)\n')
for (const row of adminRows) {
  console.log(
    `    ${row.slug.padEnd(12)} ${count(row.leaves).padStart(9)} leaves   ` +
      `${ms(row.stockMs).padStart(10)} -> ${ms(row.patchedMs).padStart(8)}`,
  )
}

console.log(
  failures === 0
    ? '\n  VERDICT: identical on every principal tested, including the ones that get denied.\n'
    : '\n  VERDICT: DIFFERENCES FOUND — do not ship.\n',
)
process.exit(failures === 0 ? 0 : 1)

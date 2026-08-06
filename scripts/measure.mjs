/**
 * "Am I affected, and by how much?"
 *
 * Loads the stock and the patched implementation of BOTH hot functions into one process and times them against
 * the same config, so a single command shows the before and the after. Nothing is installed or reinstalled, and
 * the answer does not depend on whether you have adopted the patches yet.
 *
 * Run:  pnpm measure
 * Size: LEAF_COUNT=70 CONTAINER_COUNT=27 SLOTS_PER_CONTAINER=4 pnpm measure
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { count, ms, PAYLOAD_DIST, stageVariants, UI_DIST } from './lib/variants.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const modules = path.resolve(here, '../node_modules')
const patches = path.resolve(here, '../patches')

const { getPayload } = await import('payload')
const { getSchemaMap } = await import('@payloadcms/ui/utilities/getSchemaMap')
const { librarySummary } = await import('../src/blocks/generate.ts')

const config = await (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config })

const i18n = { fallbackLanguage: 'en', language: 'en', t: (key) => key, translations: {} }
const COLLECTIONS = ['simple', 'layouts']

const rule = (char = '─') => console.log('  ' + char.repeat(78))
const speedup = (before, after) => (after > 0 ? `${(before / after).toFixed(0)}x` : '—')

const { version } = JSON.parse(readFileSync(path.join(modules, 'payload/package.json'), 'utf8'))
console.log(`\n  Payload ${version} · Node ${process.version}`)
console.log(`  Library: ${librarySummary()}`)

// ── Defect 1 ────────────────────────────────────────────────────────────────────────────────────────────────
const ui = stageVariants({
  entry: 'traverseFields.js',
  packageDir: path.join(modules, '@payloadcms/ui'),
  patchFile: path.join(patches, '@payloadcms__ui.patch'),
  relDir: UI_DIST,
})
console.log(`  Installed packages are ${ui.installedIsPatched ? 'PATCHED' : 'stock'} — both variants staged anyway.\n`)

const { buildClientFieldSchemaMap: stockBuild } = await import(ui.stockUrl('index.js'))
const { buildClientFieldSchemaMap: patchedBuild } = await import(ui.patchedUrl('index.js'))

console.log('  buildClientFieldSchemaMap — built once per collection per PROCESS')
console.log('  (every cold server, every deploy, and in development every hot reload)\n')
rule()
console.log('  collection        schema paths          stock        patched     speedup')
rule()

for (const collectionSlug of COLLECTIONS) {
  const args = () => ({
    collectionSlug,
    config: payload.config,
    i18n,
    payload,
    schemaMap: getSchemaMap({ collectionSlug, config: payload.config, i18n }),
  })

  const t0 = performance.now()
  const stockResult = stockBuild(args())
  const stockMs = performance.now() - t0

  const t1 = performance.now()
  patchedBuild(args())
  const patchedMs = performance.now() - t1

  console.log(
    `  ${collectionSlug.padEnd(14)}${count(stockResult.clientFieldSchemaMap.size).padStart(13)}` +
      `${ms(stockMs).padStart(15)}${ms(patchedMs).padStart(15)}${speedup(stockMs, patchedMs).padStart(12)}`,
  )
}
rule()
ui.cleanup()

// ── Defect 2 ────────────────────────────────────────────────────────────────────────────────────────────────
const perms = stageVariants({
  entry: 'populateFieldPermissions.js',
  packageDir: path.join(modules, 'payload'),
  patchFile: path.join(patches, 'payload.patch'),
  relDir: PAYLOAD_DIST,
})

const { getEntityPermissions: stockPerms } = await import(perms.stockUrl('getEntityPermissions.js'))
const { getEntityPermissions: patchedPerms } = await import(perms.patchedUrl('getEntityPermissions.js'))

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

const admin = { id: 1, collection: 'users', email: 'admin@example.com', role: 'admin' }

const leaves = (value, n = 0) => {
  if (value === null || typeof value !== 'object') {
    return n + 1
  }
  for (const key of Object.keys(value)) {
    n = leaves(value[key], n)
  }
  return n
}

console.log('\n  getEntityPermissions — recomputed on EVERY admin request (it depends on the user, so')
console.log('  there is no cache to hide behind)\n')
rule()
console.log('  collection             leaves          stock        patched     speedup')
rule()

for (const collectionSlug of COLLECTIONS) {
  const entity = payload.config.collections.find((c) => c.slug === collectionSlug)
  const operations = ['create', 'read', 'update', 'delete', ...(entity.versions ? ['readVersions'] : [])]
  const args = () => ({
    blockReferencesPermissions: {},
    entity,
    entityType: 'collection',
    fetchData: false,
    operations,
    req: req(admin),
  })

  const t0 = performance.now()
  const stockResult = await stockPerms(args())
  const stockMs = performance.now() - t0

  const t1 = performance.now()
  await patchedPerms(args())
  const patchedMs = performance.now() - t1

  console.log(
    `  ${collectionSlug.padEnd(14)}${count(leaves(stockResult)).padStart(13)}` +
      `${ms(stockMs).padStart(15)}${ms(patchedMs).padStart(15)}${speedup(stockMs, patchedMs).padStart(12)}`,
  )
}
rule()
perms.cleanup()

console.log(`
  The 'simple' collection has three plain fields and no blocks. It is the control: if the cost came from
  the document, the database, or the collection being opened, it would be slow too. It is not. The cost is
  a function of the SIZE OF THE CONFIG, and every collection pays it.

  Change the library size to see the shape of the curve:
      LEAF_COUNT=10 pnpm measure
      LEAF_COUNT=70 CONTAINER_COUNT=27 pnpm measure
`)

process.exit(0)

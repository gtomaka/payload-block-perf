/**
 * Compares stock and patched `buildClientFieldSchemaMap` output: same keys, same values, same iteration order.
 *
 * Values are compared by identity where they come straight from the config and deep-equal where they were
 * built. The order check is why the patch restores insertion order after its binary search — a Map with
 * matching entries in a different order would pass most tests and still be a behaviour change.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { count, ms, stageVariants, UI_DIST } from './lib/variants.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const modules = path.resolve(here, '../node_modules')

const { getPayload } = await import('payload')
const { getSchemaMap } = await import('@payloadcms/ui/utilities/getSchemaMap')

const config = await (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config })
const i18n = { fallbackLanguage: 'en', language: 'en', t: (key) => key, translations: {} }

const ui = stageVariants({
  entry: 'traverseFields.js',
  packageDir: path.join(modules, '@payloadcms/ui'),
  patchFile: path.resolve(here, '../patches/@payloadcms__ui.patch'),
  relDir: UI_DIST,
})

const { buildClientFieldSchemaMap: stock } = await import(ui.stockUrl('index.js'))
const { buildClientFieldSchemaMap: patched } = await import(ui.patchedUrl('index.js'))

let failures = 0
console.log('')

for (const collectionSlug of payload.config.collections.map((c) => c.slug)) {
  const args = () => ({
    collectionSlug,
    config: payload.config,
    i18n,
    payload,
    schemaMap: getSchemaMap({ collectionSlug, config: payload.config, i18n }),
  })

  const t0 = performance.now()
  const a = stock(args()).clientFieldSchemaMap
  const stockMs = performance.now() - t0

  const t1 = performance.now()
  const b = patched(args()).clientFieldSchemaMap
  const patchedMs = performance.now() - t1

  const keysA = [...a.keys()]
  const keysB = [...b.keys()]

  const missing = keysA.filter((k) => !b.has(k))
  const extra = keysB.filter((k) => !a.has(k))

  // Order, compared position by position rather than as sets.
  let firstOrderDiff = -1
  for (let i = 0; i < Math.max(keysA.length, keysB.length); i++) {
    if (keysA[i] !== keysB[i]) {
      firstOrderDiff = i
      break
    }
  }

  let differing = 0
  const examples = []
  for (const key of keysA) {
    const va = a.get(key)
    const vb = b.get(key)
    if (va === vb) {
      continue
    }
    if (JSON.stringify(va) === JSON.stringify(vb)) {
      continue
    }
    differing += 1
    if (examples.length < 3) {
      examples.push(key)
    }
  }

  const ok = missing.length === 0 && extra.length === 0 && differing === 0 && firstOrderDiff === -1
  if (!ok) {
    failures += 1
  }

  console.log(
    `  ${ok ? '✓' : '✗'} ${collectionSlug.padEnd(12)} ${count(keysA.length).padStart(9)} entries   ` +
      `${ms(stockMs).padStart(12)} -> ${ms(patchedMs).padStart(9)}`,
  )
  if (missing.length) {
    console.log(`      missing in patched: ${missing.length} (e.g. ${missing.slice(0, 3).join(', ')})`)
  }
  if (extra.length) {
    console.log(`      extra in patched:   ${extra.length} (e.g. ${extra.slice(0, 3).join(', ')})`)
  }
  if (differing) {
    console.log(`      differing values:   ${differing} (e.g. ${examples.join(', ')})`)
  }
  if (firstOrderDiff !== -1) {
    console.log(
      `      order diverges at position ${firstOrderDiff}: ` +
        `${JSON.stringify(keysA[firstOrderDiff])} vs ${JSON.stringify(keysB[firstOrderDiff])}`,
    )
  }
}

ui.cleanup()

console.log(
  failures === 0
    ? '\n  VERDICT: same entries, same values, same order. The patch is behaviour-preserving.\n'
    : `\n  VERDICT: ${failures} collection(s) DIFFER — do not ship.\n`,
)
process.exit(failures === 0 ? 0 : 1)

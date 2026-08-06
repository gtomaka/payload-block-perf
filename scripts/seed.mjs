/**
 * Creates an admin user and one layout document, so the browser walkthrough has something to open.
 *
 * Needs tables, so run it with DB_PUSH=true.
 */

import { getPayload } from 'payload'

import { containerSlugs, leafSlugs, SLOTS_PER_CONTAINER } from '../src/blocks/generate.ts'

const config = await (await import('../src/payload.config.ts')).default
const payload = await getPayload({ config })

const EMAIL = 'admin@example.com'
const PASSWORD = 'admin'

const existing = await payload.find({ collection: 'users', limit: 1, where: { email: { equals: EMAIL } } })
if (existing.docs.length === 0) {
  await payload.create({ collection: 'users', data: { email: EMAIL, password: PASSWORD, role: 'admin' } })
  console.log(`  user   ${EMAIL} / ${PASSWORD}`)
} else {
  console.log(`  user   ${EMAIL} (already there)`)
}

/** A container with each of its slots filled, plus two leaves sitting at the root. */
const container = { blockType: containerSlugs[0] }
for (let s = 1; s <= SLOTS_PER_CONTAINER; s++) {
  container[`slot${s}`] = [
    { blockType: leafSlugs[s % leafSlugs.length], heading: `Nested leaf in slot ${s}`, count: s, enabled: true },
  ]
}

const layouts = await payload.find({ collection: 'layouts', limit: 1 })
if (layouts.docs.length === 0) {
  const doc = await payload.create({
    collection: 'layouts',
    data: {
      title: 'Demo layout',
      adminNote: 'Only an admin can read this field.',
      blocks: [
        { blockType: leafSlugs[0], heading: 'A leaf at the root', count: 1, enabled: true },
        container,
        { blockType: leafSlugs[1], heading: 'Another root leaf', count: 2, enabled: false },
      ],
    },
  })
  console.log(`  layout id ${doc.id} — "Demo layout", ${doc.blocks?.length ?? 0} blocks at the root`)
} else {
  console.log(`  layout id ${layouts.docs[0].id} (already there)`)
}

console.log(`\n  ${leafSlugs.length} leaf blocks + ${containerSlugs.length} containers in the picker\n`)
process.exit(0)

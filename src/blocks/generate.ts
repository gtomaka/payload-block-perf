import type { Block } from 'payload'

/**
 * A synthetic block library, sized by environment variables.
 *
 * LEAF_COUNT content blocks, each with one richText field — that count is the multiplier in the schema-map
 * defect. CONTAINER_COUNT containers with SLOTS_PER_CONTAINER slots each, every slot accepting every leaf
 * through `blockReferences`. The slots are what make paths multiply rather than add: a slot that accepts 40
 * leaves enumerates all 40, in every slot, in every container, in every root.
 *
 * Names are deliberately meaningless. These defects are about the shape of a config, not its subject matter.
 */

const readCount = (name: string, fallback: number): number => {
  const raw = process.env[name]
  if (raw === undefined || raw === '') {
    return fallback
  }
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer, received ${JSON.stringify(raw)}`)
  }
  return parsed
}

export const LEAF_COUNT = readCount('LEAF_COUNT', 40)
export const CONTAINER_COUNT = readCount('CONTAINER_COUNT', 12)
export const SLOTS_PER_CONTAINER = readCount('SLOTS_PER_CONTAINER', 4)

const pad = (n: number): string => String(n).padStart(2, '0')

export const leafSlugs: string[] = Array.from({ length: LEAF_COUNT }, (_, i) => `leaf${pad(i + 1)}`)
export const containerSlugs: string[] = Array.from({ length: CONTAINER_COUNT }, (_, i) => `container${pad(i + 1)}`)

/** One richText field, plus three plain ones so the block is not unrealistically thin. */
const leafBlock = (slug: string): Block => ({
  slug,
  fields: [
    { name: 'heading', type: 'text' },
    { name: 'body', type: 'richText' },
    { name: 'count', type: 'number' },
    { name: 'enabled', type: 'checkbox' },
  ],
  interfaceName: `Leaf_${slug}`,
})

/** Every slot accepts every leaf, which is where the multiplication comes from. */
const containerBlock = (slug: string): Block => ({
  slug,
  fields: Array.from({ length: SLOTS_PER_CONTAINER }, (_, s) => ({
    name: `slot${s + 1}`,
    type: 'blocks' as const,
    blockReferences: leafSlugs,
    blocks: [],
  })),
  interfaceName: `Container_${slug}`,
})

export const leafBlocks: Block[] = leafSlugs.map(leafBlock)
export const containerBlocks: Block[] = containerSlugs.map(containerBlock)

/** Registered on the config so `blockReferences` can resolve them by slug. */
export const allBlocks: Block[] = [...leafBlocks, ...containerBlocks]

/** What a layout document may hold at its root: any container, or any leaf directly. */
export const rootBlockReferences: string[] = [...containerSlugs, ...leafSlugs]

export const librarySummary = () =>
  `${LEAF_COUNT} leaf blocks, ${CONTAINER_COUNT} containers x ${SLOTS_PER_CONTAINER} slots ` +
  `(${CONTAINER_COUNT * SLOTS_PER_CONTAINER} slots, each accepting all ${LEAF_COUNT} leaves)`

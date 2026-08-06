import type { Block } from 'payload'

/**
 * A synthetic block library, sized by environment variables.
 *
 * The shape here is the one that makes the two defects visible, reduced to the minimum that still shows them:
 *
 *   - LEAF_COUNT content blocks, each carrying ONE richText field (plus three plain fields, so a block is not
 *     degenerate). The richText field count is the multiplier in defect 1.
 *   - CONTAINER_COUNT layout blocks, each with SLOTS_PER_CONTAINER slots. Every slot accepts every leaf, by
 *     `blockReferences`. This is what makes the path count multiply rather than add: one slot that accepts 40
 *     leaves enumerates all 40, in every slot, in every container, in every root.
 *
 * Nothing here is domain-specific on purpose. The blocks are named `leaf01…`, `container01…` and their fields
 * `heading` / `body` / `count` / `enabled`, because the defects are about the SHAPE of a config, not about what
 * the blocks mean. Substitute your own library and the numbers move with it.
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

/** One richText field is the point; the other three keep the block from being unrealistically thin. */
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

/** Every slot accepts every leaf — the multiplication that a real container library also produces. */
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

import type { CollectionConfig } from 'payload'

import { rootBlockReferences } from '../blocks/generate'

const isAdmin = ({ req }: { req: { user?: { role?: string } | null } }) => req.user?.role === 'admin'

/**
 * The collection the block library is mounted on.
 *
 * Access control is deliberately not open: `getEntityPermissions` has to produce a tree with some `false` leaves
 * in it, otherwise a comparison between two implementations proves nothing for anyone but an admin. The
 * field-level rule on `adminNote` is there for the same reason — it denies at a depth that a whole-collection
 * rule would not reach.
 */
export const Layouts: CollectionConfig = {
  slug: 'layouts',
  access: {
    create: isAdmin,
    delete: isAdmin,
    read: () => true,
    update: isAdmin,
  },
  admin: {
    useAsTitle: 'title',
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'adminNote',
      type: 'text',
      access: {
        read: isAdmin,
        update: isAdmin,
      },
    },
    {
      name: 'blocks',
      type: 'blocks',
      blockReferences: rootBlockReferences,
      blocks: [],
    },
  ],
  versions: {
    drafts: true,
  },
}

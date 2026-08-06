import type { CollectionConfig } from 'payload'

import { rootBlockReferences } from '../blocks/generate'

const isAdmin = ({ req }: { req: { user?: { role?: string } | null } }) => req.user?.role === 'admin'

/**
 * The collection the block library is mounted on.
 *
 * Access control is not open, so that `getEntityPermissions` produces a tree with `false` leaves in it — a
 * comparison of two all-true trees would prove nothing. The field rule on `adminNote` denies at a depth a
 * collection-level rule does not reach.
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

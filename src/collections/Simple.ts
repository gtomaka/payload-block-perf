import type { CollectionConfig } from 'payload'

/**
 * The control: three plain fields, no blocks. Its schema map builds in about a millisecond while `layouts`
 * takes tens of seconds, which is how the measurement shows the cost comes from the config rather than from
 * the document, the database, or the collection being opened.
 */
export const Simple: CollectionConfig = {
  slug: 'simple',
  fields: [
    { name: 'title', type: 'text' },
    { name: 'count', type: 'number' },
    { name: 'enabled', type: 'checkbox' },
  ],
}

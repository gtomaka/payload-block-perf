import type { CollectionConfig } from 'payload'

/**
 * The control.
 *
 * Three plain fields, no blocks. It exists so the measurement has something to contrast against: if this
 * collection is also slow, the cost is not what this repository claims it is. In practice it builds its schema
 * map in about a millisecond while `layouts` takes tens of seconds — which is the whole point. The cost does not
 * come from the document, or the database, or the collection being opened. It comes from the size of the config.
 */
export const Simple: CollectionConfig = {
  slug: 'simple',
  fields: [
    { name: 'title', type: 'text' },
    { name: 'count', type: 'number' },
    { name: 'enabled', type: 'checkbox' },
  ],
}

import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { allBlocks } from './blocks/generate'
import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Layouts } from './collections/Layouts'
import { Simple } from './collections/Simple'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  // The generated library is registered here so `blockReferences` elsewhere can resolve blocks by slug.
  blocks: allBlocks,
  collections: [Users, Media, Layouts, Simple],
  editor: lexicalEditor(),
  // Defaulted so the repository runs with no setup at all. This is a local reproduction with no data worth
  // protecting; set PAYLOAD_SECRET in `.env` if you point it at anything real.
  secret: process.env.PAYLOAD_SECRET || 'payload-block-perf-local-reproduction-only',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: sqliteAdapter({
    client: {
      url: process.env.DATABASE_URL || 'file:./repro.db',
    },
    // Off by default: the measurement scripts never read or write a document, and pushing a schema for a large
    // generated library costs minutes and thousands of tables. `pnpm dev:push` turns it on for the browser
    // walkthrough, which is the only part that needs real tables.
    push: process.env.DB_PUSH === 'true',
  }),
  sharp,
  plugins: [],
})

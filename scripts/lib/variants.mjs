import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Stage a stock copy and a patched copy of one package directory, side by side, so both can be loaded into a
 * single process and compared.
 *
 * Two properties matter here:
 *
 *   1. It works whether or not the patch is currently installed. The installed state is detected by looking for
 *      a marker the patch introduces, and the missing variant is produced by applying the patch forwards or
 *      backwards as needed. So `pnpm measure` tells the same story before and after you adopt the patch.
 *   2. The copies are placed as SIBLINGS of the original directory. Relative imports inside them keep working,
 *      and bare imports still resolve up through the same `node_modules`, so nothing but the traversal differs.
 */

const MARKER = 'PAYLOAD-BLOCK-PERF'

/** `a/dist/utilities/<dir>/<file>` — one strip level per slash, leaving the bare filename. */
const stripLevel = (patchText) => {
  const line = patchText.split('\n').find((l) => l.startsWith('--- a/'))
  if (!line) {
    throw new Error('Patch has no `--- a/` header; cannot determine the strip level.')
  }
  return line.slice('--- '.length).split('/').length - 1
}

const applyPatch = (dir, patchFile, strip, reverse) => {
  const args = ['-p' + strip, '-s', '-d', dir, '-i', patchFile]
  if (reverse) {
    args.unshift('-R')
  }
  execFileSync('patch', args, { stdio: 'pipe' })
}

/**
 * @param {object} args
 * @param {string} args.packageDir  absolute path to the installed package root
 * @param {string} args.relDir      directory to copy, relative to the package root
 * @param {string} args.entry       file inside `relDir` whose contents reveal the installed state
 * @param {string} args.patchFile   absolute path to the patch
 */
export const stageVariants = ({ entry, packageDir, patchFile, relDir }) => {
  if (!existsSync(patchFile)) {
    throw new Error(`Patch file not found: ${patchFile}`)
  }
  const installed = path.join(packageDir, relDir)
  if (!existsSync(installed)) {
    throw new Error(
      `Not found: ${installed}\n` +
        `This Payload version does not have that file where this repository expects it. See the version table ` +
        `in README.md.`,
    )
  }

  const patchText = readFileSync(patchFile, 'utf8')
  const strip = stripLevel(patchText)
  const installedIsPatched = readFileSync(path.join(installed, entry), 'utf8').includes(MARKER)

  // The pid keeps two concurrent runs (say `measure` and `verify`) from staging over each other's copies.
  const stockDir = `${installed}__stock_${process.pid}`
  const patchedDir = `${installed}__patched_${process.pid}`

  for (const dir of [stockDir, patchedDir]) {
    rmSync(dir, { force: true, recursive: true })
    cpSync(installed, dir, { recursive: true })
  }

  // Bring each copy to the variant it is named for, from whatever the install happens to be.
  if (installedIsPatched) {
    applyPatch(stockDir, patchFile, strip, true)
  } else {
    applyPatch(patchedDir, patchFile, strip, false)
  }

  const cleanup = () => {
    rmSync(stockDir, { force: true, recursive: true })
    rmSync(patchedDir, { force: true, recursive: true })
  }

  return {
    cleanup,
    installedIsPatched,
    patchedUrl: (file) => pathToFileURL(path.join(patchedDir, file)).href,
    stockUrl: (file) => pathToFileURL(path.join(stockDir, file)).href,
  }
}

export const UI_DIST = 'dist/utilities/buildClientFieldSchemaMap'
export const PAYLOAD_DIST = 'dist/utilities/getEntityPermissions'

export const ms = (n) => `${Math.round(n).toLocaleString('en-US')} ms`
export const count = (n) => n.toLocaleString('en-US')

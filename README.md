# payload-block-perf

Two quadratic hot spots in Payload's admin server, a reproduction that measures them, and patches that remove
them.

If your Payload admin panel is slow in a way that does not match how much data you have — the **first** document
you open after a server start takes tens of seconds while the second one is fine, or every hot reload in
development stalls for half a minute — this may be why. Neither hot spot touches the database or the document.
Both walk the whole config, so the cost is set by how many block types and `richText` fields you have declared,
not by what an editor put on the page.

Both are present in **3.87.0**, the current release at the time of writing.

> Unofficial. Not affiliated with Payload CMS, Inc. See [NOTICE](NOTICE).

## Am I affected?

```bash
pnpm install
pnpm measure
```

That builds a synthetic block library, then loads the stock and the patched implementation of both functions
into one process and times them against the same config. Nothing is installed, patched or reinstalled to do it,
and the answer does not depend on whether you have adopted the patches yet.

On Payload 3.87.0, Node 24.3, an Apple Silicon laptop, with 12 containers × 4 slots and the leaf count varied:

| leaf blocks | schema paths | `buildClientFieldSchemaMap` | patched | speedup |
|---|---|---|---|---|
| 10 | 6,461 | 498 ms | 12 ms | 42× |
| 20 | 12,831 | 2,023 ms | 22 ms | 94× |
| 30 | 19,201 | 4,502 ms | 33 ms | 137× |
| 40 | 25,571 | 8,024 ms | 43 ms | 185× |

**Doubling the config roughly quadruples the time**, which is what makes this hard to spot: a library small
enough to feel fine says nothing about the one twice its size. The absolute figures move with the machine —
the 40-leaf row measured 8.0 s here and 11.2 s an hour later on a busier laptop — so the ratios are the part
to read.

The repo also builds a `simple` collection with three plain fields and no blocks. It stays at about a
millisecond. That is the control: the cost is not in the document, the database, or the collection you opened.

Vary the size yourself:

```bash
LEAF_COUNT=10 pnpm measure
LEAF_COUNT=70 CONTAINER_COUNT=27 SLOTS_PER_CONTAINER=4 pnpm measure
```

At 70 leaf blocks, 27 containers and 108 slots:

| | paths / leaves | stock | patched | speedup |
|---|---|---|---|---|
| `buildClientFieldSchemaMap` (per process) | 99,386 | **128,563 ms** | 282 ms | 455× |
| `getEntityPermissions` (per **request**) | 160,820 | 104 ms | 10 ms | 10× |

Two minutes before the first admin screen renders, then 100 ms on every request after that. The second row
never warms up: permissions depend on the user, so nothing caches them.

## Defect 1 — `buildClientFieldSchemaMap` rescans the whole map, once per `richText` field

`@payloadcms/ui/dist/utilities/buildClientFieldSchemaMap/traverseFields.js`, the `richText` branch:

```js
const richTextFieldSchemaMap = new Map()
for (const [path, subField] of schemaMap.entries()) {
  if (path.startsWith(`${schemaPath}.`)) {
    richTextFieldSchemaMap.set(path, subField)
  }
}
```

To collect one `richText` field's sub-paths, it walks **every** entry of the schema map. That walk runs once for
every `richText` field in the config, so the total is (number of `richText` fields) × (size of the schema map).
Both factors grow with the config, which is where the quadratic comes from.

The result is cached per collection per process, which is why a warm click never shows it — and why every cold
server, every deploy, and in development **every hot reload** pays it again before the first screen renders.

The fix: keys that share a prefix are contiguous once sorted, so the same range can be found by binary search
and read off until the prefix stops matching. The index is memoised per schema map, which Payload already
caches, so it is built once. The matched keys are then restored to the schema map's own insertion order, so the
resulting `Map` has the same entries, the same values **and the same iteration order** as before.

## Defect 2 — `populateFieldPermissions` walks a referenced block once per mount point

`payload/dist/utilities/getEntityPermissions/populateFieldPermissions.js`.

The loop that assigns permissions per operation already caches a referenced block's permission object in
`blockReferencesPermissions` and reuses it. But the loop that follows recurses into `block.fields` regardless,
rebuilding the identical subtree into that same shared object — once for every place the block is mounted. A
library where each container slot accepts every leaf block turns that into (containers × slots × leaves) subtree
walks where (leaves) would do.

Unlike the schema map, **this is not cached**: permissions depend on the user, so it is recomputed on every
admin request.

The fix skips the repeat walk — but on an **identity** test, not on "have we seen this slug before":

```js
if (typeof _block === 'string') {
  if (blockReferencesPermissions[_block] === blockPermission) {
    continue
  }
  if (!blockReferencesPermissions[_block]) {
    blockReferencesPermissions[_block] = blockPermission
  }
}
```

Getting that wrong is how the first attempt here failed its own verifier. The cached object is the object at
the current mount point only when the operation loop took its cache-hit branch. If the cache was filled part
way through the *same* field — by recursing into an earlier sibling that mounts the same slug deeper down —
then this one is a different, still-empty object, and skipping it leaves `undefined` where a permission
belongs. Comparing by identity skips only the walk that would rewrite a subtree already in that object.

Whether a config hits that case depends on the order blocks are listed in: leaves before containers avoids it,
the reverse does not. Not something to rely on.

## Using the patches in your project

Copy `patches/` into your project, then:

**pnpm 11** — in `pnpm-workspace.yaml` (pnpm 10 and earlier read this from `package.json` under `pnpm`):

```yaml
patchedDependencies:
  '@payloadcms/ui@3.87.0': patches/@payloadcms__ui.patch
  'payload@3.87.0': patches/payload.patch
```

**npm** — via [`patch-package`](https://github.com/ds300/patch-package): rename the files to its
`<pkg>+<version>.patch` convention and add `"postinstall": "patch-package"`.

**yarn** — `yarn patch @payloadcms/ui`, apply the same change in the staging directory, `yarn patch-commit`.

**bun** — `bun patch @payloadcms/ui`, apply the same change, `bun patch --commit`.

Pinning to an exact version, as above, is deliberate: an upgrade then fails loudly instead of silently dropping
the fix. Dropping the version suffix applies the patch to whatever is installed — more convenient, less safe.

### Which versions these apply to

Checked by applying each patch to the published tarball of each version:

| patch | applies cleanly |
|---|---|
| `@payloadcms__ui.patch` | **3.20.0 – 3.87.0** (every version sampled across that range) |
| `payload.patch` | **3.65.0 – 3.87.0** (the file does not exist at 3.64.0 and earlier) |

**Everything in this repository was run on 3.87.0 only.** That table means the diff applies without conflict,
which is a statement about the surrounding lines — not about the patched code having been executed there. If
you are on an older version, apply the patch and run `pnpm verify:schema-map` and `pnpm verify:permissions`
against your own config before trusting it.

The `richText` branch behind defect 1 has been there for essentially all of Payload 3.

## Verifying before you trust it

```bash
pnpm verify:schema-map     # same entries, same values, same iteration order
pnpm verify:permissions    # raw permission trees, leaf by leaf, across principals that get denied
```

Both load the stock and the patched implementation into one process and compare their output directly.

The permissions patch touches access control, so its verifier compares the **raw** `getEntityPermissions`
output rather than the sanitized one — `sanitizePermissions` collapses an all-true tree to `true`, which would
hide every difference for an admin. It runs principals that get denied, not just the admin who gets everything,
and names any leaf that moved.

**Run it against your own config before adopting the patch.** The safety argument assumes field access
functions are deterministic within a request; one that counts its own calls or reads mutable external state
would see the difference. Only a run against your rules answers for your rules.

## Seeing it in a browser

The measurements above are headless. To watch the panel itself stall:

```bash
pnpm seed        # creates the tables, an admin user and one layout document
pnpm dev         # http://localhost:3000/admin — admin@example.com / admin
```

Open a `layouts` document. The first open after a server start is the slow one and later opens are fast:
`getClientSchemaMap` keeps the built map in a process global keyed by collection slug and returns early on a
hit, so the cost is paid once per process.

Measured over HTTP on a 20-leaf library, logged in, with the admin route compiled beforehand so its compile is
not inside the timing — three fresh server processes per stack:

| | cold open | warm open |
|---|---|---|
| stock | 1.23 s | 0.18 s |
| patched | 0.72 s | 0.17 s |

The 0.51 s difference is the schema map, and it matches what `pnpm measure` reports headlessly for that size
(518 ms → 12 ms). The warm column is identical either way, which is the point: once the map is cached there is
nothing left for the patch to save.

Table count grows quickly with the library size, so start small (`LEAF_COUNT=10`) if you are pushing a schema.

## What is in here

```
patches/              the two patches
src/blocks/           the generator — LEAF_COUNT, CONTAINER_COUNT, SLOTS_PER_CONTAINER
src/collections/      layouts (the library is mounted here), simple (the control)
scripts/measure.mjs   stock vs patched, both defects, one process
scripts/verify-*.mjs  the equivalence proofs
scripts/seed.mjs      tables, an admin user and one layout, for the browser walkthrough
```

The blocks are called `leaf01`, `container01` and their fields `heading` / `body` / `count` / `enabled` on
purpose. These defects are about the shape of a config, not about what the blocks mean.

## What was actually run

Worth being explicit, since the point of this repo is evidence:

- Both defects measured on 3.87.0 across four library sizes, stock against patched in one process.
- `pnpm verify:schema-map` and `pnpm verify:permissions` green. The permissions verifier is not decorative — it
  rejected the first version of that patch with 270 differences, which is how the identity bug above was found.
- The patches applied to published tarballs with `patch --dry-run` for the version ranges in the table.
- `pnpm install` with `patchedDependencies` uncommented, then confirmed the patched code is what ends up in
  `node_modules` — and that it is what actually runs: the schema-map helper appears in Next's server bundle,
  and `payload` is externalised, so its patched file is loaded straight from `node_modules`.
- The admin panel served over HTTP on both stacks, logged in, cold and warm, three server processes each.

Not run here: the npm / yarn / bun instructions above (written from their documented behaviour, not executed),
a production `pnpm build && pnpm start`, and the patched code on any version other than 3.87.0 — the version
table says the patches *apply*, which is not the same as saying they were exercised there.

## Status

Not submitted upstream yet. The patches change compiled `dist` output, which is the right shape for adopting a
fix today and the wrong shape for a pull request — that would target `src` on the `3.x` branch, with a test.

Payload 4 (`main`) appears to carry the same two shapes, but this repository does not test it, because it pins a
stable 3.x release.

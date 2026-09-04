/**
 * prep-derivatives — build `public-derived/` from `public/`, so the app ships assets sized for the
 * surfaces that display them instead of at print resolution.
 *
 * Usage:  npm run prep-derivatives          (also runs automatically from `predev` / `prebuild`)
 *         npm run prep-derivatives -- --force   (ignore the freshness check, rebuild everything)
 *
 * ## What it does, and why it is a separate tree
 *
 * `public/assets` is 893 MB of print-resolution scans and is the pristine archive: it is what
 * `scripts/prep-assets.mjs` writes, what `scripts/assetDimensions.test.ts` measures, and what the
 * repo commits. **This script never modifies it.** It writes a parallel `public-derived/` tree —
 * gitignored — that Vite is pointed at instead (`vite.config.ts`'s `publicDir`), so both the dev
 * server and the production build serve the derived files under the same `/assets/...` URLs while
 * git history and the originals stay untouched.
 *
 * Per image, relative to `public/assets/`:
 *
 *  - **Resized to its family's budget** if it exceeds it (`src/assets/assetBudgets.ts`, which
 *    documents where every budget number comes from). Never upscaled.
 *  - **Card scans additionally get `@256w` / `@512w` variants** beside the primary, which
 *    `hud/common/cardSrcSet.ts` turns into a `srcset` for the browser to choose from.
 *  - Everything else — `.obj` models, `config.js`, favicons, anything not a raster — is copied
 *    through byte-for-byte.
 *
 * ## Why not just resize `public/` in place
 *
 * Three reasons, each sufficient. The committed art is a derived artifact of a separate ~4 GB
 * assets repo, but it is the only copy this repo has, and a lossy resize is not reversible. Several
 * modules carry crop rectangles measured in the SOURCE files' own pixel space
 * (`hud/left/playerCardArt.ts`'s `WORKER_ICON_CROP` against 6000 × 9000,
 * `hud/build/moduleBaseFrontCrop.ts`'s `sourceHeight`), and `prep-assets.mjs` reads them at their
 * committed size. And rewriting ~700 binaries would add the new blobs to a `.git` that is already
 * 908 MB while orphaning the old ones.
 *
 * ## Freshness
 *
 * A derived file is rebuilt when it is missing, older than its source, or older than this script or
 * the budget table (so changing a budget rebuilds everything that depends on it). `--force` skips
 * the check. Later runs are seconds; a cold run — CI and the Docker build, which always start from
 * a fresh checkout — does the whole tree, so the work is spread across `CONCURRENCY` sharp
 * pipelines rather than done one file at a time.
 */
import { readdir, stat, mkdir, copyFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { availableParallelism } from 'node:os'
import sharp from 'sharp'
import {
  CARD_VARIANT_WIDTHS,
  assetBudget,
  isCardAsset,
  variantFileName,
} from '../src/assets/assetBudgets.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const SRC_DIR = resolve(ROOT, 'public')
const OUT_DIR = resolve(ROOT, 'public-derived')
const ASSETS_PREFIX = 'assets/'

const RASTER = new Set(['.png', '.jpg', '.jpeg'])
const force = process.argv.includes('--force')

/** How many images to derive at once. sharp releases the event loop while it works, so this is
 *  bounded by cores rather than by I/O; `availableParallelism` is the honest number and the `4`
 *  floor keeps a single-core CI runner from serialising completely. */
const CONCURRENCY = Math.max(4, availableParallelism())

/** Run `worker` over `items` with at most `CONCURRENCY` in flight, preserving nothing about order —
 *  every job here writes its own file and shares no state but the counters. */
async function inParallel(items, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) await worker(items[next++])
  })
  await Promise.all(runners)
}

/** Files whose mtime invalidates every derivative — the recipe, not the ingredients. */
const RECIPE_FILES = [
  resolve(HERE, 'prep-derivatives.mjs'),
  resolve(ROOT, 'src/assets/assetBudgets.ts'),
]

async function mtime(path) {
  try {
    return (await stat(path)).mtimeMs
  } catch {
    return null
  }
}

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) await walk(full, out)
    else out.push(full)
  }
  return out
}

/**
 * Whether an image of `width` x `height` exceeds `budget`, under the rule `boundBy` names.
 *
 * Cards are bounded by WIDTH rather than longest edge: every display-size clamp in this app is
 * expressed in card width, and a card is portrait, so bounding its height would under-supply it.
 */
function exceedsBudget(width, height, budget, boundBy) {
  return boundBy === 'width' ? width > budget : Math.max(width, height) > budget
}

/**
 * Resize `srcPath` into `outPath` at `budget`, or COPY it when it already fits.
 *
 * ⚠️ The copy branch is not an optimisation, it is a correctness rule: **an asset that does not need
 * resizing must never be re-encoded.** The first cut re-encoded everything unconditionally and both
 * failure modes showed up immediately in the output —
 *
 *  - the combat backdrops are PNGs already at or under their budget, and a fresh
 *    `png({ compressionLevel: 9 })` pass made that family **larger** (38 MB -> 48 MB): sharp's
 *    encoder is not the one that produced them, and re-encoding lossless data can only add bytes;
 *  - the 1024² planet and marker JPEGs came out *smaller*, which is worse — that is a second
 *    generation of lossy compression applied to an image nothing asked to change, i.e. quality
 *    spent for a saving the budget never called for.
 *
 * So the only images this script re-encodes are the ones it is actually shrinking, where the resize
 * has already discarded the high-frequency detail a re-encode would have cost.
 */
async function deriveImage(srcPath, outPath, budget, boundBy) {
  const image = sharp(srcPath)
  const { width, height } = await image.metadata()
  await mkdir(dirname(outPath), { recursive: true })

  if (!width || !height || !exceedsBudget(width, height, budget, boundBy)) {
    await copyFile(srcPath, outPath)
    return 'copied'
  }

  const resized = image.resize(
    boundBy === 'width'
      ? { width: budget, withoutEnlargement: true }
      : { width: budget, height: budget, fit: 'inside', withoutEnlargement: true },
  )
  // Re-encoded in the source's own format so nothing downstream has to learn a new extension: the
  // manifests, fixtures and crop tables all name `.jpg`/`.png` paths. Quality 90 rather than a
  // lower "web default" — the resize is doing the saving, and this is the one lossy step in the
  // pipeline, so it is the wrong place to economise against a brief that says no visible loss.
  const ext = extname(srcPath).toLowerCase()
  const encoded =
    ext === '.png'
      ? resized.png({ compressionLevel: 9 })
      : resized.jpeg({ quality: 90, mozjpeg: true })
  await encoded.toFile(outPath)
  return 'resized'
}

async function main() {
  const started = Date.now()
  const recipeMtime = Math.max(...(await Promise.all(RECIPE_FILES.map(mtime))).map((m) => m ?? 0))

  const files = await walk(SRC_DIR)
  let resized = 0
  let variants = 0
  let copied = 0
  let skipped = 0
  let srcBytes = 0
  let outBytes = 0

  // Planned first, executed second: the plan is pure path arithmetic and cheap, and having the
  // whole list up front is what lets the (expensive) half run `CONCURRENCY`-wide.
  const jobs = []
  for (const srcPath of files) {
    const rel = relative(SRC_DIR, srcPath)
    const outPath = join(OUT_DIR, rel)
    const srcStat = await stat(srcPath)
    srcBytes += srcStat.size

    const assetRel = rel.startsWith(ASSETS_PREFIX) ? rel.slice(ASSETS_PREFIX.length) : null
    const isRaster = assetRel !== null && RASTER.has(extname(rel).toLowerCase())

    if (!isRaster) {
      jobs.push({ srcPath, srcMtime: srcStat.mtimeMs, out: outPath, kind: 'copy' })
      continue
    }

    const budget = assetBudget(assetRel)
    const boundBy = isCardAsset(assetRel) ? 'width' : 'longest'
    jobs.push({
      srcPath,
      srcMtime: srcStat.mtimeMs,
      out: outPath,
      budget,
      boundBy,
      kind: 'primary',
    })
    if (isCardAsset(assetRel)) {
      for (const width of CARD_VARIANT_WIDTHS) {
        jobs.push({
          srcPath,
          srcMtime: srcStat.mtimeMs,
          out: join(dirname(outPath), variantFileName(rel.split('/').pop(), width)),
          budget: width,
          boundBy: 'width',
          kind: 'variant',
        })
      }
    }
  }

  await inParallel(jobs, async (job) => {
    const outMtime = await mtime(job.out)
    const fresh = !force && outMtime !== null && outMtime >= job.srcMtime && outMtime >= recipeMtime
    if (fresh) {
      skipped++
    } else if (job.kind === 'copy') {
      await mkdir(dirname(job.out), { recursive: true })
      await copyFile(job.srcPath, job.out)
      copied++
    } else {
      const outcome = await deriveImage(job.srcPath, job.out, job.budget, job.boundBy)
      if (job.kind === 'variant') variants++
      else if (outcome === 'resized') resized++
      else copied++
    }
    outBytes += (await stat(job.out)).size
  })

  // A marker file so a human (or a CI cache) can see what produced this tree.
  await writeFile(
    join(OUT_DIR, '.derived-from'),
    `generated by scripts/prep-derivatives.mjs at ${new Date().toISOString()}\n`,
  )

  const mb = (n) => (n / 1e6).toFixed(1)
  console.log(
    `prep-derivatives: ${resized} resized, ${variants} card variants, ${copied} passed through, ${skipped} up to date`,
  )
  console.log(
    `  public/ ${mb(srcBytes)} MB -> public-derived/ ${mb(outBytes)} MB ` +
      `(${(100 - (outBytes / srcBytes) * 100).toFixed(0)}% smaller) in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  )
}

await main()

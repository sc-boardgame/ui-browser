/**
 * prep-derivatives — build `public-derived/` from `public/`, so the app ships assets sized for
 * the surfaces that display them instead of at print resolution.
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
import { paintScanBackground } from '../src/assets/cardScanEdges.ts'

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
  resolve(ROOT, 'src/assets/cardScanEdges.ts'),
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

/** A card scan with the scanner's white background removed, or `null` when it has none. */
async function withoutScanBackground(srcPath) {
  const { data, info } = await sharp(srcPath).raw().toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  if (paintScanBackground(data, width, height, channels) === 0) return null
  return sharp(data, { raw: { width, height, channels } })
}

/**
 * Resize `srcPath` into `outPath` at `budget`, or COPY it when it already fits.
 *
 * ⚠️ The copy branch is not an optimisation, it is a correctness rule: **an asset that does not
 * need resizing must never be re-encoded** (a card with scanner background is the exception).
 */
async function deriveImage(srcPath, outPath, budget, boundBy, isCard) {
  const image = sharp(srcPath)
  const { width, height } = await image.metadata()
  await mkdir(dirname(outPath), { recursive: true })

  const cleaned = isCard ? await withoutScanBackground(srcPath) : null
  const fits = !width || !height || !exceedsBudget(width, height, budget, boundBy)
  if (fits && !cleaned) {
    await copyFile(srcPath, outPath)
    return 'copied'
  }

  const resized = (cleaned ?? image).resize(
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
      isCard: isCardAsset(assetRel),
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
          isCard: true,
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
      const outcome = await deriveImage(job.srcPath, job.out, job.budget, job.boundBy, job.isCard)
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

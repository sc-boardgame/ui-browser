#!/usr/bin/env node
/**
 * prep-pwa-icons.mjs — derives the PWA manifest's raster icons from the existing
 * `public/favicon.svg`, offline, via `sharp` (already a devDependency; `prep-assets.mjs` is the
 * repo's existing precedent for this "derive at build-prep time, commit the output" shape).
 *
 * Why derive rather than hand-author new art: `docs/ui-element-hookup-guide.md` §1.4's asset
 * policy is "only-permitted-assets + `[PLACEHOLDER]`" — real art is limited to the hand-maintained
 * allowlist `prep-assets.mjs` copies from the repo-root `assets/` tree, and inventing brand-new
 * artwork outside that allowlist is exactly what the policy forbids. `favicon.svg` is not part of
 * that allowlist at all, though — it is the app's own pre-existing, already-committed UI mark
 * (`public/favicon.svg`, linked from `index.html` since before this task), not a piece of scanned
 * game art. Rasterizing an existing repo asset into the sizes a manifest needs is squarely inside
 * the policy's "deriving from an existing repo asset is fine" allowance; this script adds no new
 * artwork, only new encodings of the one mark the repo already ships.
 *
 * Run with:
 *   cd ui-browser && npm run prep-pwa-icons
 * (equivalent to: node scripts/prep-pwa-icons.mjs)
 *
 * Idempotent / re-runnable: deterministic rasterization, no randomness, safe to re-run after
 * `favicon.svg` changes to refresh the derived PNGs.
 *
 * Output goes to `public/icons/` (top-level app chrome, not game art) — a sibling to
 * `public/assets/` (prep-assets.mjs's own output dir), never inside it, so the two generation
 * passes' outputs can never collide or be mistaken for one another.
 */
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..')
const FAVICON_SVG = resolve(REPO_ROOT, 'public', 'favicon.svg')
const ICONS_DIR = resolve(REPO_ROOT, 'public', 'icons')

/**
 * The mark's own background token (`--chrome-bg`, `src/index.css`) — `favicon.svg` itself has a
 * transparent background (fine for a browser tab favicon, composited over the tab's own chrome),
 * but a home-screen/app-switcher icon is composited over an arbitrary wallpaper, so it needs an
 * opaque backing fill matching the app's own chrome rather than showing through to whatever sits
 * behind it. Hardcoded (not imported) — this script runs standalone via plain `node`, outside
 * Vite's module graph, matching `prep-assets.mjs`'s own precedent of hardcoded, not-imported public
 * constants (e.g. that script's `DepletionMarker.tsx` URL comment).
 */
const ICON_BACKGROUND = '#0b0e14'

/**
 * Sizes a Web App Manifest + iOS actually consume:
 *   - 192/512: the two sizes `manifest.webmanifest`'s `icons` array declares (Android's own
 *     minimum recommended pair — 192 for the home-screen icon, 512 for the splash/maskable slot).
 *   - 180: `apple-touch-icon` (`index.html`) — Apple's current largest standard touch-icon size
 *     (covers every modern iPhone; iOS itself downsamples for older devices).
 */
const ICON_SIZES = [180, 192, 512]

async function renderIcon(size) {
  const dest = resolve(ICONS_DIR, `icon-${size}.png`)
  await mkdir(ICONS_DIR, { recursive: true })
  // `density` upscales the SVG's internal rasterization resolution before the resize below, so a
  // 512px output isn't upscaled from a blurrier default render — sharp's SVG loader rasterizes at
  // the SVG's own viewBox size (48x46) by default, far below any of these targets.
  const density = (72 * size) / 48
  await sharp(FAVICON_SVG, { density })
    .resize({
      width: size,
      height: size,
      fit: 'contain',
      background: ICON_BACKGROUND,
    })
    .flatten({ background: ICON_BACKGROUND }) // bakes the background into an opaque PNG (no alpha)
    .png()
    .toFile(dest)
  console.log(`  [pwa-icon] favicon.svg -> public/icons/icon-${size}.png (${size}x${size})`)
}

async function main() {
  console.log(`Source: ${FAVICON_SVG}`)
  console.log(`Dest:   ${ICONS_DIR}\n`)
  for (const size of ICON_SIZES) {
    await renderIcon(size)
  }
  console.log('\nDone.')
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
}

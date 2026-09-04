/**
 * textureCapSweep.test.ts — the drift alarm for the texture size cap.
 *
 * A grep test, in the "hand-maintained allowlist plus a drift alarm" idiom
 * `hud/common/dnd/touchAction.test.ts` and `live/commandsArea.ts` already use, and for the same
 * reason: the failure it guards against is SILENT and only shows up on hardware this repo has no
 * access to. A new `new THREE.TextureLoader()` written the obvious way works perfectly on every
 * desktop it is developed on, and uploads a 2048² or 4267² scan — 17 MB or 73 MB of GPU memory —
 * on a phone that has already spent its budget. That is the exact mechanism behind the Android
 * report `scene/lib/cappedTexture.ts`'s header quotes.
 *
 * The rule this pins is therefore not "textures are small" (no test can see a GPU) but *"every
 * texture in this app is loaded through the one function that caps it"* — which is checkable, and
 * is what actually keeps the property true as files are added.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..') // .../ui-browser/src

/** The one module allowed to construct a loader: it is the thing that does the capping. */
const CAPPING_MODULE = 'scene/lib/cappedTexture.ts'

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) sources(full, out)
    else if (/\.tsx?$/.test(full) && !/\.test\.tsx?$/.test(full)) out.push(full)
  }
  return out
}

describe('every texture reaches the GPU through the cap', () => {
  it('nothing outside cappedTexture.ts constructs a THREE.TextureLoader', () => {
    const offenders: string[] = []
    for (const file of sources(SRC_ROOT)) {
      const rel = relative(SRC_ROOT, file)
      if (rel === CAPPING_MODULE) continue
      if (/new\s+THREE\.TextureLoader\s*\(/.test(readFileSync(file, 'utf8'))) offenders.push(rel)
    }
    expect(
      offenders,
      'construct textures via `loadCappedTexture` (scene/lib/cappedTexture.ts) — a raw TextureLoader uploads print-resolution art to the GPU',
    ).toEqual([])
  })

  it('the suspense path caps too — a `useLoader(THREE.TextureLoader, …)` file also calls capTextureSize', () => {
    // `useLoader` owns the load, so the cap cannot be inside a loader there; it has to be applied to
    // the texture the hook returns. This row is what stops that second path being forgotten: the
    // allowlist above cannot see it, because it never constructs a loader at all.
    const missing: string[] = []
    for (const file of sources(SRC_ROOT)) {
      const text = readFileSync(file, 'utf8')
      if (!/useLoader\s*\(\s*THREE\.TextureLoader/.test(text)) continue
      if (!/capTextureSize\s*\(/.test(text)) missing.push(relative(SRC_ROOT, file))
    }
    expect(missing, 'a useLoader(THREE.TextureLoader) site does not call capTextureSize').toEqual(
      [],
    )
  })

  it('finds the real call sites — the sweep is not passing because it scanned nothing', () => {
    // Without this row, deleting `sources()`'s recursion would make both rows above pass forever.
    const loaderUsers = sources(SRC_ROOT).filter((f) =>
      /loadCappedTexture|capTextureSize/.test(readFileSync(f, 'utf8')),
    )
    expect(loaderUsers.length).toBeGreaterThanOrEqual(8)
  })
})

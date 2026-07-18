#!/usr/bin/env node
/**
 * prep-assets.mjs — copies the PERMITTED asset subset (see
 * docs/agents/tasks/implementation-init/06-assets-and-data.md §1) from the repo-root
 * `assets/` folder into `ui-browser/public/assets/`, so the app never points Vite at
 * `assets/` directly.
 *
 * Run with:
 *   cd ui-browser && npm run prep-assets
 * (equivalent to: node scripts/prep-assets.mjs)
 *
 * Idempotent / re-runnable: every step overwrites its destination deterministically;
 * safe to run repeatedly (e.g. after fixtures change which files are referenced).
 *
 * What gets copied (must stay in sync with src/engine/fixtures/*.ts — the lists below
 * are intentionally hand-maintained, not derived, so it's obvious what ships):
 *   - Cards A+B (combat cards actually referenced by the hand fixture + the card back):
 *     copied at FULL quality, untouched (no resize/re-encode) — these load on demand
 *     at runtime so file size is acceptable; do NOT shrink to thumbnails.
 *   - Planets C (marker JPGs referenced by the planet fixtures): copied near-native
 *     (already 1024x1024 on disk) — no resize. typhon.png is skipped (unused + oversized).
 *   - Models D (World*.obj variants the fixtures' `directions` actually resolve to):
 *     copied as-is.
 *   - Event sheet E: 1-2 example cells sliced from eventcardsfront.jpg (5000x4900,
 *     10-column grid, confirmed cell size 500x615 by visual extraction test — see
 *     EVENT_GRID below) into public/assets/cards/event/<index>.webp.
 */
import { mkdir, copyFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
// Native TS import (type-stripping) — this repo targets a Node version that supports
// it (verified: Node 26). If run on an older Node, either upgrade or inline
// EVENT_GRID/eventCardRect from src/engine/eventCardGrid.ts here as a fallback.
import { eventCardRect } from '../src/engine/eventCardGrid.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ASSETS_SRC = resolve(__dirname, '..', '..', 'assets')
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

// --- referenced-file lists (keep in sync with src/engine/fixtures/*.ts) ---
const COMBAT_CARD_IDS = [0, 1, 2, 3, 4, 5, 6] // fixtures/catalog.ts COMBAT_CARD_NAMES
const PLANET_FILES = [
  'antigaprime',
  'erebusstation',
  'vyctorv',
  'tarsonis',
  'chausara',
  'bhekarro',
  'paladinobelt',
] // fixtures/catalog.ts PLANET_META
const MODEL_FILES = ['WorldLR.obj', 'WorldLRD.obj', 'WorldUR.obj'] // scene/constants.ts worldModelUrl() combos used

// Event sprite sheet grid geometry now lives in src/engine/eventCardGrid.ts (the single
// source of truth, tested in eventCardGrid.test.ts) — imported above. Slicing more
// cards later is a one-line change to EVENT_INDICES_TO_SLICE.
const EVENT_INDICES_TO_SLICE = [0, 1] // -> fixtures/catalog.ts EVENT_CARD_SHEET_INDEX

async function copyOne(srcRel, destRel, label) {
  const src = resolve(ASSETS_SRC, srcRel)
  const dest = resolve(PUBLIC_ASSETS, destRel)
  await mkdir(dirname(dest), { recursive: true })
  await copyFile(src, dest)
  console.log(`  [${label}] ${srcRel} -> public/assets/${destRel}`)
}

async function main() {
  console.log(`Source: ${ASSETS_SRC}`)
  console.log(`Dest:   ${PUBLIC_ASSETS}\n`)

  console.log('Cards A — combat (full quality, untouched):')
  for (const id of COMBAT_CARD_IDS) {
    await copyOne(
      `main/terran/arcturusmengsk/cards/combat/${id}.jpg`,
      `cards/combat/${id}.jpg`,
      'card',
    )
  }

  console.log('\nCard B — back (full quality, untouched):')
  await copyOne(
    'main/terran/arcturusmengsk/cards/genericcardbg.jpg',
    'cards/back/genericcardbg.jpg',
    'back',
  )

  console.log('\nPlanets C — markers (near-native, untouched):')
  for (const file of PLANET_FILES) {
    await copyOne(
      `main/shared/marker/planetary/planets/${file}.jpg`,
      `planets/${file}.jpg`,
      'planet',
    )
  }

  console.log('\nModels D — World*.obj (referenced variants only):')
  for (const file of MODEL_FILES) {
    await copyOne(`main/shared/models/${file}`, `models/${file}`, 'model')
  }

  console.log('\nEvent sheet E — sliced example cells:')
  const sheetPath = resolve(ASSETS_SRC, 'main/shared/cards/event/eventcardsfront.jpg')
  await mkdir(resolve(PUBLIC_ASSETS, 'cards/event'), { recursive: true })
  for (const index of EVENT_INDICES_TO_SLICE) {
    const rect = eventCardRect(index)
    const destPath = resolve(PUBLIC_ASSETS, `cards/event/${index}.webp`)
    await sharp(sheetPath)
      .extract({ left: rect.x, top: rect.y, width: rect.w, height: rect.h })
      .webp({ quality: 92 })
      .toFile(destPath)
    console.log(
      `  [event] cell ${index} (${rect.w}x${rect.h} @ ${rect.x},${rect.y}) -> public/assets/cards/event/${index}.webp`,
    )
  }

  console.log('\nDone.')
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

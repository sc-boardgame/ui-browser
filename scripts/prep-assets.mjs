#!/usr/bin/env node
/**
 * prep-assets.mjs — copies the PERMITTED asset subset from the repo-root `assets/` folder into
 * `ui-browser/public/assets/`, so the app never points Vite at `assets/` directly.
 *
 * `coin8.obj` is NOT byte-copied like the other models — it's copied via
 * `copyObjStrippingLineElements`, which strips its stray OBJ `l` (line element) primitive before
 * writing.
 */
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  BUILDING_ALPHA_THRESHOLD,
  BUILDING_ICON_MAX_SIZE,
  BUILDING_TRIM_THRESHOLD,
  TRANSPORT_ALPHA_THRESHOLD,
  TRANSPORT_ICON_MAX_SIZE,
  WORKER_ICON_MAX_SIZE,
  WORKER_PEEL_GREY_RIM,
  frontBandRect,
  keyLuminanceToAlpha,
  rowLuminanceMeans,
  transportLeftHalfRect,
  workerCutoutAlpha,
  dilateMask,
  largestComponent,
} from './buildArtCrop.mjs'
import { PLANET_MANIFEST_BY_ID } from '../src/engine/fixtures/planetManifest.ts'
import {
  COMBAT_CARD_LEADERS,
  COMBAT_CARDS_PER_RACE,
  COMBAT_BROOD_WAR_ONLY_ORDINALS,
  COMBAT_CARD_BASE_SOURCE_DIR,
  COMBAT_CARD_SOURCE_DIR,
  baseReplacedOrdinals,
  combatCardBaseSourceFile,
  combatCardSourceFile,
} from '../src/live/projection/cardArtManifest.ts'
import {
  RESOURCE_ART_ENTRIES,
  resourceArtSlug,
} from '../src/live/projection/resourceArtManifest.ts'
import {
  EVENT_CARD_ART_ENTRIES,
  EVENT_CARD_STAGE_DIR,
  eventCardArtSlug,
} from '../src/live/projection/eventCardArtManifest.ts'
import {
  LEADERSHIP_CARD_ART_ENTRIES,
  LEADERSHIP_STAGE_DIR,
  leadershipCardArtPath,
  leadershipCardArtSourcePath,
  leadershipCardBackPath,
  leadershipCardBackSourcePath,
} from '../src/live/projection/leadershipCardArtManifest.ts'
import {
  TECHNOLOGY_ART_ENTRIES,
  technologyArtPath,
  technologyBaseSourceDir,
  technologySourceDir,
} from '../src/live/projection/technologyArtManifest.ts'
import {
  CARD_BACK_SOURCE_DIR,
  CARD_BACK_SOURCE_EXT,
  LEADER_SLUGS,
} from '../src/state/cardBackArt.ts'
import { SLUG_BY_FACTION } from '../src/state/factions.ts'
import {
  COMBAT_BACKDROP_FILES,
  COMBAT_BACKDROP_SOURCE_DIR,
} from '../src/hud/combat/combatBackdropArt.ts'
import { transportArt, transportArtSourceFile } from '../src/scene/map/tokens/transportArt.ts'
import {
  baseMarkerArt,
  baseMarkerArtSourceFile,
  baseMarkerFrontArt,
} from '../src/scene/map/tokens/baseMarkerAssets.ts'
import { installationArtJobs } from '../src/scene/map/tokens/installationMarkerAssets.ts'
import { boardTokenArtJobs } from '../src/scene/map/tokens/boardTokenAssets.ts'
import {
  RESOURCE_COST_MARKERS_ART,
  RESOURCE_COST_MARKERS_SOURCE_FILE,
  buildingMarkerArt,
  buildingMarkerFilesForLeader,
  buildingMarkerFrontArt,
  buildingMarkerSourceFile,
  factionWorkerArt,
  factionWorkerArtSourceFile,
  factionWorkerIconArt,
  moduleMarkerArt,
  moduleMarkerFilesForLeader,
  moduleMarkerFrontArt,
  moduleMarkerSourceFile,
  transportIconArt,
} from '../src/hud/build/buildAssets.ts'
import {
  firstBuildingArtPath,
  firstBuildingCropRect,
  firstBuildingMaskArt,
  firstBuildingSourceFile,
} from '../src/hud/build/firstBuildingCrop.ts'
import { playerCardIconJobs } from '../src/hud/left/playerCardArt.ts'
import { moduleBaseFrontCropRect } from '../src/hud/build/moduleBaseFrontCrop.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const __filename = fileURLToPath(import.meta.url)
const ASSETS_SRC = resolve(__dirname, '..', '..', 'assets')
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

// --- referenced-file lists (keep in sync with src/engine/fixtures/*.ts) ---
const COMBAT_CARD_IDS = [0, 1, 2, 3, 4, 5, 6] // fixtures/catalog.ts COMBAT_CARD_NAMES

// Source filename comes from planetManifest.ts (the single place directions+areaCount are
// recorded).
const MOCK_PLANET_IDS = ['erebusstation', 'vyctorv', 'tarsonis', 'bhekarro']
const LIVE_PLANET_IDS = [
  'abaddon',
  'antigaprime',
  'bhekarro',
  'braken',
  'chausara',
  'dylariv',
  'halcyon',
  'helios',
  'pridewater',
  'tarsonis',
  'torus',
  'vyctorv',
  // The Brood War tiles (catalog schemaVersion 65). Without these copies they render their OBJ
  // untextured — `projectCatalog` emits a `faceArt` path for every catalog planet, so a missing
  // copy is a black disc, not a skipped planet.
  'avernusstation',
  'gehennastation',
  'hydrax',
  'moria',
  'paladinobelt',
]
const PLANET_IDS = [...new Set([...MOCK_PLANET_IDS, ...LIVE_PLANET_IDS])]

const MODEL_FILES = [
  'WorldLR.obj',
  'WorldLRD.obj',
  'WorldUD.obj',
  'WorldUL.obj',
  'WorldULD.obj',
  'WorldULR.obj',
  'WorldULRD.obj',
  'WorldUR.obj',
  // ^ every direction set in PLANET_MANIFEST (see planetManifest.ts for mapping
  // abaddon/erebus->LR, bhekarro/halcyon/gehennastation->UD,
  // antigaprime/pridewater/tarsonis->ULD, braken->UR, chausara->UL, avernusstation->ULR,
  // dylariv/helios/hydrax/paladinobelt/torus->ULRD, vyctorv->LRD) — this list is derived from
  // worldModelUrl(directions) in src/scene/constants.ts
  { src: 'World with moon.obj', dest: 'WorldWithMoon.obj' },
  'hexagon.obj', // iteration 2 FIX 2: the real order-marker hexagon prism (authored UVs)
  'square.obj', // z-axis route marker task: the flat tile textured with the z-axis color art
  'Trapezoid.obj',
  'DepletedToken.obj', // the depletion marker's two-face plus-shaped token
]

// Z-axis route marker color art (z-axis route marker task) — the six real color jpgs, copied to
// STABLE public color names.
const Z_AXIS_COLOR_FILES = [
  { src: 'blue.jpg', dest: 'blue.jpg' },
  { src: 'green.jpg', dest: 'green.jpg' },
  { src: 'orange.jpg', dest: 'orange.jpg' },
  { src: 'pueple.jpg', dest: 'purple.jpg' }, // SIC in the source — fixed here
  { src: 'white.jpg', dest: 'white.jpg' },
  { src: 'yellow.jpg', dest: 'yellow.jpg' },
]

// Each JPG packs BOTH faces of the token in a SQUARE 2048x2048 canvas (two hexagon-shaped caps
// stacked vertically) and hexagon.obj's authored UVs map its top/bottom caps onto exactly that
// layout. We copy the 3 kinds every leader actually has — mobilize/build/research — as real
// per-leader variants; there's no separate copy for 'unknown' (face-down), see below.
const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research']
const ORDER_MARKER_LEADERS = [
  'arcturusmengsk', // terran
  'jimraynor', // terran
  'aldaris', // protoss
  'tassadar', // protoss
  'queenofblades', // zerg
  'theovermind', // zerg
]
const ORDER_MARKER_LEADER_DIR = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

// Resource cards (01 §4.3) — two default headers + the per-planet full cards
// referenced by fixtures/playerView.ts's localPlayer.resourceCards. Source names have
// spaces; renamed to clean public names.
const RESOURCE_FILES = [
  { src: 'resource-crystal-default-processed.png', dest: 'header-crystal.png' },
  { src: 'resource-gas-default-processed.png', dest: 'header-gas.png' },
  { src: 'Bhekar Ro 1.jpg', dest: 'bhekarro-1.jpg' },
  { src: 'Bhekar Ro 2.jpg', dest: 'bhekarro-2.jpg' },
  { src: 'Bhekar Ro 3.jpg', dest: 'bhekarro-3.jpg' },
  { src: 'Vyctor V.jpg', dest: 'vyctorv-1.jpg' },
  { src: 'Tarsonis 1.jpg', dest: 'tarsonis-1.jpg' },
  { src: 'Tarsonis 2.jpg', dest: 'tarsonis-2.jpg' },
]

// Worker pool + resource blanks + worker symbol. The compact summary panel
// (ResourceSummaryPanel) draws numbers over these blanks; the worker symbol is both the
// compact-panel icon and the draggable token in the resource modal. Measured pixel dims are
// asserted in scripts/assetDimensions.test.ts (never assumed).
const WORKER_RESOURCE_FILES = [
  { src: 'main/shared/cards/workerpools-processed.png', dest: 'resources/workerpool.png' },
  {
    src: 'main/shared/cards/Resources/resource-crystal-default-blank.png',
    dest: 'resources/crystal-blank.png',
  },
  {
    src: 'main/shared/cards/Resources/resource-gas-default-blank.png',
    dest: 'resources/gas-blank.png',
  },
  {
    src: 'main/terran/arcturusmengsk/marker/special/worker-processed.png',
    dest: 'markers/special/worker.png',
  },
]

// Hero / faction logos — the fixture's 4 players (Arcturus, Aldaris, Queen of Blades, Jim
// Raynor) all have a hero-processed.png under their race/leader folder. Dest names follow the
// leader-directory scheme (theovermind/tassadar), keyed to the wire Faction in
// HERO_ART_BY_FACTION (src/live/projection/projectView.ts).
const HERO_FILES = [
  {
    src: 'main/terran/arcturusmengsk/marker/special/hero-processed.png',
    dest: 'arcturusmengsk.png',
  },
  { src: 'main/protoss/aldaris/marker/special/hero-processed.png', dest: 'aldaris.png' },
  { src: 'main/zerg/queenofblades/marker/special/hero-processed.png', dest: 'queenofblades.png' },
  { src: 'main/terran/jimraynor/marker/special/hero-processed.png', dest: 'jimraynor.png' },
  { src: 'main/zerg/theovermind/marker/special/hero-processed.png', dest: 'theovermind.png' },
  { src: 'main/protoss/tassadar/marker/special/hero-processed.png', dest: 'tassadar.png' },
]

// Portraits — the Setup faction picker's big vertical portrait, one per FACTION:
// `main/<race>/<leader>/portrait.jpg`, verified present for all six factions
// (terran/{arcturusmengsk,jimraynor}, zerg/{queenofblades,theovermind},
// protoss/{aldaris,tassadar}).
const PORTRAIT_FILES = Object.values(SLUG_BY_FACTION).map((leader) => ({
  src: `main/${CARD_BACK_SOURCE_DIR[leader]}/portrait.jpg`,
  dest: `${leader}.jpg`,
}))

// Event cards (01 §4.5) — 2-3 example cards for localPlayer.eventCardsInPlay (any
// phase is fine, these are just sample art). Ids match fixtures/catalog.ts
// EVENT_CARD_NAMES (100+ range, distinct from combat card ids 0-20).
const EVENT_CARD_FILES = [
  { src: 'main/shared/cards/event/1/Aggressive Strategy x2.jpg', dest: '101.jpg' },
  { src: 'main/shared/cards/event/1/Advanced Reconnaissance x2.jpg', dest: '102.jpg' },
  { src: 'main/shared/cards/event/2/Air Support x2.jpg', dest: '103.jpg' },
]

// Unit models (unit-models-faction-colors task, expanded B2b) — the real per-unit.obj models for
// the FULL per-race roster (35 units), painted per-faction at render time (solid material, no
// textures).
const UNIT_MODEL_FILES = [
  // terran
  { src: 'main/terran/models/Marine.obj', dest: 'models/units/marine.obj' },
  { src: 'main/terran/models/Firebat v2.obj', dest: 'models/units/firebat.obj' },
  { src: 'main/terran/models/medic.obj', dest: 'models/units/medic.obj' },
  { src: 'main/terran/models/ghost v2.obj', dest: 'models/units/ghost.obj' },
  { src: 'main/terran/models/Vulture.obj', dest: 'models/units/vulture.obj' },
  { src: 'main/terran/models/Goliath.obj', dest: 'models/units/goliath.obj' },
  { src: 'main/terran/models/SiegeTank.obj', dest: 'models/units/siegetank.obj' },
  { src: 'main/terran/models/Wraith.obj', dest: 'models/units/wraith.obj' },
  { src: 'main/terran/models/ScienceVessel.obj', dest: 'models/units/sciencevessel.obj' },
  { src: 'main/terran/models/Valkyrie.obj', dest: 'models/units/valkyrie.obj' },
  { src: 'main/terran/models/Battlecruiser.obj', dest: 'models/units/battlecruiser.obj' },
  { src: 'main/terran/models/SCV.obj', dest: 'models/units/scv.obj' },
  // protoss
  { src: 'main/protoss/models/zealot.obj', dest: 'models/units/zealot.obj' },
  { src: 'main/protoss/models/Dragoon.obj', dest: 'models/units/dragoon.obj' },
  { src: 'main/protoss/models/High templar v2.obj', dest: 'models/units/hightemplar.obj' },
  { src: 'main/protoss/models/DarkTemplar.obj', dest: 'models/units/darktemplar.obj' },
  { src: 'main/protoss/models/Dark Archon.obj', dest: 'models/units/darkarchon.obj' },
  // Without an entry it fell through `unitModelUrl`'s race fallback and drew a ZEALOT, which is
  // a lie about a unit that exists, from a registry that had simply never listed it.
  { src: 'main/protoss/models/Dark Archon Zeratul v2.obj', dest: 'models/units/archon.obj' },
  { src: 'main/protoss/models/Reaver.obj', dest: 'models/units/reaver.obj' },
  { src: 'main/protoss/models/Scout.obj', dest: 'models/units/scout.obj' },
  { src: 'main/protoss/models/Carrier.obj', dest: 'models/units/carrier.obj' },
  { src: 'main/protoss/models/Arbiter.obj', dest: 'models/units/arbiter.obj' },
  { src: 'main/protoss/models/Corsair.obj', dest: 'models/units/corsair.obj' },
  { src: 'main/protoss/models/Probe.obj', dest: 'models/units/probe.obj' },
  // zerg
  { src: 'main/zerg/models/Zergling.obj', dest: 'models/units/zergling.obj' },
  { src: 'main/zerg/models/Hydralisk.obj', dest: 'models/units/hydralisk.obj' },
  { src: 'main/zerg/models/Mutalisk.obj', dest: 'models/units/mutalisk.obj' },
  { src: 'main/zerg/models/Ultralisk.obj', dest: 'models/units/ultralisk.obj' },
  { src: 'main/zerg/models/Defiler.obj', dest: 'models/units/defiler.obj' },
  { src: 'main/zerg/models/Devourer.obj', dest: 'models/units/devourer.obj' },
  { src: 'main/zerg/models/Lurker.obj', dest: 'models/units/lurker.obj' },
  { src: 'main/zerg/models/Scourge.obj', dest: 'models/units/scourge.obj' },
  { src: 'main/zerg/models/Queen Classic V2.obj', dest: 'models/units/queen.obj' },
  { src: 'main/zerg/models/guardian sc1.obj', dest: 'models/units/guardian.obj' },
  { src: 'main/zerg/models/drone.obj', dest: 'models/units/drone.obj' },
  { src: 'main/zerg/models/Infested terran v2.obj', dest: 'models/units/infestedterran.obj' },
]

async function copyOne(srcRel, destRel, label) {
  const src = resolve(ASSETS_SRC, srcRel)
  const dest = resolve(PUBLIC_ASSETS, destRel)
  await mkdir(dirname(dest), { recursive: true })
  await copyFile(src, dest)
  console.log(`  [${label}] ${srcRel} -> public/assets/${destRel}`)
}

/**
 * Strip OBJ "line element" (`l...`) primitives from a plain-text `.obj`'s source, keeping every
 * other line (`v`/`vt`/`vn`/`f`/`o`/`usemtl`/`s`, comments, blank lines) byte-for-byte
 * unchanged.
 *
 * DO NOT "simplify" the coin8.obj copy step back to a plain `copyOne` byte copy — that
 * reintroduces this exact bug.
 */
export function stripObjLineElements(text) {
  return text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().split(/\s+/)[0] !== 'l')
    .join('\n')
}

/** Like `copyOne`, but for an OBJ that needs `stripObjLineElements` applied to its source text
 *  before writing — reads as text rather than byte-copying. See `stripObjLineElements`'s doc
 *  comment for why this exists; used for `coin8.obj` only (the one model known to carry the
 *  defect so far). */
async function copyObjStrippingLineElements(srcRel, destRel, label) {
  const src = resolve(ASSETS_SRC, srcRel)
  const dest = resolve(PUBLIC_ASSETS, destRel)
  await mkdir(dirname(dest), { recursive: true })
  const text = await readFile(src, 'utf8')
  const cleaned = stripObjLineElements(text)
  await writeFile(dest, cleaned, 'utf8')
  console.log(`  [${label}] ${srcRel} -> public/assets/${destRel} (OBJ 'l' line-elements stripped)`)
}

/** Like copyOne, but logs+continues on failure instead of aborting the whole script. */
async function copyOneLenient(srcRel, destRel, label) {
  try {
    await copyOne(srcRel, destRel, label)
  } catch (err) {
    console.warn(`  [${label}] SKIPPED (pre-existing/out-of-scope): ${srcRel} — ${err.message}`)
  }
}

/**
 * Per-row mean luminance of the (full-resolution-height, width-shrunk-for-speed) source image at
 * `srcPath` — feeds `frontBandRect`'s seam detection.
 */
const ROW_PROFILE_WIDTH = 64

async function computeRowLuminanceMeans(srcPath, sourceHeight) {
  const { data, info } = await sharp(srcPath)
    .resize({ width: ROW_PROFILE_WIDTH, height: sourceHeight, fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return rowLuminanceMeans(data, info.width, info.height, info.channels)
}

/** Read `sharpImg`'s current raw RGB(A) pixels, key near-black pixels to transparent alpha
 *  (`keyLuminanceToAlpha`), and return a fresh `sharp` instance over the resulting RGBA buffer —
 *  the shared last step of all three processed-icon recipes. */
async function keyToAlphaSharp(sharpImg, threshold) {
  const { data, info } = await sharpImg.raw().toBuffer({ resolveWithObject: true })
  const keyed = keyLuminanceToAlpha(data, info.width, info.height, info.channels, threshold)
  return sharp(keyed, { raw: { width: info.width, height: info.height, channels: 4 } })
}

/** Longest side a hand-cut worker (6000x9000 for Arcturus) is shrunk to before finding its token. */
const WORKER_HAND_CUT_WORK_SIZE = 1024

/**
 * Worker icon recipe: cut the token's silhouette out of the black field (`workerCutoutAlpha` —
 * largest blob, holes filled, swatch and stray specks dropped, edge antialiased), crop to it,
 * resize to fit `WORKER_ICON_MAX_SIZE`, write PNG. Used by every surface that shows a worker —
 * the player card, the resource modal, the building modal and the staging marker.
 */
export async function processWorkerIcon(srcPath, destPath, leader) {
  // A hand cut (GIMP) beside the scan wins over the automatic silhouette — today only Arcturus's
  // `worker-processed.png`. Its alpha is taken as is, minus any stray marks off the token.
  const handCut = resolve(dirname(srcPath), 'worker-processed.png')
  let data
  let info
  let alpha
  if (existsSync(handCut)) {
    ;({ data, info } = await sharp(handCut)
      .resize({
        width: WORKER_HAND_CUT_WORK_SIZE,
        height: WORKER_HAND_CUT_WORK_SIZE,
        fit: 'inside',
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }))
    const opaque = new Uint8Array(info.width * info.height)
    for (let i = 0; i < opaque.length; i++) opaque[i] = data[i * 4 + 3] > 8 ? 1 : 0
    const token = dilateMask(
      largestComponent(opaque, info.width, info.height),
      info.width,
      info.height,
      2,
    )
    alpha = new Uint8Array(opaque.length)
    for (let i = 0; i < alpha.length; i++) alpha[i] = token[i] ? data[i * 4 + 3] : 0
  } else {
    ;({ data, info } = await sharp(srcPath)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }))
    alpha = workerCutoutAlpha(data, info.width, info.height, info.channels, {
      peelGreyRim: WORKER_PEEL_GREY_RIM.has(leader),
    })
  }
  const rgba = Buffer.alloc(info.width * info.height * 4)
  let minX = info.width
  let minY = info.height
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < alpha.length; i++) {
    rgba[i * 4] = data[i * info.channels]
    rgba[i * 4 + 1] = data[i * info.channels + 1]
    rgba[i * 4 + 2] = data[i * info.channels + 2]
    rgba[i * 4 + 3] = alpha[i]
    if (alpha[i] > 2) {
      const x = i % info.width
      const y = (i - x) / info.width
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) throw new Error(`worker icon: no token found in ${srcPath}`)
  await mkdir(dirname(destPath), { recursive: true })
  await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .resize({ width: WORKER_ICON_MAX_SIZE, height: WORKER_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Transport icon recipe: crop the left coin face, key the black field to alpha, resize to fit
 * `TRANSPORT_ICON_MAX_SIZE`, write PNG. No trim step.
 */
async function processTransportIcon(srcPath, destPath) {
  const meta = await sharp(srcPath).metadata()
  const rect = transportLeftHalfRect(meta.width, meta.height)
  const img = sharp(srcPath).extract(rect)
  let keyed = await keyToAlphaSharp(img, TRANSPORT_ALPHA_THRESHOLD)
  // A crop printed upside down in its source (the crystal disc) is turned upright here.
  if (crop?.rotate180) keyed = sharp(await keyed.png().toBuffer()).rotate(180)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: TRANSPORT_ICON_MAX_SIZE, height: TRANSPORT_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Building front-face recipe: find the front band (`frontBandRect`, via `buildArtCrop.mjs`'s
 * seam detection + override table), crop it, trim to content bbox, key the black field to alpha,
 * resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG.
 */
async function processBuildingFrontIcon(srcPath, destPath, fileName) {
  const meta = await sharp(srcPath).metadata()
  const rowMeans = await computeRowLuminanceMeans(srcPath, meta.height)
  const band = frontBandRect(fileName, rowMeans)
  let img = sharp(srcPath).extract({
    left: 0,
    top: band.top,
    width: meta.width,
    height: band.height,
  })
  img = img.trim({ threshold: BUILDING_TRIM_THRESHOLD })
  const keyed = await keyToAlphaSharp(img, BUILDING_ALPHA_THRESHOLD)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Player-card icon recipe: optionally crop a measured rect out of a packed marker scan, key the
 * black field to alpha, resize to fit, write PNG.
 */
async function processPlayerCardIcon(srcPath, destPath, crop) {
  let img = sharp(srcPath)
  if (crop) {
    const meta = await sharp(srcPath).metadata()
    if (meta.width !== crop.sourceWidth || meta.height !== crop.sourceHeight) {
      throw new Error(
        `player-card icon: ${srcPath} is ${meta.width}x${meta.height}, but its measured crop was taken ` +
          `against ${crop.sourceWidth}x${crop.sourceHeight}. Re-measure it in src/hud/left/playerCardArt.ts ` +
          `rather than applying a now-wrong rectangle.`,
      )
    }
    img = img.extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
  }
  let keyed = await keyToAlphaSharp(img, TRANSPORT_ALPHA_THRESHOLD)
  // A crop printed upside down in its source (the crystal disc) is turned upright here.
  if (crop?.rotate180) keyed = sharp(await keyed.png().toBuffer()).rotate(180)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: TRANSPORT_ICON_MAX_SIZE, height: TRANSPORT_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Stage-1 FIRST-track building tile recipe: crop the leader's first building bay out of the
 * faction sheet, resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG.
 */
async function processFirstBuildingTile(srcPath, destPath, rect, maskPath) {
  const meta = await sharp(srcPath).metadata()
  const left = Math.round(rect.x0 * meta.width)
  const top = Math.round(rect.y0 * meta.height)
  const width = Math.round((rect.x1 - rect.x0) * meta.width)
  const height = Math.round((rect.y1 - rect.y0) * meta.height)

  // The SHAPE comes from that building's own stage-2 marker — see `firstBuildingMaskArt`'s doc
  // comment for the measurements that made this necessary. Resized to the mask's exact dimensions
  // with `fit: 'fill'` (not `'inside'`): the crop must map onto the trapezoid's bounding box
  // one-to-one, or the alpha would land on the wrong pixels.
  const mask = sharp(maskPath)
  const maskMeta = await mask.metadata()
  const maskAlpha = await mask.clone().ensureAlpha().extractChannel('alpha').raw().toBuffer()

  const body = await sharp(srcPath)
    .extract({ left, top, width, height })
    .resize({ width: maskMeta.width, height: maskMeta.height, fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer()

  await mkdir(dirname(destPath), { recursive: true })
  await sharp(body, { raw: { width: maskMeta.width, height: maskMeta.height, channels: 3 } })
    .joinChannel(maskAlpha, {
      raw: { width: maskMeta.width, height: maskMeta.height, channels: 1 },
    })
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Module/base front-face recipe: crop the given `rect` (already the actual front band — no seam
 * DETECTION here, unlike `processBuildingFrontIcon`), rotate 180°, trim to content bbox, key the
 * black-ish border field to alpha, resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG.
 */
async function processModuleBaseFrontIcon(srcPath, destPath, rect) {
  const meta = await sharp(srcPath).metadata()
  if (meta.height !== rect.sourceHeight) {
    throw new Error(
      `prep-assets: ${srcPath} is ${meta.height}px tall, but moduleBaseFrontCrop.ts's entry for ` +
        `${rect.leader}/${rect.fileName} was measured against ${rect.sourceHeight}px — re-measure ` +
        "that entry before shipping (see moduleBaseFrontCrop.ts's header).",
    )
  }
  // Materialize the extract to a real buffer before `.trim` — chaining `.extract.trim` directly
  // (fine for `processBuildingFrontIcon`'s crops) throws libvips's "bad extract area" on at
  // least one of this family's rects (reproduced against `arcturusmengsk/supplymodule.jpg`);
  // forcing the extract to resolve first, then re-opening it as its own sharp pipeline for the
  // trim step, sidesteps whatever vips-internal coordinate confusion causes that.
  const extracted = await sharp(srcPath)
    .extract({ left: 0, top: rect.top, width: meta.width, height: rect.height })
    .rotate(180)
    .png()
    .toBuffer()
  const img = sharp(extracted).trim({ threshold: BUILDING_TRIM_THRESHOLD })
  const keyed = await keyToAlphaSharp(img, BUILDING_ALPHA_THRESHOLD)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

async function main() {
  console.log(`Source: ${ASSETS_SRC}`)
  console.log(`Dest:   ${PUBLIC_ASSETS}\n`)

  console.log('Cards A — combat (full quality, untouched):')
  for (const id of COMBAT_CARD_IDS) {
    await copyOneLenient(
      `main/terran/arcturusmengsk/cards/combat/${id}.jpg`,
      `cards/combat/${id}.jpg`,
      'card',
    )
  }

  console.log('\nCard B — back (full quality, untouched):')
  await copyOneLenient(
    'main/terran/arcturusmengsk/cards/genericcardbg.jpg',
    'cards/back/genericcardbg.jpg',
    'back',
  )

  console.log("\nCard backs — per-LEADER (draw pile uses the local player's own faction back):")
  for (const leader of LEADER_SLUGS) {
    const ext = CARD_BACK_SOURCE_EXT[leader]
    await copyOne(
      `main/${CARD_BACK_SOURCE_DIR[leader]}/cards/genericcardbg.${ext}`,
      `cards/back/${leader}.${ext}`,
      'card-back',
    )
  }

  console.log('\nPlanets C — markers (new filenames -> stable public ids, near-native, untouched):')
  for (const id of PLANET_IDS) {
    const entry = PLANET_MANIFEST_BY_ID.get(id)
    if (!entry) throw new Error(`prep-assets: no planetManifest entry for planet "${id}"`)
    await copyOne(
      `main/shared/marker/planetary/planets/${entry.sourceFile}`,
      `planets/${id}.jpg`,
      'planet',
    )
  }

  console.log('\nModels D — World*.obj (referenced variants only):')
  for (const entry of MODEL_FILES) {
    // A plain string copies under its own name; `{src, dest}` renames on the way out (only
    // 'World with moon.obj' needs that — see the note in MODEL_FILES).
    const { src, dest } = typeof entry === 'string' ? { src: entry, dest: entry } : entry
    await copyOne(`main/shared/models/${src}`, `models/${dest}`, 'model')
  }

  console.log('\nZ-axis route marker color art (pueple.jpg source typo fixed to purple.jpg):')
  for (const { src, dest } of Z_AXIS_COLOR_FILES) {
    await copyOne(
      `main/shared/marker/planetary/z-axis/${src}`,
      `markers/planetary/z-axis/${dest}`,
      'z-axis',
    )
  }

  console.log('\nUnit models — per-race .obj (painted per-faction at render time):')
  for (const { src, dest } of UNIT_MODEL_FILES) {
    await copyOne(src, dest, 'unit-model')
  }

  console.log('\nOrder markers — double-faced order art for hexagon.obj, per LEADER (untouched):')
  for (const leader of ORDER_MARKER_LEADERS) {
    const dir = ORDER_MARKER_LEADER_DIR[leader]
    for (const kind of ORDER_MARKER_KINDS) {
      await copyOne(
        `main/${dir}/marker/orders/${kind}.jpg`,
        `markers/orders/${leader}/${kind}.jpg`,
        'order',
      )
    }
  }

  console.log('\nResources — default headers + per-planet full cards:')
  for (const { src, dest } of RESOURCE_FILES) {
    await copyOne(`main/shared/cards/Resources/${src}`, `resources/${dest}`, 'resource')
  }

  console.log('\nWorker pool + resource blanks + worker symbol (iteration 3, untouched):')
  for (const { src, dest } of WORKER_RESOURCE_FILES) {
    await copyOne(src, dest, 'worker/resource')
  }

  console.log('\nHeroes — faction/hero logos:')
  for (const { src, dest } of HERO_FILES) {
    await copyOne(src, `heroes/${dest}`, 'hero')
  }

  console.log(
    '\nPortraits — faction-picker per-LEADER portrait art (Iteration 7, Stream 0, Gap 4):',
  )
  for (const { src, dest } of PORTRAIT_FILES) {
    await copyOne(src, `portraits/${dest}`, 'portrait')
  }

  console.log(
    '\nCombat backdrops — 15 distinct per-(planet,area) establishing shots (Iteration 8, untouched):',
  )
  for (const file of COMBAT_BACKDROP_FILES) {
    await copyOne(
      `${COMBAT_BACKDROP_SOURCE_DIR}/${file}`,
      `combat/backdrops/${file}`,
      'combat-backdrop',
    )
  }

  console.log('\nEvent cards — example high-quality phase-sorted files:')
  for (const { src, dest } of EVENT_CARD_FILES) {
    await copyOne(src, `cards/event/${dest}`, 'event')
  }

  console.log(
    '\nEvent cards — full base-game manifest, per (printedName, stage) (event-card-art-mapping task):',
  )
  for (const entry of EVENT_CARD_ART_ENTRIES) {
    const stageDir = EVENT_CARD_STAGE_DIR[entry.stage]
    const slug = eventCardArtSlug(entry.printedName, entry.stage)
    await copyOne(
      `main/shared/cards/event/${stageDir}/${entry.sourceFile}`,
      `cards/event/${slug}.jpg`,
      'event-card',
    )
  }

  console.log(
    '\nLeadership cards — the 42 Brood War faces + 18 stage backs, per FACTION (Setup picker):',
  )
  for (const entry of LEADERSHIP_CARD_ART_ENTRIES) {
    await copyOne(
      // Always defined for a manifest entry; the `?? ''` only satisfies the type at this call site.
      leadershipCardArtSourcePath(entry.faction, entry.stage, entry.index) ?? '',
      leadershipCardArtPath(entry.faction, entry.stage, entry.index).replace(/^\/assets\//, ''),
      'leadership-card',
    )
  }
  for (const faction of ['MENGSK', 'RAYNOR', 'OVERMIND', 'KERRIGAN', 'ALDARIS', 'TASSADAR']) {
    for (const stage of Object.keys(LEADERSHIP_STAGE_DIR)) {
      await copyOne(
        leadershipCardBackSourcePath(faction, stage),
        leadershipCardBackPath(faction, stage).replace(/^\/assets\//, ''),
        'leadership-back',
      )
    }
  }

  console.log('\nCombat cards — real per-LEADER art, ordinals 1-N (live-testing bug fix, Bug B):')
  for (const leader of COMBAT_CARD_LEADERS) {
    const dir = COMBAT_CARD_SOURCE_DIR[leader]
    // 1..18 plus Brood War's added 19/20 (SET-BW-006's 20-card deck) — see
    // COMBAT_BROOD_WAR_ONLY_ORDINALS. Without the latter those 12 cards render an untextured OBJ.
    const ordinals = [
      ...Array.from({ length: COMBAT_CARDS_PER_RACE }, (_, i) => i + 1),
      ...COMBAT_BROOD_WAR_ONLY_ORDINALS,
    ]
    for (const n of ordinals) {
      await copyOne(
        `main/${dir}/cards/combat/${combatCardSourceFile(leader, n)}`,
        `cards/combat/${leader}/${n}.jpg`,
        'combat-card',
      )
    }
  }

  // The pre-Brood-War printings of the designs the expansion reprinted. A SEPARATE source tree —
  // `main/` only ever mirrored the expansion's scans, which is why a base game had no correct art
  // to show. `<n>-base.jpg` alongside `<n>.jpg`; `combatCardArt` picks on the card's availability.
  console.log('\nCombat cards — pre-Brood-War printings of the reprinted ordinals:')
  for (const leader of COMBAT_CARD_LEADERS) {
    for (const n of baseReplacedOrdinals(leader)) {
      await copyOne(
        `${COMBAT_CARD_BASE_SOURCE_DIR[leader]}/${combatCardBaseSourceFile(n)}`,
        `cards/combat/${leader}/${n}-base.jpg`,
        'combat-card-base',
      )
    }
  }

  console.log('\nTechnology cards — real per-FACTION art, one file per printed copy:')
  for (const entry of TECHNOLOGY_ART_ENTRIES) {
    const dir = technologySourceDir(entry.leader)
    for (let copyIndex = 0; copyIndex < entry.sourceFiles.length; copyIndex++) {
      await copyOne(
        `main/${dir}/${entry.sourceFiles[copyIndex]}`,
        // `technologyArtPath` is the single source of truth for the public layout — its leading
        // `/assets/` is stripped here because `copyOne` takes a path relative to `public/assets/`.
        technologyArtPath(entry.leader, entry.printedName, copyIndex).replace('/assets/', ''),
        'technology-card',
      )
    }
    // ...and the pre-Brood-War printings, for the handful of designs the expansion reprinted
    // under the same name. Different source tree, `-base` in the public name.
    for (let copyIndex = 0; copyIndex < (entry.baseSourceFiles?.length ?? 0); copyIndex++) {
      await copyOne(
        `${technologyBaseSourceDir(entry.leader)}/${entry.baseSourceFiles[copyIndex]}`,
        technologyArtPath(entry.leader, entry.printedName, copyIndex, 'base').replace(
          '/assets/',
          '',
        ),
        'technology-card-base',
      )
    }
  }

  console.log('\nResource cards — per-(planet, area) real art + depleted variants (Bug C):')
  for (const { sourceBaseName } of RESOURCE_ART_ENTRIES) {
    const slug = resourceArtSlug(sourceBaseName)
    await copyOne(
      `main/shared/cards/Resources/${sourceBaseName}.jpg`,
      `resources/cards/${slug}.jpg`,
      'resource-card',
    )
    await copyOne(
      `main/shared/cards/Resources/${sourceBaseName}_depleted.jpg`,
      `resources/cards/${slug}-depleted.jpg`,
      'resource-card',
    )
  }

  // Transport coin model (real-transport-asset task) — the shared coin8.obj, one copy. NOT a
  // byte copy — see copyObjStrippingLineElements's doc comment (invisible-transport-coin bug
  // fix): the source carries a stray OBJ `l` line-element that makes three.js's OBJLoader parse
  // it as a Mesh-less LineSegments object, so the source text is cleaned before being written
  // out. ---
  console.log('\nTransport model — coin8.obj (stray OBJ line-element stripped, see comment above):')
  await copyObjStrippingLineElements(
    'main/shared/models/coin8.obj',
    'models/coin8.obj',
    'transport-model',
  )

  // --- Transport art, per LEADER (real-transport-asset task) — replaces RouteMarkerToken's old
  // neutral placeholder hex-prism with the real per-leader transport.jpg (verified 672x280, two
  // round faces side by side, for all six leaders). ---
  console.log('\nTransport art — per-LEADER coin texture (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = transportArt(leader).replace(/^\/assets\//, '')
    await copyOne(transportArtSourceFile(leader), dest, 'transport-art')
  }

  // --- Base markers, per LEADER (building-modal task) — each leader's own real
  // marker/modules/base.jpg (src/scene/map/tokens/baseMarkerAssets.ts is the single source of
  // truth for the per-leader source dir / public path). ---
  console.log('\nBase markers — per-LEADER (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = baseMarkerArt(leader).replace(/^\/assets\//, '')
    await copyOne(baseMarkerArtSourceFile(leader), dest, 'base-marker')
  }

  // --- Installation tokens (Brood War, #100) — src/scene/map/tokens/installationMarkerAssets.ts is
  // the single source of truth for which scans ship and where. ---
  console.log('\nInstallation tokens (untouched):')
  for (const job of installationArtJobs()) {
    await copyOne(job.src, job.url.replace(/^\/assets\//, ''), 'installation')
  }

  // --- Brood War board tokens (conquest-point, guard, mind-control) —
  // src/scene/map/tokens/boardTokenAssets.ts is the single source of truth. ---
  console.log('\nBoard tokens (untouched):')
  for (const job of boardTokenArtJobs()) {
    await copyOne(job.src, job.url.replace(/^\/assets\//, ''), 'board-token')
  }

  // --- Faction worker markers, per LEADER (building-modal task) — the building modal's own
  // per-faction worker icon (src/hud/build/buildAssets.ts), a NEW `markers/workers/<leader>.jpg`
  // namespace distinct from the pre-existing shared `markers/special/worker.png` copy above
  // (WORKER_RESOURCE_FILES) — that copy step is left untouched. ---
  console.log('\nFaction worker markers — per-LEADER building-modal icon (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = factionWorkerArt(leader).replace(/^\/assets\//, '')
    await copyOne(factionWorkerArtSourceFile(leader), dest, 'faction-worker')
  }

  // Building markers, per LEADER x per FILE (building-modal task) — the per-race building marker
  // jpgs, copied per leader. ---
  console.log('\nBuilding markers — per-LEADER x per-FILE (untouched):')
  for (const leader of LEADER_SLUGS) {
    for (const file of buildingMarkerFilesForLeader(leader)) {
      const dest = buildingMarkerArt(leader, file).replace(/^\/assets\//, '')
      await copyOne(buildingMarkerSourceFile(leader, file), dest, 'building-marker')
    }
  }

  // Module markers, per LEADER x per FILE — every ModuleType's marker jpg
  // (src/hud/build/moduleMarkerIcons.ts's moduleMarkerFile / buildAssets.ts's
  // moduleMarkerFilesForLeader), skipping Zerg's absent Supply module. RAW copy — confirmed
  // TWO-SIDED scans.
  console.log(
    '\nModule markers — per-LEADER x per-FILE (untouched, RAW two-sided scan — see moduleMarkerIcons.ts):',
  )
  for (const leader of LEADER_SLUGS) {
    for (const file of moduleMarkerFilesForLeader(leader)) {
      const dest = moduleMarkerArt(leader, file).replace(/^\/assets\//, '')
      const srcRel = moduleMarkerSourceFile(leader, file)
      if (extname(srcRel) === extname(dest)) {
        await copyOne(srcRel, dest, 'module-marker')
      } else {
        // aldaris's Offensive module ships only as a .png (buildAssets.ts's
        // MODULE_MARKER_SOURCE_OVERRIDE): re-encode it so the public file is a real .jpg.
        const destPath = resolve(PUBLIC_ASSETS, dest)
        await mkdir(dirname(destPath), { recursive: true })
        await sharp(resolve(ASSETS_SRC, srcRel))
          .flatten({ background: '#000000' })
          .jpeg({ quality: 90 })
          .toFile(destPath)
        console.log(`  [module-marker] ${srcRel} -> public/assets/${dest} (re-encoded)`)
      }
    }
  }

  // --- Resource-cost marker (building-modal task) — the shared crystal/gas cost-icon strip,
  // one file, no per-leader/per-race variant (src/hud/build/buildAssets.ts). ---
  console.log('\nResource-cost marker — shared (untouched):')
  {
    const dest = RESOURCE_COST_MARKERS_ART.replace(/^\/assets\//, '')
    await copyOne(RESOURCE_COST_MARKERS_SOURCE_FILE, dest, 'resource-cost-marker')
  }

  // Depletion marker art [, R-C] — the shared partial(yellow)/full(red) two-face scan, one file,
  // no per-leader/per-race variant, exactly the same shape as the resource-cost marker just
  // above (resourcemarkers.jpg is already copied to this same directory). Public path + source
  // path are hardcoded here. ---
  console.log('\nDepletion marker art — shared (untouched):')
  await copyOne(
    'main/shared/marker/planetary/resources/depletemarkers.jpg',
    'markers/planetary/resources/depletemarkers.jpg',
    'depletion-marker',
  )

  // Both paths are spelled out in `src/hud/left/playerCardArt.ts` (the runtime resolver) and
  // asserted against these constants by `playerCardArt.test.ts`, so the two can't drift.
  // - conquestpoint-empty.png: the blank conquest-point token the card's top-middle number sits
  //   on.
  // - Events back 1.jpg: the event deck's card back, behind the "event cards drawn this round"
  //   count.
  console.log('\nPlayer-card art — shared (untouched):')
  await copyOne(
    'main/shared/marker/planetary/conquestpoint-empty.png',
    'markers/planetary/conquestpoint-empty.png',
    'conquest-point',
  )
  await copyOne(
    'main/shared/cards/event/Backs/Events back 1.jpg',
    'cards/event/back.jpg',
    'event-card-back',
  )

  // Processed marker icons — front-face-only, background-keyed PNGs derived from the three raw
  // two-sided scans just above, via buildArtCrop.mjs's geometry + sharp's actual pixel work.
  // Written BESIDE the raw copies (new `-icon`/`-front` filenames), never replacing them. ---
  console.log('\nWorker icons — processed (hand cut where one exists, else silhouette cutout):')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, factionWorkerArtSourceFile(leader))
    const dest = resolve(PUBLIC_ASSETS, factionWorkerIconArt(leader).replace(/^\/assets\//, ''))
    await processWorkerIcon(src, dest, leader)
    console.log(
      `  [worker-icon] ${leader} -> public/assets/${factionWorkerIconArt(leader).replace(/^\/assets\//, '')}`,
    )
  }

  console.log('\nTransport icons — processed (left coin face, alpha-keyed):')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, transportArtSourceFile(leader))
    const dest = resolve(PUBLIC_ASSETS, transportIconArt(leader).replace(/^\/assets\//, ''))
    await processTransportIcon(src, dest)
    console.log(
      `  [transport-icon] ${leader} -> public/assets/${transportIconArt(leader).replace(/^\/assets\//, '')}`,
    )
  }

  console.log('\nBuilding front-face icons — processed (front band only, trimmed, alpha-keyed):')
  for (const leader of LEADER_SLUGS) {
    for (const file of buildingMarkerFilesForLeader(leader)) {
      const src = resolve(ASSETS_SRC, buildingMarkerSourceFile(leader, file))
      const dest = resolve(
        PUBLIC_ASSETS,
        buildingMarkerFrontArt(leader, file).replace(/^\/assets\//, ''),
      )
      await processBuildingFrontIcon(src, dest, file)
      console.log(
        `  [building-front] ${leader}/${file} -> public/assets/${buildingMarkerFrontArt(leader, file).replace(/^\/assets\//, '')}`,
      )
    }
  }

  // The box prints no placeable marker for Barracks / Gateway / Spawning Pool at stage 1 — that
  // building is installed free at faction choice and never purchased — so there is no source jpg
  // for the loop above to process. The art exists only as the first building bay drawn on
  // `playarea-<leader>.jpg`.
  console.log('\nPlayer-card icons — processed (measured crop, alpha-keyed):')
  for (const job of playerCardIconJobs()) {
    const src = resolve(PUBLIC_ASSETS, job.sourceArt.replace(/^\/assets\//, ''))
    const destRel = job.publicPath.replace(/^\/assets\//, '')
    await processPlayerCardIcon(src, resolve(PUBLIC_ASSETS, destRel), job.crop)
    console.log(`  [playercard-icon] ${job.sourceArt} -> public/assets/${destRel}`)
  }

  console.log('\nStage-1 FIRST-track building tiles — cropped from each faction sheet:')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, firstBuildingSourceFile(leader))
    const destRel = firstBuildingArtPath(leader).replace(/^\/assets\//, '')
    const maskPath = resolve(PUBLIC_ASSETS, firstBuildingMaskArt(leader).replace(/^\/assets\//, ''))
    await processFirstBuildingTile(
      src,
      resolve(PUBLIC_ASSETS, destRel),
      firstBuildingCropRect(leader),
      maskPath,
    )
    console.log(`  [building-stage1] ${leader} -> public/assets/${destRel}`)
  }

  // Module/base front-face icons — processed. Uses a HAND-VERIFIED crop rect per (leader, file)
  // — not detected at copy time — because this family's seam is a leader-colored border band,
  // not the buildings' near-black gap, and an earlier detector retry against it produced
  // unreliable per-leader results.
  console.log(
    '\nModule/base front-face icons — processed (hand-verified crop, trimmed, alpha-keyed):',
  )
  for (const leader of LEADER_SLUGS) {
    const jobs = [
      ...moduleMarkerFilesForLeader(leader).map((file) => ({
        fileName: file,
        srcRel: moduleMarkerSourceFile(leader, file),
        destUrl: moduleMarkerFrontArt(leader, file),
      })),
      {
        fileName: 'base.jpg',
        srcRel: baseMarkerArtSourceFile(leader),
        destUrl: baseMarkerFrontArt(leader),
      },
    ]
    for (const { fileName, srcRel, destUrl } of jobs) {
      const rect = moduleBaseFrontCropRect(leader, fileName)
      const destRel = destUrl.replace(/^\/assets\//, '')
      if (!rect) {
        console.warn(
          `  [module-base-front] SKIPPED (no moduleBaseFrontCrop.ts entry yet): ${leader}/${fileName} — ` +
            'flat tile falls back to the raw scan',
        )
        continue
      }
      const src = resolve(ASSETS_SRC, srcRel)
      const dest = resolve(PUBLIC_ASSETS, destRel)
      await processModuleBaseFrontIcon(src, dest, rect)
      console.log(`  [module-base-front] ${leader}/${fileName} -> public/assets/${destRel}`)
    }
  }

  console.log('\nDone.')
}

// Only auto-run when this file is the actual entry point (`node scripts/prep-assets.mjs`), NOT
// when it's `import`ed for its exports (e.g. `stripObjLineElements`, from
// `coinModel.test.ts`) — otherwise a test importing that one pure helper would trigger the
// entire asset-copy pipeline as a side effect.
if (resolve(process.argv[1] ?? '') === __filename) {
  main().catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
}

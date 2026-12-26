/**
 * Typed, hand-verified manifest of the planet marker files under
 * `assets/main/shared/marker/planetary/planets/` (source of truth for planet
 * `directions` + `areaCount` — see docs/agents/tasks/iteration2/01-data-model-and-assets.md §1).
 *
 * The on-disk filenames encode both attributes: `<planetname><DIRS>-<AREACOUNT>.<ext>`,
 * where `<DIRS>` is an ordered subset of `U L R D` and `<AREACOUNT>` is 2/3/4. Naming is
 * inconsistent about the dash before `<DIRS>` (most are `name-DIRS-N`, a couple omit the
 * dash: `dylarivULRD-4`, `pridewaterULD-3`), so this file is a HAND-AUTHORED table, not
 * something parsed at runtime — see `parsePlanetFilename` below, which exists only to
 * validate this table against the on-disk names in `planetManifest.test.ts` (build-time
 * / test-only; never import it outside a test/script).
 *
 * Two files carry the `-special-<N>` form instead, which encodes NO geometry:
 *
 *  - `moria` (`moria-special-5.jpg`) — **now included** [Iteration 17]. Its `directions` and
 *    `areaCount` are taken from the engine's `PlanetDef` rather than from the filename, and it
 *    is the only entry carrying a `modelUrl` (see its comment in the table below).
 *  - `typhon` (`typhon-L-2.png`) — still excluded (see docs .../01 §1.1, §3): it is not a
 *    galaxy tile in either ruleset, so no engine `PlanetDef` supplies the numbers its name
 *    omits.
 */
import type { AreaCount, Direction } from '../types'

/** The printed order hexagon, as fractions of the square marker image (u right, v up). */
export interface PrintedOrderSlot {
  /** Center of the hexagon. */
  u: number
  v: number
  /** Width of the hexagon, corner to corner. */
  width: number
}

export interface PlanetManifestEntry {
  id: string
  /** Filename under assets/main/shared/marker/planetary/planets/ (source of truth). */
  sourceFile: string
  directions: Direction[]
  areaCount: AreaCount
  /** Where the order space is printed on this tile's art. It differs per tile, also between
   *  tiles that share a model. */
  orderSlot: PrintedOrderSlot
  /**
   * Public URL of a `World*.obj` that `worldModelUrl(directions)` could not have picked.
   * Present on Moria alone: it is ULRD like four other tiles, so its connectors cannot select
   * the moon model. Absent everywhere else, which keeps directions-select-the-model the rule.
   */
  modelUrl?: string
}

// Verified against the on-disk names — 2026-07-18 (see docs .../01 §1.1). Every planet
// present in that directory except the one excluded special (typhon).
export const PLANET_MANIFEST: readonly PlanetManifestEntry[] = [
  {
    id: 'abaddon',
    sourceFile: 'abaddon-LR-2.jpg',
    directions: ['L', 'R'],
    areaCount: 2,
    orderSlot: { u: 0.329, v: 0.309, width: 0.221 },
  },
  {
    id: 'antigaprime',
    sourceFile: 'antigaprime-ULD-3.jpg',
    directions: ['U', 'L', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.401, v: 0.259, width: 0.183 },
  },
  {
    id: 'avernusstation',
    sourceFile: 'avernusstation-ULR-3.jpg',
    directions: ['U', 'L', 'R'],
    areaCount: 3,
    orderSlot: { u: 0.365, v: 0.275, width: 0.179 },
  },
  {
    id: 'bhekarro',
    sourceFile: 'bhekarro-UD-3.jpg',
    directions: ['U', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.36, v: 0.285, width: 0.17 },
  },
  {
    id: 'braken',
    sourceFile: 'braken-UR-3.jpg',
    directions: ['U', 'R'],
    areaCount: 3,
    orderSlot: { u: 0.339, v: 0.269, width: 0.173 },
  },
  {
    id: 'chausara',
    sourceFile: 'chausara-UL-3.jpg',
    directions: ['U', 'L'],
    areaCount: 3,
    orderSlot: { u: 0.379, v: 0.252, width: 0.18 },
  },
  {
    id: 'dylariv',
    sourceFile: 'dylarivULRD-4.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 4,
    orderSlot: { u: 0.4, v: 0.283, width: 0.136 },
  },
  {
    id: 'erebusstation',
    sourceFile: 'erebusstation-LR-2.jpg',
    directions: ['L', 'R'],
    areaCount: 2,
    orderSlot: { u: 0.322, v: 0.315, width: 0.223 },
  },
  {
    id: 'gehennastation',
    sourceFile: 'gehennastation-UD-3.jpg',
    directions: ['U', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.36, v: 0.285, width: 0.172 },
  },
  {
    id: 'halcyon',
    sourceFile: 'halcyon-UD-3.jpg',
    directions: ['U', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.361, v: 0.281, width: 0.169 },
  },
  {
    id: 'helios',
    sourceFile: 'helios-ULRD-4.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 4,
    orderSlot: { u: 0.394, v: 0.274, width: 0.136 },
  },
  {
    id: 'hydrax',
    sourceFile: 'hydrax-ULRD-4.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 4,
    orderSlot: { u: 0.393, v: 0.274, width: 0.137 },
  },
  // [Iteration 17] The one tile whose filename does NOT encode its geometry: `-special-5` says
  // "special", not `<DIRS>-<AREACOUNT>`, so `directions` and `areaCount` here come from the
  // engine's own `PlanetDef` (5 areas, connectorSides ULRD — schema-65 catalog export) rather
  // than from the name. Area 4 is the moon: FLYING_ONLY, the tile's 1 conquest point, and the
  // only area of the five with no resource card. `modelUrl` is required because ULRD alone
  // would select `WorldULRD.obj` and silently drop that fifth area.
  {
    id: 'moria',
    sourceFile: 'moria-special-5.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 5,
    orderSlot: { u: 0.347, v: 0.27, width: 0.105 },
    modelUrl: '/assets/models/WorldWithMoon.obj',
  },
  {
    id: 'paladinobelt',
    sourceFile: 'paladinobelt-ULRD-4.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 4,
    orderSlot: { u: 0.394, v: 0.273, width: 0.137 },
  },
  {
    id: 'pridewater',
    sourceFile: 'pridewaterULD-3.jpg',
    directions: ['U', 'L', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.399, v: 0.264, width: 0.185 },
  },
  {
    id: 'tarsonis',
    sourceFile: 'tarsonis-ULD-3.jpg',
    directions: ['U', 'L', 'D'],
    areaCount: 3,
    orderSlot: { u: 0.399, v: 0.259, width: 0.179 },
  },
  {
    id: 'torus',
    sourceFile: 'torus-ULRD-4.jpg',
    directions: ['U', 'L', 'R', 'D'],
    areaCount: 4,
    orderSlot: { u: 0.393, v: 0.275, width: 0.136 },
  },
  {
    id: 'vyctorv',
    sourceFile: 'vyctorv-LRD-2.jpg',
    directions: ['L', 'R', 'D'],
    areaCount: 2,
    orderSlot: { u: 0.343, v: 0.42, width: 0.199 },
  },
] as const

export const PLANET_MANIFEST_BY_ID: ReadonlyMap<string, PlanetManifestEntry> = new Map(
  PLANET_MANIFEST.map((entry) => [entry.id, entry]),
)

/** Special/out-of-scope planet ids, excluded from PLANET_MANIFEST but present on disk —
 *  used only by planetManifest.test.ts to explain the gap when matching the directory. */
export const EXCLUDED_SPECIAL_PLANET_FILES = ['typhon-L-2.png'] as const

// --- build-time / test-only parser (see docs .../01 §1.2) ---
// NOT used at runtime; do not import outside planetManifest.test.ts or scripts. Exists
// solely so a future rename of the source directory is caught by a failing test rather
// than silently producing a stale manifest.
export type ParsedPlanetFilename =
  { id: string; directions: Direction[]; areaCount: number } | { id: string; special: true }

const SPECIAL_RE = /^(.+)-special-\d+$/
const TRAILING_COUNT_RE = /^(.+?)-(\d+)$/
const TRAILING_DIRS_RE = /(?:^|[^ULRD])([ULRD]+)$/

/**
 * Parses a planet marker filename of the form `<id><DIRS>-<AREACOUNT>.<ext>` (dash
 * before DIRS optional) or `<id>-special-<N>.<ext>`. See file header for the naming
 * convention and docs .../01 §1.2 for the parsing rules.
 */
export function parsePlanetFilename(file: string): ParsedPlanetFilename {
  const noExt = file.replace(/\.[a-zA-Z0-9]+$/, '')

  const specialMatch = noExt.match(SPECIAL_RE)
  if (specialMatch) {
    return { id: specialMatch[1], special: true }
  }

  const countMatch = noExt.match(TRAILING_COUNT_RE)
  if (!countMatch) {
    throw new Error(`parsePlanetFilename: cannot find trailing "-<N>" area count in "${file}"`)
  }
  const [, withoutCount, countStr] = countMatch

  const dirsMatch = withoutCount.match(TRAILING_DIRS_RE)
  if (!dirsMatch) {
    throw new Error(`parsePlanetFilename: cannot find trailing [ULRD] directions in "${file}"`)
  }
  const dirs = dirsMatch[1]
  const id = withoutCount.slice(0, withoutCount.length - dirs.length).replace(/-$/, '')

  return {
    id,
    directions: dirs.split('') as Direction[],
    areaCount: Number(countStr),
  }
}

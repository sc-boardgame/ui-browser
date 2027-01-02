/** combatBackdropArt — `(uiPlanetId, areaIndex) -> combat backdrop image url | null`. */

import { planetEntry } from '../../engine/customPieces'

/** Source directory under the repo-root `assets/` tree (mirrors e.g. `CARD_BACK_SOURCE_DIR` in
 *  `cardBackArt.ts` / `COMBAT_CARD_SOURCE_DIR` in `cardArtManifest.ts`). */
export const COMBAT_BACKDROP_SOURCE_DIR = 'main/shared/combatbg'

/**
 * ui planetId -> ordered list of combatbg basenames (no `.png`), one per area index — verbatim
 * from the maintainer, per this file's header. Exported (not just consumed internally) so this
 * module's own on-disk cross-check test iterates the SAME table the resolvers below read, rather
 * than a second hand-typed copy that could drift.
 */
export const COMBAT_BACKDROP_TABLE: Readonly<Record<string, readonly string[]>> = {
  abaddon: ['desert_redish_minerals', 'desert_redish'],
  antigaprime: ['desert_gas', 'desert', 'desert_minerals'],
  avernusstation: ['spacestation_gas', 'spacestation_space', 'spacestation_minerals'],
  bhekarro: ['desert_blueish_minerals', 'desert_blueish_gas', 'desert_blueish_minerals'],
  braken: ['desert_blueish', 'desert_blueish_gas', 'desert_blueish_minerals'],
  chausara: ['desert_redish', 'desert_redish_gas', 'desert_redish_minerals'], // colon->underscore fix — see header
  dylariv: ['desert', 'desert_minerals', 'desert_gas', 'desert_minerals'],
  erebusstation: ['spacestation_space', 'spacestation'],
  gehennastation: ['spacestation_space', 'spacestation_gas', 'spacestation_minerals'],
  halcyon: ['desert_blueish', 'desert_blueish_gas', 'desert_blueish_minerals'],
  helios: ['desert_blueish_minerals', 'desert_blueish', 'desert_blueish_gas', 'desert_blueish'],
  hydrax: ['desert_blueish_minerals', 'desert_blueish', 'desert_blueish_gas', 'desert_blueish'],
  // The four wedges of the red disc, then the moon (area 4), which only flyers can enter.
  moria: [
    'desert_redish_gas',
    'desert_redish_minerals',
    'desert_redish_gas',
    'desert_redish_minerals',
    'spacestation_space',
  ],
  paladinobelt: ['asteroid_minerals', 'asteroid_space', 'asteroid_minerals', 'asteroid_space'],
  pridewater: ['desert_blueish_minerals', 'desert_blueish_gas', 'desert_blueish_minerals'],
  tarsonis: ['desert', 'desert_gas', 'desert_minerals'],
  torus: ['desert_minerals', 'desert_gas', 'desert_minerals', 'desert'],
  typhon: ['desert_redish_minerals', 'desert_redish'],
  vyctorv: ['desert', 'desert_gas'],
}

/**
 * Every distinct source basename the table above references, `.png`-suffixed, sorted — what
 * `scripts/prep-assets.mjs` actually copies (one copy per distinct FILE, not per (planet, area)
 * key — several keys legitimately share a file).
 */
export const COMBAT_BACKDROP_FILES: readonly string[] = [
  ...new Set(Object.values(COMBAT_BACKDROP_TABLE).flat()),
]
  .sort()
  .map((name) => `${name}.png`)

/** On a planet with own areas: the same ground as on the planet it looks like, with the area's own
 *  resource where there is such a picture. */
function customBackdrop(
  looksLike: string,
  resource: 'MINERAL' | 'GAS' | null | undefined,
): string | null {
  if (resource === undefined) return null
  const files = COMBAT_BACKDROP_TABLE[looksLike] ?? ['desert', 'desert_minerals', 'desert_gas']
  const ending = { MINERAL: '_minerals', GAS: '_gas', none: '' }[resource ?? 'none']
  const ground = files[0]!.replace(/_(?:minerals|gas|space)$/, '')
  const fitting = [`${ground}${ending}`, ...(ending ? [] : [`${ground}_space`])]
  return fitting.find((name) => COMBAT_BACKDROP_FILES.includes(`${name}.png`)) ?? files[0]!
}

/** The combatbg basename (no extension) for `(planetId, areaIndex)`, or `null` if unmapped —
 *  either the planet isn't in the table at all, or `areaIndex` is out of range for it (including
 *  negative). */
function combatBackdropBasename(planetId: string, areaIndex: number): string | null {
  const files = COMBAT_BACKDROP_TABLE[planetId]
  const custom = planetEntry(planetId)?.custom
  if (custom) return customBackdrop(custom.looksLike, custom.resources[areaIndex])
  if (!files) return null
  return files[areaIndex] ?? null
}

/** The source `.png` filename `scripts/prep-assets.mjs` copies for `(planetId, areaIndex)`, or
 *  `null` if unmapped — e.g. `combatBackdropSourceFile('tarsonis', 0) === 'desert.png'`. */
export function combatBackdropSourceFile(planetId: string, areaIndex: number): string | null {
  const base = combatBackdropBasename(planetId, areaIndex)
  return base ? `${base}.png` : null
}

/** The public asset url for `(planetId, areaIndex)`'s combat backdrop, or `null` — what
 *  `CombatScene.tsx` passes straight through as `<CombatBackdrop textureUrl>`. */
export function combatBackdropArt(planetId: string, areaIndex: number): string | null {
  const file = combatBackdropSourceFile(planetId, areaIndex)
  return file ? `/assets/combat/backdrops/${file}` : null
}

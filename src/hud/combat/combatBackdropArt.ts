/**
 * combatBackdropArt — `(uiPlanetId, areaIndex) -> combat backdrop image url | null` (Iteration 8,
 * real-backdrop-art task; README D5's seam — `<CombatBackdrop textureUrl={null}>` was always meant
 * to take a URL here, one prop, no other change).
 *
 * Pure lookup, no React, no `three`, no imports of its own — mirrors `state/cardBackArt.ts`'s shape
 * (a hand-authored table + a couple of resolver functions), and is importable both from
 * Vite/vitest AND from `scripts/prep-assets.mjs` via plain `node` for the same reason that file's
 * header gives (no bundler in that loop) — trivially true here since this module has nothing to
 * import that would need an explicit `.ts` extension.
 *
 * ## The table (verbatim from the maintainer, one correction, nothing else changed)
 *
 * Source images live at `assets/main/shared/combatbg/*.png` — 15 distinct files, verified against
 * the real directory listing in `combatBackdropArt.test.ts`, not assumed. The maintainer's mapping
 * names one file per (planet, area index); several planets legitimately repeat the same file across
 * two of their areas (`bhekarro`/`pridewater` at a0/a2, several others) — kept exactly as given,
 * not "deduplicated" or silently "fixed".
 *
 * **One typo corrected**: the maintainer's message wrote `desert:redish_minerals.png` (a colon) for
 * `chausara` a2; the real on-disk file is `desert_redish_minerals.png` (underscore). Transcribed
 * correctly below. Nothing else in the table was altered — an entry that looked like it "should"
 * make more sense a different way (e.g. `bhekarro`/`pridewater` repeating a0/a2) was left as the
 * maintainer wrote it.
 *
 * ## Keyed on the UI planet id, not the engine id — verified, not assumed
 *
 * `CombatState.planetId` (`state/combatTypes.ts`) is already a UI id by the time it reaches any
 * `hud/combat/**` component: `live/projection/projectBattle.ts`'s own header states `planetId` is
 * produced via `engineToUiPlanetId(frame.planet)`, never a straight copy of the wire's
 * snake_case id — specifically so `CombatHeader`'s `catalog.planetsMeta` lookup (UI-keyed) resolves
 * a title. The maintainer's own key spellings (`bhekarro`, `vyctorv`, `tarsonis`, ...) were
 * cross-checked against `src/engine/fixtures/playerView.ts`, which uses exactly those UI spellings,
 * and against `live/projection/planetIdMap.ts`'s `ENGINE_TO_UI_OVERRIDES` table (independent
 * confirmation that e.g. the engine's `bhekar_ro` maps to the UI's `bhekarro`, never the reverse).
 * So this module's table is keyed on the UI id directly; it does not import `planetIdMap.ts` or
 * re-map anything itself — a caller that already has `CombatState.planetId` can call straight in.
 *
 * `typhon` is a real key here even though `src/engine/fixtures/planetManifest.ts` excludes it from
 * the galaxy-tile manifest (special/out-of-scope for MAP rendering, that file's own header) — the
 * maintainer's combat-backdrop table covers it anyway, and there is no reason for this unrelated
 * lookup to inherit that exclusion.
 *
 * ## Total, never throws
 *
 * An unknown planet id, or an area index past what that planet's row lists (including negative
 * indices), both return `null` — `CombatScene.tsx` passes that straight through to
 * `<CombatBackdrop textureUrl={null}>`, which already degrades to flat colour with no texture load
 * (`CombatBackdrop.test.tsx`'s pre-existing seam guarantee, unchanged by this task).
 */

/** Source directory under the repo-root `assets/` tree (mirrors e.g. `CARD_BACK_SOURCE_DIR` in
 *  `cardBackArt.ts` / `COMBAT_CARD_SOURCE_DIR` in `cardArtManifest.ts`). */
export const COMBAT_BACKDROP_SOURCE_DIR = 'main/shared/combatbg'

/** ui planetId -> ordered list of combatbg basenames (no `.png`), one per area index — verbatim
 *  from the maintainer, per this file's header. Exported (not just consumed internally) so this
 *  module's own on-disk cross-check test iterates the SAME table the resolvers below read, rather
 *  than a second hand-typed copy that could drift. */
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
  paladinobelt: ['asteroid_minerals', 'asteroid_space', 'asteroid_minerals', 'asteroid_space'],
  pridewater: ['desert_blueish_minerals', 'desert_blueish_gas', 'desert_blueish_minerals'],
  tarsonis: ['desert', 'desert_gas', 'desert_minerals'],
  torus: ['desert_minerals', 'desert_gas', 'desert_minerals', 'desert'],
  typhon: ['desert_redish_minerals', 'desert_redish'],
  vyctorv: ['desert', 'desert_gas'],
}

/** Every distinct source basename the table above references, `.png`-suffixed, sorted — what
 *  `scripts/prep-assets.mjs` actually copies (one copy per distinct FILE, not per (planet, area)
 *  key — several keys legitimately share a file, see this file's header). Exported so the copy
 *  step and this module's own test both read the SAME derived list rather than a second hand-typed
 *  one that could drift out of sync with the table above. */
export const COMBAT_BACKDROP_FILES: readonly string[] = [
  ...new Set(Object.values(COMBAT_BACKDROP_TABLE).flat()),
]
  .sort()
  .map((name) => `${name}.png`)

/** The combatbg basename (no extension) for `(planetId, areaIndex)`, or `null` if unmapped —
 *  either the planet isn't in the table at all, or `areaIndex` is out of range for it (including
 *  negative). */
function combatBackdropBasename(planetId: string, areaIndex: number): string | null {
  const files = COMBAT_BACKDROP_TABLE[planetId]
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

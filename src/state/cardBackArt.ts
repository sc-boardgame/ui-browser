/**
 * Per-LEADER combat-card back art (draw pile, docs .../05-component-specs.md §2.7).
 *
 * Every base-game leader prints its own faction-colored card back (source:
 * `../assets/main/<race>/<leader>/cards/genericcardbg.<ext>`) — verified per leader with `ls`,
 * same spirit as `src/live/projection/cardArtManifest.ts`'s hand-verified table. Unlike combat
 * cards themselves, the SOURCE FILE EXTENSION is genuinely mixed across leaders (some ship
 * `.jpg`, some `.png` — not a typo, confirmed by listing every leader's `cards/` directory), so
 * this manifest is the single source of truth both `scripts/prep-assets.mjs` (which file to copy)
 * and the runtime resolver (which public url to point `<img src>` at) read from, keeping the two
 * in sync without either guessing the other's extension.
 *
 * Chosen approach: copy each leader's back to `cards/back/<leader>.<sourceExt>` — i.e. the
 * PUBLIC filename keeps the SAME extension the source file already has, rather than forcing
 * every leader onto one output extension (which would mean re-encoding a `.png` to `.jpg` or
 * vice versa, an unnecessary lossy/complexity cost for a static asset copy step). The resolver
 * below (`cardBackArtPath`) is the one place that knows each leader's extension, so callers never
 * hard-code it.
 *
 * The pre-existing SHARED fallback (`Catalog.cardBackArt`, `/assets/cards/back/genericcardbg.jpg`
 * — Arcturus Mengsk's own back, copied by the older "Card B" prep-assets section) is left
 * untouched: it's still what a caller falls back to when a specific leader can't be resolved at
 * all (e.g. the local player isn't found in `players` yet), matching `docs/design/ui-design/
 * 06-assets-and-data.md §3`'s documented fallback shape.
 */
// Explicit `.ts` extensions (allowed via `allowImportingTsExtensions` in tsconfig) so this
// module resolves correctly BOTH under Vite/vitest AND when `scripts/prep-assets.mjs` imports it
// directly via plain `node` (which needs a real, resolvable specifier — no bundler in the loop).
import { LEADER_SLUGS, leaderSlugFromHeroArt } from './factions.ts'
import type { LeaderSlug } from './factions.ts'

/** `<race>/<leader>` under `../assets/main/` — identical layout to `ORDER_MARKER_LEADER_DIR` /
 *  `COMBAT_CARD_SOURCE_DIR` (re-stated here rather than imported so this manifest has no
 *  dependency on `src/live/projection/*`, which is live-mode-specific). */
export const CARD_BACK_SOURCE_DIR: Readonly<Record<LeaderSlug, string>> = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

/** Source (and public) file extension for each leader's `genericcardbg.<ext>` — hand-verified
 *  with `ls` against `../assets/main/<dir>/cards/`; genuinely mixed, not a typo. */
export const CARD_BACK_SOURCE_EXT: Readonly<Record<LeaderSlug, 'jpg' | 'png'>> = {
  arcturusmengsk: 'jpg',
  jimraynor: 'png',
  aldaris: 'png',
  tassadar: 'jpg',
  queenofblades: 'png',
  theovermind: 'png',
}

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s card back. */
export function cardBackSourceFile(leader: LeaderSlug): string {
  return `main/${CARD_BACK_SOURCE_DIR[leader]}/cards/genericcardbg.${CARD_BACK_SOURCE_EXT[leader]}`
}

/** The public asset path `leader`'s card back is copied to — same extension as the source
 *  (see header for why). */
export function cardBackArtPath(leader: LeaderSlug): string {
  return `/assets/cards/back/${leader}.${CARD_BACK_SOURCE_EXT[leader]}`
}

/** `PlayerSummary.heroArt` -> that leader's own card-back public url. Never throws/undefined —
 *  `leaderSlugFromHeroArt` already degrades an unresolvable `heroArt` to `DEFAULT_LEADER_SLUG`
 *  (Arcturus Mengsk), so this always resolves to SOME real per-leader back. Callers that need the
 *  shared `Catalog.cardBackArt` fallback instead (e.g. the local player isn't found in `players`
 *  at all yet) branch on that BEFORE calling this — see `DrawDiscardPiles.tsx`. */
export function cardBackArtFromHeroArt(heroArt: string | undefined): string {
  return cardBackArtPath(leaderSlugFromHeroArt(heroArt))
}

// Re-exported for convenience so callers that only need this module don't also need to import
// `factions.ts` directly just to iterate every leader (e.g. tests, prep-assets.mjs).
export { LEADER_SLUGS }
export type { LeaderSlug }

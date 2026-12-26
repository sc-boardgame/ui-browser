/**
 * Single source of truth for FACTION identity — colors, race, and unit model urls keyed by
 * the six base-game leaders. We are moving player token/UI colors from SEAT-based
 * (`PlayerSummary.colorIndex`) to FACTION-based: two players controlling the same faction
 * (e.g. two Raynors in a larger game) should render the same color, and colors should stay
 * fixed to a faction rather than shifting with seating order.
 *
 * Faction identity is the LEADER SLUG derived from `PlayerSummary.heroArt` (e.g.
 * `/assets/heroes/arcturusmengsk.png` -> `arcturusmengsk`) — the same approach already used by
 * `scene/map/tokens/orderMarkerAssets.ts` (`orderMarkerLeaderSlug`), for the same reason: it is
 * the ONE field that reliably identifies "which of the six leaders" in BOTH mock and live mode.
 * `PlayerSummary.leader` is NOT usable for this — it's a human-readable display string in mock
 * mode (`'Arcturus Mengsk'`) and the raw wire `PlayerId` in live mode (e.g. `'raynor'`), neither
 * of which is a stable, consistently-formatted key across both modes. `heroArt` already uses the
 * exact `<leaderSlug>.png` naming convention in both (see `HERO_ART_BY_FACTION` in
 * `src/live/projection/projectView.ts` and the mock fixtures' `heroArt` values), so its basename
 * is a free, always-in-sync leader identifier.
 *
 * The six faction colors below are EXACTLY the six `PLAYER_COLORS` entries in `./palette.ts`
 * (referenced directly, not copied by hand) so the two palettes can never drift apart —
 * `factions.test.ts` asserts this with a set-equality check.
 */
import type { Race } from '../engine/types'
// Explicit `.ts` extension (allowed via `allowImportingTsExtensions` in tsconfig) — needed so this
// module resolves under plain Node ESM too, now that `scripts/prep-assets.mjs` transitively
// imports it (via `src/state/cardBackArt.ts`) without a bundler in the loop.
import { PLAYER_COLORS, raceColor } from './palette.ts'

/** The six base-game leaders, keyed by their asset-folder slug (== `heroes/<slug>.png`'s
 *  basename). */
export const LEADER_SLUGS = [
  'jimraynor',
  'arcturusmengsk',
  'queenofblades',
  'theovermind',
  'aldaris',
  'tassadar',
] as const

export type LeaderSlug = (typeof LEADER_SLUGS)[number]

const LEADER_SLUG_SET: ReadonlySet<string> = new Set(LEADER_SLUGS)

export type Faction = 'RAYNOR' | 'MENGSK' | 'KERRIGAN' | 'OVERMIND' | 'ALDARIS' | 'TASSADAR'

/** Fallback leader when a player's `heroArt` is missing/unrecognized (defensive only — every
 *  faction in `HERO_ART_BY_FACTION` resolves to a real leader slug in practice). Matches
 *  `orderMarkerAssets.ts`'s `DEFAULT_ORDER_MARKER_LEADER`. */
export const DEFAULT_LEADER_SLUG: LeaderSlug = 'arcturusmengsk'

export const FACTION_BY_SLUG: Record<LeaderSlug, Faction> = {
  jimraynor: 'RAYNOR',
  arcturusmengsk: 'MENGSK',
  queenofblades: 'KERRIGAN',
  theovermind: 'OVERMIND',
  aldaris: 'ALDARIS',
  tassadar: 'TASSADAR',
}

/**
 * [Iteration 7, Stream 0, doc 01 §4 Gap 4] The inverse of `FACTION_BY_SLUG` above — `Faction` ->
 * leader slug. This is the table `projectView.ts`'s `HERO_ART_BY_FACTION` used to build inline
 * (a `Faction` -> full URL map, the slug baked into each string) and `scripts/prep-assets.mjs`'s
 * new `PORTRAIT_FILES` both now read, so a faction's asset-directory slug is named in exactly ONE
 * place — portrait and hero art can never disagree about which leader a faction resolves to.
 *
 * Hand-typed (not `Object.fromEntries`-derived from `FACTION_BY_SLUG`) to match this file's own
 * established style for a small, fixed, six-entry table (see `FACTION_COLOR_BY_FACTION` below);
 * `factions.test.ts`'s own "no drift" check is what actually guarantees the two tables agree,
 * the same pattern that file already uses for `FACTION_COLOR_BY_FACTION`/`FACTION_COLOR_BY_SLUG`.
 */
export const SLUG_BY_FACTION: Record<Faction, LeaderSlug> = {
  RAYNOR: 'jimraynor',
  MENGSK: 'arcturusmengsk',
  KERRIGAN: 'queenofblades',
  OVERMIND: 'theovermind',
  ALDARIS: 'aldaris',
  TASSADAR: 'tassadar',
}

export const LEADER_NAME_BY_FACTION: Record<Faction, string> = {
  RAYNOR: 'Jim Raynor',
  MENGSK: 'Arcturus Mengsk',
  KERRIGAN: 'Queen of Blades',
  OVERMIND: 'The Overmind',
  ALDARIS: 'Aldaris',
  TASSADAR: 'Tassadar',
}

/** Faction colors — reuse `PLAYER_COLORS` entries directly so the two palettes never drift. */
export const FACTION_COLOR_BY_SLUG: Record<LeaderSlug, string> = {
  jimraynor: PLAYER_COLORS[1], // blue
  arcturusmengsk: PLAYER_COLORS[0], // red
  queenofblades: PLAYER_COLORS[5], // purple
  theovermind: PLAYER_COLORS[2], // green
  aldaris: PLAYER_COLORS[4], // orange
  tassadar: PLAYER_COLORS[3], // yellow
}

export const RACE_BY_SLUG: Record<LeaderSlug, Race> = {
  jimraynor: 'terran',
  arcturusmengsk: 'terran',
  queenofblades: 'zerg',
  theovermind: 'zerg',
  aldaris: 'protoss',
  tassadar: 'protoss',
}

export const UNIT_MODEL_BY_RACE: Record<Race, string> = {
  terran: '/assets/models/units/marine.obj',
  protoss: '/assets/models/units/zealot.obj',
  zerg: '/assets/models/units/zergling.obj',
}

/** `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png`) -> its leader slug, or
 *  `DEFAULT_LEADER_SLUG` when absent/unrecognized. Never throws. */
export function leaderSlugFromHeroArt(heroArt: string | undefined): LeaderSlug {
  if (!heroArt) return DEFAULT_LEADER_SLUG
  const base = heroArt.split('/').pop() ?? ''
  const slug = base.replace(/\.[^./]+$/, '')
  return LEADER_SLUG_SET.has(slug) ? (slug as LeaderSlug) : DEFAULT_LEADER_SLUG
}

/** `heroArt` -> that leader's round HERO TOKEN (`marker/special/hero-processed.png`, copied to
 *  `/assets/heroes/<slug>.png` by `scripts/prep-assets.mjs`'s `HERO_FILES`). It is the same file
 *  `heroArt` already names; this normalises an absent/unrecognised `heroArt` to the default
 *  leader's token so a hero is never drawn without one (sc-boardgame/ui-browser#101). */
export function heroTokenArtFromHeroArt(heroArt: string | undefined): string {
  return heroTokenArtForLeader(leaderSlugFromHeroArt(heroArt))
}

/** A leader's hero-token art by slug (`heroTokenArtFromHeroArt`'s resolved half). */
export function heroTokenArtForLeader(slug: LeaderSlug): string {
  return `/assets/heroes/${slug}.png`
}

/** `heroArt` -> that leader's faction identifier (e.g. `'RAYNOR'`). */
export function factionFromHeroArt(heroArt: string | undefined): Faction {
  return FACTION_BY_SLUG[leaderSlugFromHeroArt(heroArt)]
}

/** `heroArt` -> that leader's faction color (a `PLAYER_COLORS` hex string). */
export function factionColorFromHeroArt(heroArt: string | undefined): string {
  return FACTION_COLOR_BY_SLUG[leaderSlugFromHeroArt(heroArt)]
}

/**
 * A unit/card owner's colour **by FACTION**, with a race fallback — the combat viewport's colour
 * source, and the map's rule stated once so the two agree.
 *
 * ## Why this exists
 *
 * Reported from live play: *"Combat ui: the units are always blue and red and not in the colors of
 * the factions."* They were, and the two words are the whole diagnosis — red and blue are
 * `PLAYER_COLORS[0]` and `[1]`, i.e. the first two SEATS.
 *
 * The combat surfaces resolved colour through `palette.ts`'s `ownerColor(colorIndexById, …)`, which
 * keys on `PlayerSummary.colorIndex` — and `projectView` sets that to the player's **turn-order
 * position** (`colorIndex: i`), explicitly "stable across seats". So in any two-player game the
 * units were red and blue no matter who was playing whom. The MAP never had this problem because it
 * goes through `factionColorFromHeroArt` instead (`scene/map/ownerColor.ts`'s `makeOwnerVisuals`),
 * so the same unit was one colour on the board and another in combat.
 *
 * ## The fallback is deliberately NOT the faction default
 *
 * An owner absent from `players` cannot be attributed, and `factionColorFromHeroArt(undefined)`
 * answers with `DEFAULT_LEADER_SLUG`'s colour — which would paint every unattributable owner the
 * SAME colour, including both sides of a battle. `raceColor(race)` keeps them distinguishable and
 * is the degrade `ownerColor` already used, so nothing about the unknown-owner case changes.
 *
 * Curried over the player list so a caller resolves the map once per render rather than per unit,
 * matching `scene/map/ownerColor.ts`'s own `makeColorOf` shape.
 */
export function makeFactionColorOf(
  players: readonly { id: string; heroArt?: string }[],
): (owner: string, race: Race) => string {
  const heroArtById = new Map(players.map((p) => [p.id, p.heroArt]))
  return (owner, race) =>
    heroArtById.has(owner) ? factionColorFromHeroArt(heroArtById.get(owner)) : raceColor(race)
}

/** Owner id -> that owner's hero-token art (`heroTokenArtFromHeroArt`), curried over the player
 *  list like `makeFactionColorOf`. Used by the combat renderers to stand a hero on its token. */
export function makeHeroTokenArtOf(
  players: readonly { id: string; heroArt?: string }[],
): (owner: string) => string {
  const heroArtById = new Map(players.map((p) => [p.id, p.heroArt]))
  return (owner) => heroTokenArtFromHeroArt(heroArtById.get(owner))
}

/** `heroArt` -> the public model url for that leader's race's unit token. */
export function unitModelUrlFromHeroArt(heroArt: string | undefined): string {
  return UNIT_MODEL_BY_RACE[RACE_BY_SLUG[leaderSlugFromHeroArt(heroArt)]]
}

/** Faction colors keyed by the wire `Faction` name (e.g. `'RAYNOR'`) — reuses
 *  `FACTION_COLOR_BY_SLUG` (itself sourced from `PLAYER_COLORS`) so there is exactly one place
 *  the six hex values are named. */
export const FACTION_COLOR_BY_FACTION: Record<Faction, string> = {
  RAYNOR: FACTION_COLOR_BY_SLUG.jimraynor,
  MENGSK: FACTION_COLOR_BY_SLUG.arcturusmengsk,
  KERRIGAN: FACTION_COLOR_BY_SLUG.queenofblades,
  OVERMIND: FACTION_COLOR_BY_SLUG.theovermind,
  ALDARIS: FACTION_COLOR_BY_SLUG.aldaris,
  TASSADAR: FACTION_COLOR_BY_SLUG.tassadar,
}

const FACTION_NAME_SET: ReadonlySet<string> = new Set(Object.keys(FACTION_COLOR_BY_FACTION))

/** Same fallback color every other resolver in this file uses when it can't identify a faction
 *  (`factionColorFromHeroArt(undefined)`'s result) — kept as one constant so all fallbacks agree. */
const DEFAULT_FACTION_COLOR = factionColorFromHeroArt(undefined)

/**
 * Faction name -> faction color. Accepts EITHER casing: the wire `Faction` enum (`'RAYNOR'`) or
 * the lowercase console player id (`'raynor'`) — the input is uppercased/trimmed before lookup,
 * so both resolve identically. Falls back to `DEFAULT_FACTION_COLOR` for `null`/`undefined`/
 * empty/unrecognized input. Never throws.
 */
export function factionColorFromFaction(faction: string | null | undefined): string {
  if (!faction) return DEFAULT_FACTION_COLOR
  const key = faction.trim().toUpperCase()
  return FACTION_NAME_SET.has(key) ? FACTION_COLOR_BY_FACTION[key as Faction] : DEFAULT_FACTION_COLOR
}

/** Like `factionColorFromFaction` but returns `undefined` for an unrecognized/empty id instead
 *  of the Mengsk-red default — for callers (e.g. the console per-seat accent) that must NOT force
 *  a color when the id isn't a real faction (generic seat ids like `'player1'`), so a CSS
 *  `var(--console-accent, var(--faction-accent))` fallback can inherit the local faction color. */
export function factionColorFromFactionOrUndefined(faction: string | null | undefined): string | undefined {
  if (!faction) return undefined
  const key = faction.trim().toUpperCase()
  return FACTION_NAME_SET.has(key) ? FACTION_COLOR_BY_FACTION[key as Faction] : undefined
}

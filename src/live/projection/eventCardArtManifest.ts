/**
 * Hand-verified base-game Event-card art manifest (mirrors `cardArtManifest.ts`'s combat-card
 * precedent and `resourceArtManifest.ts`'s hand-authored-table-plus-cross-check-test shape: a
 * hand-authored table here, a colocated on-disk cross-check test in
 * `eventCardArtManifest.test.ts`).
 *
 * Source: `../assets/main/shared/cards/event/<stageDir>/` — one directory per Event-card STAGE
 * (`1`=I, `2`=II, `3`=III; `Backs/` holds the 3 stage card-back jpgs, out of scope here), files
 * named by the card's printed name plus optional suffixes:
 *   - ` x2`/` x3` marks a card with that many printed copies in the deck — every copy shares the
 *     ONE art file (matches `CatalogFixtures.event(name, count, ...)`'s `count`).
 *   - ` - BW` marks a Brood War expansion card — this engine implements the BASE GAME only
 *     (`CLAUDE.md`), so every ` - BW` file is EXCLUDED below.
 *
 * VERIFIED BY HAND against the authoritative base-game deck list — `rulesEngine`'s
 * `CatalogFixtures.eventCards()` (`event("<name>", <count>, <keepInPlayArea>, "<text>")` calls,
 * one per stage) and `catalog.golden.json`'s `eventCards` array (70 wire entries: 38 distinct
 * (printedName, stage) pairs across 37 distinct printed names — "Retreat" is the one name printed
 * at BOTH stage I and stage II, with two unrelated card designs/art files, hence 38 not 37):
 *
 * - `ls`-ed all three stage directories. Stage `1/` has 16 files (13 base-game + 3 `- BW`); stage
 *   `2/` has 18 files (15 base-game + 3 `- BW`); stage `3/` has 11 files (10 base-game + 1 `- BW`).
 *   13 + 15 + 10 = 38, matching the wire catalog's distinct (printedName, stage) count exactly —
 *   every base-game entry has exactly one on-disk file and nothing is left over.
 * - **Two hand-corrected spelling mismatches** between the rulesEngine printed name and the
 *   on-disk filename (the same physical card; one side has a typo — recorded here rather than
 *   silently guessed):
 *   - Stage I: rulesEngine's `"Refinery Bombardement"` (extra "e") <-> the file
 *     `"Refinery Bombardment x2.jpg"` (no extra "e", the standard English spelling).
 *   - Stage III: rulesEngine's `"Surprise Assault"` (standard spelling) <-> the file
 *     `"Suprise Assault x2.jpg"` (missing "r" — a source-pack typo).
 *   Both are matched by content (same stage, same "x2" copy count, no other candidate at that
 *   stage), not by string equality.
 * - **"Retreat" is genuinely printed twice**, once per stage (I and II), each its own card design
 *   with its own `Retreat x2.jpg` file living in that stage's OWN directory — confirmed these are
 *   two different files (different directories), not one file reused; the manifest below keys on
 *   (printedName, stage) throughout for exactly this reason.
 * - **`x2`/`x3` suffixes matched 1:1 against `CatalogFixtures.event()`'s `count` argument** for
 *   every entry (e.g. `"Stalling Tactic x3.jpg"` <-> `event("Stalling Tactic", 3, ...)`; a card
 *   with no suffix at all — `"Preemptive Action.jpg"`, `"Adaptive Strategy.jpg"`, etc. — matches
 *   `count == 1`).
 * - **Every ` - BW` file excluded** (`Desperate Measures`, `Encrypted Data Chip`, `Subtle
 *   Planning` in stage I; `Fortified Position`, `Heroic Strategy`, `Xel_Naga Artifact` in stage
 *   II; `Inspiring Leadership` in stage III) — none of these 7 names appear in
 *   `CatalogFixtures.eventCards()` at all, confirming the base game doesn't use them.
 *
 * Public slug scheme: `slugify(printedName)-<stageDir>` (e.g. `"Advanced Reconnaissance"` at
 * stage I -> `advanced-reconnaissance-1`), ALWAYS including the stage segment — even for the 36
 * names that only ever appear at one stage — so the one genuine cross-stage repeat ("Retreat")
 * can never collide with itself and every other entry's scheme stays uniform rather than special-
 * cased. Public path: `/assets/cards/event/<slug>.jpg`.
 */
import type { Stage } from 'sc-console/core'

/** `Stage` -> the on-disk stage-directory segment under
 *  `../assets/main/shared/cards/event/`. */
export const EVENT_CARD_STAGE_DIR: Readonly<Record<Stage, string>> = {
  I: '1',
  II: '2',
  III: '3',
}

export interface EventCardArtEntry {
  /** Wire `EventCardDefJson.printedName` — matched against rulesEngine's `CatalogFixtures`
   *  spelling, NOT always the on-disk filename's spelling (see header for the two hand-corrected
   *  mismatches). */
  printedName: string
  /** Wire `EventCardDefJson.stage`. */
  stage: Stage
  /** Source filename under `../assets/main/shared/cards/event/<stageDir>/`, exactly as it
   *  appears on disk (verified with `ls`; may include an ` x2`/` x3` suffix). */
  sourceFile: string
}

/**
 * The 38 hand-verified (printedName, stage) base-game Event-card entries — 37 distinct printed
 * names ("Retreat" appears once per stage, see header). Ordered stage-by-stage, matching
 * `CatalogFixtures.eventCards()`'s own declaration order.
 */
export const EVENT_CARD_ART_ENTRIES: readonly EventCardArtEntry[] = [
  // --- Stage I (13 base-game cards; 3 "- BW" files excluded: Desperate Measures,
  // Encrypted Data Chip, Subtle Planning) ---
  { printedName: 'Advanced Reconnaissance', stage: 'I', sourceFile: 'Advanced Reconnaissance x2.jpg' },
  { printedName: 'Aggressive Strategy', stage: 'I', sourceFile: 'Aggressive Strategy x2.jpg' },
  { printedName: 'Base Construction', stage: 'I', sourceFile: 'Base Construction x2.jpg' },
  { printedName: 'Defensive Strategy', stage: 'I', sourceFile: 'Defensive Strategy x2.jpg' },
  { printedName: 'Emergency Rerouting', stage: 'I', sourceFile: 'Emergency Rerouting x2.jpg' },
  { printedName: 'Flawless Defense Plan', stage: 'I', sourceFile: 'Flawless Defense Plan x2.jpg' },
  { printedName: 'Navigation Error', stage: 'I', sourceFile: 'Navigation Error x2.jpg' },
  { printedName: 'Preemptive Action', stage: 'I', sourceFile: 'Preemptive Action.jpg' },
  // rulesEngine spells this "Refinery Bombardement" (extra "e") — see header.
  { printedName: 'Refinery Bombardement', stage: 'I', sourceFile: 'Refinery Bombardment x2.jpg' },
  { printedName: 'Retreat', stage: 'I', sourceFile: 'Retreat x2.jpg' },
  { printedName: 'Scouting Party', stage: 'I', sourceFile: 'Scouting Party x2.jpg' },
  { printedName: 'Technological Advance', stage: 'I', sourceFile: 'Technological Advance x2.jpg' },
  { printedName: 'Versatile Strategy', stage: 'I', sourceFile: 'Versatile Strategy x2.jpg' },

  // --- Stage II (15 base-game cards; 3 "- BW" files excluded: Fortified Position,
  // Heroic Strategy, Xel_Naga Artifact) ---
  { printedName: 'Adaptive Strategy', stage: 'II', sourceFile: 'Adaptive Strategy.jpg' },
  { printedName: 'Air Support', stage: 'II', sourceFile: 'Air Support x2.jpg' },
  { printedName: 'Brilliant Engineering', stage: 'II', sourceFile: 'Brilliant Engineering.jpg' },
  { printedName: 'Flawless Attack Plan', stage: 'II', sourceFile: 'Flawless Attack Plan x2.jpg' },
  { printedName: 'Industrial Strategy', stage: 'II', sourceFile: 'Industrial Strategy.jpg' },
  { printedName: 'Invasion Preparation', stage: 'II', sourceFile: 'Invasion Preparation x2.jpg' },
  { printedName: 'Progressive Strategy', stage: 'II', sourceFile: 'Progressive Strategy x2.jpg' },
  { printedName: 'Refinery Sabotage', stage: 'II', sourceFile: 'Refinery Sabotage x2.jpg' },
  { printedName: 'Reinforcements', stage: 'II', sourceFile: 'Reinforcements x2.jpg' },
  { printedName: 'Retreat', stage: 'II', sourceFile: 'Retreat x2.jpg' },
  { printedName: 'Rich Vein', stage: 'II', sourceFile: 'Rich Vein x2.jpg' },
  { printedName: 'Saboteur', stage: 'II', sourceFile: 'Saboteur x2.jpg' },
  { printedName: 'Specialized Strategy', stage: 'II', sourceFile: 'Specialized Strategy.jpg' },
  { printedName: 'Stellar Maelstrom', stage: 'II', sourceFile: 'Stellar Maelstrom x2.jpg' },
  { printedName: 'Unexpected Action', stage: 'II', sourceFile: 'Unexpected Action.jpg' },

  // --- Stage III (10 base-game cards; 1 "- BW" file excluded: Inspiring Leadership) ---
  { printedName: 'Accelerated Progress', stage: 'III', sourceFile: 'Accelerated Progress x2.jpg' },
  { printedName: 'Double Time', stage: 'III', sourceFile: 'Double Time x2.jpg' },
  { printedName: 'Flagship', stage: 'III', sourceFile: 'Flagship x2.jpg' },
  { printedName: 'Informant', stage: 'III', sourceFile: 'Informant x2.jpg' },
  { printedName: 'Materials Shortage', stage: 'III', sourceFile: 'Materials Shortage.jpg' },
  { printedName: 'Stalling Tactic', stage: 'III', sourceFile: 'Stalling Tactic x3.jpg' },
  // rulesEngine spells this "Surprise Assault" (correct) — the source file has a typo ("Suprise",
  // missing "r") — see header.
  { printedName: 'Surprise Assault', stage: 'III', sourceFile: 'Suprise Assault x2.jpg' },
  { printedName: 'Technological Breakthrough', stage: 'III', sourceFile: 'Technological Breakthrough x2.jpg' },
  { printedName: 'The End Draws Near', stage: 'III', sourceFile: 'The End Draws Near x3.jpg' },
  { printedName: 'Unconventional Strategy', stage: 'III', sourceFile: 'Unconventional Strategy.jpg' },
] as const

const BY_NAME_STAGE: ReadonlyMap<string, EventCardArtEntry> = new Map(
  EVENT_CARD_ART_ENTRIES.map((e) => [`${e.printedName}|${e.stage}`, e]),
)

/** URL-safe, stage-disambiguated slug for a (printedName, stage) pair (see header for why stage
 *  is always included). `"Advanced Reconnaissance"` at stage `I` -> `"advanced-reconnaissance-1"`. */
export function eventCardArtSlug(printedName: string, stage: Stage): string {
  const nameSlug = printedName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${nameSlug}-${EVENT_CARD_STAGE_DIR[stage]}`
}

/** The public asset path `scripts/prep-assets.mjs` copies this (printedName, stage) card's art
 *  to. */
export function eventCardArtPath(printedName: string, stage: Stage): string {
  return `/assets/cards/event/${eventCardArtSlug(printedName, stage)}.jpg`
}

/** `(printedName, stage) -> art path`, or `undefined` when the pair isn't one of the 38
 *  hand-verified base-game Event-card entries (an unrecognized name, a Brood War card, or a
 *  name/stage combination that doesn't exist) — degrade, never guess. */
export function eventCardArt(printedName: string, stage: Stage): string | undefined {
  const entry = BY_NAME_STAGE.get(`${printedName}|${stage}`)
  if (!entry) return undefined
  return eventCardArtPath(entry.printedName, entry.stage)
}

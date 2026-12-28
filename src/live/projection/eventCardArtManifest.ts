/**
 * Hand-verified Event-card art manifest (mirrors `cardArtManifest.ts`'s combat-card
 * precedent and `resourceArtManifest.ts`'s hand-authored-table-plus-cross-check-test shape: a
 * hand-authored table here, a colocated on-disk cross-check test in
 * `eventCardArtManifest.test.ts`).
 * - ` x2`/` x3` marks a card with that many printed copies in the deck — every copy shares the
 *   ONE art file (matches `CatalogFixtures.event(name, count,...)`'s `count`).
 * - ` - BW` marks a Brood War expansion card, one printed copy each.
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
 * The 45 hand-verified (printedName, stage) Event-card entries, 38 base game and 7 Brood War — 44
 * distinct printed names ("Retreat" appears at two stages). Ordered stage-by-stage, base game first.
 */
export const EVENT_CARD_ART_ENTRIES: readonly EventCardArtEntry[] = [
  // --- Stage I (13 base-game cards, 3 Brood War) ---
  {
    printedName: 'Advanced Reconnaissance',
    stage: 'I',
    sourceFile: 'Advanced Reconnaissance x2.jpg',
  },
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
  { printedName: 'Desperate Measures', stage: 'I', sourceFile: 'Desperate Measures - BW.jpg' },
  { printedName: 'Encrypted Data Chip', stage: 'I', sourceFile: 'Encrypted Data Chip - BW.jpg' },
  { printedName: 'Subtle Planning', stage: 'I', sourceFile: 'Subtle Planning - BW.jpg' },

  // --- Stage II (15 base-game cards, 3 Brood War) ---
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
  { printedName: 'Fortified Position', stage: 'II', sourceFile: 'Fortified Position - BW.jpg' },
  { printedName: 'Heroic Strategy', stage: 'II', sourceFile: 'Heroic Strategy - BW.jpg' },
  // The file name has "_" where the card has an apostrophe.
  { printedName: "Xel'Naga Artifact", stage: 'II', sourceFile: 'Xel_Naga Artifact - BW.jpg' },

  // --- Stage III (10 base-game cards, 1 Brood War) ---
  { printedName: 'Accelerated Progress', stage: 'III', sourceFile: 'Accelerated Progress x2.jpg' },
  { printedName: 'Double Time', stage: 'III', sourceFile: 'Double Time x2.jpg' },
  { printedName: 'Flagship', stage: 'III', sourceFile: 'Flagship x2.jpg' },
  { printedName: 'Informant', stage: 'III', sourceFile: 'Informant x2.jpg' },
  { printedName: 'Materials Shortage', stage: 'III', sourceFile: 'Materials Shortage.jpg' },
  { printedName: 'Stalling Tactic', stage: 'III', sourceFile: 'Stalling Tactic x3.jpg' },
  // rulesEngine spells this "Surprise Assault" (correct) — the source file has a typo ("Suprise",
  // missing "r") — see header.
  { printedName: 'Surprise Assault', stage: 'III', sourceFile: 'Suprise Assault x2.jpg' },
  {
    printedName: 'Technological Breakthrough',
    stage: 'III',
    sourceFile: 'Technological Breakthrough x2.jpg',
  },
  { printedName: 'The End Draws Near', stage: 'III', sourceFile: 'The End Draws Near x3.jpg' },
  {
    printedName: 'Unconventional Strategy',
    stage: 'III',
    sourceFile: 'Unconventional Strategy.jpg',
  },
  {
    printedName: 'Inspiring Leadership',
    stage: 'III',
    sourceFile: 'Inspiring Leadership - BW.jpg',
  },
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
    .replace(/^-|-$/g, '')
  return `${nameSlug}-${EVENT_CARD_STAGE_DIR[stage]}`
}

/** The public asset path `scripts/prep-assets.mjs` copies this (printedName, stage) card's art
 *  to. */
export function eventCardArtPath(printedName: string, stage: Stage): string {
  return `/assets/cards/event/${eventCardArtSlug(printedName, stage)}.jpg`
}

/** `(printedName, stage) -> art path`, or `undefined` when the pair isn't one of the
 *  hand-verified Event-card entries (an unrecognized name, or a name/stage combination that
 *  doesn't exist) — degrade, never guess. */
export function eventCardArt(printedName: string, stage: Stage): string | undefined {
  const entry = BY_NAME_STAGE.get(`${printedName}|${stage}`)
  if (!entry) return undefined
  return eventCardArtPath(entry.printedName, entry.stage)
}

/**
 * Hand-verified Brood War Leadership-card art manifest — the same hand-authored-table-plus-
 * on-disk-cross-check-test shape as `eventCardArtManifest.ts`/`cardArtManifest.ts`
 * (colocated test: `leadershipCardArtManifest.test.ts`).
 *
 * Source: `../assets/main/<race>/<leader>/cards/lead/` — one directory per leader, the same
 * `<race>/<leader>` layout `cards/combat/`, `cards/technology/` and `cards/genericcardbg.jpg` use:
 *   - `lead<stageDigit>-<n>.jpg` — the faces, `n` counting the stage's cards from 1 (three at
 *     Stage I, two at Stage II and III: 7 per leader, 42 in all, one per printed card);
 *   - `lead<stageDigit>bg.jpg` — that stage's card back (the faction's back art with a stage pip).
 * Two leaders (arcturusmengsk, tassadar) were scanned into `main/` first; the other four were
 * copied there from `!New/Cards processed/<Race Colour>/` (assets repo commit `4ab2800`) so every
 * deck is reachable from `main/` alone. Every source is an INDIVIDUAL one-card scan — never a cut
 * out of a leader's many-cards `cards/cardscombined.jpg` sheet (maintainer's rule for these cards).
 *
 * ⚠ THE FILE NUMBER IS NOT THE ENGINE INDEX. `sourceFile` is spelled out per card because the
 * two original `main/` decks were numbered in a different order from `rulesEngine`'s
 * `LeadershipCardFixtures` (the catalog's printed order, i.e. the wire `LeadershipCardId.index`):
 * Mengsk's `lead1-1.jpg` is The Sons Of Korhal (index 2), Tassadar's `lead3-1.jpg` is Ultimate
 * Sacrifice (index 1), and so on — while the four copied decks happen to line up (`n` = index+1).
 * VERIFIED BY HAND, every one of the 42 faces viewed: `printedName` records what each scan reads,
 * so the cross-check is by content, never by trusting a number. One wording difference, same
 * physical card: rulesEngine's `"Glimpse Of The Future"` (Kerrigan I/1) is printed `GLIMPSE THE
 * FUTURE` on the scan — the reason art is resolved by `(faction, stage, index)` and never by name.
 *
 * Public path scheme: `/assets/cards/leadership/<leaderSlug>/<stageDir>-<index>.jpg` for a face
 * (ENGINE index, 0-based — the id the wire carries), `/assets/cards/leadership/<leaderSlug>/
 * back-<stageDir>.jpg` for a back.
 */
import type { Faction, Stage } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { SLUG_BY_FACTION } from '../../state/factions.ts'

/** `<race>/<leader>` under `../assets/main/` — the shared leader-directory layout
 *  (`cardBackArt.ts`'s `CARD_BACK_SOURCE_DIR` etc.), re-stated here so this manifest stands alone. */
export const LEADERSHIP_CARD_SOURCE_DIR: Readonly<Record<LeaderSlug, string>> = {
  arcturusmengsk: 'main/terran/arcturusmengsk/cards/lead',
  jimraynor: 'main/terran/jimraynor/cards/lead',
  theovermind: 'main/zerg/theovermind/cards/lead',
  queenofblades: 'main/zerg/queenofblades/cards/lead',
  aldaris: 'main/protoss/aldaris/cards/lead',
  tassadar: 'main/protoss/tassadar/cards/lead',
}

/** `Stage` -> the digit in `lead<digit>-<n>.jpg`/`lead<digit>bg.jpg`, and the public `<stageDir>`. */
export const LEADERSHIP_STAGE_DIR: Readonly<Record<Stage, string>> = { I: '1', II: '2', III: '3' }

export interface LeadershipCardArtEntry {
  faction: Faction
  stage: Stage
  /** The wire `LeadershipCardId.index` — printed position within the faction's cards of this stage. */
  index: number
  /** The scan, under `LEADERSHIP_CARD_SOURCE_DIR[leader]`. */
  sourceFile: string
  /** What the scanned card reads (title case), for the by-content cross-check — NOT used to
   *  resolve art (see the header). */
  printedName: string
}

export const LEADERSHIP_CARD_ART_ENTRIES: readonly LeadershipCardArtEntry[] = [
  // MENGSK — scanned into main/ first; note the Stage I order differs from the engine's.
  {
    faction: 'MENGSK',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Emperor Arcturus I',
  },
  {
    faction: 'MENGSK',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-3.jpg',
    printedName: 'Terran Dominion',
  },
  {
    faction: 'MENGSK',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-1.jpg',
    printedName: 'The Sons Of Korhal',
  },
  {
    faction: 'MENGSK',
    stage: 'II',
    index: 0,
    sourceFile: 'lead2-1.jpg',
    printedName: 'The Norad II',
  },
  {
    faction: 'MENGSK',
    stage: 'II',
    index: 1,
    sourceFile: 'lead2-2.jpg',
    printedName: 'Tactical Mastery',
  },
  {
    faction: 'MENGSK',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-1.jpg',
    printedName: 'Scorched Earth Policy',
  },
  {
    faction: 'MENGSK',
    stage: 'III',
    index: 1,
    sourceFile: 'lead3-2.jpg',
    printedName: 'Terran Civilization',
  },
  // RAYNOR — copied from `!New/Cards processed/Terran Blue`
  {
    faction: 'RAYNOR',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-1.jpg',
    printedName: 'Covert Operations',
  },
  {
    faction: 'RAYNOR',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Storage Facilities',
  },
  {
    faction: 'RAYNOR',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-3.jpg',
    printedName: "Raynor's Raiders",
  },
  {
    faction: 'RAYNOR',
    stage: 'II',
    index: 0,
    sourceFile: 'lead2-1.jpg',
    printedName: 'Jim Raynor',
  },
  {
    faction: 'RAYNOR',
    stage: 'II',
    index: 1,
    sourceFile: 'lead2-2.jpg',
    printedName: 'Make Do With Little',
  },
  {
    faction: 'RAYNOR',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-1.jpg',
    printedName: 'Psi-Disruptor',
  },
  {
    faction: 'RAYNOR',
    stage: 'III',
    index: 1,
    sourceFile: 'lead3-2.jpg',
    printedName: 'To The Bitter End',
  },
  // OVERMIND — copied from `!New/Cards processed/Zerg Green`
  {
    faction: 'OVERMIND',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-1.jpg',
    printedName: 'The Overmind',
  },
  {
    faction: 'OVERMIND',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Endless Hunger',
  },
  {
    faction: 'OVERMIND',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-3.jpg',
    printedName: 'The Swarm',
  },
  {
    faction: 'OVERMIND',
    stage: 'II',
    index: 0,
    sourceFile: 'lead2-1.jpg',
    printedName: 'Cerebrate Doggath',
  },
  {
    faction: 'OVERMIND',
    stage: 'II',
    index: 1,
    sourceFile: 'lead2-2.jpg',
    printedName: 'Torrasque',
  },
  {
    faction: 'OVERMIND',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-1.jpg',
    printedName: 'The Swarm Flies',
  },
  {
    faction: 'OVERMIND',
    stage: 'III',
    index: 1,
    sourceFile: 'lead3-2.jpg',
    printedName: 'Teeming Spawn',
  },
  // KERRIGAN — copied from `!New/Cards processed/Zerg Purple`
  {
    faction: 'KERRIGAN',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-1.jpg',
    printedName: 'Forward Planning',
  },
  {
    faction: 'KERRIGAN',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Glimpse The Future',
  },
  {
    faction: 'KERRIGAN',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-3.jpg',
    printedName: 'A New Power Rising',
  },
  {
    faction: 'KERRIGAN',
    stage: 'II',
    index: 0,
    sourceFile: 'lead2-1.jpg',
    printedName: 'Sarah Kerrigan',
  },
  {
    faction: 'KERRIGAN',
    stage: 'II',
    index: 1,
    sourceFile: 'lead2-2.jpg',
    printedName: 'Hasten The End',
  },
  {
    faction: 'KERRIGAN',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-1.jpg',
    printedName: 'Subtle Influence',
  },
  {
    faction: 'KERRIGAN',
    stage: 'III',
    index: 1,
    sourceFile: 'lead3-2.jpg',
    printedName: 'Deathblow',
  },
  // ALDARIS — copied from `!New/Cards processed/Protoss Orange`
  {
    faction: 'ALDARIS',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-1.jpg',
    printedName: 'Conclave Fleet',
  },
  {
    faction: 'ALDARIS',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Predestined',
  },
  {
    faction: 'ALDARIS',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-3.jpg',
    printedName: 'Riches Of Aiur',
  },
  {
    faction: 'ALDARIS',
    stage: 'II',
    index: 0,
    sourceFile: 'lead2-1.jpg',
    printedName: 'Khala Devotee',
  },
  { faction: 'ALDARIS', stage: 'II', index: 1, sourceFile: 'lead2-2.jpg', printedName: 'Fenix' },
  {
    faction: 'ALDARIS',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-1.jpg',
    printedName: 'The Will Of The Conclave',
  },
  { faction: 'ALDARIS', stage: 'III', index: 1, sourceFile: 'lead3-2.jpg', printedName: 'Destiny' },
  // TASSADAR — scanned into main/ first; Stage I and Stage III orders differ from the engine's.
  {
    faction: 'TASSADAR',
    stage: 'I',
    index: 0,
    sourceFile: 'lead1-3.jpg',
    printedName: 'Orbital Platform',
  },
  {
    faction: 'TASSADAR',
    stage: 'I',
    index: 1,
    sourceFile: 'lead1-2.jpg',
    printedName: 'Warp Gate',
  },
  {
    faction: 'TASSADAR',
    stage: 'I',
    index: 2,
    sourceFile: 'lead1-1.jpg',
    printedName: 'Domination',
  },
  { faction: 'TASSADAR', stage: 'II', index: 0, sourceFile: 'lead2-1.jpg', printedName: 'Zeratul' },
  {
    faction: 'TASSADAR',
    stage: 'II',
    index: 1,
    sourceFile: 'lead2-2.jpg',
    printedName: 'Gantrithor',
  },
  {
    faction: 'TASSADAR',
    stage: 'III',
    index: 0,
    sourceFile: 'lead3-2.jpg',
    printedName: 'Return To Aiur',
  },
  {
    faction: 'TASSADAR',
    stage: 'III',
    index: 1,
    sourceFile: 'lead3-1.jpg',
    printedName: 'Ultimate Sacrifice',
  },
]

const ENTRY_BY_KEY: ReadonlyMap<string, LeadershipCardArtEntry> = new Map(
  LEADERSHIP_CARD_ART_ENTRIES.map((e) => [`${e.faction}|${e.stage}|${e.index}`, e]),
)

/** The manifest entry for a printed card, or `undefined` outside the printed set. */
export function leadershipCardArtEntry(
  faction: Faction,
  stage: Stage,
  index: number,
): LeadershipCardArtEntry | undefined {
  return ENTRY_BY_KEY.get(`${faction}|${stage}|${index}`)
}

/** The on-disk source file of a face, relative to `../assets/` — `undefined` outside the printed set. */
export function leadershipCardArtSourcePath(
  faction: Faction,
  stage: Stage,
  index: number,
): string | undefined {
  const entry = leadershipCardArtEntry(faction, stage, index)
  return entry
    ? `${LEADERSHIP_CARD_SOURCE_DIR[SLUG_BY_FACTION[faction]]}/${entry.sourceFile}`
    : undefined
}

/** The on-disk source file of a back, relative to `../assets/` — `lead<digit>bg.jpg`, every leader. */
export function leadershipCardBackSourcePath(faction: Faction, stage: Stage): string {
  return `${LEADERSHIP_CARD_SOURCE_DIR[SLUG_BY_FACTION[faction]]}/lead${LEADERSHIP_STAGE_DIR[stage]}bg.jpg`
}

/** Public path of a face: `/assets/cards/leadership/<leaderSlug>/<stageDir>-<index>.jpg`. */
export function leadershipCardArtPath(faction: Faction, stage: Stage, index: number): string {
  return `/assets/cards/leadership/${SLUG_BY_FACTION[faction]}/${LEADERSHIP_STAGE_DIR[stage]}-${index}.jpg`
}

/** Public path of a back: `/assets/cards/leadership/<leaderSlug>/back-<stageDir>.jpg`. */
export function leadershipCardBackPath(faction: Faction, stage: Stage): string {
  return `/assets/cards/leadership/${SLUG_BY_FACTION[faction]}/back-${LEADERSHIP_STAGE_DIR[stage]}.jpg`
}

/** A face's public art url, or `undefined` for a card the manifest does not list — the honest
 *  absence `<Card>` renders as its data-driven placeholder face (hookup guide §1.4), never a
 *  guessed path. Every one of the 42 printed cards is listed, so today this is only ever
 *  `undefined` for an id outside the printed set. */
export function leadershipCardArt(
  faction: Faction,
  stage: Stage,
  index: number,
): string | undefined {
  return ENTRY_BY_KEY.has(`${faction}|${stage}|${index}`)
    ? leadershipCardArtPath(faction, stage, index)
    : undefined
}

/**
 * Hand-verified combat-card art manifest (Bug B live-testing fix; mirrors
 * `src/engine/fixtures/planetManifest.ts`'s precedent: a hand-authored table plus a colocated
 * on-disk cross-check test, `cardArtManifest.test.ts`).
 *
 * Source: `../assets/main/<race>/<leader>/cards/combat/` — one directory per base-game leader
 * (`arcturusmengsk`/`jimraynor` terran, `aldaris`/`tassadar` protoss, `queenofblades`/
 * `theovermind` zerg), 20 numbered files each (`1.jpg`..`20.jpg`, or leader-specific names like
 * `Combat Blue (7).jpg` — see `scripts/prep-assets.mjs`'s `COMBAT_CARD_LEADER_FILE` for the exact
 * per-leader source-filename pattern).
 *
 * VERIFIED BY HAND (images actually opened, not inferred from filenames):
 * - **Files 1-18 are the real 18-card combat deck** `rulesEngine`'s `CatalogFixtures.
 *   COMBAT_CARDS_PER_RACE` defines; the file's ordinal IS the printed card number, confirmed two
 *   ways per spot-check: (a) the card's own printed footer ("1/18", "9/18", "13/18" — Protoss
 *   leaders print "/20" instead of "/18", a source-scan quirk that does not affect the ordinal
 *   itself), and (b) the four corner pips read left-to-right as
 *   [majorAttack, minorAttack, minorHealth, majorHealth], which matches `CatalogFixtures.java`'s
 *   `*_COMBAT_CARD_VALUES` list at index `n-1` on every spot-checked card:
 *     - Terran 1 = 6/2/5/4 (Marine/Ghost/Firebat) ↔ `standard(6,4,2,5,...)` reordered
 *     - Terran 17 & 18 = identical reinforcement text/values (two printed copies, matching
 *       `TERRAN_COMBAT_CARD_VALUES`'s own index-16/17 duplicate) — verified for both
 *       arcturusmengsk and jimraynor
 *     - Zerg 1 = 4/4/3/5 (Zergling) ↔ `standard(4,5,4,3,...)`; Zerg 9 = 8/5/2/8 (Ultralisk/
 *       Guardian) ↔ `standard(8,8,5,2,...)`
 *     - Protoss 1 = 6/2/5/7 (Zealot [+Dark Templar icon not in the catalog's matchingUnits — a
 *       catalog-data gap, not a wrong-card match]) ↔ `standard(6,7,2,5,...)`; Protoss 13 = 9/5/2/8
 *       (Archon) ↔ `standard(9,8,5,2,...)`
 * - **Files 19-20 are OUT OF SCOPE** — every leader's folder has them, but they depict content
 *   absent from the engine's catalog entirely (e.g. arcturusmengsk's 19.jpg/20.jpg print a
 *   "Valkyrie" unit + ability text with no match anywhere in `TERRAN_COMBAT_CARD_TEXT`/`_VALUES` —
 *   `Valkyrie` isn't even one of the engine's 25 catalogued units). Apparent bonus/variant scans
 *   bundled with the source pack; never referenced by this manifest or `prep-assets.mjs`.
 * - **Same-race leaders share the identical 18-card design** (values, matching-unit icons,
 *   flavor text, footer number all match card-for-card between e.g. arcturusmengsk and jimraynor)
 *   — only the border color/palette differs per leader. `cmp` confirms the files are NOT
 *   byte-identical (so leader-specific copies are still required), but the ORDINAL↔CARD-IDENTITY
 *   mapping only needs recording once per race and is reused for both its leaders below, matching
 *   `CatalogFixtures.factionDecks()`'s own "two factions share a Race's card content, each with
 *   independent `CardId` copies" design.
 *
 * Scope guard (per the live-testing bug report): Standard + Reinforcement combat cards only.
 * Technology and Event cards are NOT covered here and stay placeholder-faced — see
 * docs/design/ui-design/10-known-limitations.md.
 */

export const COMBAT_CARD_LEADERS = [
  'arcturusmengsk',
  'jimraynor',
  'aldaris',
  'tassadar',
  'queenofblades',
  'theovermind',
] as const
export type CombatCardLeader = (typeof COMBAT_CARD_LEADERS)[number]

/** `CatalogFixtures.COMBAT_CARDS_PER_RACE` — the real printed base-game count, shared by both
 *  factions of a race (`SET-BW-006`'s "18 cards" note). Files 19-20 exist on disk but are not
 *  real catalog cards (see header). */
export const COMBAT_CARDS_PER_RACE = 18

/** The printed race-display name `CatalogFixtures.factionDecks()` synthesizes combat-card
 *  `printedName`s from (`"<raceDisplayName> Combat <n>"`) — never a leader's own name (both
 *  Mengsk's and Raynor's decks are named "Terran Combat 1".."18", not per-leader). */
const LEADER_RACE_DISPLAY_NAME: Record<CombatCardLeader, string> = {
  arcturusmengsk: 'Terran',
  jimraynor: 'Terran',
  aldaris: 'Protoss',
  tassadar: 'Protoss',
  queenofblades: 'Zerg',
  theovermind: 'Zerg',
}

/** The wire `CardDef.printedName` a combat card ordinal `n` (1-`COMBAT_CARDS_PER_RACE`) of a
 *  given leader's race resolves to — matches `CatalogFixtures.factionDecks()`'s synthesized name
 *  exactly. */
export function combatCardPrintedName(leader: CombatCardLeader, n: number): string {
  return `${LEADER_RACE_DISPLAY_NAME[leader]} Combat ${n}`
}

/** The public asset path `scripts/prep-assets.mjs` copies combat-card ordinal `n` of `leader` to. */
export function combatCardArtPath(leader: CombatCardLeader, n: number): string {
  return `/assets/cards/combat/${leader}/${n}.jpg`
}

function buildCombatCardArtManifest(): Record<CombatCardLeader, ReadonlyMap<string, string>> {
  const result = {} as Record<CombatCardLeader, ReadonlyMap<string, string>>
  for (const leader of COMBAT_CARD_LEADERS) {
    const entries: [string, string][] = []
    for (let n = 1; n <= COMBAT_CARDS_PER_RACE; n++) {
      entries.push([combatCardPrintedName(leader, n), combatCardArtPath(leader, n)])
    }
    result[leader] = new Map(entries)
  }
  return result
}

/** `leader -> printedName -> public asset path`, covering ordinals 1..`COMBAT_CARDS_PER_RACE` —
 *  the hand-verified table itself (see header for the verification pass). */
export const COMBAT_CARD_ART_MANIFEST: Readonly<Record<CombatCardLeader, ReadonlyMap<string, string>>> =
  buildCombatCardArtManifest()

/** `(leader, printedName) -> art path`, or `undefined` when `printedName` isn't one of that
 *  leader's `COMBAT_CARDS_PER_RACE` real combat-card designs (a Technology/Event card's printed
 *  name, or an unrecognized leader) — degrade, never guess. */
export function combatCardArt(leader: CombatCardLeader, printedName: string): string | undefined {
  return COMBAT_CARD_ART_MANIFEST[leader]?.get(printedName)
}

const COMBAT_CARD_LEADER_SET: ReadonlySet<string> = new Set(COMBAT_CARD_LEADERS)

/** Type guard: is `leader` one of the six base-game leader slugs this manifest covers? */
export function isCombatCardLeader(leader: string): leader is CombatCardLeader {
  return COMBAT_CARD_LEADER_SET.has(leader)
}

// --- source-tree location (single source of truth for scripts/prep-assets.mjs AND the
// on-disk cross-check test, cardArtManifest.test.ts — mirrors planetManifest.ts's own
// sourceFile precedent) ---

/** `<race>/<leader>` under `../assets/main/`. */
export const COMBAT_CARD_SOURCE_DIR: Readonly<Record<CombatCardLeader, string>> = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

/** Source filename for combat-card ordinal `n`, verified per leader with `ls` — two leaders
 *  (`arcturusmengsk`, `tassadar`) use plain `<n>.jpg`; the other four use a
 *  `Combat <Color> (<n>).jpg` naming (their own per-leader border color, not a race name). */
export function combatCardSourceFile(leader: CombatCardLeader, n: number): string {
  switch (leader) {
    case 'arcturusmengsk':
    case 'tassadar':
      return `${n}.jpg`
    case 'jimraynor':
      return `Combat Blue (${n}).jpg`
    case 'aldaris':
      return `Combat Orange (${n}).jpg`
    case 'queenofblades':
      return `Combat Purple (${n}).jpg`
    case 'theovermind':
      return `Combat Green (${n}).jpg`
  }
}

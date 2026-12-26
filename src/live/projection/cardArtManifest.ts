/**
 * Hand-verified combat-card art manifest (Bug B live-testing fix; mirrors
 * `src/engine/fixtures/planetManifest.ts`'s precedent: a hand-authored table plus a colocated
 * on-disk cross-check test, `cardArtManifest.test.ts`).
 *
 * Technology and Event cards are NOT covered here — see `technologyArtManifest.ts` and
 * `eventCardArtManifest.ts`.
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

/**
 * The ordinals Brood War ADDED, per race — `SET-BW-006`'s 20-card Combat deck. The catalog
 * carries them as `BROOD_WAR_ONLY` ("Terran Combat 19", "... 20", and the same for the other two
 * races), and every leader's directory has the matching `19`/`20` scan, so they map by the same
 * ordinal-IS-the-filename rule as 1-18.
 *
 * They are in the CURRENT table only.
 */
export const COMBAT_BROOD_WAR_ONLY_ORDINALS: readonly number[] = [19, 20]

/** The printed race-display name `CatalogFixtures.factionDecks()` synthesizes combat-card
 *  `printedName`s from (`"<raceDisplayName> Combat <n>"`) — never a leader's own name (both
 *  Mengsk's and Raynor's decks are named "Terran Combat 1".."18", not per-leader). */
export type RaceDisplayName = 'Terran' | 'Protoss' | 'Zerg'

const LEADER_RACE_DISPLAY_NAME: Record<CombatCardLeader, RaceDisplayName> = {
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

/**
 * Which printing of a card an art path is for. The catalog's own `ComponentAvailability`
 * (schemaVersion 65) drives this — see `COMBAT_BASE_REPLACED_ORDINALS` below.
 */
export type CardArtVariant = 'current' | 'base'

/** The public asset path `scripts/prep-assets.mjs` copies combat-card ordinal `n` of `leader` to.
 *  `'base'` names the pre-Brood-War printing of a card the expansion replaced — a SEPARATE file,
 *  because the two printings are different designs that can never appear in the same game. */
export function combatCardArtPath(
  leader: CombatCardLeader,
  n: number,
  variant: CardArtVariant = 'current',
): string {
  const suffix = variant === 'base' ? '-base' : ''
  return `/assets/cards/combat/${leader}/${n}${suffix}.jpg`
}

/**
 * The combat-card ordinals **Brood War reprinted**, per race — i.e. the ordinals for which the
 * catalog carries TWO designs: a `BASE_ONLY` card and a `BROOD_WAR_ONLY` card sharing one
 * printed name (`"Protoss Combat 1"` names a different card in each ruleset). Everything not
 * listed here is `BOTH`: one design, one file, unchanged by the expansion.
 */
export const COMBAT_BASE_REPLACED_ORDINALS: Readonly<Record<RaceDisplayName, readonly number[]>> = {
  Terran: [4, 5, 15, 17, 18],
  Protoss: [1, 2, 9],
  Zerg: [6, 10, 11, 12, 14],
}

/** The ordinals Brood War reprinted for `leader`'s own race. */
export function baseReplacedOrdinals(leader: CombatCardLeader): readonly number[] {
  return COMBAT_BASE_REPLACED_ORDINALS[LEADER_RACE_DISPLAY_NAME[leader]]
}

function buildCombatCardArtManifest(
  variant: CardArtVariant,
): Record<CombatCardLeader, ReadonlyMap<string, string>> {
  const result = {} as Record<CombatCardLeader, ReadonlyMap<string, string>>
  for (const leader of COMBAT_CARD_LEADERS) {
    const ordinals =
      variant === 'base'
        ? baseReplacedOrdinals(leader)
        : [
            ...Array.from({ length: COMBAT_CARDS_PER_RACE }, (_, i) => i + 1),
            ...COMBAT_BROOD_WAR_ONLY_ORDINALS,
          ]
    const entries: [string, string][] = ordinals.map((n) => [
      combatCardPrintedName(leader, n),
      combatCardArtPath(leader, n, variant),
    ])
    result[leader] = new Map(entries)
  }
  return result
}

/** `leader -> printedName -> public asset path`, covering ordinals 1..`COMBAT_CARDS_PER_RACE` —
 *  the hand-verified table itself (see header for the verification pass). */
export const COMBAT_CARD_ART_MANIFEST: Readonly<
  Record<CombatCardLeader, ReadonlyMap<string, string>>
> = buildCombatCardArtManifest('current')

/** The same table for the pre-Brood-War printings — only the `baseReplacedOrdinals`. */
export const COMBAT_CARD_BASE_ART_MANIFEST: Readonly<
  Record<CombatCardLeader, ReadonlyMap<string, string>>
> = buildCombatCardArtManifest('base')

/**
 * `(leader, printedName, availability) -> art path`, or `undefined` when `printedName` isn't one
 * of that leader's real combat-card designs (a Technology/Event card's printed name, or an
 * unrecognized leader) — degrade, never guess.
 */
export function combatCardArt(
  leader: CombatCardLeader,
  printedName: string,
  availability?: string,
): string | undefined {
  const table =
    availability === 'BASE_ONLY' ? COMBAT_CARD_BASE_ART_MANIFEST : COMBAT_CARD_ART_MANIFEST
  return table[leader]?.get(printedName)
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

/** Where the PRE-BROOD-WAR printings live — a different tree from `COMBAT_CARD_SOURCE_DIR`. */
export const COMBAT_CARD_BASE_SOURCE_DIR: Readonly<Record<CombatCardLeader, string>> = {
  arcturusmengsk: '!New/Cards processed/Terran Red/Base (replaced by BW)',
  jimraynor: '!New/Cards processed/Terran Blue/Base (replaced by BW)',
  aldaris: '!New/Cards processed/Protoss Orange/Base (replaced by BW)',
  tassadar: '!New/Cards processed/Protoss Yellow/Base (replaced by BW)',
  queenofblades: '!New/Cards processed/Zerg Purple/Base (replaced by BW)',
  theovermind: '!New/Cards processed/Zerg Green/Base (replaced by BW)',
}

/** Source filename for the pre-Brood-War printing of ordinal `n`. Every colour folder names these
 *  plainly, `<n>.jpg`, whatever convention that leader's own `Combat/` directory uses. */
export function combatCardBaseSourceFile(n: number): string {
  return `${n}.jpg`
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

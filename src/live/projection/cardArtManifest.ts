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
 * Technology and Event cards are NOT covered here — see `technologyArtManifest.ts` and
 * `eventCardArtManifest.ts`.
 *
 * ## Brood War reprints — why one printed name has two faces
 *
 * Everything above describes ONE printing per design, which is what the art tree held: the files
 * under `main/<race>/<leader>/cards/combat/` are the **Brood War** scans. The expansion did not
 * only add cards, it REPRINTED 13 of the 18 designs per race, keeping their printed names — so a
 * schema-65 catalog carries a `BASE_ONLY` and a `BROOD_WAR_ONLY` card both named e.g.
 * "Protoss Combat 1", with different faces and different `CardId`s.
 *
 * Resolving art by printed name alone therefore served base-game cards their Brood War faces (the
 * reported gap: *"ui-browser uses ONLY combat card assets from broodwar"*). The replaced printings
 * do exist, in a directory the `main/` tree never mirrored —
 * `!New/Cards processed/<Leader Colour>/Base (replaced by BW)/` — and are now copied alongside as
 * `<n>-base.jpg`. `combatCardArt` picks between them on the card's own `availability`; see
 * `COMBAT_BASE_REPLACED_ORDINALS` for the per-race table and the catalog/disk cross-check.
 *
 * Files 19-20 are now mapped too, and the "depicts content absent from the catalog" note above
 * is simply out of date: it was written when the catalog held the base game only. Brood War's
 * 20-card deck (`SET-BW-006`) added a 19th and 20th design per race and the catalog carries both
 * as `BROOD_WAR_ONLY` — six factions x 2 = the 12 cards that were resolving to no art at all.
 * The note's own example is the evidence: `arcturusmengsk`'s 19.jpg prints a **Valkyrie**, which
 * is a Brood War unit, on a Brood War card. See `COMBAT_BROOD_WAR_ONLY_ORDINALS`.
 *
 * These two were mapped by ordinal correspondence (catalog `BROOD_WAR_ONLY` ordinals 19/20 per
 * race <-> the `19`/`20` scan in every leader's directory), NOT by the pip-by-pip image pass the
 * 1-18 table records above. The correspondence is exact and mechanical, but it is a weaker check
 * than the one those 18 got.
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
 * carries them as `BROOD_WAR_ONLY` ("Terran Combat 19", "... 20", and the same for the other
 * two races), and every leader's directory has the matching `19`/`20` scan, so they map by the
 * same ordinal-IS-the-filename rule as 1-18.
 *
 * They are in the CURRENT table only. A base game never holds a card named "Terran Combat 19",
 * so there is no base printing to ask for and none exists on disk.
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
 * catalog carries TWO designs: a `BASE_ONLY` card and a `BROOD_WAR_ONLY` card sharing one printed
 * name (`"Protoss Combat 1"` names a different card in each ruleset). Everything not listed here
 * is `BOTH`: one design, one file, unchanged by the expansion.
 *
 * Read off a schema-65 catalog export, then cross-checked against the art tree — the two agree
 * exactly, which is what makes the mapping mechanical rather than hand-matched. For every race the
 * set of `BASE_ONLY` ordinals in the catalog IS the set of filenames in that leader's
 * `Base (replaced by BW)/` directory:
 *
 * | race    | catalog `BASE_ONLY` ordinals | files in `Base (replaced by BW)/` |
 * |---------|------------------------------|-----------------------------------|
 * | Terran  | 4, 5, 15, 17, 18             | `4.jpg` `5.jpg` `15.jpg` `17.jpg` `18.jpg` |
 * | Protoss | 1, 2, 9                      | `1.jpg` `2.jpg` `9.jpg`           |
 * | Zerg    | 6, 10, 11, 12, 14            | `6.jpg` `10.jpg` `11.jpg` `12.jpg` `14.jpg` |
 *
 * 13 ordinals per race x 2 leaders = the catalog's 26 `BASE_ONLY` combat cards exactly (22
 * `Standard` + 4 `Reinforcement` — Terran 17/18 are the reinforcement pair). `cardArtManifest.test.ts`
 * re-derives this table from disk so it cannot rot.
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
export const COMBAT_CARD_ART_MANIFEST: Readonly<Record<CombatCardLeader, ReadonlyMap<string, string>>> =
  buildCombatCardArtManifest('current')

/** The same table for the pre-Brood-War printings — only the `baseReplacedOrdinals`. */
export const COMBAT_CARD_BASE_ART_MANIFEST: Readonly<
  Record<CombatCardLeader, ReadonlyMap<string, string>>
> = buildCombatCardArtManifest('base')

/**
 * `(leader, printedName, availability) -> art path`, or `undefined` when `printedName` isn't one
 * of that leader's real combat-card designs (a Technology/Event card's printed name, or an
 * unrecognized leader) — degrade, never guess.
 *
 * **`availability` is what picks the printing, and a printed name alone is not enough to.** Brood
 * War reprinted 13 of the 18 designs per race and the reprint KEPT THE PRINTED NAME: the catalog
 * holds a `BASE_ONLY` "Protoss Combat 1" and a `BROOD_WAR_ONLY` "Protoss Combat 1" as two distinct
 * `CardId`s with different faces. Resolving on the name alone — which is what this did before —
 * necessarily served one of them the other's art, and since the art tree only held the Brood War
 * scans, a base game showed Brood War cards throughout.
 *
 * No ruleset flag is threaded in here on purpose. A card's own availability already answers the
 * question, and it cannot disagree with the deck the way a separately-plumbed flag could: the
 * engine only ever deals a `BASE_ONLY` card in a base game and a `BROOD_WAR_ONLY` card in a Brood
 * War one. `BOTH` (and an absent availability, i.e. a pre-schema-65 catalog) means one shared
 * design, so it takes the current file.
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

/**
 * Where the PRE-BROOD-WAR printings live — a different tree from `COMBAT_CARD_SOURCE_DIR`.
 *
 * `assets/main/<race>/<leader>/cards/` mirrors only the expansion's `Combat/` and `Tech/`
 * directories; the replaced base-game scans exist solely under
 * `assets/!New/Cards processed/<Leader Colour>/Base (replaced by BW)/`, which is why this points
 * outside `main/` and why a base game had no correct art to show before this.
 *
 * **The leader-to-colour mapping is `FACTION_COLOR_BY_SLUG` in `src/state/factions.ts`**, which
 * has recorded it all along — `arcturusmengsk` red, `jimraynor` blue, `theovermind` green,
 * `tassadar` yellow, `aldaris` orange, `queenofblades` purple, each naming its colour in a
 * trailing comment beside its `PLAYER_COLORS` index. The folder names below agree with it
 * exactly, and `cardArtManifest.test.ts` asserts that rather than leaving it to inspection: this
 * table has to spell the on-disk folder names ("Protoss Orange") as strings, so it cannot be
 * derived from that one, but it must never disagree with it.
 */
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

/**
 * Hand-verified base-game Technology-card art manifest (Iteration 6, Stream H4 —
 * docs/agents/tasks/iteration6/10-technology-purchase.md §8). Mirrors `cardArtManifest.ts`'s
 * combat-card precedent and `eventCardArtManifest.ts`'s event-card precedent: a hand-authored
 * table here, a colocated on-disk cross-check test in `technologyArtManifest.test.ts`.
 *
 * Source: `../assets/main/<race>/<leader>/cards/technology/` — one directory per base-game
 * leader, THREE DIFFERENT naming conventions, and one leader (`terran/arcturusmengsk`) with **no
 * `technology/` directory at all** (confirmed with `ls`; only `cards/marker/
 * playarea-arcturusmengsk.jpg` exists under that leader's `cards/`). Measured file counts:
 * `protoss/aldaris` 21 (`Title Case With Spaces.jpg`), `protoss/tassadar` 21
 * (`squashedlowercase.jpg`, with two hand-verified typos — see below), `terran/jimraynor` 22
 * (`Title Case With Spaces.jpg`), `zerg/queenofblades` 21 (`Title Case With Spaces.jpg`, plus one
 * anomalous file with no `theovermind` counterpart), `zerg/theovermind` 20
 * (`Title Case With Spaces.jpg`).
 *
 * **Technologies are RACE-level, not leader-level** (`rulesEngine`'s `TechCardFixtures.
 * techCards(Race)` — one 11/12/13-card list per race, shared by both of that race's leaders), but
 * the art is filed per LEADER. Per doc 10 §8 rule 1, **one leader per race was picked as the sole
 * art source for that race**, used for BOTH of that race's leaders — the sibling leader's
 * directory is never read:
 *
 * | Race    | Source leader | Why                                                                |
 * |---------|----------------|--------------------------------------------------------------------|
 * | protoss | `aldaris`      | Clean Title Case filenames; `tassadar`'s squashed-lowercase sibling has the SAME 21 designs but two typos (`psionicstory.jpg` for "Psionic Storm", `inceasedcarriercapacity3.jpg` missing an "r") that `aldaris` doesn't |
 * | terran  | `jimraynor`    | The ONLY option — `arcturusmengsk` has no `technology/` directory (doc 10 §8 rule 2) |
 * | zerg    | `theovermind`  | `queenofblades`'s sibling directory has one extra anomalous file, `!Psionic Storm and Cloaking 1.jpg` — a PROTOSS-named card physically filed in a ZERG directory, with no `theovermind` counterpart and no explanation found. `theovermind` needs no resolution of that anomaly at all (doc 10 §8 rule 4) |
 *
 * VERIFIED BY HAND (every entry below cross-checked two ways: (1) the printed technology count
 * per race — 11 protoss / 12 terran / 13 zerg distinct designs — matches `TechCardFixtures.java`'s
 * `PROTOSS_TECH_CARDS`/`TERRAN_TECH_CARDS`/`ZERG_TECH_CARDS` exactly (36 total, extracted
 * programmatically from the source and cross-checked against a manual read); (2) a representative
 * sample of source images was actually opened and its printed title/ability text matched against
 * `TechCardFixtures.java`'s own transcribed card text):
 *
 * - **Numeric-suffix files are printed-COMBAT-VALUE variants of the same design**, not different
 *   technologies — e.g. `Yamato Gun 10-8.jpg`/`Yamato Gun 9-9.jpg` are two of Terran's Yamato Gun
 *   copies with different printed major attack/health (the catalog's own
 *   `techStandard("Yamato Gun", 1, 1, 9, 9, 4, 7, ...)` / `techStandard("Yamato Gun", 1, 1, 10, 9,
 *   4, 7, ...)` — TWO printed copies of one design, matching the physical deck). Since art is
 *   resolved by PRINTED NAME only (doc 10 §5: cost is never inferred from name/art, only from the
 *   offered command's own payment), exactly ONE variant is shipped per distinct name — the choice
 *   between otherwise-equivalent variants is arbitrary (the first one in `ls`'s sort order) and
 *   does not affect correctness. Opened and confirmed for a sample per race (Increased Carrier
 *   Capacity 10-9, Siege Mode 8-9, Burrow 0-5): each depicts its named technology's real
 *   matching-unit icon(s) and ability text, values aside.
 * - **Two entries are combined-printing scans, not a mismatch**: `Summon Archon and Dark Archon.jpg`
 *   (protoss) and `Guardian and Devourer Aspect.jpg` (zerg) each depict TWO unlocks on one
 *   physical card — the base-game unlock this catalog implements (`Summon Archon` /
 *   `Guardian Aspect`, `TechCardFixtures.java`'s `techPlayAreaUnlock` entries) PLUS a Brood War
 *   unlock (`Dark Archon` / `Devourer Aspect`) this engine's catalog does not implement. Opened and
 *   read in full: both cards' body text is a strict superset of the base-game ability text (e.g.
 *   Summon Archon's own printed text, "You may now build Archon units by paying 1 gas and
 *   destroying two friendly High Templar units on the active planet", appears verbatim as the
 *   FIRST clause of the combined card's two-unlock sentence). No file depicting ONLY the base-game
 *   unlock exists in the source pack for either technology — these are the one real, on-disk,
 *   correctly-named depiction of each, used because they do not misname the technology, not
 *   because they are a perfect match.
 * - **Every Brood War (non-base-game) file is excluded** — none of these appear in
 *   `TechCardFixtures.java`'s three race lists, confirming the base game doesn't use them:
 *   protoss (`aldaris`): `Disruptive Web`, `Feedback`, `Khaydarin Core`, `Leg Enhancements`,
 *   `Maelstrom`, `Mind Control` (6 files); terran (`jimraynor`): `Charon Boosters`, `Heal`,
 *   `Improved Reactors`, `Optic Flare`, `Restoration` (5 files); zerg (`theovermind`):
 *   `Gamete Meiosis`, `Infest Command Center`, `Lurker Aspect`, `Pneumatized Carapace` (4 files).
 * - **File-count reconciliation** (source dir total = base-game distinct names + copy-count
 *   surplus + BW-excluded): protoss 21 = 11 names + 4 extra numeric-variant files (Increased
 *   Carrier Capacity ×3, Increased Reaver Capacity ×3 → 2 extra each) + 6 BW; terran 22 = 12 names
 *   + 5 extra variant files (Bunker/Siege Mode/Spider Mines/Stim Packs/Yamato Gun ×2 each → 1
 *   extra each) + 5 BW; zerg 20 = 13 names + 3 extra variant files (Burrow/Chitinous Plating/
 *   Improved Flyer Attack ×2 each → 1 extra each) + 4 BW. Every source file is accounted for.
 *
 * **Coverage: all 36 base-game technologies (11 protoss + 12 terran + 13 zerg) are verified —
 * there are no unverified base-game technologies to record** (contrast the two combined-printing
 * caveats above, which are real files with a documented imperfection, not absences). See
 * docs/design/ui-design/10-known-limitations.md for that caveat recorded as a known limitation
 * rather than silently shipped.
 *
 * Public layout: `/assets/cards/technology/<race>/<slug>.jpg` — race-keyed (not leader-keyed, per
 * "technologies are race-level"), so both of a race's leaders share ONE copied file rather than
 * duplicating it per leader. `slug` is `technologyArtSlug(printedName)` (lowercase, hyphenated).
 * Note the SAME printed name can legitimately appear under two different races with two different
 * designs and costs (`Cloaking Field`: protoss 0m/1g, terran 0m/2g — doc 10 §5's own example) —
 * the race segment in the path is exactly what keeps those two files from colliding.
 *
 * Lookup API (what a tile renderer calls): `technologyArt(leader, printedName)` mirrors
 * `combatCardArt(leader, printedName)`'s exact signature shape, which is what let a
 * `technologyCardArtById(catalog)` sibling in `projectCatalog.ts` (doc 10 §8.0) walk
 * `catalog.raw.factionCardPool` and merge its results into `Catalog.cards[...].art` with zero API
 * friction — **now wired in** (Iteration 6, Stream H3, doc 10 §9). The pre-existing
 * `projectCatalog.test.ts` case that used to pin "a Technology card never resolves art via this
 * path" was updated in the same change: it now asserts the technology DOES resolve real art
 * through this manifest while a SEPARATE, still-passing `cardArtManifest.test.ts` case
 * (`combatCardArt('jimraynor', 'Bunker')` → `undefined`) keeps pinning the original guarantee —
 * a technology card never inherits a COMBAT card's art via the shared `factionCardPool` entry
 * (Bug B's original bug). An unrecognized (leader, printedName) pair still degrades to
 * `undefined`, so `<Card>` renders its placeholder face. Never guess.
 */
import type { Race } from '../../engine/types.ts'
import { COMBAT_CARD_SOURCE_DIR } from './cardArtManifest.ts'
import type { CombatCardLeader } from './cardArtManifest.ts'

/** The three races technologies belong to (`rulesEngine`'s `Race` — reusing the UI `Race` type,
 *  already `'terran' | 'protoss' | 'zerg'`, rather than declaring a parallel one). */
export const TECHNOLOGY_RACES: readonly Race[] = ['terran', 'protoss', 'zerg']

/** The one leader per race whose `cards/technology/` directory is this manifest's sole art
 *  source (doc 10 §8 rule 1) — see this file's header table for why each was picked. */
export const TECHNOLOGY_SOURCE_LEADER: Readonly<Record<Race, CombatCardLeader>> = {
  protoss: 'aldaris',
  terran: 'jimraynor',
  zerg: 'theovermind',
}

export interface TechnologyArtEntry {
  /** The technology's race (`TechCardFixtures.techCards(Race)`'s own grouping). */
  race: Race
  /** `CardDef.TechnologyCard.printedName` == `PurchaseTechnology.techName` (doc 10 §5.1: the two
   *  are identity today, pinned by a test elsewhere in this stream's plan) — NOT globally unique;
   *  the SAME printed name can name a different design in a different race (see header). */
  printedName: string
  /** Source filename under `../assets/main/<TECHNOLOGY_SOURCE_LEADER[race]'s dir>/cards/technology/`,
   *  exactly as it appears on disk (verified with `ls`; may carry a numeric combat-value suffix —
   *  see header for why the specific variant chosen is arbitrary but real). */
  sourceFile: string
}

/**
 * The 36 hand-verified base-game Technology-card entries (11 protoss + 12 terran + 13 zerg —
 * `TechCardFixtures.java`'s exact distinct-name counts per race, extracted and cross-checked
 * programmatically). Ordered race-by-race, protoss/terran/zerg, matching that file's own
 * declaration order within each race's list.
 */
export const TECHNOLOGY_ART_ENTRIES: readonly TechnologyArtEntry[] = [
  // --- Protoss (11 distinct designs; source: aldaris/cards/technology/) ---
  { race: 'protoss', printedName: 'Cloaking Field', sourceFile: 'Cloaking Field.jpg' },
  { race: 'protoss', printedName: 'Hallucination', sourceFile: 'Hallucination 1.jpg' },
  {
    race: 'protoss',
    printedName: 'Increased Carrier Capacity',
    sourceFile: 'Increased Carrier Capacity 10-9.jpg',
  },
  {
    race: 'protoss',
    printedName: 'Increased Reaver Capacity',
    sourceFile: 'Increased Reaver Capacity 10-9.jpg',
  },
  { race: 'protoss', printedName: 'Observers', sourceFile: 'Observers.jpg' },
  { race: 'protoss', printedName: 'Psionic Storm', sourceFile: 'Psionic Storm 1.jpg' },
  { race: 'protoss', printedName: 'Recall', sourceFile: 'Recall.jpg' },
  { race: 'protoss', printedName: 'Shield Battery', sourceFile: 'Shield Battery 1.jpg' },
  { race: 'protoss', printedName: 'Singularity Charge', sourceFile: 'Singularity Charge 1.jpg' },
  { race: 'protoss', printedName: 'Stasis Field', sourceFile: 'Stasis Field 1.jpg' },
  // Combined-printing scan — see header's "combined-printing scans" note.
  { race: 'protoss', printedName: 'Summon Archon', sourceFile: 'Summon Archon and Dark Archon.jpg' },

  // --- Terran (12 distinct designs; source: jimraynor/cards/technology/ — arcturusmengsk has
  // NO technology/ directory at all, see header) ---
  { race: 'terran', printedName: 'Bunker', sourceFile: 'Bunker 1.jpg' },
  { race: 'terran', printedName: 'Cloaking Field', sourceFile: 'Cloaking Field 1.jpg' },
  { race: 'terran', printedName: 'EMP Shockwave', sourceFile: 'EMP Shockwave.jpg' },
  { race: 'terran', printedName: 'Irradiate', sourceFile: 'Irradiate 1.jpg' },
  { race: 'terran', printedName: 'Lockdown', sourceFile: 'Lockdown 1.jpg' },
  { race: 'terran', printedName: 'Nuke', sourceFile: 'Nuke.jpg' },
  { race: 'terran', printedName: 'Siege Mode', sourceFile: 'Siege Mode 8-9.jpg' },
  { race: 'terran', printedName: 'Spider Mines', sourceFile: 'Spider Mines 7-7.jpg' },
  { race: 'terran', printedName: 'Stim Packs', sourceFile: 'Stim Packs 7-3.jpg' },
  { race: 'terran', printedName: 'Yamato Gun', sourceFile: 'Yamato Gun 10-8.jpg' },
  { race: 'terran', printedName: 'Defense Matrix', sourceFile: 'Defense Matrix.jpg' },
  { race: 'terran', printedName: 'Scanner Sweep', sourceFile: 'Scanner Sweep.jpg' },

  // --- Zerg (13 distinct designs; source: theovermind/cards/technology/ — queenofblades's
  // sibling has one anomalous extra file with no theovermind counterpart, see header) ---
  { race: 'zerg', printedName: 'Burrow', sourceFile: 'Burrow 0-5.jpg' },
  { race: 'zerg', printedName: 'Chitinous Plating', sourceFile: 'Chitinous Plating 8-10.jpg' },
  { race: 'zerg', printedName: 'Consume', sourceFile: 'Consume.jpg' },
  { race: 'zerg', printedName: 'Dark Swarm', sourceFile: 'Dark Swarm 1.jpg' },
  { race: 'zerg', printedName: 'Ensnare', sourceFile: 'Ensnare 1.jpg' },
  // Combined-printing scan — see header's "combined-printing scans" note.
  { race: 'zerg', printedName: 'Guardian Aspect', sourceFile: 'Guardian and Devourer Aspect.jpg' },
  { race: 'zerg', printedName: 'Improved Carapace', sourceFile: 'Improved Carapace 1.jpg' },
  { race: 'zerg', printedName: 'Improved Flyer Attack', sourceFile: 'Improved Flyer Attack 9-8.jpg' },
  { race: 'zerg', printedName: 'Metabolic Boost', sourceFile: 'Metabolic Boost.jpg' },
  { race: 'zerg', printedName: 'Parasite', sourceFile: 'Parasite.jpg' },
  { race: 'zerg', printedName: 'Plague', sourceFile: 'Plague 1.jpg' },
  { race: 'zerg', printedName: 'Spawn Broodling', sourceFile: 'Spawn Broodling 1.jpg' },
  { race: 'zerg', printedName: 'Sunken Colony', sourceFile: 'Sunken Colony 1.jpg' },
] as const

const BY_RACE_NAME: Readonly<Record<Race, ReadonlyMap<string, TechnologyArtEntry>>> = (() => {
  const result = { terran: new Map(), protoss: new Map(), zerg: new Map() } as Record<
    Race,
    Map<string, TechnologyArtEntry>
  >
  for (const entry of TECHNOLOGY_ART_ENTRIES) result[entry.race].set(entry.printedName, entry)
  return result
})()

/** URL-safe slug for a printed technology name — `"Increased Carrier Capacity"` ->
 *  `"increased-carrier-capacity"`. Mirrors `eventCardArtManifest.ts`'s `eventCardArtSlug`. */
export function technologyArtSlug(printedName: string): string {
  return printedName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** The public asset path `scripts/prep-assets.mjs` copies this (race, printedName) technology's
 *  art to. Race-keyed, not leader-keyed — see header. Does not itself check that `printedName` is
 *  a real verified entry (callers needing that guarantee should go through `technologyArt`/
 *  `technologyArtByRace`, which return `undefined` rather than compute a possibly-wrong path). */
export function technologyArtPath(race: Race, printedName: string): string {
  return `/assets/cards/technology/${race}/${technologyArtSlug(printedName)}.jpg`
}

/** `(race, printedName) -> art path`, or `undefined` when the pair isn't one of the 36
 *  hand-verified base-game Technology-card entries — degrade, never guess. */
export function technologyArtByRace(race: Race, printedName: string): string | undefined {
  const entry = BY_RACE_NAME[race].get(printedName)
  if (!entry) return undefined
  return technologyArtPath(entry.race, entry.printedName)
}

const LEADER_TECHNOLOGY_RACE: Readonly<Record<CombatCardLeader, Race>> = {
  arcturusmengsk: 'terran',
  jimraynor: 'terran',
  aldaris: 'protoss',
  tassadar: 'protoss',
  queenofblades: 'zerg',
  theovermind: 'zerg',
}

/**
 * `(leader, printedName) -> art path`, or `undefined` when unrecognized — the lookup a tile
 * renderer calls, and the exact signature shape `combatCardArt(leader, printedName)` already has
 * (see header for why: it lets a future `projectCatalog.ts` `technologyCardArtById` merge this in
 * the same way `combatCardArtById` already merges `combatCardArt`). Both of a race's leaders
 * resolve to the SAME art (technologies are race-level, not leader-level — unlike combat cards,
 * where each leader has its own distinct art).
 */
export function technologyArt(leader: CombatCardLeader, printedName: string): string | undefined {
  return technologyArtByRace(LEADER_TECHNOLOGY_RACE[leader], printedName)
}

// --- source-tree location (single source of truth for scripts/prep-assets.mjs AND the on-disk
// cross-check test, technologyArtManifest.test.ts — mirrors cardArtManifest.ts's own
// COMBAT_CARD_SOURCE_DIR/combatCardSourceFile precedent) ---

/** `<race>/<leader>/cards/technology` under `../assets/main/`, for the race's chosen source
 *  leader (`TECHNOLOGY_SOURCE_LEADER`). */
export function technologySourceDir(race: Race): string {
  return `${COMBAT_CARD_SOURCE_DIR[TECHNOLOGY_SOURCE_LEADER[race]]}/cards/technology`
}

/** Source filename for `(race, printedName)`, or `undefined` if it isn't one of the 36
 *  hand-verified entries. */
export function technologySourceFile(race: Race, printedName: string): string | undefined {
  return BY_RACE_NAME[race].get(printedName)?.sourceFile
}

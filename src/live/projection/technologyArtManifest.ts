/**
 * Hand-verified base-game Technology-card art manifest — **per FACTION, and per printed COPY**
 * (Iteration 6, Stream H4, reworked post-iteration-6; see the two "correction" sections below for
 * what changed and why). Mirrors `cardArtManifest.ts`'s combat-card precedent and
 * `eventCardArtManifest.ts`'s event-card precedent: a hand-authored table here, a colocated
 * on-disk cross-check test in `technologyArtManifest.test.ts`.
 *
 * Source: `../assets/main/<race>/<leader>/cards/technology/` — one directory per base-game leader.
 *
 * ## Correction 1 — art is per FACTION, not per race
 *
 * The original manifest picked ONE leader per race as that race's sole art source and served both
 * of the race's leaders from it, for two stated reasons: technologies are race-level in the rules
 * (`rulesEngine`'s `TechCardFixtures.techCards(Race)` — one 11/12/13-card list per race, shared by
 * both of that race's leaders), and `terran/arcturusmengsk` had **no `technology/` directory at
 * all**, so terran had only one option anyway.
 *
 * Both halves are now wrong. The art tree has since gained
 * `terran/arcturusmengsk/cards/technology/` (22 files), so every one of the six leaders has its
 * own directory — and the files genuinely DIFFER between the two leaders of a race (verified with
 * `md5sum`: `jimraynor`'s and `arcturusmengsk`'s `Nuke.jpg` are different scans, as are
 * `aldaris`/`tassadar`'s `Recall`, and `theovermind`/`queenofblades`'s `Consume`). A technology is
 * race-level as a *rule*, but its printed card is faction-specific art. So the table below is
 * keyed by LEADER, every leader's own directory is read, and no leader is ever served another's
 * files. The three-naming-convention spread stays exactly as it was on disk — `aldaris`/
 * `jimraynor`/`arcturusmengsk`/`queenofblades`/`theovermind` use `Title Case With Spaces.jpg`,
 * `tassadar` uses `squashedlowercase.jpg` (with two hand-verified upstream typos preserved
 * verbatim below: `psionicstory.jpg` for "Psionic Storm", `inceasedcarriercapacity9-9.jpg` missing
 * an "r") — which is precisely why the source filename is recorded per entry rather than derived.
 *
 * ## Correction 2 — a design has several printed COPIES, and they are different cards
 *
 * The original manifest recorded ONE `sourceFile` per (race, printedName) and treated a
 * numeric-suffixed sibling (`Yamato Gun 10-9.jpg` vs `Yamato Gun 9-9.jpg`) as an arbitrary
 * interchangeable variant of the same design. That is wrong twice over: the shipped catalog
 * carries a faction's technology pile with **two or three separate `CardId` copies of most
 * designs**, and for every value-bearing design those copies print **different combat values** —
 * `Yamato Gun` major 9/9 AND 10/9, `Increased Carrier Capacity` 9/8 AND 9/9 AND 10/9, `Burrow` 0/5
 * AND 0/6, and so on. Two copies that a player can hold at once, and which the Inventory already
 * lists independently, were rendering the same card face.
 *
 * So each entry now carries an ORDERED `sourceFiles` list, one file per printed copy of that
 * design in that faction's own directory, and `projectCatalog.ts` resolves art **per `CardId`**
 * via `assignTechnologyArtVariants` below: a copy whose own printed major values match a
 * filename's `<attack>-<health>` suffix takes that file, and the rest fill in order. See that
 * function's own doc comment for the exact algorithm and the two cases where the upstream
 * filename's suffix disagrees with the catalog's printed values.
 *
 * **Where two copies genuinely share one file, it is because only one scan exists on disk** — e.g.
 * `jimraynor`'s single `EMP Shockwave.jpg` for two identical `EMP Shockwave` copies. That is
 * honest (those copies print identical values and identical text; nothing distinguishes them but
 * their `CardId`), not the defect this rework fixes: every design whose copies print DIFFERENT
 * values has one file per copy on disk, and now gets one file per copy here.
 *
 * ## What is excluded, and the file-count reconciliation
 *
 * **Every Brood War (non-base-game) file is excluded** — none appear in `TechCardFixtures.java`'s
 * three race lists: protoss (`Disruptive Web`, `Feedback`, `Khaydarin Core`, `Leg Enhancements`,
 * `Maelstrom`, `Mind Control` — 6 files per protoss leader); terran (`Charon Boosters`, `Heal`,
 * `Improved Reactors`, `Optic Flare`, `Restoration` — 5 per terran leader); zerg (`Gamete
 * Meiosis`, `Infest Command Center`, `Lurker Aspect`, `Pneumatized Carapace` — 4 per zerg leader).
 * `queenofblades` additionally has one anomalous extra file, `!Psionic Storm and Cloaking 1.jpg` —
 * a PROTOSS-named card physically filed in a ZERG directory, with no `theovermind` counterpart and
 * no explanation found; excluded for the same reason.
 *
 * Every remaining file in every one of the six directories is claimed by exactly one entry below
 * (asserted by `technologyArtManifest.test.ts`'s exhaustiveness case, which walks each real
 * directory and fails on an unclaimed non-excluded file): `arcturusmengsk` 22 = 17 + 5 BW,
 * `jimraynor` 22 = 17 + 5 BW, `aldaris` 21 = 15 + 6 BW, `tassadar` 21 = 15 + 6 BW,
 * `queenofblades` 21 = 16 + 4 BW + 1 anomaly, `theovermind` 20 = 16 + 4 BW.
 *
 * **Two entries are combined-printing scans, not a mismatch**: `Summon Archon and Dark Archon.jpg`
 * (protoss) and `Guardian and Devourer Aspect.jpg` (zerg) each depict TWO unlocks on one physical
 * card — the base-game unlock this catalog implements (`Summon Archon` / `Guardian Aspect`) PLUS a
 * Brood War unlock this engine's catalog does not. Both cards' body text is a strict superset of
 * the base-game ability text, and no file depicting ONLY the base-game unlock exists in the source
 * pack for either — they are the one real, correctly-named depiction of each, used because they do
 * not misname the technology, not because they are a perfect match. Recorded as a known limitation
 * in docs/design/ui-design/10-known-limitations.md.
 *
 * ## Public layout and lookup API
 *
 * `/assets/cards/technology/<leader>/<slug>-<copy>.jpg`, where `slug` is
 * `technologyArtSlug(printedName)` (lowercase, hyphenated) and `copy` is the 1-based printed-copy
 * number. LEADER-keyed (not race-keyed as before), because the two leaders of a race no longer
 * share a file; `<copy>`-suffixed always, even for a single-copy design, so the naming needs no
 * special case and a design gaining a second scan upstream doesn't rename its first.
 *
 * `technologyArt(leader, printedName, copyIndex)` returns that path, or `undefined` for a pair the
 * table doesn't carry / a copy index past the last scan — degrade, never guess; `<Card>` then
 * renders its placeholder face. `assignTechnologyArtVariants` is the whole-design resolver
 * `projectCatalog.ts` actually calls.
 */
import { COMBAT_CARD_SOURCE_DIR } from './cardArtManifest.ts'
import type { CombatCardLeader } from './cardArtManifest.ts'

export interface TechnologyArtEntry {
  /** The faction whose own `cards/technology/` directory `sourceFiles` names — see correction 1. */
  leader: CombatCardLeader
  /** `CardDef.TechnologyCard.printedName` == `PurchaseTechnology.techName` (doc 10 §5.1: the two
   *  are identity in the shipped data, pinned by `projectCatalog.test.ts`) — NOT globally unique:
   *  the same printed name names a different design in a different race, and several `CardId`
   *  COPIES of it within one faction (see correction 2). */
  printedName: string
  /**
   * One source filename per printed COPY of this design in that faction's own deck, exactly as it
   * appears on disk (verified with `ls`), ORDERED: value-bearing copies ascending by their printed
   * `<attack>-<health>` suffix, then plain-numbered copies ascending, so the list order matches
   * the catalog's own ascending-value copy order. Never empty.
   */
  sourceFiles: readonly string[]
}

/**
 * Every base-game Technology-card entry, per faction: 12 terran / 11 protoss / 13 zerg designs per
 * leader (`TechCardFixtures.java`'s exact distinct-name counts per race), 72 entries covering 96
 * printed copies across the six factions. Grouped leader-by-leader; within a leader, in that
 * race's own `TechCardFixtures` declaration order.
 */
export const TECHNOLOGY_ART_ENTRIES: readonly TechnologyArtEntry[] = [
  // --- arcturusmengsk (terran; source: terran/arcturusmengsk/cards/technology/) ---
  { leader: 'arcturusmengsk', printedName: 'Bunker', sourceFiles: ['Bunker 1.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Cloaking Field', sourceFiles: ['Cloaking Field 1.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'EMP Shockwave', sourceFiles: ['EMP Shockwave.jpg', 'EMP Shockwave 2.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Irradiate', sourceFiles: ['Irradiate 1.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Lockdown', sourceFiles: ['Lockdown 1.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Nuke', sourceFiles: ['Nuke.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Siege Mode', sourceFiles: ['Siege Mode 8-9.jpg', 'Siege Mode 9-8.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Spider Mines', sourceFiles: ['Spider Mines 7-7.jpg', 'Spider Mines 8-7.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Stim Packs', sourceFiles: ['Stim Packs 7-3.jpg', 'Stim Packs 7-4.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Yamato Gun', sourceFiles: ['Yamato Gun 9-9.jpg', 'Yamato Gun 10-9.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Defense Matrix', sourceFiles: ['Defense Matrix.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Scanner Sweep', sourceFiles: ['Scanner Sweep.jpg'] },

  // --- jimraynor (terran; source: terran/jimraynor/cards/technology/) ---
  { leader: 'jimraynor', printedName: 'Bunker', sourceFiles: ['Bunker 1.jpg', 'Bunker 2.jpg'] },
  { leader: 'jimraynor', printedName: 'Cloaking Field', sourceFiles: ['Cloaking Field 1.jpg'] },
  { leader: 'jimraynor', printedName: 'EMP Shockwave', sourceFiles: ['EMP Shockwave.jpg'] },
  { leader: 'jimraynor', printedName: 'Irradiate', sourceFiles: ['Irradiate 1.jpg'] },
  { leader: 'jimraynor', printedName: 'Lockdown', sourceFiles: ['Lockdown 1.jpg'] },
  { leader: 'jimraynor', printedName: 'Nuke', sourceFiles: ['Nuke.jpg'] },
  { leader: 'jimraynor', printedName: 'Siege Mode', sourceFiles: ['Siege Mode 8-9.jpg', 'Siege Mode 9-8.jpg'] },
  { leader: 'jimraynor', printedName: 'Spider Mines', sourceFiles: ['Spider Mines 7-7.jpg', 'Spider Mines 8-7.jpg'] },
  { leader: 'jimraynor', printedName: 'Stim Packs', sourceFiles: ['Stim Packs 7-3.jpg', 'Stim Packs 7-4.jpg'] },
  { leader: 'jimraynor', printedName: 'Yamato Gun', sourceFiles: ['Yamato Gun 9-9.jpg', 'Yamato Gun 10-9.jpg'] },
  { leader: 'jimraynor', printedName: 'Defense Matrix', sourceFiles: ['Defense Matrix.jpg'] },
  { leader: 'jimraynor', printedName: 'Scanner Sweep', sourceFiles: ['Scanner Sweep.jpg'] },

  // --- aldaris (protoss; source: protoss/aldaris/cards/technology/) ---
  { leader: 'aldaris', printedName: 'Cloaking Field', sourceFiles: ['Cloaking Field.jpg'] },
  { leader: 'aldaris', printedName: 'Hallucination', sourceFiles: ['Hallucination 1.jpg'] },
  {
    leader: 'aldaris',
    printedName: 'Increased Carrier Capacity',
    sourceFiles: [
      'Increased Carrier Capacity 9-8.jpg',
      'Increased Carrier Capacity 9-9.jpg',
      'Increased Carrier Capacity 10-9.jpg',
    ],
  },
  {
    leader: 'aldaris',
    printedName: 'Increased Reaver Capacity',
    sourceFiles: [
      'Increased Reaver Capacity 9-7.jpg',
      'Increased Reaver Capacity 9-8.jpg',
      'Increased Reaver Capacity 10-9.jpg',
    ],
  },
  { leader: 'aldaris', printedName: 'Observers', sourceFiles: ['Observers.jpg'] },
  { leader: 'aldaris', printedName: 'Psionic Storm', sourceFiles: ['Psionic Storm 1.jpg'] },
  { leader: 'aldaris', printedName: 'Recall', sourceFiles: ['Recall.jpg'] },
  { leader: 'aldaris', printedName: 'Shield Battery', sourceFiles: ['Shield Battery 1.jpg'] },
  { leader: 'aldaris', printedName: 'Singularity Charge', sourceFiles: ['Singularity Charge 1.jpg'] },
  { leader: 'aldaris', printedName: 'Stasis Field', sourceFiles: ['Stasis Field 1.jpg'] },
  // Combined-printing scan — see this file's header.
  { leader: 'aldaris', printedName: 'Summon Archon', sourceFiles: ['Summon Archon and Dark Archon.jpg'] },

  // --- tassadar (protoss; source: protoss/tassadar/cards/technology/ — squashed-lowercase
  // filenames, two upstream typos preserved verbatim: see this file's header) ---
  { leader: 'tassadar', printedName: 'Cloaking Field', sourceFiles: ['cloakingfield.jpg'] },
  { leader: 'tassadar', printedName: 'Hallucination', sourceFiles: ['hallucination.jpg'] },
  {
    leader: 'tassadar',
    printedName: 'Increased Carrier Capacity',
    // `inceasedcarriercapacity9-9.jpg` — upstream typo (missing "r"), on disk exactly as written.
    sourceFiles: [
      'increasedcarriercapacity9-8.jpg',
      'inceasedcarriercapacity9-9.jpg',
      'increasedcarriercapacity10-9.jpg',
    ],
  },
  {
    leader: 'tassadar',
    printedName: 'Increased Reaver Capacity',
    sourceFiles: [
      'increasedreavercapacity9-7.jpg',
      'increasedreavercapacity9-8.jpg',
      'increasedreavercapacity10-9.jpg',
    ],
  },
  { leader: 'tassadar', printedName: 'Observers', sourceFiles: ['observers.jpg'] },
  // `psionicstory.jpg` — upstream typo for "Psionic Storm", on disk exactly as written.
  { leader: 'tassadar', printedName: 'Psionic Storm', sourceFiles: ['psionicstory.jpg'] },
  { leader: 'tassadar', printedName: 'Recall', sourceFiles: ['recall.jpg'] },
  { leader: 'tassadar', printedName: 'Shield Battery', sourceFiles: ['shieldbattery.jpg'] },
  { leader: 'tassadar', printedName: 'Singularity Charge', sourceFiles: ['singularitycharge.jpg'] },
  { leader: 'tassadar', printedName: 'Stasis Field', sourceFiles: ['stasisfield.jpg'] },
  { leader: 'tassadar', printedName: 'Summon Archon', sourceFiles: ['summonarchonanddarkarchon.jpg'] },

  // --- queenofblades (zerg; source: zerg/queenofblades/cards/technology/) ---
  { leader: 'queenofblades', printedName: 'Burrow', sourceFiles: ['Burrow 0-5.jpg', 'Burrow 0-6.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Chitinous Plating',
    sourceFiles: ['Chitinous Plating 8-10.jpg', 'Chitinous Plating 9-9.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Consume', sourceFiles: ['Consume.jpg'] },
  { leader: 'queenofblades', printedName: 'Dark Swarm', sourceFiles: ['Dark Swarm 1.jpg'] },
  { leader: 'queenofblades', printedName: 'Ensnare', sourceFiles: ['Ensnare 1.jpg'] },
  // Combined-printing scan — see this file's header.
  { leader: 'queenofblades', printedName: 'Guardian Aspect', sourceFiles: ['Guardian and Devourer Aspect.jpg'] },
  { leader: 'queenofblades', printedName: 'Improved Carapace', sourceFiles: ['Improved Carapace 1.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Improved Flyer Attack',
    sourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 9-8 2.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Metabolic Boost', sourceFiles: ['Metabolic Boost.jpg'] },
  { leader: 'queenofblades', printedName: 'Parasite', sourceFiles: ['Parasite.jpg'] },
  { leader: 'queenofblades', printedName: 'Plague', sourceFiles: ['Plague 1.jpg'] },
  { leader: 'queenofblades', printedName: 'Spawn Broodling', sourceFiles: ['Spawn Broodling 1.jpg'] },
  { leader: 'queenofblades', printedName: 'Sunken Colony', sourceFiles: ['Sunken Colony 1.jpg'] },

  // --- theovermind (zerg; source: zerg/theovermind/cards/technology/) ---
  { leader: 'theovermind', printedName: 'Burrow', sourceFiles: ['Burrow 0-5.jpg', 'Burrow 0-6.jpg'] },
  {
    leader: 'theovermind',
    printedName: 'Chitinous Plating',
    sourceFiles: ['Chitinous Plating 8-10.jpg', 'Chitinous Plating 9-9.jpg'],
  },
  { leader: 'theovermind', printedName: 'Consume', sourceFiles: ['Consume.jpg'] },
  { leader: 'theovermind', printedName: 'Dark Swarm', sourceFiles: ['Dark Swarm 1.jpg'] },
  { leader: 'theovermind', printedName: 'Ensnare', sourceFiles: ['Ensnare 1.jpg'] },
  { leader: 'theovermind', printedName: 'Guardian Aspect', sourceFiles: ['Guardian and Devourer Aspect.jpg'] },
  { leader: 'theovermind', printedName: 'Improved Carapace', sourceFiles: ['Improved Carapace 1.jpg'] },
  {
    leader: 'theovermind',
    printedName: 'Improved Flyer Attack',
    sourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 9-8 2.jpg'],
  },
  { leader: 'theovermind', printedName: 'Metabolic Boost', sourceFiles: ['Metabolic Boost.jpg'] },
  { leader: 'theovermind', printedName: 'Parasite', sourceFiles: ['Parasite.jpg'] },
  { leader: 'theovermind', printedName: 'Plague', sourceFiles: ['Plague 1.jpg'] },
  { leader: 'theovermind', printedName: 'Spawn Broodling', sourceFiles: ['Spawn Broodling 1.jpg'] },
  { leader: 'theovermind', printedName: 'Sunken Colony', sourceFiles: ['Sunken Colony 1.jpg'] },
] as const

/** Brood War (and otherwise non-base-game) source filenames deliberately excluded from the table
 *  above, per leader — the other half of the exhaustiveness claim in this file's header, kept here
 *  rather than only in prose so `technologyArtManifest.test.ts` can assert "every file on disk is
 *  either claimed by an entry or listed here" mechanically. */
export const TECHNOLOGY_EXCLUDED_SOURCE_FILES: Readonly<Record<CombatCardLeader, readonly string[]>> = {
  arcturusmengsk: ['Charon Boosters.jpg', 'Heal 1.jpg', 'Improved Reactors.jpg', 'Optic Flare.jpg', 'Restoration.jpg'],
  jimraynor: ['Charon Boosters.jpg', 'Heal 1.jpg', 'Improved Reactors.jpg', 'Optic Flare.jpg', 'Restoration.jpg'],
  aldaris: [
    'Disruptive Web 1.jpg',
    'Feedback 1.jpg',
    'Khaydarin Core.jpg',
    'Leg Enhancements.jpg',
    'Maelstrom.jpg',
    'Mind Control.jpg',
  ],
  tassadar: [
    'disruptiveweb.jpg',
    'feedback.jpg',
    'khaydarincore.jpg',
    'legenhancements.jpg',
    'maelstrom.jpg',
    'mindcontrol.jpg',
  ],
  queenofblades: [
    // A PROTOSS-named card physically filed in a ZERG directory, with no `theovermind`
    // counterpart — see this file's header.
    '!Psionic Storm and Cloaking 1.jpg',
    'Gamete Meiosis.jpg',
    'Infest Command Center.jpg',
    'Lurker Aspect.jpg',
    'Pneumatized Carapace.jpg',
  ],
  theovermind: ['Gamete Meiosis.jpg', 'Infest Command Center.jpg', 'Lurker Aspect.jpg', 'Pneumatized Carapace.jpg'],
}

const BY_LEADER_NAME: ReadonlyMap<string, TechnologyArtEntry> = (() => {
  const result = new Map<string, TechnologyArtEntry>()
  for (const entry of TECHNOLOGY_ART_ENTRIES) result.set(`${entry.leader} ${entry.printedName}`, entry)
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

/** The public asset path `scripts/prep-assets.mjs` copies the `copyIndex`-th printed copy of this
 *  (leader, printedName) technology's art to. LEADER-keyed and always `<copy>`-suffixed (1-based)
 *  — see this file's header. Does not itself check that the pair/copy is a real verified entry;
 *  callers needing that guarantee go through `technologyArt`, which returns `undefined` rather
 *  than compute a possibly-wrong path. */
export function technologyArtPath(leader: CombatCardLeader, printedName: string, copyIndex: number): string {
  return `/assets/cards/technology/${leader}/${technologyArtSlug(printedName)}-${copyIndex + 1}.jpg`
}

/** `(leader, printedName) -> that faction's ordered source filenames, one per printed copy`, or
 *  `[]` when the pair isn't in the table (degrade, never guess). */
export function technologySourceFiles(leader: CombatCardLeader, printedName: string): readonly string[] {
  return BY_LEADER_NAME.get(`${leader} ${printedName}`)?.sourceFiles ?? []
}

/** `(leader, printedName, copyIndex) -> art path`, or `undefined` when the pair isn't one of the
 *  verified entries or `copyIndex` is past that design's last scanned copy — degrade, never guess.
 *  `copyIndex` defaults to 0 (the first printed copy), so a caller that only has a design name and
 *  wants a representative face — `Catalog.technologyCardIds`' lowest-id-per-name bridge — keeps
 *  the pre-rework single-argument-ish shape. */
export function technologyArt(leader: CombatCardLeader, printedName: string, copyIndex = 0): string | undefined {
  const files = technologySourceFiles(leader, printedName)
  if (copyIndex < 0 || copyIndex >= files.length) return undefined
  return technologyArtPath(leader, printedName, copyIndex)
}

/** The printed `<attack>-<health>` values a source filename carries, or `undefined` for a file
 *  with no such suffix (`Nuke.jpg`, `Bunker 2.jpg` — a plain copy number, not a value pair).
 *  Tolerates a trailing copy number after the pair (`Improved Flyer Attack 9-8 2.jpg`), which is
 *  how the upstream pack disambiguates two scans it named identically. */
export function technologyArtPrintedValues(sourceFile: string): { attack: number; health: number } | undefined {
  const match = /(\d+)-(\d+)(?:\s+\d+)?\.jpg$/i.exec(sourceFile)
  if (!match) return undefined
  return { attack: Number(match[1]), health: Number(match[2]) }
}

/** One printed copy of a design, as `projectCatalog.ts` knows it: its own printed major combat
 *  values when the card has any (a `JoinsCombatDeckAsStandard` outcome), otherwise nothing. */
export interface TechnologyCopy {
  major?: { attack: number; health: number }
}

/**
 * Resolve one art path per printed COPY of a design — the whole-design resolver `projectCatalog.ts`
 * calls once per (faction, printedName) group, in the catalog's own `CardId` order.
 *
 * Three passes, in order:
 *  1. **Value match.** A copy carrying printed major values takes the first still-unused file whose
 *     own `<attack>-<health>` suffix equals them. This is what makes `Yamato Gun` 10/9 and 9/9 show
 *     their own faces rather than one arbitrary sibling's.
 *  2. **Fill in order.** Every still-unassigned copy takes the next still-unused file, in list
 *     order. This covers designs whose copies print no values at all (a `Bunker` reinforcement, a
 *     `Parasite` play-area effect) and the handful where the upstream filename's suffix disagrees
 *     with the catalog's printed values: `Siege Mode` (catalog 8/8 + 9/8, files `8-9` + `9-8` — the
 *     9/8 copy value-matches, the 8/8 copy takes the leftover `8-9`), `Increased Reaver Capacity`
 *     (catalog 9/7 + 9/8 + 10/8, files `9-7` + `9-8` + `10-9` — likewise) and `Improved Flyer
 *     Attack` (catalog 9/8 + 10/8, files `9-8` + `9-8 2`). In each of those the leftover file IS
 *     the missing copy's real scan, just misnamed upstream — a mismatch a value-only resolver would
 *     turn into "no art at all", which is strictly worse.
 *  3. **Share the last file.** A copy still unassigned because the catalog carries more copies than
 *     the directory has scans reuses the LAST file — deliberately, and only ever between copies
 *     that print identical values (see this file's header). `undefined` only when the design has no
 *     entry at all.
 *
 * Pure and total: no I/O, no store access, never throws. Returns one entry per input copy, in the
 * same order.
 */
export function assignTechnologyArtVariants(
  leader: CombatCardLeader,
  printedName: string,
  copies: readonly TechnologyCopy[],
): (string | undefined)[] {
  const files = technologySourceFiles(leader, printedName)
  if (files.length === 0) return copies.map(() => undefined)

  const assigned: (number | undefined)[] = copies.map(() => undefined)
  const taken = new Set<number>()

  copies.forEach((copy, i) => {
    if (!copy.major) return
    for (let f = 0; f < files.length; f++) {
      if (taken.has(f)) continue
      const printed = technologyArtPrintedValues(files[f])
      if (printed && printed.attack === copy.major.attack && printed.health === copy.major.health) {
        assigned[i] = f
        taken.add(f)
        return
      }
    }
  })

  let next = 0
  copies.forEach((_, i) => {
    if (assigned[i] !== undefined) return
    while (next < files.length && taken.has(next)) next++
    if (next < files.length) {
      assigned[i] = next
      taken.add(next)
    } else {
      assigned[i] = files.length - 1
    }
  })

  return assigned.map((f) => (f === undefined ? undefined : technologyArtPath(leader, printedName, f)))
}

// --- source-tree location (single source of truth for scripts/prep-assets.mjs AND the on-disk
// cross-check test, technologyArtManifest.test.ts — mirrors cardArtManifest.ts's own
// COMBAT_CARD_SOURCE_DIR/combatCardSourceFile precedent) ---

/** `<race>/<leader>/cards/technology` under `../assets/main/`, for that leader's OWN directory
 *  (every one of the six has one — see this file's header, correction 1). */
export function technologySourceDir(leader: CombatCardLeader): string {
  return `${COMBAT_CARD_SOURCE_DIR[leader]}/cards/technology`
}

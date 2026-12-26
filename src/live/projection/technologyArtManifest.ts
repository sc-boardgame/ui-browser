/**
 * Hand-verified base-game Technology-card art manifest — **per FACTION, and per printed COPY**.
 * Mirrors `cardArtManifest.ts`'s combat-card precedent and `eventCardArtManifest.ts`'s
 * event-card precedent: a hand-authored table here, a colocated on-disk cross-check test in
 * `technologyArtManifest.test.ts`.
 */
import { COMBAT_CARD_BASE_SOURCE_DIR, COMBAT_CARD_SOURCE_DIR } from './cardArtManifest.ts'
import type { CardArtVariant, CombatCardLeader } from './cardArtManifest.ts'

export interface TechnologyArtEntry {
  /** The faction whose own `cards/technology/` directory `sourceFiles` names — see correction 1. */
  leader: CombatCardLeader
  /**
   * `CardDef.TechnologyCard.printedName` == `PurchaseTechnology.techName` — NOT globally unique:
   * the same printed name names a different design in a different race, and several `CardId`
   * COPIES of it within one faction (see correction 2).
   */
  printedName: string
  /**
   * One source filename per printed COPY of this design in that faction's own deck, exactly as
   * it appears on disk (verified with `ls`), ORDERED: value-bearing copies ascending by their
   * printed `<attack>-<health>` suffix, then plain-numbered copies ascending, so the list order
   * matches the catalog's own ascending-value copy order.
   */
  sourceFiles: readonly string[]
  /**
   * The PRE-BROOD-WAR printings of this design's copies, when the expansion reprinted it under
   * the SAME printed name — from `!New/Cards processed/<Leader Colour>/Base (replaced by BW)/`,
   * one file per `BASE_ONLY` copy, ordered exactly like `sourceFiles`.
   */
  baseSourceFiles?: readonly string[]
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
  {
    leader: 'arcturusmengsk',
    printedName: 'Cloaking Field',
    sourceFiles: ['Cloaking Field 1.jpg'],
  },
  {
    leader: 'arcturusmengsk',
    printedName: 'EMP Shockwave',
    sourceFiles: ['EMP Shockwave.jpg', 'EMP Shockwave 2.jpg'],
  },
  { leader: 'arcturusmengsk', printedName: 'Irradiate', sourceFiles: ['Irradiate 1.jpg'] },
  {
    leader: 'arcturusmengsk',
    printedName: 'Lockdown',
    sourceFiles: ['Lockdown 1.jpg'],
    baseSourceFiles: ['Lockdown 1.jpg', 'Lockdown 2.jpg'],
  },
  { leader: 'arcturusmengsk', printedName: 'Nuke', sourceFiles: ['Nuke.jpg'] },
  {
    leader: 'arcturusmengsk',
    printedName: 'Siege Mode',
    // Brood War reprinted the 8/8 copy as 8/9; the 9/8 copy is unchanged in VALUES but is
    // still a separate scan, so both printings list both copies.
    sourceFiles: ['Siege Mode 8-9.jpg', 'Siege Mode 9-8.jpg'],
    baseSourceFiles: ['Siege Mode 8-8.jpg', 'Siege Mode 9-8.jpg'],
  },
  {
    leader: 'arcturusmengsk',
    printedName: 'Spider Mines',
    sourceFiles: ['Spider Mines 7-7.jpg', 'Spider Mines 8-7.jpg'],
  },
  {
    leader: 'arcturusmengsk',
    printedName: 'Stim Packs',
    sourceFiles: ['Stim Packs 7-3.jpg', 'Stim Packs 7-4.jpg'],
  },
  {
    leader: 'arcturusmengsk',
    printedName: 'Yamato Gun',
    sourceFiles: ['Yamato Gun 9-9.jpg', 'Yamato Gun 10-9.jpg'],
  },
  { leader: 'arcturusmengsk', printedName: 'Defense Matrix', sourceFiles: ['Defense Matrix.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Scanner Sweep', sourceFiles: ['Scanner Sweep.jpg'] },

  // arcturusmengsk: the Brood War-only designs -------------------------------------------------
  // Added when the catalog gained Brood War (schemaVersion 65).
  {
    leader: 'arcturusmengsk',
    printedName: 'Charon Boosters',
    sourceFiles: ['Charon Boosters.jpg'],
  },
  { leader: 'arcturusmengsk', printedName: 'Heal', sourceFiles: ['Heal 1.jpg'] },
  {
    leader: 'arcturusmengsk',
    printedName: 'Improved Reactors',
    sourceFiles: ['Improved Reactors.jpg'],
  },
  { leader: 'arcturusmengsk', printedName: 'Optic Flare', sourceFiles: ['Optic Flare.jpg'] },
  { leader: 'arcturusmengsk', printedName: 'Restoration', sourceFiles: ['Restoration.jpg'] },

  // --- jimraynor (terran; source: terran/jimraynor/cards/technology/) ---
  { leader: 'jimraynor', printedName: 'Bunker', sourceFiles: ['Bunker 1.jpg', 'Bunker 2.jpg'] },
  { leader: 'jimraynor', printedName: 'Cloaking Field', sourceFiles: ['Cloaking Field 1.jpg'] },
  { leader: 'jimraynor', printedName: 'EMP Shockwave', sourceFiles: ['EMP Shockwave.jpg'] },
  { leader: 'jimraynor', printedName: 'Irradiate', sourceFiles: ['Irradiate 1.jpg'] },
  {
    leader: 'jimraynor',
    printedName: 'Lockdown',
    sourceFiles: ['Lockdown 1.jpg'],
    baseSourceFiles: ['Lockdown 1.jpg', 'Lockdown 2.jpg'],
  },
  { leader: 'jimraynor', printedName: 'Nuke', sourceFiles: ['Nuke.jpg'] },
  {
    leader: 'jimraynor',
    printedName: 'Siege Mode',
    // Brood War reprinted the 8/8 copy as 8/9; the 9/8 copy is unchanged in VALUES but is
    // still a separate scan, so both printings list both copies.
    sourceFiles: ['Siege Mode 8-9.jpg', 'Siege Mode 9-8.jpg'],
    baseSourceFiles: ['Siege Mode 8-8.jpg', 'Siege Mode 9-8.jpg'],
  },
  {
    leader: 'jimraynor',
    printedName: 'Spider Mines',
    sourceFiles: ['Spider Mines 7-7.jpg', 'Spider Mines 8-7.jpg'],
  },
  {
    leader: 'jimraynor',
    printedName: 'Stim Packs',
    sourceFiles: ['Stim Packs 7-3.jpg', 'Stim Packs 7-4.jpg'],
  },
  {
    leader: 'jimraynor',
    printedName: 'Yamato Gun',
    sourceFiles: ['Yamato Gun 9-9.jpg', 'Yamato Gun 10-9.jpg'],
  },
  { leader: 'jimraynor', printedName: 'Defense Matrix', sourceFiles: ['Defense Matrix.jpg'] },
  { leader: 'jimraynor', printedName: 'Scanner Sweep', sourceFiles: ['Scanner Sweep.jpg'] },

  // jimraynor: the Brood War-only designs -------------------------------------------------
  // Added when the catalog gained Brood War (schemaVersion 65).
  { leader: 'jimraynor', printedName: 'Charon Boosters', sourceFiles: ['Charon Boosters.jpg'] },
  { leader: 'jimraynor', printedName: 'Heal', sourceFiles: ['Heal 1.jpg'] },
  { leader: 'jimraynor', printedName: 'Improved Reactors', sourceFiles: ['Improved Reactors.jpg'] },
  { leader: 'jimraynor', printedName: 'Optic Flare', sourceFiles: ['Optic Flare.jpg'] },
  { leader: 'jimraynor', printedName: 'Restoration', sourceFiles: ['Restoration.jpg'] },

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
    // Brood War reprinted the third copy 10/8 -> 10/9. With the base scans available the
    // catalog's 9/7 + 9/8 + 10/8 now value-match their files exactly.
    baseSourceFiles: [
      'Increased Reaver Capacity 9-7.jpg',
      'Increased Reaver Capacity 9-8.jpg',
      'Increased Reaver Capacity 10-8.jpg',
    ],
  },
  { leader: 'aldaris', printedName: 'Observers', sourceFiles: ['Observers.jpg'] },
  { leader: 'aldaris', printedName: 'Psionic Storm', sourceFiles: ['Psionic Storm 1.jpg'] },
  { leader: 'aldaris', printedName: 'Recall', sourceFiles: ['Recall.jpg'] },
  { leader: 'aldaris', printedName: 'Shield Battery', sourceFiles: ['Shield Battery 1.jpg'] },
  {
    leader: 'aldaris',
    printedName: 'Singularity Charge',
    sourceFiles: ['Singularity Charge 1.jpg'],
  },
  { leader: 'aldaris', printedName: 'Stasis Field', sourceFiles: ['Stasis Field 1.jpg'] },
  // Combined-printing scan. Brood War RENAMED this design, so the two printings are separate
  // entries rather than variants of one: the catalog holds BASE_ONLY 'Summon Archon' and
  // BROOD_WAR_ONLY 'Summon Archon and Dark Archon'.
  {
    leader: 'aldaris',
    printedName: 'Summon Archon',
    sourceFiles: [],
    baseSourceFiles: ['Summon Archon.jpg'],
  },
  {
    leader: 'aldaris',
    printedName: 'Summon Archon and Dark Archon',
    sourceFiles: ['Summon Archon and Dark Archon.jpg'],
  },

  // aldaris: the Brood War-only designs ------------------------------------------------- Added
  // when the catalog gained Brood War (schemaVersion 65).
  { leader: 'aldaris', printedName: 'Disruptive Web', sourceFiles: ['Disruptive Web 1.jpg'] },
  { leader: 'aldaris', printedName: 'Feedback', sourceFiles: ['Feedback 1.jpg'] },
  { leader: 'aldaris', printedName: 'Khaydarin Core', sourceFiles: ['Khaydarin Core.jpg'] },
  { leader: 'aldaris', printedName: 'Leg Enhancements', sourceFiles: ['Leg Enhancements.jpg'] },
  { leader: 'aldaris', printedName: 'Maelstrom', sourceFiles: ['Maelstrom.jpg'] },
  { leader: 'aldaris', printedName: 'Mind Control', sourceFiles: ['Mind Control.jpg'] },

  // tassadar ---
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
    // Title Case here, unlike this leader's own squashed-lowercase tree: the replaced-base
    // directory names its files the same way for every colour.
    baseSourceFiles: [
      'Increased Reaver Capacity 9-7.jpg',
      'Increased Reaver Capacity 9-8.jpg',
      'Increased Reaver Capacity 10-8.jpg',
    ],
  },
  { leader: 'tassadar', printedName: 'Observers', sourceFiles: ['observers.jpg'] },
  // `psionicstory.jpg` — upstream typo for "Psionic Storm", on disk exactly as written.
  { leader: 'tassadar', printedName: 'Psionic Storm', sourceFiles: ['psionicstory.jpg'] },
  { leader: 'tassadar', printedName: 'Recall', sourceFiles: ['recall.jpg'] },
  { leader: 'tassadar', printedName: 'Shield Battery', sourceFiles: ['shieldbattery.jpg'] },
  { leader: 'tassadar', printedName: 'Singularity Charge', sourceFiles: ['singularitycharge.jpg'] },
  { leader: 'tassadar', printedName: 'Stasis Field', sourceFiles: ['stasisfield.jpg'] },
  // Brood War RENAMED this design, so the two printings are separate entries rather than
  // variants of one: the catalog holds BASE_ONLY 'Summon Archon' and BROOD_WAR_ONLY 'Summon
  // Archon and Dark Archon'.
  {
    leader: 'tassadar',
    printedName: 'Summon Archon',
    sourceFiles: [],
    baseSourceFiles: ['Summon Archon.jpg'],
  },
  {
    leader: 'tassadar',
    printedName: 'Summon Archon and Dark Archon',
    sourceFiles: ['summonarchonanddarkarchon.jpg'],
  },

  // tassadar: the Brood War-only designs ------------------------------------------------- Added
  // when the catalog gained Brood War (schemaVersion 65).
  { leader: 'tassadar', printedName: 'Disruptive Web', sourceFiles: ['disruptiveweb.jpg'] },
  { leader: 'tassadar', printedName: 'Feedback', sourceFiles: ['feedback.jpg'] },
  { leader: 'tassadar', printedName: 'Khaydarin Core', sourceFiles: ['khaydarincore.jpg'] },
  { leader: 'tassadar', printedName: 'Leg Enhancements', sourceFiles: ['legenhancements.jpg'] },
  { leader: 'tassadar', printedName: 'Maelstrom', sourceFiles: ['maelstrom.jpg'] },
  { leader: 'tassadar', printedName: 'Mind Control', sourceFiles: ['mindcontrol.jpg'] },

  // --- queenofblades (zerg; source: zerg/queenofblades/cards/technology/) ---
  {
    leader: 'queenofblades',
    printedName: 'Burrow',
    sourceFiles: ['Burrow 0-5.jpg', 'Burrow 0-6.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Chitinous Plating',
    sourceFiles: ['Chitinous Plating 8-10.jpg', 'Chitinous Plating 9-9.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Consume', sourceFiles: ['Consume.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Dark Swarm',
    sourceFiles: ['Dark Swarm 1.jpg'],
    baseSourceFiles: ['Dark Swarm 1.jpg', 'Dark Swarm 2.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Ensnare', sourceFiles: ['Ensnare 1.jpg'] },
  // Combined-printing scan. Renamed by Brood War, exactly like Summon Archon above — BASE_ONLY
  // 'Guardian Aspect' vs BROOD_WAR_ONLY 'Guardian And Devourer Aspect' (the catalog capitalises
  // 'And'; the file on disk does not).
  {
    leader: 'queenofblades',
    printedName: 'Guardian Aspect',
    sourceFiles: [],
    baseSourceFiles: ['Guardian Aspect.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Guardian And Devourer Aspect',
    sourceFiles: ['Guardian and Devourer Aspect.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Improved Carapace',
    sourceFiles: ['Improved Carapace 1.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Improved Flyer Attack',
    // Base copies print 9/8 and 10/8 and have a file each. The expansion's reprint is a
    // SEPARATE catalog design spelled `Improved Flyer attack` (lowercase a) and has its own
    // entry, so nothing current resolves through this name.
    sourceFiles: [],
    baseSourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 10-8.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Metabolic Boost',
    sourceFiles: ['Metabolic Boost.jpg'],
    // Same filename in both trees, different scan.
    baseSourceFiles: ['Metabolic Boost.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Parasite', sourceFiles: ['Parasite.jpg'] },
  { leader: 'queenofblades', printedName: 'Plague', sourceFiles: ['Plague 1.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Spawn Broodling',
    sourceFiles: ['Spawn Broodling 1.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Sunken Colony', sourceFiles: ['Sunken Colony 1.jpg'] },

  // queenofblades: the Brood War-only designs -------------------------------------------------
  // Added when the catalog gained Brood War (schemaVersion 65).
  { leader: 'queenofblades', printedName: 'Gamete Meiosis', sourceFiles: ['Gamete Meiosis.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Infest Command Center',
    sourceFiles: ['Infest Command Center.jpg'],
  },
  { leader: 'queenofblades', printedName: 'Lurker Aspect', sourceFiles: ['Lurker Aspect.jpg'] },
  {
    leader: 'queenofblades',
    printedName: 'Pneumatic Carapace',
    sourceFiles: ['Pneumatized Carapace.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Improved Flyer attack',
    sourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 9-8 2.jpg'],
  },
  {
    leader: 'queenofblades',
    printedName: 'Psionic Storm and Cloaking',
    sourceFiles: ['!Psionic Storm and Cloaking 1.jpg'],
  },

  // --- theovermind (zerg; source: zerg/theovermind/cards/technology/) ---
  {
    leader: 'theovermind',
    printedName: 'Burrow',
    sourceFiles: ['Burrow 0-5.jpg', 'Burrow 0-6.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Chitinous Plating',
    sourceFiles: ['Chitinous Plating 8-10.jpg', 'Chitinous Plating 9-9.jpg'],
  },
  { leader: 'theovermind', printedName: 'Consume', sourceFiles: ['Consume.jpg'] },
  {
    leader: 'theovermind',
    printedName: 'Dark Swarm',
    sourceFiles: ['Dark Swarm 1.jpg'],
    baseSourceFiles: ['Dark Swarm 1.jpg', 'Dark Swarm 2.jpg'],
  },
  { leader: 'theovermind', printedName: 'Ensnare', sourceFiles: ['Ensnare 1.jpg'] },
  // Renamed by Brood War, exactly like Summon Archon above — BASE_ONLY 'Guardian Aspect'
  // vs BROOD_WAR_ONLY 'Guardian And Devourer Aspect' (the catalog capitalises 'And'; the
  // file on disk does not).
  {
    leader: 'theovermind',
    printedName: 'Guardian Aspect',
    sourceFiles: [],
    baseSourceFiles: ['Guardian Aspect.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Guardian And Devourer Aspect',
    sourceFiles: ['Guardian and Devourer Aspect.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Improved Carapace',
    sourceFiles: ['Improved Carapace 1.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Improved Flyer Attack',
    // Base copies print 9/8 and 10/8 and have a file each. The expansion's reprint is a
    // SEPARATE catalog design spelled `Improved Flyer attack` (lowercase a) and has its own
    // entry, so nothing current resolves through this name.
    sourceFiles: [],
    baseSourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 10-8.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Metabolic Boost',
    sourceFiles: ['Metabolic Boost.jpg'],
    // Same filename in both trees, different scan.
    baseSourceFiles: ['Metabolic Boost.jpg'],
  },
  { leader: 'theovermind', printedName: 'Parasite', sourceFiles: ['Parasite.jpg'] },
  { leader: 'theovermind', printedName: 'Plague', sourceFiles: ['Plague 1.jpg'] },
  { leader: 'theovermind', printedName: 'Spawn Broodling', sourceFiles: ['Spawn Broodling 1.jpg'] },
  { leader: 'theovermind', printedName: 'Sunken Colony', sourceFiles: ['Sunken Colony 1.jpg'] },

  // theovermind: the Brood War-only designs -------------------------------------------------
  // Added when the catalog gained Brood War (schemaVersion 65).
  { leader: 'theovermind', printedName: 'Gamete Meiosis', sourceFiles: ['Gamete Meiosis.jpg'] },
  {
    leader: 'theovermind',
    printedName: 'Infest Command Center',
    sourceFiles: ['Infest Command Center.jpg'],
  },
  { leader: 'theovermind', printedName: 'Lurker Aspect', sourceFiles: ['Lurker Aspect.jpg'] },
  {
    leader: 'theovermind',
    printedName: 'Pneumatic Carapace',
    sourceFiles: ['Pneumatized Carapace.jpg'],
  },
  {
    leader: 'theovermind',
    printedName: 'Improved Flyer attack',
    sourceFiles: ['Improved Flyer Attack 9-8.jpg', 'Improved Flyer Attack 9-8 2.jpg'],
  },
] as const

/** Brood War (and otherwise non-base-game) source filenames deliberately excluded from the table
 *  above, per leader — the other half of the exhaustiveness claim in this file's header, kept here
 *  rather than only in prose so `technologyArtManifest.test.ts` can assert "every file on disk is
 *  either claimed by an entry or listed here" mechanically. */
export const TECHNOLOGY_EXCLUDED_SOURCE_FILES: Readonly<
  Record<CombatCardLeader, readonly string[]>
> = {
  arcturusmengsk: [],
  jimraynor: [],
  aldaris: [],
  tassadar: [],
  queenofblades: [],
  theovermind: [],
}

const BY_LEADER_NAME: ReadonlyMap<string, TechnologyArtEntry> = (() => {
  const result = new Map<string, TechnologyArtEntry>()
  for (const entry of TECHNOLOGY_ART_ENTRIES)
    result.set(`${entry.leader} ${entry.printedName}`, entry)
  return result
})()

/** URL-safe slug for a printed technology name — `"Increased Carrier Capacity"` ->
 *  `"increased-carrier-capacity"`. Mirrors `eventCardArtManifest.ts`'s `eventCardArtSlug`. */
export function technologyArtSlug(printedName: string): string {
  return printedName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * The public asset path `scripts/prep-assets.mjs` copies the `copyIndex`-th printed copy of this
 * (leader, printedName) technology's art to. LEADER-keyed and always `<copy>`-suffixed
 * (1-based).
 */
export function technologyArtPath(
  leader: CombatCardLeader,
  printedName: string,
  copyIndex: number,
  variant: CardArtVariant = 'current',
): string {
  const suffix = variant === 'base' ? '-base' : ''
  return `/assets/cards/technology/${leader}/${technologyArtSlug(printedName)}${suffix}-${copyIndex + 1}.jpg`
}

/** `(leader, printedName) -> that faction's ordered source filenames, one per printed copy`, or
 *  `[]` when the pair isn't in the table (degrade, never guess). `variant: 'base'` asks for the
 *  pre-Brood-War printings instead, which most designs simply do not have. */
export function technologySourceFiles(
  leader: CombatCardLeader,
  printedName: string,
  variant: CardArtVariant = 'current',
): readonly string[] {
  const entry = BY_LEADER_NAME.get(`${leader} ${printedName}`)
  if (!entry) return []
  return (variant === 'base' ? entry.baseSourceFiles : entry.sourceFiles) ?? []
}

/**
 * `(leader, printedName, copyIndex) -> art path`, or `undefined` when the pair isn't one of the
 * verified entries or `copyIndex` is past that design's last scanned copy — degrade, never
 * guess.
 */
export function technologyArt(
  leader: CombatCardLeader,
  printedName: string,
  copyIndex = 0,
  variant: CardArtVariant = 'current',
): string | undefined {
  const files = technologySourceFiles(leader, printedName, variant)
  if (copyIndex < 0 || copyIndex >= files.length) return undefined
  return technologyArtPath(leader, printedName, copyIndex, variant)
}

/** The printed `<attack>-<health>` values a source filename carries, or `undefined` for a file
 *  with no such suffix (`Nuke.jpg`, `Bunker 2.jpg` — a plain copy number, not a value pair).
 *  Tolerates a trailing copy number after the pair (`Improved Flyer Attack 9-8 2.jpg`), which is
 *  how the upstream pack disambiguates two scans it named identically. */
export function technologyArtPrintedValues(
  sourceFile: string,
): { attack: number; health: number } | undefined {
  const match = /(?:^|\D)(\d+)-(\d+)(?:\s+\d+)?\.jpg$/i.exec(sourceFile)
  if (!match) return undefined
  return { attack: Number(match[1]), health: Number(match[2]) }
}

/** One printed copy of a design, as `projectCatalog.ts` knows it: its own printed major combat
 *  values when the card has any (a `JoinsCombatDeckAsStandard` outcome), otherwise nothing, plus
 *  the catalog `availability` that says WHICH PRINTING it is. */
export interface TechnologyCopy {
  major?: { attack: number; health: number }
  /** `'BASE_ONLY'` selects `baseSourceFiles`; anything else (including absent, i.e. a
   *  pre-schema-65 catalog) selects `sourceFiles`. See `assignTechnologyArtVariants`. */
  availability?: string
}

/**
 * Resolve one art path per printed COPY of a design — the whole-design resolver
 * `projectCatalog.ts` calls once per (faction, printedName) group, in the catalog's own `CardId`
 * order.
 * 1. **Value match.**
 * 2. **Fill in order.**
 * 3. **Share the last file.**
 *
 * Pure and total: no I/O, no store access, never throws.
 */
export function assignTechnologyArtVariants(
  leader: CombatCardLeader,
  printedName: string,
  copies: readonly TechnologyCopy[],
): (string | undefined)[] {
  const out: (string | undefined)[] = copies.map(() => undefined)

  for (const variant of ['current', 'base'] as const) {
    const want = variant === 'base'
    const indices = copies
      .map((copy, i) => ({ copy, i }))
      .filter(({ copy }) => (copy.availability === 'BASE_ONLY') === want)
    if (indices.length === 0) continue

    const files = technologySourceFiles(leader, printedName, variant)
    if (files.length === 0) continue

    const assigned: (number | undefined)[] = indices.map(() => undefined)
    const taken = new Set<number>()

    indices.forEach(({ copy }, k) => {
      if (!copy.major) return
      for (let f = 0; f < files.length; f++) {
        if (taken.has(f)) continue
        const printed = technologyArtPrintedValues(files[f])
        if (
          printed &&
          printed.attack === copy.major.attack &&
          printed.health === copy.major.health
        ) {
          assigned[k] = f
          taken.add(f)
          return
        }
      }
    })

    let next = 0
    indices.forEach((_, k) => {
      if (assigned[k] !== undefined) return
      while (next < files.length && taken.has(next)) next++
      if (next < files.length) {
        assigned[k] = next
        taken.add(next)
      } else {
        assigned[k] = files.length - 1
      }
    })

    indices.forEach(({ i }, k) => {
      const f = assigned[k]
      out[i] = f === undefined ? undefined : technologyArtPath(leader, printedName, f, variant)
    })
  }

  return out
}

// --- source-tree location (single source of truth for scripts/prep-assets.mjs AND the on-disk
// cross-check test, technologyArtManifest.test.ts — mirrors cardArtManifest.ts's own
// COMBAT_CARD_SOURCE_DIR/combatCardSourceFile precedent) ---

/** `<race>/<leader>/cards/technology` under `../assets/main/`, for that leader's OWN directory. */
export function technologySourceDir(leader: CombatCardLeader): string {
  return `${COMBAT_CARD_SOURCE_DIR[leader]}/cards/technology`
}

/** Where a `baseSourceFiles` entry lives — the replaced-base directory, which is NOT under
 *  `main/` at all. Shared with the combat cards, so the leader-to-colour mapping is recorded once
 *  (see `COMBAT_CARD_BASE_SOURCE_DIR`'s own comment for how it was established). */
export function technologyBaseSourceDir(leader: CombatCardLeader): string {
  return COMBAT_CARD_BASE_SOURCE_DIR[leader]
}

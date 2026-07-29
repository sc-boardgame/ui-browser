import { describe, it, expect } from 'vitest'
import {
  availableBuildTracks,
  buildUnitRoster,
  inventoryUnitDraggability,
  TECHNOLOGY_UNLOCK_GROUP,
} from './buildAvailability'
import type { BuildingTrack, UnitDef } from '../../engine/types'
import { unitDefId } from '../../engine/types'

// A three-track fixture mirroring the real shape: FIRST has 3 levels (Barracks-style), SECOND has
// 2 (a Queen's-Nest/Robotics-Bay-style short track), THIRD has 3 — deliberately independent of the
// mock/live catalogs, this module only cares about the `BuildingTrack[]` shape.
const tracks: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [
      { unitDefId: unitDefId('marine'), name: 'Marine', cost: { crystal: 0, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('firebat'), name: 'Firebat', cost: { crystal: 1, gas: 1 }, level: 2 },
      { unitDefId: unitDefId('ghost'), name: 'Ghost', cost: { crystal: 1, gas: 0 }, level: 3 },
    ],
  },
  {
    track: 'SECOND',
    buildingName: "Queen's Nest",
    units: [
      { unitDefId: unitDefId('queen'), name: 'Queen', cost: { crystal: 0, gas: 1 }, level: 1 },
      { unitDefId: unitDefId('defiler'), name: 'Defiler', cost: { crystal: 0, gas: 2 }, level: 2 },
    ],
  },
  {
    track: 'THIRD',
    buildingName: 'Starport',
    units: [
      { unitDefId: unitDefId('wraith'), name: 'Wraith', cost: { crystal: 1, gas: 1 }, level: 1 },
      { unitDefId: unitDefId('sciencevessel'), name: 'Science Vessel', cost: { crystal: 1, gas: 1 }, level: 2 },
      { unitDefId: unitDefId('battlecruiser'), name: 'Battlecruiser', cost: { crystal: 1, gas: 1 }, level: 3 },
    ],
  },
]

describe('availableBuildTracks', () => {
  it('a level-1 building sees only the level-1 unit, not the whole track', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1 })
    const barracks = result.find((t) => t.track === 'FIRST')!
    expect(barracks.units.map((u) => u.name)).toEqual(['Marine'])
  })

  it('an unbuilt track (absent from buildingLevels) shows zero units — never presented as level 3', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1 })
    const factory = result.find((t) => t.track === 'SECOND')!
    const starport = result.find((t) => t.track === 'THIRD')!
    expect(factory.units).toEqual([])
    expect(starport.units).toEqual([])
  })

  it('an explicit level 0 behaves identically to an absent entry', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1, SECOND: 0 })
    expect(result.find((t) => t.track === 'SECOND')!.units).toEqual([])
  })

  it('a fully-built track (level 3) shows every unit', () => {
    const result = availableBuildTracks(tracks, { FIRST: 3 })
    expect(result.find((t) => t.track === 'FIRST')!.units.map((u) => u.name)).toEqual([
      'Marine',
      'Firebat',
      'Ghost',
    ])
  })

  it('a mid-level build (level 2) unlocks levels 1 and 2 only, on a track capped at 2', () => {
    const result = availableBuildTracks(tracks, { SECOND: 2 })
    expect(result.find((t) => t.track === 'SECOND')!.units.map((u) => u.name)).toEqual(['Queen', 'Defiler'])
  })

  it('every track keeps its own track id and buildingName regardless of built level', () => {
    const result = availableBuildTracks(tracks, {})
    expect(result.map((t) => ({ track: t.track, buildingName: t.buildingName }))).toEqual([
      { track: 'FIRST', buildingName: 'Barracks' },
      { track: 'SECOND', buildingName: "Queen's Nest" },
      { track: 'THIRD', buildingName: 'Starport' },
    ])
  })

  it('an empty buildingLevels map (brand-new player, nothing built yet) shows zero units everywhere', () => {
    const result = availableBuildTracks(tracks, {})
    expect(result.every((t) => t.units.length === 0)).toBe(true)
  })

  it('does not mutate the input tracks array or its unit arrays', () => {
    const before = JSON.parse(JSON.stringify(tracks))
    availableBuildTracks(tracks, { FIRST: 1, SECOND: 2, THIRD: 3 })
    expect(tracks).toEqual(before)
  })

  it('degrades an empty tracks list to an empty result rather than throwing', () => {
    expect(availableBuildTracks([], { FIRST: 3 })).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Iteration 6, Stream J3 (doc `.../iteration6/12-inventory-overlay.md` §3, milestone M20) — the
// Inventory Units page's roster CLASSIFICATION, alongside (never replacing) the filter above.
// ─────────────────────────────────────────────────────────────────────────────────────────────

/** The two REAL units with no unlocking building at all (`BLG-BG-070`/`080`) — the ids the engine's
 *  own `ConstructionQuery.unitTypeUnlocked` falls through to a technology check for, and the ids
 *  `projectView.ts` projects onto `LocalPlayerState.technologyUnlockedUnits`. Named here rather
 *  than parameterized so a failure says WHICH unit broke. */
const GUARDIAN = unitDefId('zerg_guardian')
const ARCHON = unitDefId('protoss_archon')

/** A Zerg-shaped roster: Guardian is deliberately in NONE of these tracks, because in the real
 *  projected catalog it is in none — `projectBuildTracks` walks `BuildingDef.unlocksUnit`, and no
 *  building names it. */
const zergTracks: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Spawning Pool',
    units: [
      { unitDefId: unitDefId('zerg_zergling'), name: 'Zergling', cost: { crystal: 1, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('zerg_hydralisk'), name: 'Hydralisk', cost: { crystal: 1, gas: 1 }, level: 2 },
    ],
  },
  {
    track: 'THIRD',
    buildingName: 'Spire',
    units: [
      { unitDefId: unitDefId('zerg_mutalisk'), name: 'Mutalisk', cost: { crystal: 1, gas: 1 }, level: 1 },
    ],
  },
]

const unitNames: Record<string, UnitDef> = {
  [GUARDIAN]: { id: GUARDIAN, name: 'Guardian' },
  [ARCHON]: { id: ARCHON, name: 'Archon' },
}

describe('buildUnitRoster — the FULL roster, never a filtered one (doc 12 §1.1/§3.2)', () => {
  it('keeps every unit of every track regardless of built level, with an `unlocked` flag each', () => {
    const roster = buildUnitRoster(tracks, { FIRST: 1 })

    expect(roster.map((g) => g.heading)).toEqual(['Barracks', "Queen's Nest", 'Starport'])
    expect(roster.map((g) => g.units.map((u) => u.name))).toEqual([
      ['Marine', 'Firebat', 'Ghost'],
      ['Queen', 'Defiler'],
      ['Wraith', 'Science Vessel', 'Battlecruiser'],
    ])
  })

  it('drops NO unit even with nothing built at all — the whole point of the page', () => {
    const roster = buildUnitRoster(tracks, {})
    expect(roster.flatMap((g) => g.units)).toHaveLength(8)
    expect(roster.every((g) => g.units.every((u) => !u.unlocked))).toBe(true)
  })

  it('groups by the unlocking BUILDING, keyed by its own track id', () => {
    expect(buildUnitRoster(tracks, {}).map((g) => g.key)).toEqual(['FIRST', 'SECOND', 'THIRD'])
  })

  it('keeps a track that unlocks no units at all, as an empty section rather than dropping it', () => {
    const empty: BuildingTrack[] = [{ track: 'SECOND', buildingName: 'Robotics Bay', units: [] }]
    expect(buildUnitRoster(empty, { SECOND: 3 })).toEqual([
      { key: 'SECOND', heading: 'Robotics Bay', units: [] },
    ])
  })

  it('carries each unit`s printed catalog cost and level straight through, unmodified', () => {
    const firebat = buildUnitRoster(tracks, { FIRST: 3 })[0]!.units[1]!
    expect(firebat).toMatchObject({ name: 'Firebat', cost: { crystal: 1, gas: 1 }, level: 2 })
  })

  it('degrades an empty tracks list to an empty roster rather than throwing', () => {
    expect(buildUnitRoster([], { FIRST: 3 })).toEqual([])
  })

  it('does not mutate the input tracks array or its unit arrays', () => {
    const before = JSON.parse(JSON.stringify(tracks))
    buildUnitRoster(tracks, { FIRST: 1, SECOND: 2, THIRD: 3 }, [GUARDIAN], unitNames)
    expect(tracks).toEqual(before)
  })
})

describe('buildUnitRoster — path 1 of the unlock rule: the building level (doc 12 §3.2)', () => {
  const names = (levels: Parameters<typeof buildUnitRoster>[1], want: boolean) =>
    buildUnitRoster(tracks, levels)
      .flatMap((g) => g.units)
      .filter((u) => u.unlocked === want)
      .map((u) => u.name)

  it('a unit at or below the built level is unlocked; one above it is locked', () => {
    expect(names({ FIRST: 2 }, true)).toEqual(['Marine', 'Firebat'])
    expect(names({ FIRST: 2 }, false)).toContain('Ghost')
  })

  it('an unbuilt track (absent from buildingLevels) locks every one of its units', () => {
    expect(names({ FIRST: 3 }, true)).toEqual(['Marine', 'Firebat', 'Ghost'])
    expect(names({ FIRST: 3 }, false)).toEqual([
      'Queen',
      'Defiler',
      'Wraith',
      'Science Vessel',
      'Battlecruiser',
    ])
  })

  it('an explicit level 0 behaves identically to an absent entry', () => {
    expect(names({ SECOND: 0 }, true)).toEqual([])
  })
})

describe('buildUnitRoster — the locked hint is PRINTED CATALOG INFO, never a legality verdict', () => {
  it('a locked unit carries "Requires <building> <level>", naming its own track and level', () => {
    const roster = buildUnitRoster(tracks, { FIRST: 1 })
    expect(roster[0]!.units.map((u) => u.requires)).toEqual([
      undefined,
      'Requires Barracks 2',
      'Requires Barracks 3',
    ])
    expect(roster[2]!.units[0]!.requires).toBe('Requires Starport 1')
  })

  it('an UNLOCKED unit carries no hint at all — there is nothing honest left to say', () => {
    const marine = buildUnitRoster(tracks, { FIRST: 3 })[0]!.units[0]!
    expect(marine.unlocked).toBe(true)
    expect(marine.requires).toBeUndefined()
  })
})

/**
 * Doc 12 §3.3's documented correctness trap, and the reason `LocalPlayerState.technologyUnlockedUnits`
 * exists at all. Zerg Guardian and Protoss Archon appear in NO `BuildingDef.unlocksUnit` — the
 * engine's own `ConstructionQuery.unitTypeUnlocked` falls through to `technologyUnlockFor` over
 * `Player.playAreaTechnologies` for exactly these two. A rule that compares only building levels
 * gets them wrong, plausibly, in every Zerg and Protoss game. Both are tested BY NAME.
 */
describe('buildUnitRoster — path 2 of the unlock rule: the technology unlock (doc 12 §3.3)', () => {
  it('surfaces Zerg GUARDIAN, unlocked, even though no track in the roster contains it', () => {
    const roster = buildUnitRoster(zergTracks, { FIRST: 2, THIRD: 1 }, [GUARDIAN], unitNames)
    const group = roster.find((g) => g.key === TECHNOLOGY_UNLOCK_GROUP)!

    expect(group.heading).toBe('Technology')
    expect(group.units).toEqual([
      { unitDefId: GUARDIAN, name: 'Guardian', unlocked: true },
    ])
  })

  it('surfaces Protoss ARCHON the same way, and both together when both technologies are in play', () => {
    const roster = buildUnitRoster(zergTracks, {}, [ARCHON], unitNames)
    expect(roster.at(-1)!.units.map((u) => u.name)).toEqual(['Archon'])

    const both = buildUnitRoster(zergTracks, {}, [GUARDIAN, ARCHON], unitNames)
    expect(both.at(-1)!.units.map((u) => u.name)).toEqual(['Guardian', 'Archon'])
  })

  it('the technology group sits AFTER every building group, never displacing one', () => {
    const roster = buildUnitRoster(zergTracks, {}, [GUARDIAN], unitNames)
    expect(roster.map((g) => g.key)).toEqual(['FIRST', 'THIRD', TECHNOLOGY_UNLOCK_GROUP])
  })

  /** The negative that makes the two above mean something: this is EXACTLY what a building-level-
   *  only rule produces — Guardian and Archon nowhere on the page, in every game. */
  it('without the technology-unlocked set, GUARDIAN and ARCHON appear nowhere in the roster', () => {
    const roster = buildUnitRoster(zergTracks, { FIRST: 3, SECOND: 3, THIRD: 3 })
    const ids = roster.flatMap((g) => g.units.map((u) => u.unitDefId))
    expect(ids).not.toContain(GUARDIAN)
    expect(ids).not.toContain(ARCHON)
    expect(roster.some((g) => g.key === TECHNOLOGY_UNLOCK_GROUP)).toBe(false)
  })

  it('adds no technology group when the player owns no unit-unlocking technology', () => {
    expect(buildUnitRoster(zergTracks, {}, [], unitNames).map((g) => g.key)).toEqual(['FIRST', 'THIRD'])
    expect(buildUnitRoster(zergTracks, {}, undefined, unitNames).map((g) => g.key)).toEqual(['FIRST', 'THIRD'])
  })

  /** The OTHER half of "both paths": a technology unlock also has to win over a building level the
   *  player has not reached, for a unit that IS in a track. Path 1 alone would call this locked. */
  it('a technology unlock overrides an unmet building level for a unit that IS in a track', () => {
    const roster = buildUnitRoster(tracks, {}, [unitDefId('battlecruiser')])
    const starport = roster.find((g) => g.key === 'THIRD')!

    expect(starport.units.map((u) => [u.name, u.unlocked])).toEqual([
      ['Wraith', false],
      ['Science Vessel', false],
      ['Battlecruiser', true], // level 3, Starport unbuilt — unlocked by path 2 only
    ])
    expect(starport.units[2]!.requires).toBeUndefined()
    // …and it is NOT duplicated into a technology group, because a track already carries it.
    expect(roster.some((g) => g.key === TECHNOLOGY_UNLOCK_GROUP)).toBe(false)
  })

  it('labels a technology-unlocked unit the catalog names no printed name for by its raw wire id', () => {
    const roster = buildUnitRoster(zergTracks, {}, [GUARDIAN])
    expect(roster.at(-1)!.units[0]).toEqual({ unitDefId: GUARDIAN, name: 'zerg_guardian', unlocked: true })
  })

  it('carries NO cost for a technology-unlocked unit rather than inventing a 0/0 one', () => {
    const guardian = buildUnitRoster(zergTracks, {}, [GUARDIAN], unitNames).at(-1)!.units[0]!
    expect(guardian.cost).toBeUndefined()
    expect(guardian.level).toBeUndefined()
  })
})

/**
 * Doc 12 §1.1.1, pinned as the decision most likely to be "fixed" back into a `legal` gate. The
 * predicate's SIGNATURE is half the test: there is no `legal`/`buildableNow` parameter to pass, so
 * a future edit that consults `legal` here cannot be a one-line change — it has to widen the
 * signature, which shows up in review.
 */
describe('inventoryUnitDraggability — locked withholds the drag; `legal` never does (doc 12 §1.1.1)', () => {
  it('an unlocked tile is draggable — unconditionally, with no legal command anywhere', () => {
    expect(inventoryUnitDraggability({ unlocked: true })).toEqual({ draggable: true })
  })

  it('a LOCKED tile is not draggable — the one structural case (doc 12 §3.3)', () => {
    expect(inventoryUnitDraggability({ unlocked: false })).toEqual({ draggable: false })
  })

  it('takes exactly one argument key: there is nothing about `legal` it could consult', () => {
    expect(inventoryUnitDraggability.length).toBe(1)
    const roster = buildUnitRoster(tracks, { FIRST: 2 })
    expect(roster[0]!.units.map((u) => inventoryUnitDraggability({ unlocked: u.unlocked }).draggable)).toEqual([
      true,
      true,
      false,
    ])
  })
})

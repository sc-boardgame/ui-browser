/**
 * Regression test for a live-verified bug: `projectCatalog` used to emit a unit's id in TWO
 * DIFFERENT spaces depending which part of the `Catalog` you asked —
 *
 *   - `Catalog.units` (keyed by `unitDefId(u.id)`, the RAW wire id straight off
 *     `catalog.raw.units`, e.g. `'terran_marine'`) — the SAME construction
 *     `projectView.ts`'s `localPlayer.buildableUnits` uses (`(catalog.raw.units ?? [])
 *     .filter(...).map((u) => unitDefId(u.id))`), and the space the wire `BuildUnit.unit` /
 *     `legal-commands` actually carry.
 *   - `BuildingTrack.units[].unitDefId` (previously `unitDefId(wireUnitTypeToDefId(unit.id))`,
 *     the STRIPPED model-registry id, e.g. `'marine'`).
 *
 * Silently disagreeing id spaces is exactly what made the parking-space -> map placement
 * gesture dead: a `PlacedItem` copied from a `BuildingTrack` unit carried the stripped id, but
 * `useBuildableNow`/`matchBuildUnitDrop` compare against the wire's raw id, so the legality gate
 * and the drop-target match never fired. The fix threads the RAW wire id through the whole
 * cart/placement path and strips ONLY at the point of 3D-model lookup (`buildModels.tsx`'s
 * `ModelView`, via `wireUnitTypeToDefId`) — this test pins the two spaces to be identical for the
 * same underlying unit, so a future change can't quietly re-diverge them.
 */
import { describe, it, expect } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import { unitDefId } from '../../engine/types'
import { projectCatalog } from './projectCatalog'

/** A minimal but real `CatalogIndex`: one unit, unlocked by one FIRST-track building — just
 *  enough to exercise both `Catalog.units` and `BuildingTrack.units[].unitDefId` for the exact
 *  same wire unit id, `terran_marine`. */
function minimalCatalog(): CatalogIndex {
  const raw: CatalogJson = {
    schemaVersion: 65,
    cards: [],
    units: [
      {
        id: 'terran_marine',
        race: 'TERRAN',
        printedName: 'Marine',
        cost: { mineral: 0, gas: 0 },
        componentCount: 1,
        type: 'GROUND',
        canTargetGround: true,
        canTargetFlying: false,
        supportValue: 0,
        assist: false,
        // schemaVersion 36: always present; `[]` — Marine isn't Terran's Science Vessel.
        abilities: [],
        availability: 'BOTH',
      },
    ],
    planets: [],
    buildings: [
      {
        id: 'terran_first_1',
        race: 'TERRAN',
        printedName: 'Barracks',
        level: 1,
        cost: { mineral: 1, gas: 0 },
        unlocksUnits: ['terran_marine'],
        track: 'FIRST',
        availability: 'BOTH',
      },
    ],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    factionSheets: [],
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

describe('unit-def id space consistency (live projection)', () => {
  it('Catalog.units and BuildingTrack.units[].unitDefId agree, for the same unit, on the RAW wire id', () => {
    const projected = projectCatalog(minimalCatalog(), false)

    // Catalog.units — the same {filter+map unitDefId(u.id)} construction `buildableUnits` uses.
    const catalogUnitIds = Object.keys(projected.units)
    expect(catalogUnitIds).toEqual([unitDefId('terran_marine')])

    // BuildingTrack.units[].unitDefId — must be the SAME string, not the stripped model id.
    const barracks = projected.buildTracks.terran.find((t) => t.track === 'FIRST')
    expect(barracks?.units).toEqual([
      { unitDefId: unitDefId('terran_marine'), name: 'Marine', cost: { crystal: 0, gas: 0 }, level: 1 },
    ])

    // The actual contract: whatever id names this unit in Catalog.units (and hence in
    // buildableUnits/legal-commands' wire space) is EXACTLY the id a BuildableUnitDef carries
    // forward into PlacedItem/placementDrag — no silent re-encoding between the two.
    expect(barracks!.units[0]!.unitDefId).toBe(catalogUnitIds[0])
  })
})

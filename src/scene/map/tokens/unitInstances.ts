/**
 * Pure helper (three-independent, unit-tested) that expands a planet-area's `UnitGroup[]`
 * into a flat list of individual unit INSTANCES — one entry per unit, `count` entries per
 * group — so `UnitGroupTokens` can render one `<UnitModel>` per unit instead of one model +
 * a count label per group. Order is preserved: a group's `count` instances are emitted
 * contiguously, in group order, so `clusterOffsets(instances.length, step)` lays them out
 * deterministically.
 */
import type { PlayerId, UnitGroup } from '../../../engine/types'

export interface UnitInstance {
  /** The originating group's id — drag interaction stays at group granularity, so every
   *  instance of a dragged group is looked up (and hidden/shown) via this. */
  groupId: string
  ownerId: PlayerId
  unitDefId: UnitGroup['unitDefId']
  /** Copied from `UnitGroup.hero` — draws the figure on its owner's hero token. */
  hero?: boolean
  /** Copied from `UnitGroup.mindControlledBy` — draws the controller's mind-control marker. */
  mindControlledBy?: UnitGroup['mindControlledBy']
  /** Copied from `UnitGroup.item` — draws the scenario item above the figure. */
  item?: UnitGroup['item']
  /**
   * 0-based position of this unit WITHIN ITS OWN GROUP — the index into
   * `ProjectionIndex.unitsByGroup.get(groupId)`, which `projectView.ts` emits in the same
   * deterministic (type, index) order this function preserves. Not the index in the returned
   * flat list: that interleaves groups.
   */
  indexInGroup: number
}

/** Expands `groups` into one `UnitInstance` per unit (a group with `count: 3` yields 3
 *  instances; `count: 0` yields none; multiple groups' instances concatenate in order). */
export function expandUnitInstances(groups: UnitGroup[]): UnitInstance[] {
  const out: UnitInstance[] = []
  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      out.push({
        groupId: g.id,
        ownerId: g.ownerId,
        unitDefId: g.unitDefId,
        indexInGroup: i,
        ...(g.hero ? { hero: true } : {}),
        ...(g.mindControlledBy ? { mindControlledBy: g.mindControlledBy } : {}),
        ...(g.item ? { item: g.item } : {}),
      })
    }
  }
  return out
}

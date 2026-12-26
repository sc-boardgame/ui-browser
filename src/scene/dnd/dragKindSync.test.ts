/**
 * Guards the hand-sync between `scene/dnd/types.ts`'s `DragKind` and its mirror in
 * `state/uiStore.ts`. Both files' own module headers say the two unions are kept in sync BY HAND
 * because `state/uiStore.ts` is deliberately kept "three-independent" (no `three`/scene import)
 * — nothing in the type system enforces that they agree, so a future entry appended to one and
 * forgotten in the other would silently compile.
 */
import { describe, expect, it } from 'vitest'
import type { DragKind as SceneDragKind } from './types'
import type { DragKind as UiStoreDragKind } from '../../state/uiStore'

// Exhaustive by construction: missing or extra keys fail `tsc`, not just this test.
//
// Five 'setup*' members added together, on both sides, in one commit — see scene/dnd/types.ts's
// own DragKind doc comment for why all five land now even though only 'setupPlanet'/'setupBase'
// have a producing drag yet.
const SCENE_DRAG_KINDS: Record<SceneDragKind, true> = {
  unitGroup: true,
  order: true,
  card: true,
  routeMarker: true,
  buildUnit: true,
  base: true,
  setupPlanet: true,
  setupBase: true,
  setupZAxis: true,
  setupUnit: true,
  setupTransport: true,
  // The seventh DOM→scene drop — an Event card's unit gift. Added on BOTH sides in one commit,
  // which is the entire point of this file.
  grantedUnit: true,
  // The eighth — an Event card's TRANSPORT gift, one command over. Added on BOTH sides in this
  // same commit, same reason.
  grantedTransport: true,
  heldUnits: true,
  installation: true,
  hero: true,
  conquestPointToken: true,
  defendOrder: true,
}

const UI_STORE_DRAG_KINDS: Record<UiStoreDragKind, true> = {
  unitGroup: true,
  order: true,
  card: true,
  routeMarker: true,
  buildUnit: true,
  base: true,
  setupPlanet: true,
  setupBase: true,
  setupZAxis: true,
  setupUnit: true,
  setupTransport: true,
  grantedUnit: true,
  grantedTransport: true,
  heldUnits: true,
  installation: true,
  hero: true,
  conquestPointToken: true,
  defendOrder: true,
}

describe('DragKind — scene/dnd/types.ts and state/uiStore.ts stay hand-synced (doc 04 §5)', () => {
  it('both unions list exactly the same members', () => {
    const sceneKinds = Object.keys(SCENE_DRAG_KINDS).sort()
    const uiStoreKinds = Object.keys(UI_STORE_DRAG_KINDS).sort()
    expect(uiStoreKinds).toEqual(sceneKinds)
  })

  it('includes the Iteration 6 addition, base, on both sides', () => {
    expect(Object.keys(SCENE_DRAG_KINDS)).toContain('base')
    expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain('base')
  })

  it('includes the Iteration 7 Setup additions on both sides', () => {
    for (const kind of ['setupPlanet', 'setupBase', 'setupZAxis', 'setupUnit', 'setupTransport']) {
      expect(Object.keys(SCENE_DRAG_KINDS)).toContain(kind)
      expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain(kind)
    }
  })

  // The Event card unit gift's DOM→scene drop.
  it('includes the Iteration 11 granted-unit addition on both sides', () => {
    expect(Object.keys(SCENE_DRAG_KINDS)).toContain('grantedUnit')
    expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain('grantedUnit')
  })

  // The Event card TRANSPORT gift's DOM→scene drop — 'grantedUnit''s own sibling, one command
  // over. Named explicitly for the same reason the row above it is.
  it('includes the Iteration 12 granted-transport addition on both sides', () => {
    expect(Object.keys(SCENE_DRAG_KINDS)).toContain('grantedTransport')
    expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain('grantedTransport')
  })
})

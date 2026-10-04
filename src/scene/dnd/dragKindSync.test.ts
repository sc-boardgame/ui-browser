/**
 * Guards the hand-sync between `scene/dnd/types.ts`'s `DragKind` and its mirror in
 * `state/uiStore.ts` (Iteration 6, Stream C, doc 04 §5's third named load-bearing test — the
 * other two, the `memberIndex` fallback and the retreat collapse, belong to Streams A/B). Both
 * files' own module headers say the two unions are kept in sync BY HAND because `state/uiStore.ts`
 * is deliberately kept "three-independent" (no `three`/scene import) — nothing in the type system
 * enforces that they agree, so a future entry appended to one and forgotten in the other would
 * silently compile.
 *
 * The two `Record<DragKind, true>` object literals below are what actually catches that: if
 * either `DragKind` union gains or loses a member, the CORRESPONDING literal fails to compile
 * (TypeScript enforces a `Record<K, V>` literal is neither missing a key nor carrying an excess
 * one) — so keeping this file green already forces both literals to track their own type exactly.
 * `Object.keys(...)` then turns each literal into the actual runtime member list, and the test
 * below is the one thing the type system CAN'T do on its own: prove the two lists — sourced from
 * two independently-maintained literals — are the same SET. A test is cheaper than the next drift.
 */
import { describe, expect, it } from 'vitest'
import type { DragKind as SceneDragKind } from './types'
import type { DragKind as UiStoreDragKind } from '../../state/uiStore'

// Exhaustive by construction (see header): missing or extra keys fail `tsc`, not just this test.
// [Iteration 7, Stream B, doc 03 §2] Five 'setup*' members added together, on both sides, in one
// commit — see scene/dnd/types.ts's own DragKind doc comment for why all five land now even
// though only 'setupPlanet'/'setupBase' have a producing drag yet.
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
  // [Iteration 11, M7] The seventh DOM→scene drop — an Event card's unit gift. Added on BOTH
  // sides in one commit, which is the entire point of this file.
  grantedUnit: true,
  // [Iteration 12, M9] The eighth — an Event card's TRANSPORT gift, one command over. Added on
  // BOTH sides in this same commit, same reason.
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

  // [Iteration 11, M7 — 05-testing.md §2.5, a named load-bearing assertion] The Event card unit
  // gift's DOM→scene drop. Named explicitly (rather than left to the set comparison above) for the
  // same reason the two rows above it are: a milestone that adds a kind to only ONE union would
  // still fail the set comparison, but this row says WHICH addition was expected.
  it('includes the Iteration 11 granted-unit addition on both sides', () => {
    expect(Object.keys(SCENE_DRAG_KINDS)).toContain('grantedUnit')
    expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain('grantedUnit')
  })

  // [Iteration 12, M9] The Event card TRANSPORT gift's DOM→scene drop — 'grantedUnit''s own
  // sibling, one command over. Named explicitly for the same reason the row above it is.
  it('includes the Iteration 12 granted-transport addition on both sides', () => {
    expect(Object.keys(SCENE_DRAG_KINDS)).toContain('grantedTransport')
    expect(Object.keys(UI_STORE_DRAG_KINDS)).toContain('grantedTransport')
  })
})

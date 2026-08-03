/**
 * combatPan.test — the colocated test doc 07 §4/§5 asks for: clamping, key steps, drag deltas, and
 * the degenerate `panLimit === 0` case, all as pure-function assertions (no DOM, no canvas).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PAN_KEY_STEP,
  getCombatPanLimit,
  getCombatPanX,
  panXAfterDrag,
  panXAfterKey,
  setCombatPanLimit,
  setCombatPanX,
} from './combatPan'

beforeEach(() => {
  // Reset the module's refs to a known state — the same "just set it back" convention the repo's
  // other module-level refs rely on (`setSetupPlacementGround(null)` etc.), since there is no
  // React lifecycle here to unmount between tests.
  setCombatPanLimit(0)
  setCombatPanX(0)
})

describe('setCombatPanLimit / getCombatPanLimit', () => {
  it('stores a positive limit verbatim', () => {
    setCombatPanLimit(3.5)
    expect(getCombatPanLimit()).toBe(3.5)
  })

  it('collapses a non-positive or non-finite limit to 0', () => {
    for (const bad of [0, -1, NaN, Infinity, -Infinity]) {
      setCombatPanLimit(bad)
      expect(getCombatPanLimit()).toBe(0)
    }
  })

  it('re-clamps the existing panX when the limit shrinks below it', () => {
    setCombatPanLimit(5)
    setCombatPanX(4)
    expect(getCombatPanX()).toBe(4)
    setCombatPanLimit(2) // the widest row lost a supporter mid-battle (doc 03 §5.1, D.4)
    expect(getCombatPanX()).toBe(2)
  })

  it('collapsing the limit to 0 re-centres panX to 0', () => {
    setCombatPanLimit(5)
    setCombatPanX(5)
    setCombatPanLimit(0)
    expect(getCombatPanX()).toBe(0)
  })

  it('growing the limit does not itself move an unrelated panX', () => {
    setCombatPanLimit(2)
    setCombatPanX(1)
    setCombatPanLimit(10)
    expect(getCombatPanX()).toBe(1)
  })
})

describe('setCombatPanX / getCombatPanX — clamped to ±the current limit', () => {
  it('passes a value inside the range through unchanged', () => {
    setCombatPanLimit(4)
    setCombatPanX(1.5)
    expect(getCombatPanX()).toBe(1.5)
  })

  it('clamps a value past the positive edge', () => {
    setCombatPanLimit(4)
    setCombatPanX(100)
    expect(getCombatPanX()).toBe(4)
  })

  it('clamps a value past the negative edge', () => {
    setCombatPanLimit(4)
    setCombatPanX(-100)
    expect(getCombatPanX()).toBe(-4)
  })

  it('the degenerate limit === 0 case: every value collapses to 0, both directions', () => {
    setCombatPanLimit(0)
    setCombatPanX(5)
    expect(getCombatPanX()).toBe(0)
    setCombatPanX(-5)
    expect(getCombatPanX()).toBe(0)
  })

  it('a non-finite input degrades to 0 rather than propagating NaN', () => {
    setCombatPanLimit(4)
    setCombatPanX(NaN)
    expect(getCombatPanX()).toBe(0)
  })
})

describe('panXAfterKey — pure, no store', () => {
  it('→ (direction +1) nudges by PAN_KEY_STEP', () => {
    expect(panXAfterKey(0, 1, 4)).toBe(PAN_KEY_STEP)
  })

  it('← (direction -1) nudges by -PAN_KEY_STEP', () => {
    expect(panXAfterKey(0, -1, 4)).toBe(-PAN_KEY_STEP)
  })

  it('clamps at the positive edge', () => {
    expect(panXAfterKey(4, 1, 4)).toBe(4)
  })

  it('clamps at the negative edge', () => {
    expect(panXAfterKey(-4, -1, 4)).toBe(-4)
  })

  it('degenerate limit 0: every key press stays at 0', () => {
    expect(panXAfterKey(0, 1, 0)).toBe(0)
    expect(panXAfterKey(0, -1, 0)).toBe(0)
  })

  it('a non-finite current degrades to 0 before stepping', () => {
    expect(panXAfterKey(NaN, 1, 4)).toBe(PAN_KEY_STEP)
  })
})

describe('panXAfterDrag — pure, no store', () => {
  it('a drag across the full track sweeps the full ±limit range', () => {
    // trackWidthPx spans the whole [-limit, limit] range by definition (this file's header).
    expect(panXAfterDrag(0, 200, 200, 5)).toBeCloseTo(5, 10)
    expect(panXAfterDrag(0, -200, 200, 5)).toBeCloseTo(-5, 10)
  })

  it('dragging from centre by half the track width reaches the edge (centre = 50% of the full ±limit span)', () => {
    expect(panXAfterDrag(0, 100, 200, 5)).toBeCloseTo(5, 10)
  })

  it('a quarter-track drag from centre reaches half the limit', () => {
    expect(panXAfterDrag(0, 50, 200, 5)).toBeCloseTo(2.5, 10)
  })

  it('accumulates onto a non-zero startPanX rather than resetting it', () => {
    expect(panXAfterDrag(2, 50, 200, 5)).toBeCloseTo(2 + 2.5, 10)
  })

  it('clamps past either edge of an over-long drag', () => {
    expect(panXAfterDrag(0, 10_000, 200, 5)).toBe(5)
    expect(panXAfterDrag(0, -10_000, 200, 5)).toBe(-5)
  })

  it('degenerate limit 0: any drag stays at 0', () => {
    expect(panXAfterDrag(0, 50, 200, 0)).toBe(0)
  })

  it('degenerate trackWidthPx (0, negative, or non-finite) returns startPanX unmoved (clamped)', () => {
    expect(panXAfterDrag(1, 50, 0, 5)).toBe(1)
    expect(panXAfterDrag(1, 50, -10, 5)).toBe(1)
    expect(panXAfterDrag(1, 50, NaN, 5)).toBe(1)
    // still clamps the pass-through startPanX against the limit
    expect(panXAfterDrag(100, 50, 0, 5)).toBe(5)
  })

  it('a non-finite deltaClientX degrades to 0 movement', () => {
    expect(panXAfterDrag(1, NaN, 200, 5)).toBe(1)
  })
})

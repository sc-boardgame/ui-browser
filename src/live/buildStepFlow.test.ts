import { describe, expect, it, vi } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { buildPageForStep, handleBuildStepChange } from './buildStepFlow'

const order = (owner: string, index: number) => ({ owner, type: 'BUILD' as const, special: false, index })

/** Mirrors `commandBridge.test.ts`'s `wireViewWithBuildFrame` — a minimal wire view carrying only
 *  what `topFrame`/`buildPageForStep` read. `viewer` defaults to `'p1'`, matching `buildFrame`'s
 *  own default `order('p1', 0)` — every pre-existing test in this file models "my own frame,"
 *  which the new `order.owner` guard (this module's header) must leave unaffected. */
function wireViewWithFrame(
  frame: Record<string, unknown> | undefined,
  viewer = 'p1',
): WirePlayerView {
  const stack = frame ? [frame] : []
  return { player: viewer, state: { flow: { stack } } } as unknown as WirePlayerView
}

function buildFrame(step: string, over: Record<string, unknown> = {}) {
  return {
    '@kind': 'BuildFrame',
    step,
    order: order('p1', 0),
    planet: 'tarsonis',
    unitsBuilt: 0,
    baseBuilt: false,
    buildingPurchased: false,
    modulePurchased: false,
    specialDiscountUsed: false,
    ...over,
  }
}

describe('buildPageForStep', () => {
  it('returns UNITS for a BuildFrame at step UNITS', () => {
    expect(buildPageForStep(wireViewWithFrame(buildFrame('UNITS')))).toBe('UNITS')
  })

  it('returns UPGRADES for a BuildFrame at step UPGRADES', () => {
    expect(buildPageForStep(wireViewWithFrame(buildFrame('UPGRADES')))).toBe('UPGRADES')
  })

  it('returns BASE for a BuildFrame at step BASE', () => {
    expect(buildPageForStep(wireViewWithFrame(buildFrame('BASE')))).toBe('BASE')
  })

  it('returns null when there is no open frame at all', () => {
    expect(buildPageForStep(wireViewWithFrame(undefined))).toBeNull()
  })

  it('returns null when the top frame is open but is not a BuildFrame', () => {
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null }
    expect(buildPageForStep(wireViewWithFrame(exec))).toBeNull()
  })

  // BLD-BG-070: a player with no base on the active planet skips sub-step 1 entirely — the frame
  // can open DIRECTLY at UPGRADES. A derived page (rather than a local page counter starting at 1)
  // gets this right with no special case: it just reads whatever step the frame says.
  it('opens directly at UPGRADES for the BLD-BG-070 skip — no special-casing needed', () => {
    const skipped = buildFrame('UPGRADES', { baseBuilt: false, buildingPurchased: false })
    expect(buildPageForStep(wireViewWithFrame(skipped))).toBe('UPGRADES')
  })

  it('reads the innermost (head) frame when a BuildFrame is nested under something else', () => {
    // Flow.stack's head is the currently-resolving frame (view.ts's ordering note) — a BuildFrame
    // opened inside an outer frame is still returned, since it sits at index 0.
    const view = {
      player: 'p1',
      state: { flow: { stack: [buildFrame('BASE'), { '@kind': 'ExecutionFrame', current: 'p1', revealed: null }] } },
    } as unknown as WirePlayerView
    expect(buildPageForStep(view)).toBe('BASE')
  })

  // ── the order.owner guard (Iteration 5, Stream 8 part C — see this module's header) ──────────
  //
  // `flow.stack` is GLOBAL: the frame at its head may belong to a DIFFERENT player's own order.
  // These pin the fix for the concern Part B flagged and left open — an idle bystander's overlay
  // must never derive a page from someone ELSE's active BuildFrame.

  it('returns null for a BuildFrame that belongs to a DIFFERENT player (the reachable bystander case)', () => {
    // The viewer is 'p2'; the open BuildFrame's order is owned by 'p1' (another player's own
    // Build order, mid-Execution). A bystander's idle overlay must not walk this player's steps.
    const othersFrame = buildFrame('UPGRADES') // order('p1', 0) by default
    expect(buildPageForStep(wireViewWithFrame(othersFrame, 'p2'))).toBeNull()
  })

  it('still returns the step for the viewer\'s OWN BuildFrame (unaffected by the guard)', () => {
    const mine = buildFrame('BASE')
    expect(buildPageForStep(wireViewWithFrame(mine, 'p1'))).toBe('BASE')
  })

  it('the guard checks the INNERMOST frame\'s own owner, not any outer frame', () => {
    // A BuildFrame nested under an ExecutionFrame for a DIFFERENT current player: the BuildFrame's
    // OWN order.owner is what matters (still 'p1' here), not ExecutionFrame.current ('p2') — the
    // two need not agree in general (e.g. an opponent's turn could theoretically be mid-resolution
    // around your own still-open sub-frame in some future frame shape), so the guard must read the
    // BuildFrame's own field, never infer ownership from a sibling frame.
    const view = {
      player: 'p1',
      state: {
        flow: {
          stack: [buildFrame('UNITS'), { '@kind': 'ExecutionFrame', current: 'p2', revealed: null }],
        },
      },
    } as unknown as WirePlayerView
    expect(buildPageForStep(view)).toBe('UNITS')
  })
})

describe('handleBuildStepChange', () => {
  function actions() {
    return {
      clearItems: vi.fn(),
      clearPending: vi.fn(),
      clearStaging: vi.fn(),
    }
  }

  it('fires all three clears on a real step change', () => {
    const a = actions()
    const fired = handleBuildStepChange('UNITS', 'UPGRADES', a)
    expect(fired).toBe(true)
    expect(a.clearItems).toHaveBeenCalledTimes(1)
    expect(a.clearPending).toHaveBeenCalledTimes(1)
    expect(a.clearStaging).toHaveBeenCalledTimes(1)
  })

  it('fires on a transition INTO no-frame-open (the order closed)', () => {
    const a = actions()
    expect(handleBuildStepChange('BASE', null, a)).toBe(true)
    expect(a.clearItems).toHaveBeenCalledTimes(1)
  })

  it('fires on a transition OUT OF no-frame-open (a fresh BuildFrame opened)', () => {
    const a = actions()
    expect(handleBuildStepChange(null, 'UNITS', a)).toBe(true)
    expect(a.clearItems).toHaveBeenCalledTimes(1)
  })

  it('does NOT fire when the page is unchanged (same step observed again)', () => {
    const a = actions()
    expect(handleBuildStepChange('UNITS', 'UNITS', a)).toBe(false)
    expect(a.clearItems).not.toHaveBeenCalled()
  })

  it('does NOT fire on two consecutive no-frame observations (never had a page, still don\'t)', () => {
    const a = actions()
    expect(handleBuildStepChange(null, null, a)).toBe(false)
    expect(a.clearItems).not.toHaveBeenCalled()
  })

  // The whole point of §2.1: the trigger is a pure function of (prev, next) — it has NO notion of
  // "the button was clicked." This case models a step change that arrived from somewhere else
  // entirely (the console, another of the player's own seats moving the same order) and asserts
  // the clearing still fires identically — proving the effect can never be button-click-specific.
  it('fires identically for a step change that did not originate from this session\'s own button', () => {
    const a = actions()
    // No submit/click of any kind happened here — this call site never touches
    // `submitPassBuildStep`/`matchPassBuildStep` at all, only the two observed page values.
    const fired = handleBuildStepChange('UPGRADES', 'BASE', a)
    expect(fired).toBe(true)
    expect(a.clearItems).toHaveBeenCalledTimes(1)
    expect(a.clearPending).toHaveBeenCalledTimes(1)
    expect(a.clearStaging).toHaveBeenCalledTimes(1)
  })
})

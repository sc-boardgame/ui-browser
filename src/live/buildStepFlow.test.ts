import { BASE_RULESET_EXECUTION } from '../engine/__fixtures__/baseRuleset.js'
import { NO_PAYMENT } from 'sc-console/core'
import { describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import {
  buildOverlayLifecycleAction,
  buildPageForStep,
  buildSpecialOrderInfo,
  handleBuildStepChange,
} from './buildStepFlow'
// Iteration 6, Stream H1 (doc `.../iteration6/10-technology-purchase.md` §2) — the widened page
// derivation. Imported separately, additively, so the line above (which every pre-existing case in
// this file depends on) stays byte-for-byte untouched.
import { overlayPageForFrame } from './buildStepFlow'

/** A legal `UseIndustrialStrategy`, exactly the shape `matchUseIndustrialStrategy`
 *  (`commandBridge.ts`) selects on — mirrors that module's own test fixtures. Used only by the
 *  RegroupingFrame -> STRATEGY tests below (integration fix, this module's header CORRECTION): the
 *  page's gate now needs `legal` to contain this, on top of roster membership. */
const industrialStrategyLegal = (player = 'p1'): Command[] =>
  [{ '@type': 'UseIndustrialStrategy', player, card: 5, payment:NO_PAYMENT }] as unknown as Command[]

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
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }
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
      state: { flow: { stack: [buildFrame('BASE'), { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }] } },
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
          stack: [buildFrame('UNITS'), { '@kind': 'ExecutionFrame', current: 'p2', revealed: null, ...BASE_RULESET_EXECUTION }],
        },
      },
    } as unknown as WirePlayerView
    expect(buildPageForStep(view)).toBe('UNITS')
  })
})

// ── buildSpecialOrderInfo (sc-boardgame/ui-browser#9) ────────────────────────────────────────
//
// Shares `buildPageForStep`'s "own order only" guard exactly — see that function's own tests for
// the full owner-guard account; these focus on the special/discount facts themselves.
describe('buildSpecialOrderInfo', () => {
  it('returns null when there is no open BuildFrame at all', () => {
    expect(buildSpecialOrderInfo(wireViewWithFrame(undefined))).toBeNull()
  })

  it('returns null when the top frame is open but is not a BuildFrame', () => {
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }
    expect(buildSpecialOrderInfo(wireViewWithFrame(exec))).toBeNull()
  })

  it('returns null for a BuildFrame belonging to a DIFFERENT player (same owner guard as buildPageForStep)', () => {
    const othersFrame = buildFrame('UNITS') // order('p1', 0) by default
    expect(buildSpecialOrderInfo(wireViewWithFrame(othersFrame, 'p2'))).toBeNull()
  })

  it('an ORDINARY (non-special) order reports special:false regardless of step/discount fields', () => {
    const frame = buildFrame('UPGRADES', { order: order('p1', 0), specialDiscountUsed: false })
    expect(buildSpecialOrderInfo(wireViewWithFrame(frame))).toEqual({ special: false, discountUsed: false })
  })

  it('a SPECIAL order with the discount still unused reports both facts', () => {
    const frame = buildFrame('UNITS', {
      order: { owner: 'p1', type: 'BUILD' as const, special: true, index: 0 },
      specialDiscountUsed: false,
    })
    expect(buildSpecialOrderInfo(wireViewWithFrame(frame))).toEqual({ special: true, discountUsed: false })
  })

  it('a SPECIAL order whose discount was already claimed reports discountUsed:true', () => {
    const frame = buildFrame('BASE', {
      order: { owner: 'p1', type: 'BUILD' as const, special: true, index: 0 },
      specialDiscountUsed: true,
    })
    expect(buildSpecialOrderInfo(wireViewWithFrame(frame))).toEqual({ special: true, discountUsed: true })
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

// ── The owner guard against REAL wire values (live-defect triage, after Iteration 5) ───────────
//
// The guard `top.order.owner === view.player` was a prime suspect for the reported "the building
// modal shows no buildings and no modules": if `OrderId.owner` and `PlayerView.player` were not
// the same id-space, or if the seat were not what the guard assumes, the page would blank out
// silently. These pin the answer with data captured VERBATIM from a running server
// (schemaVersion 31, engine bf6039b) rather than from this file's abstract `'p1'`/`'p2'`:
//
//   GET /api/view  (seat "player2")  → "player": "player2"
//   …its flow.stack head             → {"@kind":"MobilizeFrame",
//                                        "order":{"owner":"player2","type":"MOBILIZE",
//                                                 "special":false,"index":1}, …}
//   GET /api/view  (seat "player1")  → the SAME stack, verbatim  ← `flow.stack` is GLOBAL
//
// So: one id-space (the leader string is both the seat name and `OrderId.owner`), and the stack
// really is shared, which is what makes the guard necessary rather than merely defensive. The
// modal blanking had a different cause entirely (the seat-blind legal-command cache — see
// `live/legalCache.ts`); these tests exist so that conclusion cannot silently rot.
describe('buildPageForStep: the owner guard against real server ids', () => {
  /** A `BuildFrame` in the exact wire shape the server emits, owned by `owner`. */
  function serverBuildFrame(owner: string, step: string) {
    return {
      '@kind': 'BuildFrame',
      step,
      order: { owner, type: 'BUILD', special: false, index: 1 },
      planet: 'bhekar_ro',
      unitsBuilt: 0,
      baseBuilt: false,
      buildingPurchased: false,
      modulePurchased: false,
      specialDiscountUsed: false,
    }
  }

  it('derives the page for the acting seat — the leader string is one id-space', () => {
    const view = wireViewWithFrame(serverBuildFrame('player2', 'UPGRADES'), 'player2')
    expect(buildPageForStep(view)).toBe('UPGRADES')
  })

  it('blanks the page for the bystander seat looking at the SAME global stack', () => {
    // Both seats' views carry this identical stack; only the owner may derive a page from it.
    const frame = serverBuildFrame('player2', 'UPGRADES')
    expect(buildPageForStep(wireViewWithFrame(frame, 'player2'))).toBe('UPGRADES')
    expect(buildPageForStep(wireViewWithFrame(frame, 'player1'))).toBeNull()
  })

  it('is case- and spelling-exact — a near-miss seat id blanks the page (the failure mode)', () => {
    // The case that WOULD have blanked a legitimate page had the two ids drifted: nothing here
    // normalises, and nothing should. If this ever starts passing as a match, the guard has been
    // loosened into a guess.
    const frame = serverBuildFrame('player2', 'BASE')
    expect(buildPageForStep(wireViewWithFrame(frame, 'Player2'))).toBeNull()
    expect(buildPageForStep(wireViewWithFrame(frame, 'player_2'))).toBeNull()
    expect(buildPageForStep(wireViewWithFrame(frame, 'player2'))).toBe('BASE')
  })

  it('walks all three real steps for the owning seat', () => {
    for (const step of ['UNITS', 'UPGRADES', 'BASE'] as const) {
      expect(buildPageForStep(wireViewWithFrame(serverBuildFrame('player1', step), 'player1'))).toBe(step)
    }
  })
})

// ── buildOverlayLifecycleAction (Iteration 6, Stream D1, docs .../iteration6/06 §1.2) ───────────
//
// The pure extraction of "when does the Build overlay auto-open/auto-close", pinned separately
// from `handleBuildStepChange` (which decides when to CLEAR, a related but different question —
// e.g. it fires `true` on every UNITS<->UPGRADES<->BASE hop, none of which should open or close
// the overlay at all). `changed` is passed in exactly as `handleBuildStepChange` would report it,
// so these tests model the real call-site shape without needing the component.
describe('buildOverlayLifecycleAction', () => {
  it("opens on a real null -> 'UNITS' transition (doc 06 §1.2, the D1 mirror image)", () => {
    expect(buildOverlayLifecycleAction(null, 'UNITS', true)).toBe('open')
  })

  it('opens on a real transition from null into ANY page, not just UNITS', () => {
    expect(buildOverlayLifecycleAction(null, 'UPGRADES', true)).toBe('open')
    expect(buildOverlayLifecycleAction(null, 'BASE', true)).toBe('open')
  })

  it('does NOT open on steady state — the same non-null page observed again, unchanged', () => {
    // Mirrors dismissing the overlay's own `×` while the Build order stays open: `page` hasn't
    // moved, so `changed` is false before this function is ever called. This is the regression an
    // auto-open most invites (doc 06 §1.2) — getting it wrong makes the overlay impossible to
    // dismiss.
    expect(buildOverlayLifecycleAction('UNITS', 'UNITS', false)).toBe('none')
  })

  it('does NOT open on a page-to-page transition (the Next-step button, not a fresh order)', () => {
    expect(buildOverlayLifecycleAction('UNITS', 'UPGRADES', true)).toBe('none')
    expect(buildOverlayLifecycleAction('UPGRADES', 'BASE', true)).toBe('none')
  })

  it("still closes on a real 'UNITS' -> null transition (doc 09 §1, existing behaviour unregressed)", () => {
    expect(buildOverlayLifecycleAction('UNITS', null, true)).toBe('close')
    expect(buildOverlayLifecycleAction('BASE', null, true)).toBe('close')
  })

  it('does NOT close on steady state — no page, observed again, still no page', () => {
    expect(buildOverlayLifecycleAction(null, null, false)).toBe('none')
  })

  it('does nothing at all when changed is false, regardless of what prev/next happen to be', () => {
    // `changed` is the caller's own report of whether a transition actually occurred; this
    // function trusts it rather than re-deriving `prevPage === nextPage` itself, so a caller that
    // (incorrectly) passed changed:false with differing pages still gets 'none', not a guess.
    expect(buildOverlayLifecycleAction(null, 'UNITS', false)).toBe('none')
    expect(buildOverlayLifecycleAction('UNITS', null, false)).toBe('none')
  })

  // Mock mode (doc 06 §3): `useBuildPage()` returns `null` unconditionally there (gated at the
  // hook's own entry via `useIsLiveMode()`), so BOTH `prevPageRef`'s seed and every subsequent
  // observed `page` are `null` — prev and next never differ, so `handleBuildStepChange` always
  // reports `changed: false` and this function is only ever asked about the null/null/false case,
  // which the "steady state — no page" test above already pins to 'none'. Restated here under its
  // own name so "mock mode never auto-opens" is a named, findable test rather than an inference.
  it('mock mode never auto-opens: page is permanently null, so this is always the null/null/false case', () => {
    expect(buildOverlayLifecycleAction(null, null, false)).toBe('none')
  })

  // doc 06 §1.3: `prevPageRef` is seeded with the FIRST observed page (not `null`), specifically so
  // mounting onto an ALREADY-open Build step — e.g. a browser reload mid-order — never reads as a
  // transition. That is a documented, deliberate trade-off (no auto-open on reload; the Build
  // button still works), pinned here so a future reader can't "fix" the seeding into `null` and
  // reintroduce the doc 06 §1.2 spring-back bug (the ref would then see null -> 'UNITS' on mount
  // and reopen an overlay the player may have just closed).
  it('does not auto-open when mounting onto an already-open step (prevPageRef seeded with the first observed page)', () => {
    expect(buildOverlayLifecycleAction('UNITS', 'UNITS', false)).toBe('none')
    expect(buildOverlayLifecycleAction('BASE', 'BASE', false)).toBe('none')
  })
})

// ── overlayPageForFrame (Iteration 6, Stream H1 — doc `.../iteration6/10-technology-purchase.md`
//    §2) ─────────────────────────────────────────────────────────────────────────────────────────
//
// `BuildPage` widens to `OverlayPage`: the overlay's page cursor now ALSO derives from a Research
// order's own `ResearchFrame.step`, not only a Build order's `BuildFrame.step`. These cases are
// purely ADDITIVE — every `it` above this line is untouched, per doc 05 §1's "own reviewable commit
// with the existing cases untouched." `overlayPageForFrame` is the new, non-deprecated entry point;
// `buildPageForStep` (exercised exclusively above) is kept only as its byte-identical alias.

/** A `ResearchFrame` fixture, mirroring `buildFrame`'s shape one level up. `viewer` defaults to
 *  `'p1'`, matching `order('p1', 0)` — the "my own frame" default every pre-existing `BuildFrame`
 *  fixture in this file also uses. */
function researchFrame(step: string, over: Record<string, unknown> = {}) {
  return {
    '@kind': 'ResearchFrame',
    order: order('p1', 0),
    planet: 'tarsonis',
    step,
    purchasedCombatDeckCards: [],
    ...over,
  }
}

describe('overlayPageForFrame', () => {
  // Regression proof (doc 10 §2.2's demand, and the mandatory test-bar row): every pre-existing
  // BuildFrame case above must still resolve identically through the new, widened function.
  it('every existing BuildFrame case still returns its old value through the widened function', () => {
    expect(overlayPageForFrame(wireViewWithFrame(buildFrame('UNITS')))).toBe('UNITS')
    expect(overlayPageForFrame(wireViewWithFrame(buildFrame('UPGRADES')))).toBe('UPGRADES')
    expect(overlayPageForFrame(wireViewWithFrame(buildFrame('BASE')))).toBe('BASE')
    expect(overlayPageForFrame(wireViewWithFrame(undefined))).toBeNull()
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }
    expect(overlayPageForFrame(wireViewWithFrame(exec))).toBeNull()
    const skipped = buildFrame('UPGRADES', { baseBuilt: false, buildingPurchased: false })
    expect(overlayPageForFrame(wireViewWithFrame(skipped))).toBe('UPGRADES')
    const othersFrame = buildFrame('UPGRADES')
    expect(overlayPageForFrame(wireViewWithFrame(othersFrame, 'p2'))).toBeNull()
  })

  it('returns TECHNOLOGY for a ResearchFrame at step TECHNOLOGY, owned by the viewer', () => {
    expect(overlayPageForFrame(wireViewWithFrame(researchFrame('TECHNOLOGY')))).toBe('TECHNOLOGY')
  })

  it('returns null for a ResearchFrame at step COMBAT_CARDS — no purchasing UI, doc 2.2 rule 3', () => {
    expect(overlayPageForFrame(wireViewWithFrame(researchFrame('COMBAT_CARDS')))).toBeNull()
  })

  it('returns null for a ResearchFrame at step SPECIAL_CAPABILITY — mandatory two-way choice, doc 2.2 rule 3', () => {
    expect(overlayPageForFrame(wireViewWithFrame(researchFrame('SPECIAL_CAPABILITY')))).toBeNull()
  })

  it('returns null for a ResearchFrame owned by a DIFFERENT player — doc 2.2 rule 1, the one most likely to be dropped', () => {
    const othersResearch = researchFrame('TECHNOLOGY') // order('p1', 0) by default
    expect(overlayPageForFrame(wireViewWithFrame(othersResearch, 'p2'))).toBeNull()
  })

  it('still returns TECHNOLOGY for the viewer\'s OWN ResearchFrame (unaffected by the owner guard)', () => {
    expect(overlayPageForFrame(wireViewWithFrame(researchFrame('TECHNOLOGY'), 'p1'))).toBe('TECHNOLOGY')
  })

  it('reads the innermost (head) ResearchFrame when nested under something else, same as BuildFrame', () => {
    const view = {
      player: 'p1',
      state: {
        flow: {
          stack: [researchFrame('TECHNOLOGY'), { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }],
        },
      },
    } as unknown as WirePlayerView
    expect(overlayPageForFrame(view)).toBe('TECHNOLOGY')
  })

  it('is not confused by a non-BuildFrame, non-ResearchFrame top frame', () => {
    const mobilize = { '@kind': 'MobilizeFrame', order: order('p1', 0), planet: 'tarsonis', recallUsed: false }
    expect(overlayPageForFrame(wireViewWithFrame(mobilize))).toBeNull()
  })
})

// ── overlayPageForFrame: RegroupingFrame -> 'STRATEGY' (Iteration 6, Stream I-a — doc
//    `.../iteration6/11-strategy-payment.md` §4; TIGHTENED by the iteration6 integration fix,
//    this module's header CORRECTION) ───────────────────────────────────────────────────────────
//
// A THIRD frame kind, with a guard shaped differently from the other two: `RegroupingFrame` has no
// `order` field at all, so the check is roster MEMBERSHIP (`pendingStrategyChoices.includes
// (view.player)`), never `top.order.owner === view.player` — PLUS, since that discovery (the
// integration fix), a presence-check over `legal` for `UseIndustrialStrategy` specifically, because
// the roster is shared by all three Strategy-choice commands and does NOT by itself mean the
// Industrial one is offered (this module's header CORRECTION explains why in full).

/** A `RegroupingFrame` fixture. `pendingStrategyChoices` defaults to naming the default viewer
 *  ('p1'), mirroring every other frame fixture's "my own frame" default in this file. */
function regroupingFrame(step: string, over: Record<string, unknown> = {}) {
  return {
    '@kind': 'RegroupingFrame',
    step,
    owesDiscard: [],
    pendingStrategyChoices: ['p1'],
    ...over,
  }
}

describe('overlayPageForFrame: RegroupingFrame -> STRATEGY (Iteration 6, Stream I-a)', () => {
  // [integration fix] Deliberately changed from the M11/pre-integration version of this test,
  // which called `overlayPageForFrame(view)` with NO `legal` argument and still expected
  // `'STRATEGY'` — roster membership alone used to be sufficient. It no longer is: the second
  // argument is now required to actually observe `'STRATEGY'`, proven by the paired test right
  // below it (same roster, no `legal` ⇒ `null`).
  it('returns STRATEGY at DESTROY_BASES_AND_TRANSPORTS when the roster names the viewer AND UseIndustrialStrategy is legal', () => {
    const view = wireViewWithFrame(regroupingFrame('DESTROY_BASES_AND_TRANSPORTS'))
    expect(overlayPageForFrame(view, industrialStrategyLegal())).toBe('STRATEGY')
  })

  // [integration fix, this module's header CORRECTION — the two-surfaces defect's root cause] The
  // roster names the viewer, but `legal` carries no `UseIndustrialStrategy` — the reachable case of
  // a player whose only pending Strategy card is Specialized (or Progressive). Before the fix this
  // returned `'STRATEGY'` and the page auto-opened with nothing on it
  // (`useIndustrialStrategyPayment()` resolving to `null`, `StrategyPage`'s own "no Strategy choice
  // owed right now" branch) while the player's REAL pending choice sat in the Commands-area bar.
  it('returns null when the roster names the viewer but NO UseIndustrialStrategy is legal (Specialized/Progressive-only case — the empty-auto-open defect)', () => {
    const view = wireViewWithFrame(regroupingFrame('DESTROY_BASES_AND_TRANSPORTS'))
    expect(overlayPageForFrame(view, [])).toBeNull()
    expect(overlayPageForFrame(view)).toBeNull() // `legal` omitted entirely ⇒ same as `[]`
  })

  it('returns null when the roster does NOT name the viewer (the reachable bystander case), even with UseIndustrialStrategy legal', () => {
    const frame = regroupingFrame('DESTROY_BASES_AND_TRANSPORTS', { pendingStrategyChoices: ['p2'] })
    expect(overlayPageForFrame(wireViewWithFrame(frame, 'p1'), industrialStrategyLegal('p1'))).toBeNull()
  })

  it('returns null when the roster is empty (nobody owes a Strategy choice this phase)', () => {
    const frame = regroupingFrame('DESTROY_BASES_AND_TRANSPORTS', { pendingStrategyChoices: [] })
    expect(overlayPageForFrame(wireViewWithFrame(frame), industrialStrategyLegal())).toBeNull()
  })

  it('returns null for every OTHER RegroupingStep, even when the roster names the viewer and UseIndustrialStrategy is legal', () => {
    const otherSteps = [
      'LOSE_RESOURCE_CARDS',
      'GAIN_RESOURCE_CARDS',
      'RETRIEVE_WORKERS',
      'GAIN_CONQUEST_POINTS',
      'CHECK_NORMAL_VICTORY',
      'CHECK_SPECIAL_VICTORY',
      'PLAY_EVENT_CARDS',
      'DISCARD_COMBAT_CARDS',
      'PASS_FIRST_PLAYER_TOKEN',
    ]
    for (const step of otherSteps) {
      expect(overlayPageForFrame(wireViewWithFrame(regroupingFrame(step)), industrialStrategyLegal())).toBeNull()
    }
  })

  it('a RegroupingFrame naming several players opens the page for each of them, independently, when each has UseIndustrialStrategy legal', () => {
    const frame = regroupingFrame('DESTROY_BASES_AND_TRANSPORTS', { pendingStrategyChoices: ['p1', 'p2'] })
    expect(overlayPageForFrame(wireViewWithFrame(frame, 'p1'), industrialStrategyLegal('p1'))).toBe('STRATEGY')
    expect(overlayPageForFrame(wireViewWithFrame(frame, 'p2'), industrialStrategyLegal('p2'))).toBe('STRATEGY')
    expect(overlayPageForFrame(wireViewWithFrame(frame, 'p3'), industrialStrategyLegal('p3'))).toBeNull()
  })

  it('the deprecated alias agrees with the widened function on every RegroupingFrame case above', () => {
    const named = regroupingFrame('DESTROY_BASES_AND_TRANSPORTS')
    const unnamed = regroupingFrame('DESTROY_BASES_AND_TRANSPORTS', { pendingStrategyChoices: ['p2'] })
    const wrongStep = regroupingFrame('GAIN_CONQUEST_POINTS')
    for (const frame of [named, unnamed, wrongStep]) {
      const view = wireViewWithFrame(frame)
      expect(buildPageForStep(view, industrialStrategyLegal())).toBe(overlayPageForFrame(view, industrialStrategyLegal()))
    }
  })
})

describe('buildPageForStep (deprecated alias): stays byte-identical to overlayPageForFrame', () => {
  it('agrees with overlayPageForFrame on every BuildFrame and ResearchFrame case exercised above', () => {
    const cases: Array<[Record<string, unknown> | undefined, string]> = [
      [buildFrame('UNITS'), 'p1'],
      [buildFrame('UPGRADES'), 'p2'],
      [researchFrame('TECHNOLOGY'), 'p1'],
      [researchFrame('COMBAT_CARDS'), 'p1'],
      [undefined, 'p1'],
    ].map(([frame, viewer]) => [frame as Record<string, unknown> | undefined, viewer as string])
    for (const [frame, viewer] of cases) {
      const view = wireViewWithFrame(frame, viewer)
      expect(buildPageForStep(view)).toBe(overlayPageForFrame(view))
    }
  })
})

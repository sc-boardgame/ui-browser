/**
 * eventCardPlay.swapZAxis — **Navigation Error**'s compose derivation (iteration 12, M11; doc
 * `.../iteration12/04-milestones.md` §2 Wave 5/§2.6, `07-implementation-seams.md` §1/§3).
 *
 * The milestone's whole design question is settled here, executably: **is the two-end pick an
 * ORDERED pair, or an unordered one the server disambiguates?**
 *
 * It is UNORDERED, and the evidence is in `rulesEngine`, read rather than assumed:
 *  - `LegalCommandGenerator.swapZAxisRouteEndpointsChoices` enumerates every ORDERED pair of
 *    distinct z-axis routes (`for i … for j … if (i == j) continue`) crossed with all four
 *    major/minor combinations — so the server offers both `(r1, r2)` and `(r2, r1)` itself;
 *  - `EventCardDecider.resolveSwapsZAxisRouteEndpoints` refuses `routeA.equals(routeB)` and is
 *    otherwise symmetric in the two slots (as are both of its `GAL_BG_110` post-swap guards);
 *  - `RegroupingApplier.applyNavigationRouteEndpointsSwapped` applies the result as two
 *    INDEPENDENT `routes.plus(...)` writes.
 * The `LEGAL` fixture below is that generator's own shape, verbatim, which is what lets the
 * "either click order submits the SAME resolution" case be a real property rather than a
 * restatement of `matchSwapZAxisSelection`'s code.
 *
 * What IS load-bearing is each end's own `majorEnd` flag — *which* physical end of a route is being
 * swapped — and that the two ends name DIFFERENT routes. Both are pinned below, and neither is
 * re-derived by this repo: an unoffered pair simply matches no candidate.
 *
 * Pure: no stores, no React, no DOM — `eventCardPlayPlan` takes `legal` as an argument.
 */
import { describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, LabelCtx } from 'sc-console/core'
import { toResolution } from 'sc-console/core'
import { eventCardPlayPlan, commandsInPlan } from './eventCardPlay'
import { WIRED_TARGET_KINDS, eventCardTargetKey } from './eventCardTargets'
import type { EventCardTarget } from './eventCardTargets'

/** Navigation Error — `SwapsZAxisRouteEndpoints`, 2 printed copies, stage I. */
const CARD = 13
const DEF: EventCardDefJson = {
  id: CARD,
  printedName: 'Navigation Error',
  effects: [{ kind: 'SwapsZAxisRouteEndpoints' }],
} as unknown as EventCardDefJson

const CTX: LabelCtx = {
  view: {
    player: 'p1',
    state: { flow: { stack: [] }, players: [], routes: [], planets: [], eventCards: [] },
  } as unknown as LabelCtx['view'],
  catalog: {
    eventCardDef: (id: number) => (id === CARD ? DEF : undefined),
    eventCardName: () => 'Navigation Error',
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  } as unknown as LabelCtx['catalog'],
}

/** Two z-axis routes — the minimum a swap can name, since the two ends must be on DIFFERENT ones. */
const R1 = 1
const R2 = 2

function swap(routeA: number, routeAMajorEnd: boolean, routeB: number, routeBMajorEnd: boolean): EventCardResolution {
  return {
    '@kind': 'SwapZAxisRouteEndpointsChoice',
    routeA,
    routeAMajorEnd,
    routeB,
    routeBMajorEnd,
  } as unknown as EventCardResolution
}

/** One `PlayEventCard` per candidate — `LegalCommandGenerator`'s own shape. `player`/`cards` are
 *  identical across all of them ON PURPOSE: the submit-identity case below asserts that every field
 *  but `resolutions` survives `withResolution` by `toBe`. */
function play(resolution: EventCardResolution): Command {
  return {
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [CARD],
    resolutions: [{ key: CARD, value: resolution }],
  } as unknown as Command
}

/**
 * The engine generator's own enumeration for two z-axis routes: every ORDERED pair of distinct
 * routes × all four major/minor combinations = 8 candidates. Written out rather than looped so the
 * "both orders are offered" fact is visible in the fixture itself.
 */
const CANDIDATES: EventCardResolution[] = [
  swap(R1, true, R2, true),
  swap(R1, true, R2, false),
  swap(R1, false, R2, true),
  swap(R1, false, R2, false),
  swap(R2, true, R1, true),
  swap(R2, true, R1, false),
  swap(R2, false, R1, true),
  swap(R2, false, R1, false),
]
const LEGAL: Command[] = CANDIDATES.map(play)

const end = (route: number, majorEnd: boolean): EventCardTarget => ({ kind: 'routeEnd', route, majorEnd })

function planFor(legal: readonly Command[] = LEGAL, type: 'PlayEventCard' | 'ResolveDrawnEventCard' = 'PlayEventCard') {
  return eventCardPlayPlan({ legal, card: CARD, type, def: DEF, labelCtx: CTX })
}

function targetPlan(legal: readonly Command[] = LEGAL) {
  const plan = planFor(legal)
  if (plan.kind !== 'target') throw new Error(`expected a target plan, got ${plan.kind}`)
  return plan
}

// ── the plan shape ────────────────────────────────────────────────────────────────────────────

describe('Navigation Error is a `target` plan on the ROUTE ENDS, with a two-pick composition', () => {
  it('classifies as `{kind:"target", targetKind:"routeEnd"}` — not `unsupported`, not a button list', () => {
    const plan = targetPlan()
    expect(plan.targetKind).toBe('routeEnd')
    // No abstention: every `SwapZAxisRouteEndpointsChoice` names two real board things, so the
    // button area keeps only the hint line and Cancel (hazard H2 — one `legal` fact, one surface).
    expect(plan.abstentions).toHaveLength(0)
  })

  it('`compose` is exactly two picks — the WIRE TYPE’s own arity, never a candidate count (H6)', () => {
    const plan = targetPlan()
    expect(plan.compose).not.toBeNull()
    expect(plan.compose!.min).toBe(2)
    expect(plan.compose!.max).toBe(2)
    // Proven independent of how many candidates the server happened to list: one candidate, or
    // eight, both give the same bounds. `SwapZAxisRouteEndpointsChoice` has exactly two route/end
    // slots and no design parameter can change that.
    const one = targetPlan([play(swap(R1, true, R2, false))])
    expect(one.compose!.min).toBe(2)
    expect(one.compose!.max).toBe(2)
  })

  it('carries the `swapZAxis` model BY REFERENCE, so the Confirm never re-derives it (H10)', () => {
    const plan = targetPlan()
    expect(plan.compose!.model.kind).toBe('swapZAxis')
    // The H10 failure mode in one line: this exact model against a selection of a DIFFERENT kind
    // throws. `compose.confirm` can never do that, because it only ever builds a `swapZAxis`
    // selection — see the "refuses" cases below, which return `null` rather than throwing.
    expect(() =>
      toResolution(plan.compose!.model, { kind: 'chooseRoute', route: R1 } as never),
    ).toThrow(/does not match model/)
  })

  it('every target names an offered END, and BOTH ends of every candidate are offered (H11)', () => {
    const plan = targetPlan()
    const keys = new Set(plan.targets.map((t) => eventCardTargetKey(t.target)))
    // Four distinct ends across two routes — driven off the CANDIDATES, never off
    // `model.ends.items`, which `resolutionEditor.ts` caps at `RESOLUTION_LIST_CAP`.
    expect([...keys].sort()).toEqual(
      [end(R1, true), end(R1, false), end(R2, true), end(R2, false)].map(eventCardTargetKey).sort(),
    )
    // Every target still carries a real `legal` element by reference.
    for (const t of plan.targets) expect(LEGAL).toContain(t.command)
    expect(commandsInPlan(plan).every((c) => LEGAL.includes(c))).toBe(true)
  })

  it('classifies identically as a `ResolveDrawnEventCard`', () => {
    const drawn = eventCardPlayPlan({
      legal: CANDIDATES.map(
        (c) => ({ '@type': 'ResolveDrawnEventCard', player: 'p1', card: CARD, resolutions: [{ key: CARD, value: c }] }) as unknown as Command,
      ),
      card: CARD,
      type: 'ResolveDrawnEventCard',
      def: DEF,
      labelCtx: CTX,
    })
    expect(drawn.kind).toBe('target')
    if (drawn.kind === 'target') expect(drawn.targetKind).toBe('routeEnd')
  })
})

// ── THE design question: the pair is UNORDERED ────────────────────────────────────────────────

describe('the two-end pick is an UNORDERED pair (the M11 design question, settled)', () => {
  it('clicking (1-major, 2-minor) and clicking (2-minor, 1-major) submit the IDENTICAL resolution', () => {
    const plan = targetPlan()
    const forward = plan.compose!.confirm([end(R1, true), end(R2, false)])
    const backward = plan.compose!.confirm([end(R2, false), end(R1, true)])
    expect(forward).not.toBeNull()
    expect(backward).not.toBeNull()
    const resOf = (c: Command) => (c as unknown as { resolutions: { key: number; value: EventCardResolution }[] }).resolutions[0]!.value
    // Not merely "both work": the SAME wire resolution, field for field. The click order is not
    // part of the answer, so it cannot leak into the command.
    expect(resOf(forward!)).toEqual(resOf(backward!))
  })

  it('the four wire fields come from the MATCHED CANDIDATE’s own slot order, never from the click order', () => {
    const plan = targetPlan()
    // Clicked minor-of-2 first, then major-of-1. The matching candidate `swap(R1, true, R2, false)`
    // is offered with route 1 in slot A, and that is what goes on the wire — "matched, never
    // constructed" (`07-implementation-seams.md` §2.1).
    const command = plan.compose!.confirm([end(R2, false), end(R1, true)])!
    const resolution = (command as unknown as { resolutions: { value: EventCardResolution }[] }).resolutions[0]!.value
    expect(resolution).toEqual({
      '@kind': 'SwapZAxisRouteEndpointsChoice',
      routeA: R1,
      routeAMajorEnd: true,
      routeB: R2,
      routeBMajorEnd: false,
    })
  })

  it('`majorEnd` IS load-bearing — the four (1,2) end combinations are four DIFFERENT answers', () => {
    const plan = targetPlan()
    const resOf = (picked: EventCardTarget[]) =>
      JSON.stringify(
        (plan.compose!.confirm(picked) as unknown as { resolutions: { value: EventCardResolution }[] }).resolutions[0]!
          .value,
      )
    const answers = new Set([
      resOf([end(R1, true), end(R2, true)]),
      resOf([end(R1, true), end(R2, false)]),
      resOf([end(R1, false), end(R2, true)]),
      resOf([end(R1, false), end(R2, false)]),
    ])
    expect(answers.size).toBe(4)
  })
})

// ── what the Confirm refuses ──────────────────────────────────────────────────────────────────

describe('`compose.confirm` refuses everything that is not two offered ends', () => {
  const plan = () => targetPlan()

  it('the SAME end twice — no candidate names one end in both slots', () => {
    expect(plan().compose!.confirm([end(R1, true), end(R1, true)])).toBeNull()
  })

  it('two ends of the SAME route — the engine refuses `routeA === routeB` and never offers it', () => {
    // The constraint is not re-derived here: the generator skips `i == j`, so no candidate pairs
    // route 1 with itself and this simply matches nothing.
    expect(plan().compose!.confirm([end(R1, true), end(R1, false)])).toBeNull()
  })

  it('an end no candidate named (a third route the server never offered)', () => {
    expect(plan().compose!.confirm([end(R1, true), end(7, true)])).toBeNull()
  })

  it('one pick, or three, or none — a swap needs exactly two', () => {
    expect(plan().compose!.confirm([])).toBeNull()
    expect(plan().compose!.confirm([end(R1, true)])).toBeNull()
    expect(plan().compose!.confirm([end(R1, true), end(R2, true), end(R2, false)])).toBeNull()
  })

  it('a pick of the wrong TARGET KIND returns null rather than throwing inside `toResolution` (H10)', () => {
    expect(plan().compose!.confirm([{ kind: 'route', route: R1 }, end(R2, true)])).toBeNull()
    expect(() => plan().compose!.confirm([{ kind: 'none' }, { kind: 'none' }])).not.toThrow()
  })
})

// ── the submit identity contract ──────────────────────────────────────────────────────────────

describe('the composed submit: every field but `resolutions` is `toBe`-identical to the carrier', () => {
  it('the carrier is a `legal` element by reference, and only its `resolutions` changed', () => {
    const plan = targetPlan()
    const carrier = plan.targets[0]!.command as unknown as Record<string, unknown>
    expect(LEGAL).toContain(plan.targets[0]!.command)

    const submitted = plan.compose!.confirm([end(R1, false), end(R2, true)])! as unknown as Record<string, unknown>
    expect(Object.keys(submitted).sort()).toEqual(Object.keys(carrier).sort())
    for (const key of Object.keys(carrier)) {
      if (key === 'resolutions') continue
      // `toBe`, not `toEqual` — the assertion that distinguishes "taken from `legal`" from
      // "constructed and coincidentally right" (hookup guide §3.1).
      expect(submitted[key], key).toBe(carrier[key])
    }
    expect(submitted.resolutions).not.toBe(carrier.resolutions)
  })

  it('the substituted resolution is the offered candidate’s own field values', () => {
    const plan = targetPlan()
    const submitted = plan.compose!.confirm([end(R1, false), end(R2, true)])!
    const entries = (submitted as unknown as { resolutions: { key: number; value: EventCardResolution }[] }).resolutions
    expect(entries).toHaveLength(1)
    expect(entries[0]!.key).toBe(CARD)
    expect(entries[0]!.value).toEqual(swap(R1, false, R2, true))
  })
})

// ── the sequencing device, and the degradations ───────────────────────────────────────────────

describe('the `WIRED_TARGET_KINDS` gate, in both directions', () => {
  it('removing `routeEnd` puts the card straight back on its pre-iteration-12 console path', () => {
    // The save/restore device every earlier milestone's gate test uses — it proves the production
    // code reads THIS object, and it restores it so no later test in this run sees a hole.
    const kinds = WIRED_TARGET_KINDS as Set<string>
    expect(kinds.has('routeEnd')).toBe(true)
    kinds.delete('routeEnd')
    try {
      const plan = planFor()
      expect(plan.kind).toBe('unsupported')
      if (plan.kind === 'unsupported') expect(plan.reason.length).toBeGreaterThan(0)
    } finally {
      kinds.add('routeEnd')
    }
    expect(targetPlan().targetKind).toBe('routeEnd')
  })
})

describe('degrading honestly rather than composing something incoherent', () => {
  it('a `legal` offering this card a candidate of a DIFFERENT wire kind never becomes a swap plan', () => {
    // The model comes from the DEF's effect while the targets come from whatever `legal` offered,
    // and nothing upstream forces the two to agree. A board collecting AREA clicks for a Confirm
    // that can only ever refuse them would be worse than the honest console line.
    const mismatched = [
      play({ '@kind': 'DepleteAreasChoice', areas: [{ planet: 'char', areaIndex: 0 }] } as unknown as EventCardResolution),
    ]
    expect(planFor(mismatched).kind).toBe('unsupported')
  })

  it('no offer at all is "the server is not listing it", not a broken target plan', () => {
    expect(planFor([]).kind).toBe('unsupported')
  })

  it('the same inputs classify the same way twice — the plan is a pure function of them', () => {
    expect(planFor().kind).toBe(planFor().kind)
  })
})

// @vitest-environment jsdom
/**
 * `CombatHands.touch.test.tsx` — ⭐ the combat-hand unification's TOUCH matrix, driven through the
 * REAL `<CombatHands>` with real `PointerEvent`s.
 *
 * The maintainer: *"Hook up the new combat card hand to the combat ui as well. They should use the
 * same hand system."* On a mouse that is mostly geometry, and `CombatHands.test.tsx` covers it.
 * On a finger it is four distinct gestures, none of which the combat hand had before this task —
 * its only hover feedback was a `@media (hover: hover)` CSS lift, i.e. nothing at all on a
 * touchscreen. Every one of them is the SAME implementation `hud/bottom/CardHand.tsx` uses
 * (`useClusterLift`, `useLongPressHover` at `SELECT_PRESS_MS`, `handCardIndexAtOffsetX`,
 * `useCardSelection.select`), so this file is deliberately shaped like `CardHand.scrub.test.tsx`:
 *
 *  1. **Tap the fan** → it lifts to the `clusterHover` tier; tap again → back to rest.
 *  2. **Hold a card** for `SELECT_PRESS_MS` → the prominent display opens on that card.
 *  3. **…then slide** → the scrub swaps which card is shown, in a box that does not move.
 *  4. **Drag past the travel threshold** → neither. A swipe is not a hold that happens to be moving.
 *
 * And the fifth case, which is this surface's own and has no counterpart in the bottom HUD: while a
 * card is a **combat drag source** the press is SHARED with the drag controller.
 *
 * > ⭐⭐ CORRECTION 1 (live mobile report): *"On mobile the 'hold' to open prominent preview does not
 * > work. Probably collides with the drag drop feature for placing cards. Make sure that they are
 * > compatible. For this make the prominent display disappear once we drag the card away from the
 * > hand. This only applies to the moment where we need to place cards."*
 * >
 * > Section 5 below used to assert the opposite of the report — that a hold during placement opens
 * > nothing — which is exactly the reported bug, written down as a passing test. It was rewritten
 * > into a sequential state machine in which `pointerdown` still started the drag and the first
 * > travel past `CLICK_TRAVEL_THRESHOLD_PX` closed the peek; the scrub stayed disarmed.
 *
 * > ⭐⭐ CORRECTION 2 (live mobile report, this round): *"The hold -> prominent view now works, but
 * > the „swiping" over the card hand for quickly switching the cards in the prominent view does not
 * > work (as it collides with the drag and drop). The drag and drop should only start after moving
 * > the thumb upwards away from the card hand."*
 * >
 * > Section 5's "the scrub is NOT armed during placement" block was, again, the reported bug written
 * > down as a passing test. It is gone, and with it the assertion that `startDrag` fires on
 * > `pointerdown` for a finger. What replaces both: the drag is DEFERRED until the thumb rises past
 * > `combatHandDragEscapePx` (`combatHandConfig.ts` — the discrimination rule, with the argument for
 * > its shape), sideways travel scrubs exactly as it does outside placement, and the drag that
 * > eventually starts carries **the card the scrub landed on**. Everything about the drag's END —
 * > the real controller, the real release, the card landing in `skirmishes[0].attackerCards` and
 * > leaving the hand — is still proven here against the shipping controller, because deferring the
 * > START is exactly the kind of change that could break it.
 *
 * Nothing here stubs a viewport width, a user agent or `ontouchstart`: every gate under test is a
 * `pointerType` gate (hazard H6). The one thing that IS stubbed is `getBoundingClientRect` on the
 * viewer cluster, because jsdom has no layout at all and the scrub's arithmetic needs a real fan
 * centre to measure from.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Section 5's end-to-end half drives the REAL `<CombatDragProvider>`, so that "the drag still works"
// is proven against the shipping controller rather than against a `vi.fn()`. Everything in
// `combatDrop` stays REAL (`...actual`) — including `combatCardPlacementSide`, which is what this
// whole file's placement gate reads — and only `resolveCombatRelease` is wrapped as a spy so ONE
// test can force a specific HIT without solving the inverse camera projection for an exact on-screen
// slot coordinate. That is the identical arrangement `CombatDragContext.test.tsx` documents and uses.
vi.mock('./combatDrop', async () => {
  const actual = await vi.importActual<typeof import('./combatDrop')>('./combatDrop')
  return { ...actual, resolveCombatRelease: vi.fn(actual.resolveCombatRelease) }
})

import { cardId } from '../../engine/types'
import type { CardDef } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { COMBAT_HAND_OVERFLOW, hiddenPx } from '../common/bottomOverflow'
import { handCardHeight, handRestStep } from '../common/handLayout'
import { PopLayerProvider } from '../common/PopLayer'
import { LONG_PRESS_MS, SELECT_PRESS_MS } from '../common/useLongPressHover'
import { CombatDragContext } from './combatDragApi'
import { CombatDragProvider } from './CombatDragContext'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { resolveCombatRelease } from './combatDrop'
import {
  COMBAT_HAND_CONFIG,
  combatHandDragEscapePx,
  combatHandHoverStep,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'
import { CombatHands } from './CombatHands'
import type { CombatSkirmish, CombatState } from './combatTypes'

const VW = 1280
const VH = 720

const HAND = [cardId(101), cardId(102), cardId(103), cardId(104), cardId(105)] as const
const COUNT = HAND.length

/** Where the test pretends the viewer cluster's box is. Only meaningful relative to
 *  `FAN_CENTRE_X`, which is what the component captures when a scrub begins. */
const CLUSTER_RECT = { left: 700, top: 520, width: 360, height: 133 }
const FAN_CENTRE_X = CLUSTER_RECT.left + CLUSTER_RECT.width / 2

function cardDef(id: (typeof HAND)[number], name: string): CardDef {
  return { id, name, art: `/assets/cards/combat/${id}.jpg` }
}

function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-viewer',
    defender: 'p-opponent',
    viewer: 'p-viewer',
    hands: { viewer: [...HAND], opponentCount: 2 },
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root

function cfg() {
  return { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(VW) }
}

const CARD_H_PX = Math.round(handCardHeight(COMBAT_HAND_CONFIG))
const REST_Y = hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')
const CLUSTER_Y = hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'clusterHover')

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(window, 'innerWidth', { value: VW, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: VH, writable: true, configurable: true })
  useUiStore.getState().setSelectedCardId(null)
  useCombatStore.setState(battle())
  useGameStore.setState((s) => ({
    ...s,
    players: [],
    catalog: {
      ...s.catalog,
      cards: Object.fromEntries(HAND.map((id, i) => [id, cardDef(id, `Card ${i}`)])),
    },
  }))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.getState().end()
  vi.mocked(resolveCombatRelease).mockClear()
  vi.useRealTimers()
})

function render(startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root.render(
      <PopLayerProvider>
        <CombatDragContext.Provider value={{ startDrag: startDrag as never, release: () => {} }}>
          <CombatHands />
        </CombatDragContext.Provider>
      </PopLayerProvider>,
    )
  })
  stubClusterRect()
}

/** Section 5's end-to-end harness: the REAL drag controller, with its real `window` listeners, its
 *  real ghost and its real release path. Everything above uses the stub provider instead, because a
 *  `vi.fn()` is the clearer assertion when the question is only "was the drag started". */
function renderWithRealDrag(): void {
  act(() => {
    root.render(
      <PopLayerProvider>
        <CombatDragProvider>
          <CombatHands />
        </CombatDragProvider>
      </PopLayerProvider>,
    )
  })
  stubClusterRect()
}

function stubClusterRect(): void {
  const el = clusterEl()
  el.getBoundingClientRect = () =>
    ({
      ...CLUSTER_RECT,
      right: CLUSTER_RECT.left + CLUSTER_RECT.width,
      bottom: CLUSTER_RECT.top + CLUSTER_RECT.height,
      x: CLUSTER_RECT.left,
      y: CLUSTER_RECT.top,
      toJSON: () => ({}),
    }) as DOMRect
}

const clusterEl = () =>
  container.querySelector('.hud-combat-hands__cluster--viewer') as HTMLElement
const handCards = () =>
  Array.from(
    container.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card'),
  ) as HTMLElement[]
const selected = () => useUiStore.getState().selectedCardId
const enlargedEl = () => document.querySelector('.hud-card-enlarged') as HTMLElement | null
const enlargedSrc = () => enlargedEl()?.querySelector('img')?.getAttribute('src') ?? null
const enlargedRect = () => {
  const el = enlargedEl()
  if (!el) return null
  const { left, top, width, height } = el.style
  return { left, top, width, height }
}

/** Every card's current vertical offset — "how much of this card is hidden", i.e. the tier. */
function liftYs(): number[] {
  return handCards().map((el) => Number(/,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))
}

/** Every card's current horizontal offset from the fan's own centre — [this task] the tap-lift's
 *  OTHER effect now: a tap sets the same `hovered` state the mouse-hover tests in
 *  `CombatHands.test.tsx` re-spread on, so "clicking on mobile" (the live ask's own words) must fan
 *  out too, not just lift. */
function liftXs(): number[] {
  return handCards().map((el) => Number(/\+ (-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))
}

interface PointerOpts {
  type?: string
  id?: number
  x?: number
  y?: number
}

function dispatchPointer(el: Element, name: string, opts: PointerOpts = {}): void {
  const { type = 'touch', id = 1, x = FAN_CENTRE_X, y = CLUSTER_RECT.top } = opts
  act(() => {
    el.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: type,
        clientX: x,
        clientY: y,
      }),
    )
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function clickOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

/** A clientX squarely on card `index`'s visible strip — half a step past its own left edge, which
 *  under any overlap is a point card `index` is the frontmost card over. Derived from the same fan
 *  geometry the component renders with, so this file hard-codes no pixel. */
function xOnCard(index: number): number {
  const c = cfg()
  const step = handRestStep(COUNT, c)
  return FAN_CENTRE_X + (index - (COUNT - 1) / 2) * step - c.cardWidth / 2 + step / 2
}

/** Press and hold card `index` until the prominent display opens, leaving the finger DOWN. */
function holdOpen(index: number, id = 1): void {
  dispatchPointer(handCards()[index]!, 'pointerdown', { id, x: xOnCard(index) })
  advance(SELECT_PRESS_MS)
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 1. Tap the fan to lift it
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('tap-to-lift — the touch substitute for hovering the fan', () => {
  it('rests hidden, lifts on a tap, and drops on the next tap', () => {
    render()
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))

    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    expect(liftYs()).toEqual(Array(COUNT).fill(CLUSTER_Y))
    expect(CLUSTER_Y).toBeLessThan(REST_Y)

    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))
  })

  it('a tap that lands on a CARD still lifts the fan — "tapping the general card hand area"', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { x: xOnCard(2) })
    dispatchPointer(handCards()[2]!, 'pointerup', { x: xOnCard(2) })
    clickOn(handCards()[2]!)
    expect(liftYs()).toEqual(Array(COUNT).fill(CLUSTER_Y))
    // …and selects nothing: on touch only a HOLD opens a card (H5).
    expect(selected()).toBeNull()
  })

  it('a tap outside the fan drops the lift — the ONE shared document listener, second job', () => {
    render()
    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    expect(liftYs()).toEqual(Array(COUNT).fill(CLUSTER_Y))

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown')
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))
    outside.remove()
  })

  it('never reaches the per-card tier on touch — the fan lifts as a whole, nothing more', () => {
    render()
    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    // All five equal: no single card is at `cardHover` (0).
    expect(new Set(liftYs()).size).toBe(1)
    expect(liftYs()).not.toContain(0)
  })

  it('[this task, live feedback: "clicking on mobile" must also fan out] a tap ALSO re-spreads the fan horizontally, not just vertically', () => {
    render()
    const atRest = liftXs()
    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    const hovered = liftXs()
    expect(hovered).not.toEqual(atRest)
    const expectedHoverStep = combatHandHoverStep(COUNT, VW, VH, cfg())
    const expectedRestStep = handRestStep(COUNT, cfg())
    expect(expectedHoverStep).toBeGreaterThan(expectedRestStep) // the cap isn't degenerate at this size
    // ⭐⭐ [Live feedback, follow-up — *"It can get much closer to the middle so fan out to the left
    // should be possible much more"*] The fan no longer grows symmetrically, so "the outermost card
    // moved further from centre" (what this assertion used to say) is now the WRONG shape: the
    // rightmost card is the OUTER, screen-edge one and it is deliberately PINNED. What must grow is
    // the span, and all of that growth must go leftward/inward.
    const restSpan = atRest[COUNT - 1]! - atRest[0]!
    const hoverSpan = hovered[COUNT - 1]! - hovered[0]!
    expect(hoverSpan).toBeGreaterThan(restSpan)
    expect(hovered[0]!).toBeLessThan(atRest[0]!) // the inner end moved toward the middle…
    // …and the outer end did not move. Within half a pixel, not exactly: `handContainerWidth`
    // ROUNDS its own answer and the shift is derived from it, so the pin can land up to a quarter
    // pixel off the un-rounded resting span. (`CombatHands.test.tsx` states the pin as the exact
    // identity it is, against the rounded footprint the shift is actually computed from.)
    expect(Math.abs(hovered[COUNT - 1]! - atRest[COUNT - 1]!)).toBeLessThanOrEqual(0.5)

    // Tapping again drops back to the SAME resting spread.
    dispatchPointer(clusterEl(), 'pointerdown')
    dispatchPointer(clusterEl(), 'pointerup')
    clickOn(clusterEl())
    expect(liftXs()).toEqual(atRest)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 2. Hold a card to open it
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('hold-to-open — the same duration every other card in the app answers to', () => {
  it('SELECT_PRESS_MS IS LONG_PRESS_MS — asserted as an identity, not as 400', () => {
    expect(SELECT_PRESS_MS).toBe(LONG_PRESS_MS)
  })

  it('a hold of exactly SELECT_PRESS_MS opens the pressed card in the prominent display', () => {
    render()
    holdOpen(3)
    expect(selected()).toBe(HAND[3])
    expect(enlargedEl()).not.toBeNull()
    // The FIXED anchor, structurally — the same rect every hand card in the app opens in.
    expect(document.querySelector('.hud-card-enlarged--prompt')).not.toBeNull()
  })

  it('a hold one millisecond short opens nothing — and releasing still LIFTS the fan', () => {
    render()
    dispatchPointer(handCards()[3]!, 'pointerdown', { x: xOnCard(3) })
    advance(SELECT_PRESS_MS - 1)
    expect(selected()).toBeNull()

    dispatchPointer(handCards()[3]!, 'pointerup', { x: xOnCard(3) })
    clickOn(handCards()[3]!)
    expect(selected()).toBeNull()
    expect(liftYs()).toEqual(Array(COUNT).fill(CLUSTER_Y))
  })

  it('the hold does NOT also toggle the fan on release — cancelTap', () => {
    render()
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(1) })
    clickOn(handCards()[1]!)
    expect(selected()).toBe(HAND[1])
    // The press opened a card, so its release was not a tap: the fan is still at rest.
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 3. The scrub
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('swipe-to-scrub — sliding after the hold swaps which card is prominent', () => {
  it('sliding LEFT walks the prominent display down the fan; sliding RIGHT walks it back', () => {
    render()
    holdOpen(3)
    for (const target of [2, 1, 0]) {
      dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
    }
    for (const target of [1, 2, 3, 4]) {
      dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
    }
  })

  it('the ART changes with it — a different card, not just a class', () => {
    render()
    holdOpen(0)
    expect(enlargedSrc()).toBe(`/assets/cards/combat/${HAND[0]}.jpg`)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4) })
    expect(enlargedSrc()).toBe(`/assets/cards/combat/${HAND[4]}.jpg`)
  })

  it('the box does not move — the prominent rect is byte-identical at every step', () => {
    render()
    holdOpen(2)
    const rect = enlargedRect()
    expect(rect).not.toBeNull()
    for (const target of [0, 4, 1, 3]) {
      dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
      expect(enlargedRect()).toEqual(rect)
    }
  })

  it('clamps at both ends rather than closing', () => {
    render()
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: FAN_CENTRE_X - 5000 })
    expect(selected()).toBe(HAND[0])
    dispatchPointer(handCards()[2]!, 'pointermove', { x: FAN_CENTRE_X + 5000 })
    expect(selected()).toBe(HAND[COUNT - 1])
  })

  it('scrubbing back over the card the hold opened re-shows it — a scrub SETS, never toggles', () => {
    render()
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(4) })
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(2) })
    expect(selected()).toBe(HAND[2])
    expect(enlargedEl()).not.toBeNull()
  })

  it('release ends the scrub and leaves the last-scrubbed card open', () => {
    render()
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(4) })
    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(4) })
    clickOn(handCards()[1]!)
    expect(selected()).toBe(HAND[4])
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(0) })
    expect(selected()).toBe(HAND[4])
  })

  it("a SECOND finger's moves are ignored — one pointer owns the scrub", () => {
    render()
    holdOpen(3, 1)
    dispatchPointer(handCards()[3]!, 'pointermove', { id: 2, x: xOnCard(0) })
    expect(selected()).toBe(HAND[3])
    dispatchPointer(handCards()[3]!, 'pointermove', { id: 1, x: xOnCard(0) })
    expect(selected()).toBe(HAND[0])
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 4. A drag is neither
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('a press that travels does neither — H5, one threshold for both gestures', () => {
  it('a swipe selects nothing, and waiting the hold out afterwards still opens nothing', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { x: xOnCard(2) })
    advance(SELECT_PRESS_MS - 1)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(0) })
    expect(selected()).toBeNull()
    advance(SELECT_PRESS_MS)
    expect(selected()).toBeNull()
  })

  it('and it does not lift the fan on release either', () => {
    render()
    dispatchPointer(clusterEl(), 'pointerdown', { x: FAN_CENTRE_X })
    dispatchPointer(clusterEl(), 'pointermove', { x: FAN_CENTRE_X + 200 })
    dispatchPointer(clusterEl(), 'pointerup', { x: FAN_CENTRE_X + 200 })
    clickOn(clusterEl())
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 5. ⭐⭐ One press, TWO PHASES — the hold, the SCRUB and the placement drag share a finger
// ─────────────────────────────────────────────────────────────────────────────────────────────

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
  }
}

/** `PLACE_COMBAT_CARDS` with the viewer (== attacker) awaiting — `combatCardPlacementSide` answers
 *  `'viewer'`, so every viewer hand card is a live drag source. Two rows, so a real release has
 *  somewhere to land. */
function placementBattle(): CombatState {
  return battle({
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'ATTACKER',
    skirmishes: [skirmish(), skirmish()],
  })
}

/** ⭐⭐ [Live report, this round] The discrimination rule's own number, imported rather than
 *  hard-coded — the component derives it from the same `cardHeightPx` this file already computes,
 *  so retuning `COMBAT_HAND_OVERFLOW.rest` moves both together (hazard H9: never a pinned pixel
 *  that only agrees with the implementation today). */
const ESCAPE_PX = combatHandDragEscapePx(CARD_H_PX)

/** Straight up and clear of the hand — the one direction that means "drag" and cannot be confused
 *  with a scrub. Deliberately far past `ESCAPE_PX`, since the boundary itself has its own test. */
const AWAY_Y = CLUSTER_RECT.top - 240
/** Further on: a release where the drag began counts as a tap and only picks the card. */
const DROP_Y = AWAY_Y - 60

describe('hold-to-open DURING placement — still open, and now with the scrub back', () => {
  it('a hold of SELECT_PRESS_MS opens the prominent display on a card that IS a drag source', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    expect(selected()).toBe(HAND[0])
    expect(enlargedEl()).not.toBeNull()
    // Still the FIXED prompt anchor, the same rect every other hand card in the app opens in.
    expect(document.querySelector('.hud-card-enlarged--prompt')).not.toBeNull()
  })

  it('⭐⭐ THE REPORTED BUG: holding, then swiping sideways, SWITCHES which card is prominent', () => {
    // *"the „swiping" over the card hand for quickly switching the cards in the prominent view does
    // not work (as it collides with the drag and drop)."* This is section 3's gesture, performed
    // during placement — the exact case that used to dismiss the display instead of scrubbing it.
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    expect(selected()).toBe(HAND[0])
    for (const target of [1, 2, 3, 4, 2, 0]) {
      dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
      expect(enlargedEl()).not.toBeNull()
    }
    // The ART follows too — a different card, not just a different class.
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4) })
    expect(enlargedSrc()).toBe(`/assets/cards/combat/${HAND[4]}.jpg`)
    // …and no amount of sideways travel has started a drag.
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the prominent box does not move as the scrub walks the fan, during placement either', () => {
    useCombatStore.setState(placementBattle())
    render()
    holdOpen(2)
    const rect = enlargedRect()
    expect(rect).not.toBeNull()
    for (const target of [0, 4, 1, 3]) {
      dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(target) })
      expect(enlargedRect()).toEqual(rect)
    }
  })

  it('⭐ the drag is DEFERRED: pointerdown alone starts nothing at all', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[0]!, 'pointerdown', { x: xOnCard(0) })
    // The premise the previous round rested on, inverted by the live report: *"The drag and drop
    // should only start after moving the thumb upwards away from the card hand."*
    expect(startDrag).not.toHaveBeenCalled()
    advance(SELECT_PRESS_MS)
    expect(startDrag).not.toHaveBeenCalled()
    expect(selected()).toBe(HAND[0])
  })

  it('a release without leaving the hand leaves the display open and starts no drag at all', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointerup', { x: xOnCard(2) })
    clickOn(handCards()[2]!)
    expect(selected()).toBe(HAND[2])
    expect(enlargedEl()).not.toBeNull()
    expect(startDrag).not.toHaveBeenCalled()
    // And the press that opened it was not a tap, so the fan did not also lift (`cancelTap`).
    expect(liftYs()).toEqual(Array(COUNT).fill(REST_Y))
  })

  it('…and it is then dismissable the ordinary way, by a pointerdown outside every cluster', () => {
    useCombatStore.setState(placementBattle())
    render()
    holdOpen(2)
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown')
    expect(selected()).toBeNull()
    outside.remove()
  })

  it('jitter under the threshold does nothing — a still thumb keeps inspecting', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointermove', {
      x: xOnCard(1) + CLICK_TRAVEL_THRESHOLD_PX,
      y: CLUSTER_RECT.top - CLICK_TRAVEL_THRESHOLD_PX,
    })
    expect(selected()).toBe(HAND[1])
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('the discrimination rule — sideways is a scrub, upward is a drag', () => {
  it('⭐ sideways movement NEVER starts a drag, however far it goes', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: FAN_CENTRE_X - 5000 })
    dispatchPointer(handCards()[2]!, 'pointermove', { x: FAN_CENTRE_X + 5000 })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('nor does a swipe with no hold behind it — sideways is sideways either way', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[2]!, 'pointerdown', { x: xOnCard(2) })
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(0) })
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(4) })
    expect(startDrag).not.toHaveBeenCalled()
    expect(selected()).toBeNull()
  })

  it('nor does moving DOWN — only "away from the card hand" counts, and down is into it', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', {
      x: xOnCard(2),
      y: CLUSTER_RECT.top + ESCAPE_PX * 3,
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('⭐ the boundary is combatHandDragEscapePx: one pixel short is still an inspect, one pixel over is a drag', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointermove', {
      x: xOnCard(1),
      y: CLUSTER_RECT.top - (ESCAPE_PX - 1),
    })
    expect(startDrag).not.toHaveBeenCalled()
    // Well past the 5px click boundary already, and yet the display is untouched — the two
    // thresholds are ordered, not competing.
    expect(ESCAPE_PX - 1).toBeGreaterThan(CLICK_TRAVEL_THRESHOLD_PX)
    expect(selected()).toBe(HAND[1])

    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(1), y: CLUSTER_RECT.top - ESCAPE_PX })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(selected()).toBeNull()
  })

  it('an upward drag with a LARGE horizontal component still counts — this is not an axis test', () => {
    // A skirmish slot up and to the left: |dx| is far bigger than |dy|, and `|dy| > |dx|` would
    // refuse the most ordinary placement gesture there is.
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[4]!, 'pointerdown', { x: xOnCard(4) })
    dispatchPointer(handCards()[4]!, 'pointermove', {
      x: xOnCard(4) - 600,
      y: CLUSTER_RECT.top - ESCAPE_PX,
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[4] })
  })

  it('⭐ moving up BEFORE the hold fires starts the drag and opens no preview, then or ever', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[2]!, 'pointerdown', { x: xOnCard(2) })
    advance(SELECT_PRESS_MS - 1)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(2), y: AWAY_Y })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[2] })
    advance(SELECT_PRESS_MS * 2)
    expect(selected()).toBeNull()
    expect(enlargedEl()).toBeNull()
  })

  it('⭐ once dragging, the press is LATCHED — sideways movement never resumes the scrub', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0), y: AWAY_Y })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(selected()).toBeNull()
    // Back down INTO the fan and along it: the very movement that scrubbed a moment ago.
    for (const target of [1, 2, 3, 4]) {
      dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBeNull()
    }
    // …and no second drag was started either.
    expect(startDrag).toHaveBeenCalledTimes(1)
  })

  it('a second finger cannot hijack an in-flight gesture, before or after the drag starts', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0, 1)
    // Finger 2 presses another card: it must not become the tracked press…
    dispatchPointer(handCards()[3]!, 'pointerdown', { id: 2, x: xOnCard(3) })
    // …and its moves must not scrub or drag.
    dispatchPointer(handCards()[3]!, 'pointermove', { id: 2, x: xOnCard(4) })
    dispatchPointer(handCards()[3]!, 'pointermove', { id: 2, x: xOnCard(3), y: AWAY_Y })
    expect(startDrag).not.toHaveBeenCalled()
    expect(selected()).toBe(HAND[0])
    // Finger 1 still owns the gesture, and still both scrubs and drags.
    dispatchPointer(handCards()[0]!, 'pointermove', { id: 1, x: xOnCard(2) })
    expect(selected()).toBe(HAND[2])
    dispatchPointer(handCards()[0]!, 'pointermove', { id: 1, x: xOnCard(2), y: AWAY_Y })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[2] })
  })

  it('pointercancel mid-gesture leaves nothing stuck — no drag, and the next press works', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointercancel', { x: xOnCard(0) })
    // The cancelled press cannot drag any more, however far the (now untracked) pointer moves.
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0), y: AWAY_Y })
    expect(startDrag).not.toHaveBeenCalled()
    // …and a completely fresh press still holds, scrubs and drags.
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(3) })
    expect(selected()).toBe(HAND[3])
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(3), y: AWAY_Y })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[3] })
  })

  it('pointerleave mid-gesture does the same', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[0]!, 'pointerdown', { x: xOnCard(0) })
    // ⚠ `new PointerEvent('pointerleave')` is NOT how React delivers `onPointerLeave` — it
    // synthesizes enter/leave from `pointerout`/`pointerover` plus `relatedTarget`. Dispatching the
    // raw leave event reaches no handler at all, which would make this test pass for no reason.
    act(() => {
      handCards()[0]!.dispatchEvent(
        new PointerEvent('pointerout', {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: xOnCard(0),
          clientY: CLUSTER_RECT.top,
          relatedTarget: document.body,
        }),
      )
    })
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0), y: AWAY_Y })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('⭐⭐ the payoff — the drag carries the card the scrub landed on', () => {
  it('hold card 0, scrub to card 4, lift away: the payload is card 4, not card 0', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4) })
    expect(selected()).toBe(HAND[4])
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4), y: AWAY_Y })
    expect(startDrag).toHaveBeenCalledTimes(1)
    // THE assertion of this whole round: the ghost and the prominent display named the same card.
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[4] })
    expect(startDrag.mock.calls[0][0]).not.toMatchObject({ cardId: HAND[0] })
  })

  it('and the ART on the payload is the scrubbed card’s too, not the pressed card’s', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(3)
    dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(1) })
    dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(1), y: AWAY_Y })
    expect(startDrag.mock.calls[0][0]).toMatchObject({
      cardId: HAND[1],
      art: `/assets/cards/combat/${HAND[1]}.jpg`,
    })
  })

  it('⭐ end to end, with the REAL controller: the SCRUBBED card is the one that lands in the skirmish', () => {
    useCombatStore.setState(placementBattle())
    renderWithRealDrag()
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(3) })
    expect(selected()).toBe(HAND[3])
    expect(useCombatDragStore.getState().dragging).toBe(false) // still inspecting

    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(3), y: AWAY_Y })
    expect(selected()).toBeNull()
    expect(enlargedEl()).toBeNull()
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(useCombatDragStore.getState().payload).toMatchObject({
      kind: 'combatCard',
      cardId: HAND[3],
    })
    // The controller's own window listener is live from this instant on.
    expect(getCombatPointer()).toEqual({ clientX: xOnCard(3), clientY: AWAY_Y })

    // ONE controlled hit — `combatDrop.test.ts` owns proving that real coordinates resolve to real
    // slots; what this file owns is that the gesture reaches the release path at all, carrying the
    // right card. Everything else about the release is the real thing.
    vi.mocked(resolveCombatRelease).mockImplementationOnce((payload) => ({
      kind: 'placeCard',
      cardId: (payload as { cardId: (typeof HAND)[number] }).cardId,
      row: 0,
      slot: 'standard',
    }))
    dispatchPointer(handCards()[0]!, 'pointerup', { x: xOnCard(3), y: DROP_Y })

    expect(useCombatDragStore.getState().dragging).toBe(false)
    expect(useCombatStore.getState().skirmishes[0]!.attackerCards.standard).toBe(HAND[3])
    expect(useCombatStore.getState().hands.viewer).not.toContain(HAND[3])
    // The card that was merely PRESSED is untouched — still in the hand.
    expect(useCombatStore.getState().hands.viewer).toContain(HAND[0])
  })
})

describe('the drag itself still works end to end, deferred or not', () => {
  it('⭐ a plain drag — no hold at all — still places the card and removes it from the hand', () => {
    useCombatStore.setState(placementBattle())
    renderWithRealDrag()
    dispatchPointer(handCards()[1]!, 'pointerdown', { x: xOnCard(1) })
    // Deferred: nothing yet.
    expect(useCombatDragStore.getState().dragging).toBe(false)
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(1), y: AWAY_Y })
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(selected()).toBeNull()
    vi.mocked(resolveCombatRelease).mockReturnValueOnce({
      kind: 'placeCard',
      cardId: HAND[1],
      row: 1,
      slot: 'reinforcement',
    })
    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(1), y: DROP_Y })
    expect(useCombatStore.getState().skirmishes[1]!.attackerCards.reinforcement).toBe(HAND[1])
    expect(useCombatStore.getState().hands.viewer).not.toContain(HAND[1])
  })

  it('letting go where the drag began picks the card instead of dropping it', () => {
    useCombatStore.setState(placementBattle())
    renderWithRealDrag()
    dispatchPointer(handCards()[1]!, 'pointerdown', { x: xOnCard(1) })
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(1), y: AWAY_Y })
    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(1), y: AWAY_Y })
    expect(useCombatDragStore.getState().dragging).toBe(false)
    expect(useCombatDragStore.getState().picked).toMatchObject({ cardId: HAND[1] })
    expect(useCombatStore.getState().hands.viewer).toContain(HAND[1])
  })

  it('after a completed drop the hand is usable again — the press guard cannot strand itself', () => {
    // The one hazard the new "one pointer owns the press" rule introduces: the dropped card's
    // element UNMOUNTS as part of the release, so if the press were only forgotten by that element's
    // own handlers running afterwards, a stale entry would refuse every later press. (It is not:
    // `pointerup` reaches the card's React handler before the controller's `window` listener applies
    // the release.)
    useCombatStore.setState(placementBattle())
    renderWithRealDrag()
    dispatchPointer(handCards()[1]!, 'pointerdown', { x: xOnCard(1) })
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(1), y: AWAY_Y })
    vi.mocked(resolveCombatRelease).mockReturnValueOnce({
      kind: 'placeCard',
      cardId: HAND[1],
      row: 0,
      slot: 'standard',
    })
    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(1), y: DROP_Y })
    expect(useCombatStore.getState().hands.viewer).not.toContain(HAND[1])

    // A fresh press on the (now four-card) hand still holds, scrubs and drags.
    const remaining = useCombatStore.getState().hands.viewer
    dispatchPointer(handCards()[0]!, 'pointerdown', { x: xOnCard(0), id: 3 })
    advance(SELECT_PRESS_MS)
    expect(selected()).toBe(remaining[0])
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0), y: AWAY_Y, id: 3 })
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(useCombatDragStore.getState().payload).toMatchObject({ cardId: remaining[0] })
  })

  it('a peek left open by an EARLIER press goes away once the next press leaves the hand', () => {
    useCombatStore.setState(placementBattle())
    render()
    holdOpen(3)
    dispatchPointer(handCards()[3]!, 'pointerup', { x: xOnCard(3) })
    expect(selected()).toBe(HAND[3])
    // A second, ordinary drag press on a different card: no hold, just the upward escape.
    dispatchPointer(handCards()[0]!, 'pointerdown', { x: xOnCard(0) })
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0), y: AWAY_Y })
    expect(selected()).toBeNull()
  })

  it('the moment placement stops being on offer, the scrub still works and nothing drags', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    act(() => {
      useCombatStore.setState(battle({ step: 'RESOLVE_SKIRMISHES' }))
    })
    holdOpen(2)
    expect(selected()).toBe(HAND[2])
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(4) })
    expect(selected()).toBe(HAND[4])
    // …and moving up is not a drag either, because there is no drag to start.
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(4), y: AWAY_Y })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('mouse during placement is byte-identical to before', () => {
  it('⭐ a mouse drag still starts on pointerdown — the deferral is the thumb’s path only', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[1]!, 'pointerdown', { type: 'mouse', x: xOnCard(1) })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[1] })
  })

  it('a held mouse button opens nothing, however long it is held', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[1]!, 'pointerdown', { type: 'mouse', x: xOnCard(1) })
    advance(SELECT_PRESS_MS * 10)
    expect(selected()).toBeNull()
    expect(startDrag).toHaveBeenCalledTimes(1)
  })

  it('a mouse click selects nothing — the drag owns the press for a mouse, as it always did', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[1]!, 'pointerdown', { type: 'mouse', x: xOnCard(1) })
    clickOn(handCards()[1]!)
    expect(selected()).toBeNull()
    expect(startDrag).toHaveBeenCalledTimes(1)
  })

  it('a mouse drag does not clear a display opened before placement began', () => {
    render()
    // Opened while placement was NOT on offer, by the ordinary mouse click.
    dispatchPointer(handCards()[4]!, 'pointerdown', { type: 'mouse', x: xOnCard(4) })
    clickOn(handCards()[4]!)
    expect(selected()).toBe(HAND[4])
    act(() => {
      useCombatStore.setState(placementBattle())
    })
    dispatchPointer(handCards()[0]!, 'pointerdown', { type: 'mouse', x: xOnCard(0) })
    dispatchPointer(handCards()[0]!, 'pointermove', { type: 'mouse', x: xOnCard(0), y: AWAY_Y })
    // Neither the deferral nor the handover is reachable by a mouse (H6): nothing changed for it.
    expect(selected()).toBe(HAND[4])
  })

  it('a pointer that does not name its type keeps the pointerdown drag too — the allow-list, not `!== mouse`', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[1]!, 'pointerdown', { type: '', x: xOnCard(1) })
    expect(startDrag).toHaveBeenCalledTimes(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 6. Mouse is unchanged, and no listener was added (H4)
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('mouse behaviour, and hazard H4', () => {
  it('a held mouse button opens nothing, and therefore scrubs nothing', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { type: 'mouse', x: xOnCard(2) })
    advance(SELECT_PRESS_MS * 10)
    expect(selected()).toBeNull()
    dispatchPointer(handCards()[2]!, 'pointermove', { type: 'mouse', x: xOnCard(0) })
    expect(selected()).toBeNull()
  })

  it('a mouse CLICK still selects, and a second click closes', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { type: 'mouse', x: xOnCard(2) })
    clickOn(handCards()[2]!)
    expect(selected()).toBe(HAND[2])
    clickOn(handCards()[2]!)
    expect(selected()).toBeNull()
  })

  it('a whole hold-and-scrub gesture adds no document listener of its own', () => {
    render()
    const addSpy = vi.spyOn(document, 'addEventListener')
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(4) })
    dispatchPointer(handCards()[2]!, 'pointerup', { x: xOnCard(4) })
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(0)
    addSpy.mockRestore()
  })

  it('[this task] nor does the whole hold-then-drag gesture during placement — still ONE, mounted once', () => {
    useCombatStore.setState(placementBattle())
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    renderWithRealDrag()
    // Exactly one `pointerdown` listener for the whole mounted tree — `useCardSelection`'s, retained
    // once (H4). The mount itself is inside the spy's window, so this counts the install too.
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1)
    const installed = addSpy.mock.calls.filter(([type]) => type === 'pointerdown').length
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(0) + 30, y: AWAY_Y })
    dispatchPointer(handCards()[0]!, 'pointerup', { x: xOnCard(0) + 30, y: AWAY_Y })
    // The gesture — hold, dismissal and drop alike — installed none of its own.
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(installed)
    expect(removeSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(0)
    addSpy.mockRestore()
    removeSpy.mockRestore()
  })
})

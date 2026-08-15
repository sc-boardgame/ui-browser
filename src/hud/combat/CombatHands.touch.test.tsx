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
 * card is a **combat drag source** the press belongs to the drag controller, so none of the above
 * arms. That is the "one press, one meaning" rule in `CombatHands.tsx`'s header, and it is what
 * keeps combat drag-and-drop — explicitly out of scope for this task — working untouched.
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
import { cardId } from '../../engine/types'
import type { CardDef } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { COMBAT_HAND_OVERFLOW, hiddenPx } from '../common/bottomOverflow'
import { handCardHeight, handRestStep } from '../common/handLayout'
import { PopLayerProvider } from '../common/PopLayer'
import { LONG_PRESS_MS, SELECT_PRESS_MS } from '../common/useLongPressHover'
import { CombatDragContext } from './combatDragApi'
import { COMBAT_HAND_CONFIG, combatHandHoverStep, combatHandMaxFanWidthPx } from './combatHandConfig'
import { CombatHands } from './CombatHands'
import type { CombatState } from './combatTypes'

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
  vi.useRealTimers()
})

function render(startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root.render(
      <PopLayerProvider>
        <CombatDragContext.Provider value={{ startDrag: startDrag as never }}>
          <CombatHands />
        </CombatDragContext.Provider>
      </PopLayerProvider>,
    )
  })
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
// 5. One press, one meaning — combat drag is out of scope and stays untouched
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('while a card is a combat drag source, the press belongs to the drag', () => {
  function placementBattle(): CombatState {
    return battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
  }

  it('a touch press starts the drag immediately, exactly as it always did', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[0]!, 'pointerdown', { x: xOnCard(0) })
    expect(startDrag).toHaveBeenCalledTimes(1)
    expect(startDrag.mock.calls[0][0]).toMatchObject({ kind: 'combatCard', cardId: HAND[0] })
  })

  it('and holding it opens NOTHING — no press timer is armed, so the two gestures cannot fight', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    expect(selected()).toBeNull()
    expect(enlargedEl()).toBeNull()
  })

  it('nor does sliding scrub anything', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4) })
    expect(selected()).toBeNull()
  })

  it('nor does a mouse click select — one rule, both pointer types', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    dispatchPointer(handCards()[1]!, 'pointerdown', { type: 'mouse', x: xOnCard(1) })
    clickOn(handCards()[1]!)
    expect(selected()).toBeNull()
    expect(startDrag).toHaveBeenCalledTimes(1)
  })

  it('the moment placement stops being on offer, every gesture comes back', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(placementBattle())
    render(startDrag)
    act(() => {
      useCombatStore.setState(battle({ step: 'RESOLVE_SKIRMISHES' }))
    })
    holdOpen(2)
    expect(selected()).toBe(HAND[2])
    expect(startDrag).not.toHaveBeenCalled()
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
})

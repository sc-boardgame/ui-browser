// @vitest-environment jsdom
/**
 * CombatHands.test.tsx — milestone C.3 (doc 07 §3, doc 07 §5's "four required component tests").
 *
 * What this file proves, each pinned to an acceptance line:
 *  - Both clusters render (doc 07 §5).
 *  - The viewer's hand renders through the REAL `<Card>` (`.hud-card`, `<Card>`'s own class) and its
 *    fan positions come from the REAL `computeHandLayout`, not eyeballed numbers — every wrapper's
 *    `transform` is compared against a value computed independently, the same way the component
 *    computes it, structurally rather than by inspection (H4's review gate).
 *  - The opponent's hand renders through the REAL `<CardBack>` (`.hud-cardback`), sized to
 *    `hands.opponentCount` — never card identities — using the OPPONENT's own leader back art
 *    (`cardBackArtFromHeroArt`), and the SAME fan geometry MIRRORED (translateX and rotateDeg both
 *    negated).
 *  - An unresolvable opponent player id degrades to the shared fallback back art rather than
 *    throwing (the same two-step degrade the rest of doc 05 documents).
 *  - Enlarging a viewer card grows the overlay UPWARD (pinned near the top margin), never off the
 *    bottom edge — through the real `<Card enlargeAnchor="preview">` + `<CardEnlargedOverlay>` path,
 *    triggered via a real `focus` event (the same synchronous trigger `Card.tsx`'s `handleFocus`
 *    uses, so no fake timers are needed to reach the hover-delay path).
 *
 * ## Wave 2, K.2 — hand cards become drag sources; Part 1 (maintainer requirement) removes the
 * ## opponent side of it entirely
 *
 *  - The viewer's hand cards start a drag with a correct `CombatCardDragPayload`
 *    (`kind: 'combatCard'`, `from: { kind: 'hand' }`, real `art`/`color`) only when `canAct(state,
 *    'viewer')` in `PLACE_COMBAT_CARDS` (doc 09 §3.3's gate table).
 *  - The opponent (left) cluster has **no `onPointerDown` at all, in any mode or phase** — Part 1's
 *    "the current player is always on the right" ruling deletes `hands.opponent`/
 *    `selectOpponentHand` and the whole hot-seat opponent-drag mechanism K.2 originally built.
 *  - Part 2 (maintainer requirement): a spectator (`viewerBattleSide === null`) never drags from
 *    the viewer cluster either, and that cluster renders backs, not `<Card>` faces, for them.
 */
import { BASE_RULESET_SKIRMISH_RESOLUTION } from '../../engine/__fixtures__/baseRuleset.js'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardId } from '../../engine/types'
import type { CardDef, PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { factionColorFromHeroArt } from '../../state/factions'
import {
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverStep,
  handRestStep,
} from '../common/handLayout'
import {
  COMBAT_HAND_OVERFLOW,
  cardLiftPx,
  hiddenPx,
  overflowTranslateYPx,
  visiblePx,
} from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import { useUiStore } from '../../state/uiStore'
import { PopLayerProvider } from '../common/PopLayer'
import { CombatDragContext } from './combatDragApi'
import {
  COMBAT_COMMANDS_PHONE_RESERVE_PX,
  COMBAT_COMMANDS_RESERVE_PX,
  COMBAT_HAND_CONFIG,
  COMBAT_HANDS_EDGE_PADDING_PX,
  COMBAT_HAND_MAX_WIDTH_VW_FRACTION,
  combatHandHoverMaxFanSpanPx,
  combatHandHoverShiftPx,
  combatHandHoverStep,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'
import { CombatHands } from './CombatHands'
import type { CombatState } from './combatTypes'
import type { CombatPendingDecision } from '../../state/combatTypes'

const __dirname = dirname(fileURLToPath(import.meta.url))

const V1 = cardId(101)
const V2 = cardId(102)
const V3 = cardId(103)
const O1 = cardId(201)
const O2 = cardId(202)

function cardDef(id: ReturnType<typeof cardId>, name: string): CardDef {
  return { id, name, art: `/assets/cards/combat/${id}.jpg` }
}

function player(id: string, heroArt: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'protoss',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

/** A minimal, self-consistent battle (CBT-BG-070's shape not needed here — CombatHands never reads
 *  `skirmishes`/`units`/`staging`). Viewer is the ATTACKER, so the opponent is the DEFENDER. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-viewer',
    defender: 'p-opponent',
    viewer: 'p-viewer',
    hands: { viewer: [V1, V2, V3], opponentCount: 4 },
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

/** [K.2] `startDrag` defaults to a silent no-op so every pre-existing test above is unaffected;
 *  drag tests below pass a `vi.fn()` spy through the real `CombatDragContext` — the same idiom
 *  `CombatStagingArea.test.tsx` already established for a drag SOURCE test. */
function mount(startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <CombatDragContext.Provider value={{ startDrag: startDrag as never, release: () => {} }}>
          <CombatHands />
        </CombatDragContext.Provider>
      </PopLayerProvider>,
    )
  })
}

/** The config the component actually renders with, at the current `window.innerWidth`. */
function liveCfg() {
  return { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(window.innerWidth) }
}

const CARD_H_PX = Math.round(handCardHeight(COMBAT_HAND_CONFIG))

/** The expected inline transform for one RESTING card, built from the SAME shared primitives the
 *  component composes — `computeHandLayout` for the horizontal terms,
 *  `overflowTranslateYPx`/`COMBAT_HAND_OVERFLOW` for the vertical one — never from a hand-written
 *  pixel. Rest only: the hovered fan additionally carries `combatHandHoverShiftPx`, which the
 *  hover suites below compose in explicitly rather than hiding inside this helper. */
function expectedTransform(
  count: number,
  index: number,
  state: OverflowState,
  mirrored: boolean,
): string {
  const cfg = liveCfg()
  const layout = computeHandLayout(count, index, cfg, handRestStep(count, cfg))
  const x = mirrored ? -layout.translateX : layout.translateX
  const deg = mirrored ? -layout.rotateDeg : layout.rotateDeg
  return `translate(calc(-50% + ${x}px), ${overflowTranslateYPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, state)}px) rotate(${deg}deg)`
}

/** Every card's current vertical offset in the named cluster — "how much of it is hidden", which is
 *  what `hiddenPx` returns for the two lower tiers, and NEGATIVE (floating above the anchor line)
 *  at `'cardHover'`, where `COMBAT_HAND_OVERFLOW.cardHoverLift` applies. Either way it is exactly
 *  `overflowTranslateYPx`, so a tier can be read straight off the DOM. */
function liftYs(clusterModifier: 'viewer' | 'opponent'): number[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `.hud-combat-hands__cluster--${clusterModifier} .hud-combat-hands__card`,
    ),
  ].map((el) => Number(/,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))
}

/** React derives `onPointerEnter`/`onPointerLeave` from the BUBBLING `pointerover`/`pointerout`
 *  pair, exactly as `CardHand.test.tsx` documents at length: a bare `pointerenter` never reaches a
 *  delegated React handler, and React's enter/leave plugin ignores `pointerover` outright when
 *  `relatedTarget` is inside the tree. Two entry points, copied from that file so the two hands'
 *  hover tests exercise the same thing the same way. */
function pointerEnterFromOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }),
    )
  })
}

/** The pointer moves from one element to another; `to === null` means it left the app. */
function pointerMoveBetween(from: Element, to: Element | null): void {
  act(() => {
    from.dispatchEvent(
      new PointerEvent('pointerout', {
        bubbles: true,
        pointerType: 'mouse',
        relatedTarget: to ?? document.body,
      }),
    )
  })
}

function pointer(el: Element, name: string, init: PointerEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useUiStore.getState().setSelectedCardId(null)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [],
    catalog: {
      ...s.catalog,
      cards: {
        [V1]: cardDef(V1, 'Marine'),
        [V2]: cardDef(V2, 'Firebat'),
        [V3]: cardDef(V3, 'Wraith'),
        [O1]: cardDef(O1, 'Zealot Charge'),
        [O2]: cardDef(O2, 'Dragoon Barrage'),
      },
    },
  }))
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

describe('CombatHands — mount safety', () => {
  it('renders both (empty) clusters without throwing when the battle is empty', () => {
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.hud-combat-hands__cluster--viewer')).not.toBeNull()
    expect(document.querySelector('.hud-combat-hands__cluster--opponent')).not.toBeNull()
    expect(document.querySelectorAll('.hud-card').length).toBe(0)
    expect(document.querySelectorAll('.hud-cardback').length).toBe(0)
  })
})

describe('CombatHands — both clusters render (doc 07 §5)', () => {
  it('renders the viewer cluster and the opponent cluster together, from one store seed', () => {
    useCombatStore.setState(battle())
    useGameStore.setState({ players: [player('p-opponent', '/assets/heroes/tassadar.png')] })
    mount()

    const viewerGroup = document.querySelector('.hud-combat-hands__cluster--viewer')
    const opponentGroup = document.querySelector('.hud-combat-hands__cluster--opponent')
    expect(viewerGroup).not.toBeNull()
    expect(opponentGroup).not.toBeNull()
    expect(viewerGroup!.getAttribute('aria-label')).toContain('3')
    expect(opponentGroup!.getAttribute('aria-label')).toContain('4')
  })
})

describe('CombatHands — viewer hand: real <Card>, real computeHandLayout (H4)', () => {
  it('renders exactly one real <Card> per hand card', () => {
    useCombatStore.setState(battle())
    mount()
    const cards = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-card')
    expect(cards.length).toBe(3)
    // Structural, not just a count: each is genuinely <Card>'s own preview, carrying the
    // catalog-resolved name as its accessible label (Card.tsx: `aria-label={cardDef.name}`).
    expect([...cards].map((c) => c.getAttribute('aria-label'))).toEqual(['Marine', 'Firebat', 'Wraith'])
  })

  it("positions every card at exactly computeHandLayout's own output — not hand-rolled maths", () => {
    useCombatStore.setState(battle())
    mount()
    const cfg = liveCfg()
    const step = handRestStep(3, cfg)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBe(3)
    wrappers.forEach((el, i) => {
      const expected = computeHandLayout(3, i, cfg, step)
      const style = (el as HTMLElement).style
      // ⭐ [The combat-hand unification task] The vertical term was
      // `calc(-50% + var(--combat-hand-hover-lift, 0px))` — a centred anchor plus a CSS custom
      // property a `:hover` rule bumped. It is now `hiddenPx(...)`, i.e. the SHARED overflow
      // primitive's own answer for the current tier, against a card anchored `bottom: 0`. The
      // horizontal terms are unchanged, and the translate-then-rotate order is still pinned.
      expect(style.transform).toBe(expectedTransform(3, i, 'rest', false))
      expect(style.transform).toContain(
        `${hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')}px`,
      )
      expect(style.zIndex).toBe(String(expected.zIndex))
    })
  })

  it('sizes the cluster to its RESTING VISIBLE height, not to a whole card — the overflow is real', () => {
    useCombatStore.setState(battle())
    mount()
    const viewer = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    expect(viewer.style.height).toBe(`${visiblePx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')}px`)
    // Fails on the pre-change component, which sized this box to the full `cardHeightPx`.
    expect(parseFloat(viewer.style.height)).toBeLessThan(CARD_H_PX)
  })
})

describe('CombatHands — opponent hand: real <CardBack>, opponent leader art, mirrored (doc 05 §4.2)', () => {
  it('renders exactly opponentCount <CardBack>s, never card identities', () => {
    useCombatStore.setState(battle({ hands: { viewer: [], opponentCount: 4 } }))
    mount()
    const backs = document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-cardback')
    expect(backs.length).toBe(4)
  })

  it("uses the OPPONENT's own leader back art (not the shared generic fallback)", () => {
    useCombatStore.setState(battle({ hands: { viewer: [], opponentCount: 2 } }))
    useGameStore.setState({ players: [player('p-opponent', '/assets/heroes/tassadar.png')] })
    mount()
    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/tassadar.png')
    const imgs = document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-cardback img')
    expect(imgs.length).toBe(2)
    imgs.forEach((img) => expect((img as HTMLImageElement).getAttribute('src')).toBe(expectedBack))
  })

  it('resolves the RIGHT opponent regardless of which side the viewer is on', () => {
    // Viewer is the DEFENDER this time (README D3's own deliberate fixture choice) — the opponent
    // must resolve to the ATTACKER, 'p-viewer-is-defender-opponent', not the other player id.
    useCombatStore.setState(
      battle({
        attacker: 'p-attacker-side',
        defender: 'p-viewer',
        viewer: 'p-viewer',
        hands: { viewer: [], opponentCount: 1 },
      }),
    )
    useGameStore.setState({ players: [player('p-attacker-side', '/assets/heroes/aldaris.png')] })
    mount()
    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/aldaris.png')
    const img = document.querySelector('.hud-combat-hands__cluster--opponent .hud-cardback img')
    expect(img).not.toBeNull()
    expect((img as HTMLImageElement).getAttribute('src')).toBe(expectedBack)
  })

  it('degrades to the shared fallback back art (never throws) when the opponent is unresolvable', () => {
    useCombatStore.setState(battle({ hands: { viewer: [], opponentCount: 1 } }))
    useGameStore.setState({ players: [] }) // opponent id resolves to nothing in `players`
    expect(() => mount()).not.toThrow()
    const expectedFallback = cardBackArtFromHeroArt(undefined)
    const img = document.querySelector('.hud-combat-hands__cluster--opponent .hud-cardback img')
    expect((img as HTMLImageElement).getAttribute('src')).toBe(expectedFallback)
  })

  it('mirrors the fan: every wrapper is the NEGATION of the un-mirrored computeHandLayout output', () => {
    useCombatStore.setState(battle({ hands: { viewer: [], opponentCount: 4 } }))
    mount()
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(window.innerWidth) }
    const step = handRestStep(4, cfg)
    const wrappers = document.querySelectorAll(
      '.hud-combat-hands__cluster--opponent .hud-combat-hands__card',
    )
    expect(wrappers.length).toBe(4)
    wrappers.forEach((el, i) => {
      const style = (el as HTMLElement).style
      // ⭐ [The combat-hand unification task] Mirroring is still horizontal-only: both `translateX`
      // and `rotateDeg` are negated, the vertical overflow term is not ("up" means the same thing
      // on both sides of the screen), and both clusters sit at the same `'rest'` tier so the two
      // fans share one baseline.
      expect(style.transform).toBe(expectedTransform(4, i, 'rest', true))
    })
    void cfg
    void step
    // A non-degenerate check that mirroring actually flips sign somewhere (not all offsets are 0),
    // so this test would fail against an UN-mirrored implementation.
    const anyNonZero = [...wrappers].some((el) => !(el as HTMLElement).style.transform.includes('+ 0px'))
    expect(anyNonZero).toBe(true)
  })
})

/**
 * ⭐ [The combat-hand unification task] This block used to assert that FOCUSING a viewer card opened
 * `<Card>`'s own `'preview'`-anchored overlay near the top margin. Both halves of that changed, and
 * deliberately:
 *
 *  - the trigger is now the shared SELECTION (`useCardSelection` — a mouse click, or a hold on
 *    touch), because `enlargeOnHover={false}` gives this hand exactly one enlarge path instead of
 *    two that can both be open;
 *  - the position is now `promptEnlargedRect`'s FIXED rect (`enlargeAnchor="prompt"`), which is the
 *    ask the whole prominent-display change exists for: *"this prominent display position should be
 *    fixed, currently it is slightly relative to the cards position in the hand."* The `'preview'`
 *    anchor it replaces is preview-relative by definition.
 */
describe('CombatHands — the prominent display is the shared FIXED one (enlargeAnchor="prompt")', () => {
  it('clicking a viewer card opens it, and clicking it again closes it', () => {
    useCombatStore.setState(battle())
    mount()
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    pointer(cards[1]!, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
    act(() => cards[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBe(V2)
    expect(document.querySelector('.hud-card-enlarged')).not.toBeNull()

    act(() => cards[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBeNull()
    expect(document.querySelector('.hud-card-enlarged')).toBeNull()
  })

  it('opens in the same fixed rect for EVERY card in the fan — the position does not slide with the preview', () => {
    useCombatStore.setState(battle())
    mount()
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    const rects = [...cards].map((card) => {
      pointer(card, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
      act(() => card.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      const overlay = document.querySelector<HTMLElement>('.hud-card-enlarged')!
      const { left, top, width, height } = overlay.style
      return { left, top, width, height }
    })
    expect(rects).toHaveLength(3)
    expect(rects[1]).toEqual(rects[0])
    expect(rects[2]).toEqual(rects[0])
    // Structurally the `'prompt'` anchor, not merely "three identical numbers": that anchor is the
    // only one that adds this modifier (`CardEnlargedOverlay.tsx`), and it is what drives the
    // stylesheet's own top-inset rule.
    expect(document.querySelector('.hud-card-enlarged--prompt')).not.toBeNull()
  })

  it('a card is never double-enlarged: hovering opens nothing, because enlargeOnHover is off', () => {
    useCombatStore.setState(battle())
    mount()
    const preview = document.querySelector<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-card',
    )!
    act(() => preview.focus())
    expect(document.querySelector('.hud-card-enlarged')).toBeNull()
  })
})

/**
 * ⭐ [The combat-hand unification task] The three-tier lift, driven through the REAL component.
 *
 * These are the assertions that fail outright on the pre-change code, which had no tier at all: its
 * cards rendered one fixed vertical term in every state and only a stylesheet `:hover` rule (which
 * jsdom never applies) could change it.
 */
describe('CombatHands — three overflow tiers on the viewer fan (rest / clusterHover / cardHover)', () => {
  const restY = () => overflowTranslateYPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')
  const clusterY = () => overflowTranslateYPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'clusterHover')
  const cardY = () => overflowTranslateYPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'cardHover')

  it('rests with every card partly hidden below the anchor line', () => {
    useCombatStore.setState(battle())
    mount()
    expect(liftYs('viewer')).toEqual([restY(), restY(), restY()])
    expect(restY()).toBeGreaterThan(0)
  })

  it('a MOUSE entering the cluster lifts every card to the clusterHover tier, and leaving drops them back', () => {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    pointerEnterFromOutside(cluster)
    expect(liftYs('viewer')).toEqual([clusterY(), clusterY(), clusterY()])
    expect(clusterY()).toBeLessThan(restY())

    pointerMoveBetween(cluster, null)
    expect(liftYs('viewer')).toEqual([restY(), restY(), restY()])
  })

  it('a MOUSE on ONE card raises only that card to full visibility, and bumps it above the fan', () => {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    pointerEnterFromOutside(cluster)
    pointerMoveBetween(cluster, cards[0]!)
    expect(liftYs('viewer')).toEqual([cardY(), clusterY(), clusterY()])
    // ⭐ [Live feedback — *"the 'move card 1/4 up when hovering over it on desktop' only applies in
    // normal ui, not in combat ui"*] This used to be `toBe(0)` — "fully visible, flush with the
    // anchor line", the most `hiddenPx` alone can say. The tier now sits a quarter card height
    // ABOVE that line, so the translate is NEGATIVE. `hiddenPx` itself is untouched and still 0.
    expect(hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(cardY()).toBe(-cardLiftPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'cardHover'))
    expect(cardY()).toBeLessThan(0)
    // The leftmost card is the BOTTOM of the fan's natural stacking order, so without the z-bump it
    // would rise to full visibility underneath the two cards painted over it.
    expect(Number(cards[0]!.style.zIndex)).toBeGreaterThan(Number(cards[2]!.style.zIndex))

    pointerMoveBetween(cards[0]!, cluster)
    // Back to the CLUSTER tier, not to rest — the pointer is still inside the fan.
    expect(liftYs('viewer')).toEqual([clusterY(), clusterY(), clusterY()])
  })

  it('a TOUCH pointer never reaches the per-card tier — capability + pointerType, never a viewport width (H6)', () => {
    useCombatStore.setState(battle())
    mount()
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    act(() => {
      cards[0]!.dispatchEvent(
        new PointerEvent('pointerover', {
          bubbles: true,
          pointerType: 'touch',
          relatedTarget: null,
        }),
      )
    })
    expect(liftYs('viewer')).toEqual([restY(), restY(), restY()])
  })

  it('the horizontal fan DOES re-spread on hover now (live feedback, this task) — bounded by combatHandHoverStep, structurally, not eyeballed', () => {
    // ⭐ [This task, live feedback — *"when hovering (clicking on mobile) the cards don't fan out
    // they just move up a little - they need to fan out as much as possible"*] `combatHandConfig.ts`'s
    // old `hoverOverlap` comment ("the combat hand never calls handHoverStep") is gone; this is the
    // regression guard for its replacement. Fails on the pre-change component, which held `step`
    // fixed at `handRestStep(...)` in every state.
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const xs = () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
        ),
      ].map((el) => Number(/\+ (-?[\d.]+)px\)/.exec(el.style.transform)?.[1]))
    const cfg = liveCfg()
    const atRest = xs()
    expect(atRest).toEqual(
      Array.from({ length: 3 }, (_, i) => computeHandLayout(3, i, cfg, handRestStep(3, cfg)).translateX),
    )
    pointerEnterFromOutside(cluster)
    const hoverStep = combatHandHoverStep(3, window.innerWidth, window.innerHeight, cfg)
    // ⭐⭐ [Live feedback, follow-up — *"still no fan out … It can get much closer to the middle so
    // fan out to the left should be possible much more"*] Every card carries `combatHandHoverShiftPx`
    // on top of `computeHandLayout`'s own symmetric offset. Fails on the pre-change component, which
    // applied `computeHandLayout`'s answer raw and so spread evenly to both sides.
    const shift = combatHandHoverShiftPx(3, window.innerWidth, window.innerHeight, cfg)
    expect(shift).toBeLessThan(0)
    expect(xs()).toEqual(
      Array.from({ length: 3 }, (_, i) => computeHandLayout(3, i, cfg, hoverStep).translateX + shift),
    )
    // The whole point: measurably WIDER than rest — and all of that width goes INWARD (leftward, for
    // the viewer's right-hand cluster), with the outer/rightmost card left where it was.
    expect(xs()[2]! - xs()[0]!).toBeGreaterThan(atRest[2]! - atRest[0]!)
    expect(xs()[0]!).toBeLessThan(atRest[0]!)
    expect(Math.abs(xs()[2]! - atRest[2]!)).toBeLessThanOrEqual(0.5)
    // The cluster's own BOX stays REST-derived — hazard: hover must overflow the box
    // (`overflow: visible`), never grow it (the pre-existing "hover grows the container" bug this
    // file's own `handContainerWidth` doc comment describes fixing).
    expect(cluster.style.width).toBe(`${handContainerWidth(3, cfg)}px`)
    // Leaving the cluster returns to the (unchanged) resting spread.
    pointerMoveBetween(cluster, null)
    expect(xs()).toEqual(atRest)
  })

  it('the per-card cardHover tier spreads the SAME amount as clusterHover — no further jitter as the pointer lands on one card', () => {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    const xs = () => [...cards].map((el) => /\+ (-?[\d.]+)px\)/.exec(el.style.transform)?.[1])
    pointerEnterFromOutside(cluster)
    const clusterXs = xs()
    pointerMoveBetween(cluster, cards[0]!)
    expect(xs()).toEqual(clusterXs)
  })
})

/**
 * ⭐⭐ [Live feedback — *"the 'move card 1/4 up when hovering over it on desktop' only applies in
 * normal ui, not in combat ui"*] The per-card lift, and the transparent band that keeps the space it
 * vacates hoverable. Every assertion here fails on the pre-change component, whose
 * `COMBAT_HAND_OVERFLOW` had no `cardHoverLift` at all: its `'cardHover'` card sat flush on the
 * anchor line at `translateY(0)`, with no `--lifted` class and no custom property.
 */
describe('CombatHands — the hovered card lifts a quarter card height, and keeps the space below it', () => {
  const LIFT_PX = cardLiftPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'cardHover')

  function hoverFirstCard(): HTMLElement {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    pointerEnterFromOutside(cluster)
    pointerMoveBetween(cluster, cards[0]!)
    return cards[0]!
  }

  it('the lift is a real, non-trivial number at the shipped combat card size — a quarter of 162px', () => {
    expect(CARD_H_PX).toBe(162)
    expect(LIFT_PX).toBe(41)
  })

  it('a MOUSE on one card translates it ABOVE the anchor line, by exactly cardLiftPx', () => {
    const card = hoverFirstCard()
    expect(liftYs('viewer')[0]).toBe(-LIFT_PX)
    expect(card.style.transform).toContain(`, ${-LIFT_PX}px)`)
  })

  it('…and marks it --lifted, handing CSS the band height as an inline custom property (H1, TS -> CSS)', () => {
    const card = hoverFirstCard()
    expect(card.className).toContain('hud-combat-hands__card--lifted')
    expect(card.style.getPropertyValue('--combat-hand-card-lift')).toBe(`${LIFT_PX}px`)
  })

  it('no other card, and no state below cardHover, carries either the class or the property', () => {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const cards = [
      ...document.querySelectorAll<HTMLElement>(
        '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
      ),
    ]
    // Rest.
    expect(document.querySelectorAll('.hud-combat-hands__card--lifted')).toHaveLength(0)
    // Cluster hover: every card rises, none is lifted past the line.
    pointerEnterFromOutside(cluster)
    expect(document.querySelectorAll('.hud-combat-hands__card--lifted')).toHaveLength(0)
    // Card hover: exactly one.
    pointerMoveBetween(cluster, cards[0]!)
    expect(document.querySelectorAll('.hud-combat-hands__card--lifted')).toHaveLength(1)
    expect(cards[1]!.style.getPropertyValue('--combat-hand-card-lift')).toBe('')
    // And back down.
    pointerMoveBetween(cards[0]!, cluster)
    expect(document.querySelectorAll('.hud-combat-hands__card--lifted')).toHaveLength(0)
  })

  it('a TOUCH pointer never lifts — the tier is capability-gated, never viewport-gated (H6)', () => {
    useCombatStore.setState(battle())
    mount()
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )
    act(() => {
      cards[0]!.dispatchEvent(
        new PointerEvent('pointerover', { bubbles: true, pointerType: 'touch', relatedTarget: null }),
      )
    })
    expect(document.querySelectorAll('.hud-combat-hands__card--lifted')).toHaveLength(0)
  })

  it('the OPPONENT fan never lifts — it never leaves the rest tier, so there is no band there either', () => {
    useCombatStore.setState(battle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--opponent')!
    pointerEnterFromOutside(cluster)
    pointerMoveBetween(cluster, cluster.querySelector('.hud-combat-hands__card')!)
    expect(
      document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-combat-hands__card--lifted'),
    ).toHaveLength(0)
  })

  it('⭐ the hit-area identity: card + band occupy exactly the un-lifted card’s box, so the hit area grows only UPWARD', () => {
    const card = hoverFirstCard()
    const translateY = Number(/,\s*(-?[\d.]+)px\)/.exec(card.style.transform)![1])
    const band = Number(card.style.getPropertyValue('--combat-hand-card-lift').replace('px', ''))
    // `translateY + cardHeight` is the card's own bottom edge relative to the anchor line; adding
    // the band (which hangs from `top: 100%`, i.e. from that same bottom edge) must land exactly on
    // where the card's bottom edge would be with no lift at all.
    expect(translateY + CARD_H_PX + band).toBe(
      hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'cardHover') + CARD_H_PX,
    )
    // Not one pixel further down than the card already reached, and nothing sideways.
    expect(band).toBe(-translateY)
  })

  it('CombatHands.css shapes that band the way CardHand.css shapes its own — and adds no :hover rule doing it (H7)', () => {
    const css = readFileSync(resolve(__dirname, 'CombatHands.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    const rule = /\.hud-combat-hands__card--lifted::after\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toMatch(/content:\s*'';/)
    expect(rule).toMatch(/position:\s*absolute;/)
    expect(rule).toMatch(/top:\s*100%;/)
    expect(rule).toMatch(/left:\s*0;/)
    expect(rule).toMatch(/right:\s*0;/)
    // The height is the TS number, read through the property the component sets — never a literal
    // mirrored into CSS (hazard H1).
    expect(rule).toMatch(/height:\s*var\(--combat-hand-card-lift,\s*0\);/)
    // Nothing paints: a hit area, not a visible box.
    expect(rule).not.toMatch(/background|border|box-shadow/)
    expect(css).not.toContain(':hover')
  })
})

/**
 * ⭐ [The combat-hand unification task] The OPPONENT fan is display-only. It shares the overflow
 * primitive at its `'rest'` tier and nothing else — no lift, no selection, no press gestures. Every
 * assertion here is a NEGATIVE, because "the unification did not leak an affordance onto the side
 * that must not have one" is the property worth pinning.
 */
describe('CombatHands — the opponent fan never becomes interactive', () => {
  function opponentBattle() {
    return battle({ hands: { viewer: [V1, V2, V3], opponentCount: 4 } })
  }

  it('does not lift when a mouse enters it', () => {
    useCombatStore.setState(opponentBattle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--opponent')!
    const before = liftYs('opponent')
    pointerEnterFromOutside(cluster)
    pointerMoveBetween(cluster, cluster.querySelector('.hud-combat-hands__card')!)
    expect(liftYs('opponent')).toEqual(before)
    expect(before).toEqual(Array(4).fill(hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')))
  })

  it('does not lift on a TAP either — no cluster lift, no selection', () => {
    useCombatStore.setState(opponentBattle())
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--opponent')!
    const before = liftYs('opponent')
    pointer(cluster, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 })
    pointer(cluster, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 })
    expect(liftYs('opponent')).toEqual(before)
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('never selects a card, however it is clicked — there is no card id there to select', () => {
    useCombatStore.setState(opponentBattle())
    mount()
    const cards = document.querySelectorAll<HTMLElement>(
      '.hud-combat-hands__cluster--opponent .hud-combat-hands__card',
    )
    expect(cards.length).toBe(4)
    cards.forEach((card) => {
      pointer(card, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
      act(() => card.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    })
    expect(useUiStore.getState().selectedCardId).toBeNull()
    expect(document.querySelector('.hud-card-enlarged')).toBeNull()
    expect(document.querySelectorAll('.hud-combat-hands__card--selected')).toHaveLength(0)
  })

  it('a spectator\u2019s viewer cluster is display-only for the same reason — it is backs too', () => {
    useCombatStore.setState(
      battle({ attacker: 'p-attacker', defender: 'p-defender', viewer: 'p-spectator' }),
    )
    mount()
    const cluster = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const before = liftYs('viewer')
    pointerEnterFromOutside(cluster)
    expect(liftYs('viewer')).toEqual(before)
    cluster.querySelectorAll<HTMLElement>('.hud-combat-hands__card').forEach((card) => {
      pointer(card, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
      act(() => card.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    })
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })
})

/**
 * ⭐ [The combat-hand unification task, hazard H4] The selection registry is EXTENDED, never
 * duplicated: mounting this hand must add a registered container, not a second document listener.
 */
describe('CombatHands — hazard H4: one document-level pointerdown listener', () => {
  it('mounting the viewer hand installs exactly one', () => {
    useCombatStore.setState(battle())
    const addSpy = vi.spyOn(document, 'addEventListener')
    mount()
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1)
    addSpy.mockRestore()
  })

  it('the shared click-away dismisses a combat-hand selection', () => {
    useCombatStore.setState(battle())
    mount()
    const card = document.querySelector<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )!
    pointer(card, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
    act(() => card.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBe(V1)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    pointer(outside, 'pointerdown', { pointerType: 'mouse', pointerId: 1 })
    expect(useUiStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })

  it('a spectator registers nothing at all — it mounts no selectable cluster', () => {
    useCombatStore.setState(
      battle({ attacker: 'p-attacker', defender: 'p-defender', viewer: 'p-spectator' }),
    )
    const addSpy = vi.spyOn(document, 'addEventListener')
    mount()
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(0)
    addSpy.mockRestore()
  })
})

/**
 * ⭐⭐ [This task] `.hud-combat__commands` is CENTRED again (see `CombatCommands.css`'s own
 * CORRECTION for the maintainer's verbatim asks on both sides of the move), so this block asserts
 * against a centred reserve zone again, not a right-edge one — and the two fans get a SYMMETRIC
 * inset (`COMBAT_HANDS_EDGE_PADDING_PX` on both sides) rather than the corner round's wider
 * right-only inset. `combatHandsRightInsetPx()` is deleted; there is one inset constant now.
 *
 * Same instrument as before: the REAL `combatHandMaxFanWidthPx` + `handContainerWidth` the component
 * runs, never a re-derivation, and one case driven all the way through the rendered DOM.
 */
describe('CombatHands — the two fans and the centred, low commands panel all fit along the bottom edge', () => {
  const originalInnerWidth = window.innerWidth

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true })
  })

  /** The opponent cluster's right edge and the viewer cluster's left edge, in viewport pixels —
   *  symmetric insets now, so the same constant applies on both sides. */
  function clusterEdges(
    viewportWidth: number,
    count: number,
  ): { opponentRight: number; viewerLeft: number } {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }
    const width = handContainerWidth(count, cfg)
    return {
      opponentRight: COMBAT_HANDS_EDGE_PADDING_PX + width,
      viewerLeft: viewportWidth - COMBAT_HANDS_EDGE_PADDING_PX - width,
    }
  }

  /** The commands panel's own centred reserve zone at a given viewport width — the same
   *  `COMBAT_COMMANDS_RESERVE_PX`, centred, that `combatHandMaxFanWidthPx`'s budget derives from. */
  function reserveZone(viewportWidth: number): { left: number; right: number } {
    return {
      left: viewportWidth / 2 - COMBAT_COMMANDS_RESERVE_PX / 2,
      right: viewportWidth / 2 + COMBAT_COMMANDS_RESERVE_PX / 2,
    }
  }

  it.each([
    // [viewportWidth, handCount]
    [900, 0],
    [900, 1],
    [900, 2],
    [900, 3],
    [900, 5],
    [900, 8],
    [1024, 3],
    [1024, 7],
    [1146, 5], // the formula's own crossover point (`0.22 * vw` and the centre-clear budget are
    // equal at ≈1146.43px — see combatHandConfig.ts) — the tightest case to prove clear.
    [1280, 5],
    [1600, 5],
    [1920, 10],
  ])('viewport %ipx, %i cards: the two fans never meet, AND neither reaches into the centred reserve', (viewportWidth, count) => {
    const { opponentRight, viewerLeft } = clusterEdges(viewportWidth, count)
    expect(viewerLeft).toBeGreaterThanOrEqual(opponentRight)
    const zone = reserveZone(viewportWidth)
    expect(opponentRight).toBeLessThanOrEqual(zone.left)
    expect(viewerLeft).toBeGreaterThanOrEqual(zone.right)
  })

  it('caps the fan at 900px (narrow — the originally reported live defect) below the un-capped vw fraction', () => {
    const uncappedBudget = 900 * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
    expect(combatHandMaxFanWidthPx(900)).toBeLessThan(uncappedBudget)
  })

  it('leaves 1600px (wide — confirmed fine live) exactly as the straight vw fraction, unchanged', () => {
    const uncappedBudget = 1600 * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
    expect(combatHandMaxFanWidthPx(1600)).toBe(uncappedBudget)
  })

  it('never goes negative at an absurdly narrow width', () => {
    expect(combatHandMaxFanWidthPx(200)).toBe(0)
  })

  it('rendered at 900×700 (the live repro): the rendered clusters really do fit either side of the centred reserve', () => {
    // A count large enough that `handRestStep`'s width budget — not the per-card overlap floor —
    // is the binding constraint, the same shape the live 900×700 repro hit.
    useCombatStore.setState(battle({ hands: { viewer: [V1, V2, V3], opponentCount: 6 } }))
    Object.defineProperty(window, 'innerWidth', { value: 900, configurable: true })
    mount()
    const row = document.querySelector('.hud-combat-hands') as HTMLElement
    const viewerCluster = document.querySelector('.hud-combat-hands__cluster--viewer') as HTMLElement
    const opponentCluster = document.querySelector('.hud-combat-hands__cluster--opponent') as HTMLElement
    // The row's insets are inline (H1 — the sizes live in TS), and SYMMETRIC now — both sides carry
    // the exact same constant.
    expect(row.style.paddingLeft).toBe(`${COMBAT_HANDS_EDGE_PADDING_PX}px`)
    expect(row.style.paddingRight).toBe(`${COMBAT_HANDS_EDGE_PADDING_PX}px`)
    // `style.width` is the exact `handContainerWidth(...)` the component computed and rendered.
    const viewerWidth = parseFloat(viewerCluster.style.width)
    const opponentWidth = parseFloat(opponentCluster.style.width)
    const zone = reserveZone(900)
    expect(COMBAT_HANDS_EDGE_PADDING_PX + opponentWidth).toBeLessThanOrEqual(zone.left)
    expect(900 - COMBAT_HANDS_EDGE_PADDING_PX - viewerWidth).toBeGreaterThanOrEqual(zone.right)
  })
})

/**
 * ⭐⭐ [Live feedback, follow-up round — *"still no fan out. It seems like the combat hand is blocked
 * in width. It can get much closer to the middle so fan out to the left should be possible much
 * more"*] The hovered fan's geometry, proven against the SAME arithmetic `CombatHands.tsx` runs
 * (never a re-derivation).
 *
 * The previous round's cap was real and its assertions passed — the fan just did not visibly move,
 * because it still spread SYMMETRICALLY about the cluster box's centre and was therefore bounded by
 * the 24px screen-edge inset rather than by the room toward the middle. So the suite's SHAPE is what
 * changes here, not only its numbers: the outer edge is now pinned, the expansion is one-sided and
 * inward, and the bound that matters is that the fan reaches the commands reserve rather than
 * stopping short of it.
 *
 * What is asserted: the outer edge is pinned exactly; every extra pixel goes inward; the fan is
 * SUBSTANTIALLY wider than rest (a real floor, and strictly wider than the previous round's
 * symmetric clamp produced at the same viewport/count); the reserve, the screen edge and the other
 * fan are all respected; a phone gets more spread (the narrower phone reserve); and the resting fan
 * and its cap are untouched.
 */
describe('CombatHands — the hovered viewer fan expands INWARD from a pinned outer edge (live feedback)', () => {
  /** [393×852 portrait, 852×393 landscape, 1280×720 desktop reference, 1920×1080 wide] — the four
   *  reference viewports this task's ask names. 852×393 is a PHONE by the max-height clause alone
   *  (hazard H9: 852 > 767.98, so only the height term of `PHONE_MEDIA_QUERY` matches). */
  const REFERENCE_VIEWPORTS: Array<{ w: number; h: number; label: string }> = [
    { w: 393, h: 852, label: '393×852 phone portrait' },
    { w: 852, h: 393, label: '852×393 phone landscape (H9: matches on height only)' },
    { w: 1280, h: 720, label: '1280×720 desktop reference' },
    { w: 1920, h: 1080, label: '1920×1080 wide desktop' },
  ]
  const COUNTS = [2, 5, 10, 20]

  function cfgAt(w: number): typeof COMBAT_HAND_CONFIG {
    return { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(w) }
  }

  /**
   * ⭐ The user's own words were *"the combat hand is blocked in width"*, so "is something actually
   * CLIPPING it?" was investigated before the geometry was touched, rather than assumed away. The
   * answer is no, and this is the assertion that keeps it no: the whole chain from the band down to
   * the card is `overflow: visible`, the clusters cannot be shrunk by the row's flex layout, and
   * neither the row nor a cluster declares a width/max-width of its own (every dimension is inline,
   * from TS — hazard H1). The only clipping ancestor is `.hud-combat-modal .hud-modal__content`
   * (`overflow: hidden`), which clips at the VIEWPORT's own edges — the deliberate bottom overflow,
   * and nowhere near the inward direction the fan now grows in.
   *
   * ⚠ It also guards hazard H3: `overflow-x: auto` on either rule would make `overflow-y` compute to
   * `auto` as well and clip the fan's intended rise into band 4.
   */
  it('nothing in the CSS chain clips or constrains the fan’s width — the "blocked in width" reading, checked rather than assumed', () => {
    const css = readFileSync(resolve(__dirname, 'CombatHands.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    const rowRule = /\.hud-combat-hands\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const clusterRule = /\.hud-combat-hands__cluster\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const cardRule = /\.hud-combat-hands__card\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rowRule).not.toMatch(/overflow:/)
    expect(clusterRule).toMatch(/overflow:\s*visible;/)
    for (const rule of [rowRule, clusterRule, cardRule]) {
      expect(rule).not.toMatch(/overflow-x/)
      expect(rule).not.toMatch(/overflow-y/)
      expect(rule).not.toMatch(/max-width/)
    }
    // The clusters are never squeezed by the row's own flex layout, however wide they get.
    expect(clusterRule).toMatch(/flex-shrink:\s*0;/)
    // And the ONE clipping ancestor clips at the viewport's edges, which is the intended bottom
    // overflow — it is not a width constraint on this row.
    const viewportCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
    expect(viewportCss).toContain('overflow: hidden')
  })

  /** The viewer cluster's own fixed box centre, and the hovered fan's two screen-space edges around
   *  it — the SAME three numbers `CombatHands.tsx` renders, composed from `handContainerWidth`
   *  (rest-only, the box) plus `combatHandHoverStep` and `combatHandHoverShiftPx` (the fan). */
  function hoveredFanEdges(w: number, h: number, count: number) {
    const cfg = cfgAt(w)
    const restWidth = handContainerWidth(count, cfg)
    const boxCentre = w - COMBAT_HANDS_EDGE_PADDING_PX - restWidth / 2
    const hoverStep = combatHandHoverStep(count, w, h, cfg)
    const shift = combatHandHoverShiftPx(count, w, h, cfg)
    const hoverWidth = count > 1 ? (count - 1) * hoverStep + cfg.cardWidth : cfg.cardWidth
    return {
      cfg,
      restWidth,
      hoverWidth,
      outer: boxCentre + hoverWidth / 2 + shift,
      inner: boxCentre - hoverWidth / 2 + shift,
      restOuter: boxCentre + restWidth / 2,
      restInner: boxCentre - restWidth / 2,
    }
  }

  it.each(REFERENCE_VIEWPORTS.flatMap(({ w, h, label }) => COUNTS.map((count) => [w, h, count, label] as const)))(
    'at %ipx×%ipx (%s), %i cards: the OUTER edge is pinned to the resting footprint, and every extra pixel goes inward',
    (w, h, count, _label) => {
      const { outer, inner, restOuter, restInner, hoverWidth, restWidth } = hoveredFanEdges(w, h, count)
      // ⭐⭐ The pin, stated as the identity it is. Fails on the pre-change code, whose hovered fan
      // was centred on the box and so overhung the footprint by half its growth on EACH side.
      expect(outer).toBeCloseTo(restOuter, 6)
      // …and the outer edge is a fixed inset from the screen edge in every state, hovered or not,
      // which is why the screen edge can no longer bind the spread.
      expect(outer).toBeCloseTo(w - COMBAT_HANDS_EDGE_PADDING_PX, 6)
      // All the growth is inward.
      expect(hoverWidth).toBeGreaterThanOrEqual(restWidth)
      expect(restInner - inner).toBeCloseTo(hoverWidth - restWidth, 6)
    },
  )

  it.each(REFERENCE_VIEWPORTS.flatMap(({ w, h, label }) => COUNTS.map((count) => [w, h, count, label] as const)))(
    'at %ipx×%ipx (%s), %i cards: the hovered fan still clears the centred commands reserve',
    (w, h, count, _label) => {
      const { inner, restInner } = hoveredFanEdges(w, h, count)
      const reserve = w <= 767.98 || h <= 479.98 ? COMBAT_COMMANDS_PHONE_RESERVE_PX : COMBAT_COMMANDS_RESERVE_PX
      // `Math.min(…, restInner)` is not a weakening of the bound, it is the honest statement of it
      // at 393×852 portrait, where the RESTING fan already fails to clear the reserve: a 393px
      // viewport minus a 170px centred panel leaves ~111px a side, and a single 105px card plus its
      // 24px inset does not fit in it (`combatHandMaxFanWidthPx(393) === 0`, pre-existing and
      // separately asserted in `combatHandConfig.test.ts`). What must hold everywhere is that
      // HOVERING never makes it worse — at every other viewport `restInner` is the larger term and
      // this reads as the plain reserve bound.
      expect(inner).toBeGreaterThanOrEqual(Math.min(w / 2 + reserve / 2, restInner))
    },
  )

  /** Which obstacle actually binds, per viewport — reported in the task write-up and pinned here so
   *  the answer cannot drift silently. `'reserve'` means the fan grew until it met the commands
   *  panel's zone; `'overlap'` means it stopped earlier because `hoverOverlap` itself is the limit
   *  (there is nothing left to spread — the cards already overlap as little as the config allows).
   *  Note what is NOT in this list: the screen edge, and the other fan. Neither can bind any more. */
  it.each([
    [1280, 720, 2, 'overlap'],
    [1280, 720, 5, 'reserve'],
    [1280, 720, 10, 'reserve'],
    [1280, 720, 20, 'reserve'],
    [1920, 1080, 2, 'overlap'],
    [1920, 1080, 5, 'overlap'],
    [1920, 1080, 10, 'reserve'],
    [1920, 1080, 20, 'reserve'],
    [852, 393, 2, 'overlap'],
    [852, 393, 5, 'reserve'],
    [852, 393, 10, 'reserve'],
    [852, 393, 20, 'reserve'],
  ] as const)('at %ipx×%ipx with %i cards, the binding constraint is the %s', (w, h, count, expected) => {
    const cfg = cfgAt(w)
    const raw = handHoverStep(count, cfg)
    const capStep = combatHandHoverMaxFanSpanPx(w, h) / (count - 1)
    expect(raw <= capStep ? 'overlap' : 'reserve').toBe(expected)
    // Whichever binds, the rendered step IS that minimum — nothing else narrows it.
    expect(combatHandHoverStep(count, w, h, cfg)).toBeCloseTo(Math.min(raw, capStep), 6)
  })

  /**
   * ⭐⭐ The floor. *"still no fan out"* — the previous round's symmetric clamp produced exactly
   * +24px of extra width at 1280×720 whether the hand held 5 cards or 10, which is what the user
   * saw as nothing. This reproduces that clamp locally (deleted from `combatHandConfig.ts`) and
   * requires the new geometry to beat it by a real margin, and to be substantially wider than rest
   * in absolute px.
   */
  it.each([
    // [w, h, count, minimum extra width over rest, px]
    [1280, 720, 5, 40],
    [1280, 720, 10, 35],
    [1280, 720, 20, 35],
    [1920, 1080, 5, 55],
    [1920, 1080, 10, 200],
    [1920, 1080, 20, 200],
    [852, 393, 5, 90],
    [852, 393, 10, 90],
    [852, 393, 20, 90],
  ] as const)(
    'at %ipx×%ipx with %i cards the hovered fan is at least %ipx wider than the resting one — and strictly wider than the deleted symmetric clamp allowed',
    (w, h, count, minExtraPx) => {
      const { cfg, hoverWidth, restWidth } = hoveredFanEdges(w, h, count)
      expect(hoverWidth - restWidth).toBeGreaterThanOrEqual(minExtraPx)

      // The PRE-CHANGE `combatHoverMaxHalfSpanPx`, reproduced verbatim from the deleted source so
      // the comparison is against what actually shipped, not against a remembered number.
      const CLEARANCE_MARGIN_PX = 12
      const reserve = w <= 767.98 || h <= 479.98 ? COMBAT_COMMANDS_PHONE_RESERVE_PX : COMBAT_COMMANDS_RESERVE_PX
      const outerRoom = COMBAT_HANDS_EDGE_PADDING_PX + restWidth / 2
      const innerRoom = w / 2 - COMBAT_HANDS_EDGE_PADDING_PX - restWidth / 2 - reserve / 2
      const oldMaxHalfSpan = Math.max(Math.min(outerRoom, innerRoom) - CLEARANCE_MARGIN_PX, 0)
      const oldCapStep = Math.max((oldMaxHalfSpan * 2 - cfg.cardWidth) / (count - 1), 0)
      const oldStep = Math.max(
        handRestStep(count, cfg),
        Math.min(handHoverStep(count, cfg), oldCapStep),
      )
      const oldWidth = (count - 1) * oldStep + cfg.cardWidth
      expect(hoverWidth).toBeGreaterThan(oldWidth)
    },
  )

  it('is measurably wider than rest at 2/5/10/20 cards on the 1280×720 desktop reference — the live complaint, directly reproduced as fixed', () => {
    const cfg = cfgAt(1280)
    for (const count of COUNTS) {
      const restStep = handRestStep(count, cfg)
      const hoverStep = combatHandHoverStep(count, 1280, 720, cfg)
      expect(hoverStep).toBeGreaterThan(restStep) // fails on the pre-change code (hoverStep === restStep always)
    }
  })

  it('a phone gets a LARGER hover spread than the desktop reserve would allow at the same width/count — the narrower phone commands panel buys real room', () => {
    // 852×393 landscape: not narrow by WIDTH (852 > 767.98), so this isolates the reserve term
    // itself, not `combatHandMaxFanWidthPx`'s own (width-only, unaffected) rest budget.
    const w = 852
    const h = 393
    const cfg = cfgAt(w)
    for (const count of [2, 5, 10]) {
      const phoneHoverStep = combatHandHoverStep(count, w, h, cfg)
      // The same arithmetic, but pretending this viewport were NOT phone-sized (tall enough that
      // only the desktop reserve would ever apply) — reproduces what this task's ask explicitly
      // warned against: "make sure the derivation uses the actual phone reserve rather than the
      // desktop one."
      const desktopHoverStep = combatHandHoverStep(count, w, 900, cfg)
      expect(phoneHoverStep).toBeGreaterThanOrEqual(desktopHoverStep)
    }
    // A non-degenerate case: strictly more spread at at least one count.
    const strictlyMore = [2, 5, 10].some(
      (count) => combatHandHoverStep(count, w, h, cfg) > combatHandHoverStep(count, w, 900, cfg),
    )
    expect(strictlyMore).toBe(true)
  })

  it('the two fans never collide — and the worst case is BOTH hovered, even though the opponent never is', () => {
    for (const { w, h } of REFERENCE_VIEWPORTS) {
      for (const count of COUNTS) {
        const viewer = hoveredFanEdges(w, h, count)
        // The opponent's cluster is the viewer's, mirrored about the screen's centre, so its own
        // inner (rightward) edge is `w -` the viewer's. Computed for the HOVERED opponent even
        // though the opponent fan is display-only and never leaves `'rest'` — the stronger claim,
        // and the one that stays true if that ever changes.
        const opponentInner = w - viewer.inner
        expect(viewer.inner).toBeGreaterThan(opponentInner)
        // …and the gap between them is never narrowed by hovering: it stays at least as wide as the
        // reserve zone, or — at 393×852 portrait, where even the resting fans cannot fit a reserve
        // between them — at least as wide as the resting gap already was.
        const reserve = w <= 767.98 || h <= 479.98 ? COMBAT_COMMANDS_PHONE_RESERVE_PX : COMBAT_COMMANDS_RESERVE_PX
        const restGap = viewer.restInner - (w - viewer.restInner)
        expect(viewer.inner - opponentInner).toBeGreaterThanOrEqual(Math.min(reserve, restGap))
      }
    }
  })

  it('count <= 1 still returns 0 — the shared invariant `handHoverStep` documents, unbroken by the cap', () => {
    const cfg = cfgAt(1280)
    expect(combatHandHoverStep(0, 1280, 720, cfg)).toBe(0)
    expect(combatHandHoverStep(1, 1280, 720, cfg)).toBe(0)
  })

  it('never negative or NaN at a pathologically narrow viewport', () => {
    const cfg = cfgAt(50)
    const step = combatHandHoverStep(5, 50, 50, cfg)
    expect(Number.isFinite(step)).toBe(true)
    expect(step).toBeGreaterThanOrEqual(0)
  })

  it("the RESTING fan's own step and cap are byte-for-byte unchanged by this task — hoverStep never feeds handRestStep/handContainerWidth", () => {
    // The user's own two-rounds-ago complaint: "make sure the resting fan does not grow." Proven
    // directly: handContainerWidth/handRestStep never read combatHandHoverStep, and the cap this
    // file already pinned (`combatHandConfig.test.ts`'s own monotonicity suite) is untouched.
    for (const { w } of REFERENCE_VIEWPORTS) {
      const cfg = cfgAt(w)
      let previous = handContainerWidth(0, cfg)
      for (let count = 1; count <= 30; count++) {
        const width = handContainerWidth(count, cfg)
        expect(width).toBeGreaterThanOrEqual(previous - 1)
        expect(width).toBeLessThanOrEqual(cfg.maxFanWidthPx + cfg.cardWidth + 1)
        previous = width
      }
    }
  })
})

/** Mirrors `combatDrop.test.ts`'s own `pendingCancelReplacement` — the shape
 *  `live/projection/projectBattle.ts:467` copies straight off the server's `pending`. */
function pendingCancelReplacement(
  awaitingCancelReplacement: Array<'ATTACKER' | 'DEFENDER'>,
): CombatPendingDecision {
  return {
    '@kind': 'SkirmishResolution',
    skirmishIndex: 0,
    awaitingCancelReplacement,
    awaitingTargetChoice: [],
    awaitingCloakWithdrawal: {},
    awaitingEndOfDestroyChoice: null,
    ...BASE_RULESET_SKIRMISH_RESOLUTION,
  }
}

function playerWithColor(id: string, colorIndex: number, heroArt: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'protoss',
    colorIndex,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

describe('CombatHands — hand cards become drag sources (K.2, doc 09 §1.3 turns 4/5), viewer only (Part 1)', () => {
  it('no pointer-down handler on either cluster outside PLACE_COMBAT_CARDS, even when canAct(viewer) would otherwise be true', () => {
    const startDrag = vi.fn()
    // ASSIGN_SUPPORT: viewer acts (awaiting: 'ATTACKER'), so canAct('viewer') is true — but card
    // drag is only ever offered in PLACE_COMBAT_CARDS (doc 09 §3.3's gate table), and this step is
    // ASSIGN_SUPPORT, not that one.
    useCombatStore.setState(battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' }))
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__card')
    expect(wrappers.length).toBeGreaterThan(0)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the opponent (left) hand has NO pointer-down handler at all, in any mode or phase — Part 1, maintainer requirement', () => {
    const startDrag = vi.fn()
    // PLACE_COMBAT_CARDS with the OPPONENT acting (`awaiting: 'DEFENDER'`, `battle()`'s default
    // orientation makes the viewer the attacker so DEFENDER is the opponent's turn) — the exact
    // conditions under which the pre-Part-1 hot-seat mechanism used to offer a drag here.
    useCombatStore.setState(
      battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', hands: { viewer: [], opponentCount: 3 } }),
    )
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-combat-hands__card')
    expect(wrappers.length).toBe(3)
    wrappers.forEach((el) => {
      // No `onpointerdown` attribute/property was ever attached — dispatching is still safe (no
      // listener means no-op), but the real proof is `startDrag` never being called.
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the opponent (left) hand cards have no cursor:grab styling either — no drag affordance of any kind', () => {
    useCombatStore.setState(
      battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', hands: { viewer: [], opponentCount: 2 } }),
    )
    mount()
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-combat-hands__card')
    expect(wrappers.length).toBe(2)
    wrappers.forEach((el) => expect((el as HTMLElement).style.cursor).toBe(''))
  })

  it("the viewer's hand cards start a drag with a correct CombatCardDragPayload when canAct('viewer') in PLACE_COMBAT_CARDS", () => {
    const startDrag = vi.fn()
    useCombatStore.setState(battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))
    useGameStore.setState((s) => ({
      ...s,
      // A REAL leader slug: `mengsk.png` is not one (the slug is `arcturusmengsk`), so it
      // silently exercised `factionColorFromHeroArt`'s default-leader fallback instead of a
      // faction lookup — which would have made the assertion below pass for the wrong reason.
      players: [playerWithColor('p-viewer', 3, '/assets/heroes/tassadar.png')],
    }))
    mount(startDrag)

    const firstWrapper = document.querySelector(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    ) as HTMLElement
    expect(firstWrapper).not.toBeNull()
    act(() => {
      firstWrapper.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 11, clientY: 22 }),
      )
    })

    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload, x, y] = startDrag.mock.calls[0]
    expect(payload).toEqual({
      kind: 'combatCard',
      cardId: V1,
      from: { kind: 'hand' },
      art: '/assets/cards/combat/101.jpg',
      // > **CORRECTION** (maintainer: *"the units are always blue and red and not in the colors of
      // > the factions"*). Was `playerColor(3)` — a SEAT colour, from `colorIndex`, which is
      // > turn-order position. The drag ghost of a played combat card has to match the unit colours
      // > beside it, so it moved to the faction table with everything else in the viewport.
      color: factionColorFromHeroArt('/assets/heroes/tassadar.png'),
    })
    expect(x).toBe(11)
    expect(y).toBe(22)
  })

  it("the viewer's hand cards do NOT start a drag when `awaiting` names the opponent (canAct('viewer') false)", () => {
    const startDrag = vi.fn()
    useCombatStore.setState(battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBeGreaterThan(0)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('CombatHands — [Iteration 8 CORRECTION] the RESOLVE_SKIRMISHES Cancel-replacement admit — the stall fix', () => {
  it("starts a drag at RESOLVE_SKIRMISHES when pending.awaitingCancelReplacement names the viewer's own battle side — the case that used to be a silent stall", () => {
    const startDrag = vi.fn()
    useCombatStore.setState(
      battle({ step: 'RESOLVE_SKIRMISHES', pending: pendingCancelReplacement(['ATTACKER']) }),
    )
    mount(startDrag)
    const firstWrapper = document.querySelector(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    ) as HTMLElement
    expect(firstWrapper).not.toBeNull()
    act(() => {
      firstWrapper.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 3, clientY: 4 }),
      )
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload] = startDrag.mock.calls[0]
    expect(payload).toEqual({
      kind: 'combatCard',
      cardId: V1,
      from: { kind: 'hand' },
      art: '/assets/cards/combat/101.jpg',
      // No `players` seeded in this test (colorIndex unresolvable) -> the hand's own fallback color,
      // `CombatHands.tsx`'s private `COMBAT_HAND_DRAG_FALLBACK_COLOR` — reproduced literally since it
      // is not exported (mirrors that file's own doc comment on the constant).
      color: '#3a3f4d',
    })
  })

  it("does NOT start a drag at RESOLVE_SKIRMISHES when only the OPPONENT's battle side is named — no invented affordance", () => {
    const startDrag = vi.fn()
    useCombatStore.setState(
      battle({ step: 'RESOLVE_SKIRMISHES', pending: pendingCancelReplacement(['DEFENDER']) }),
    )
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBeGreaterThan(0)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('does NOT start a drag at RESOLVE_SKIRMISHES with no pending decision at all — unchanged from before this CORRECTION', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(battle({ step: 'RESOLVE_SKIRMISHES' })) // pending left at EMPTY_COMBAT_STATE's default
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBeGreaterThan(0)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('a spectator still never drags, even at RESOLVE_SKIRMISHES with an otherwise-admitting pending', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(
      battle({
        step: 'RESOLVE_SKIRMISHES',
        attacker: 'p-attacker',
        defender: 'p-defender',
        viewer: 'p-spectator',
        pending: pendingCancelReplacement(['ATTACKER', 'DEFENDER']),
      }),
    )
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBeGreaterThan(0)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the opponent (left) cluster still has no pointer-down handler at RESOLVE_SKIRMISHES either, even when the pending names the opponent (Part 1 is unconditional)', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(
      battle({
        step: 'RESOLVE_SKIRMISHES',
        pending: pendingCancelReplacement(['DEFENDER']),
        hands: { viewer: [], opponentCount: 2 },
      }),
    )
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--opponent .hud-combat-hands__card')
    expect(wrappers.length).toBe(2)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe("CombatHands — the honesty rule survives K.2/Part 1 (doc 05 §3): the opponent hand still renders BACKS, never faces, even on what used to be its own hot-seat turn", () => {
  it('renders exactly opponentCount <CardBack>s and zero <Card>s in the opponent cluster', () => {
    useCombatStore.setState(
      battle({
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'DEFENDER', // the opponent's own turn — no longer draggable at all (Part 1)
        hands: { viewer: [V1, V2, V3], opponentCount: 2 },
      }),
    )
    mount()

    const opponentCluster = document.querySelector('.hud-combat-hands__cluster--opponent') as HTMLElement
    expect(opponentCluster.querySelectorAll('.hud-cardback').length).toBe(2)
    expect(opponentCluster.querySelectorAll('.hud-card').length).toBe(0)

    // Not merely "no .hud-card element": no <img> anywhere in the opponent cluster points at either
    // opponent card's OWN resolved art — only the shared/leader BACK art may ever appear there.
    const srcs = [...opponentCluster.querySelectorAll('img')].map((img) => img.getAttribute('src'))
    expect(srcs).not.toContain('/assets/cards/combat/201.jpg')
    expect(srcs).not.toContain('/assets/cards/combat/202.jpg')
  })
})

describe('CombatHands — ⭐⭐ spectators (maintainer requirement): no interaction, backs on both clusters', () => {
  /** Neither attacker nor defender — `viewerBattleSide(state) === null`. */
  function spectatorBattle(overrides: Partial<CombatState> = {}): CombatState {
    return battle({
      attacker: 'p-attacker',
      defender: 'p-defender',
      viewer: 'p-spectator',
      hands: { viewer: [V1, V2, V3], opponentCount: 4 },
      ...overrides,
    })
  }

  it("the viewer ('right') cluster renders CardBacks, not real <Card> faces, even though hands.viewer carries real ids", () => {
    useCombatStore.setState(spectatorBattle())
    mount()
    const viewerCluster = document.querySelector('.hud-combat-hands__cluster--viewer') as HTMLElement
    expect(viewerCluster.querySelectorAll('.hud-card').length).toBe(0)
    expect(viewerCluster.querySelectorAll('.hud-cardback').length).toBe(3) // hands.viewer.length backs, used only as a count
  })

  it("the viewer cluster's backs never surface hands.viewer's own card art", () => {
    useCombatStore.setState(spectatorBattle())
    mount()
    const viewerCluster = document.querySelector('.hud-combat-hands__cluster--viewer') as HTMLElement
    const srcs = [...viewerCluster.querySelectorAll('img')].map((img) => img.getAttribute('src'))
    expect(srcs).not.toContain('/assets/cards/combat/101.jpg')
    expect(srcs).not.toContain('/assets/cards/combat/102.jpg')
    expect(srcs).not.toContain('/assets/cards/combat/103.jpg')
  })

  it("the viewer cluster's back art resolves to the ATTACKER's own leader art (playerIdForSide), not the spectator's", () => {
    useCombatStore.setState(spectatorBattle())
    useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png')] })
    mount()
    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/aldaris.png')
    const imgs = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-cardback img')
    expect(imgs.length).toBe(3)
    imgs.forEach((img) => expect((img as HTMLImageElement).getAttribute('src')).toBe(expectedBack))
  })

  it('the opponent (left) cluster still renders CardBacks too — unaffected, as it always was', () => {
    useCombatStore.setState(spectatorBattle())
    mount()
    const opponentCluster = document.querySelector('.hud-combat-hands__cluster--opponent') as HTMLElement
    expect(opponentCluster.querySelectorAll('.hud-cardback').length).toBe(4)
    expect(opponentCluster.querySelectorAll('.hud-card').length).toBe(0)
  })

  it('a spectator can never start a card drag from the viewer cluster, even in PLACE_COMBAT_CARDS with awaiting naming the ATTACKER (the screen-geometry default a spectator is NOT permitted to read as a grant)', () => {
    const startDrag = vi.fn()
    useCombatStore.setState(spectatorBattle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))
    mount(startDrag)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBe(3)
    wrappers.forEach((el) => {
      act(() => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
      })
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('a spectator gets no cursor:grab affordance on the viewer cluster either', () => {
    useCombatStore.setState(spectatorBattle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))
    mount()
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    wrappers.forEach((el) => expect((el as HTMLElement).style.cursor).toBe(''))
  })
})

/**
 * ⭐ [The combat-hand unification task] The old *"per-card hover lift"* block was here — three CSS
 * text checks over `--combat-hand-hover-lift` and its `@media (hover: hover)` rule. Both are
 * deleted with the mechanism: `combatHandConfig.test.ts` now asserts the NEGATIVE (that stylesheet
 * carries neither), and the three-tier block above asserts the replacement through the real DOM.
 *
 * What survives from it is the one property that was worth keeping — both clusters really do share
 * one geometry pipeline, so a change to it cannot silently apply to one side only.
 */
describe('CombatHands — both fans are one mechanism, not two that agree by accident', () => {
  it('viewer and opponent cards resolve their vertical term from the SAME shared primitive', () => {
    useCombatStore.setState(battle({ hands: { viewer: [V1], opponentCount: 1 } }))
    mount()
    const viewerCard = document.querySelector<HTMLElement>(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    )!
    const opponentCard = document.querySelector<HTMLElement>(
      '.hud-combat-hands__cluster--opponent .hud-combat-hands__card',
    )!
    const restY = hiddenPx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')
    expect(viewerCard.style.transform).toContain(`, ${restY}px)`)
    expect(opponentCard.style.transform).toContain(`, ${restY}px)`)
  })

  it('and the same cluster box height, so the two fans sit on one baseline', () => {
    useCombatStore.setState(battle({ hands: { viewer: [V1, V2], opponentCount: 5 } }))
    mount()
    const viewer = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--viewer')!
    const opponent = document.querySelector<HTMLElement>('.hud-combat-hands__cluster--opponent')!
    expect(viewer.style.height).toBe(opponent.style.height)
    expect(viewer.style.height).toBe(`${visiblePx(CARD_H_PX, COMBAT_HAND_OVERFLOW, 'rest')}px`)
  })
})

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
import { computeHandLayout, handContainerWidth, handRestStep } from '../common/handLayout'
import { PopLayerProvider } from '../common/PopLayer'
import { CombatDragContext } from './combatDragApi'
import {
  COMBAT_HAND_CONFIG,
  COMBAT_HAND_HOVER_LIFT_PX,
  COMBAT_HAND_MAX_WIDTH_VW_FRACTION,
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
        <CombatDragContext.Provider value={{ startDrag: startDrag as never }}>
          <CombatHands />
        </CombatDragContext.Provider>
      </PopLayerProvider>,
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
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
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(window.innerWidth) }
    const step = handRestStep(3, cfg)
    const wrappers = document.querySelectorAll('.hud-combat-hands__cluster--viewer .hud-combat-hands__card')
    expect(wrappers.length).toBe(3)
    wrappers.forEach((el, i) => {
      const expected = computeHandLayout(3, i, cfg, step)
      const style = (el as HTMLElement).style
      // [Live feedback, this task] The vertical term is no longer a flat `-50%` — it reads
      // `--combat-hand-hover-lift` (CombatHands.css's `:hover` rule bumps that custom property;
      // the inline style itself never changes on hover, only the property it references does) so
      // the card can rise on hover without a plain `:hover { transform }` fighting inline-style
      // specificity. `0px` here is the CSS var's own fallback/rest value.
      expect(style.transform).toBe(
        `translate(calc(-50% + ${expected.translateX}px), calc(-50% + var(--combat-hand-hover-lift, 0px))) rotate(${expected.rotateDeg}deg)`,
      )
      expect(style.zIndex).toBe(String(expected.zIndex))
    })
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
      const unmirrored = computeHandLayout(4, i, cfg, step)
      const style = (el as HTMLElement).style
      // [Live feedback, this task] See the viewer-cluster test above for why the vertical term is
      // now `calc(-50% + var(--combat-hand-hover-lift, 0px))` rather than a flat `-50%` — the
      // opponent cluster shares the exact same `.hud-combat-hands__card` class and CSS rule, so its
      // wrappers get the identical hover-lift var reference (mirroring is horizontal-only; the
      // vertical lift is intentionally NOT mirrored, since "up" means the same thing for both sides).
      expect(style.transform).toBe(
        `translate(calc(-50% + ${-unmirrored.translateX}px), calc(-50% + var(--combat-hand-hover-lift, 0px))) rotate(${-unmirrored.rotateDeg}deg)`,
      )
    })
    // A non-degenerate check that mirroring actually flips sign somewhere (not all offsets are 0),
    // so this test would fail against an UN-mirrored implementation.
    const anyNonZero = [...wrappers].some((el) => !(el as HTMLElement).style.transform.includes('+ 0px'))
    expect(anyNonZero).toBe(true)
  })
})

describe('CombatHands — enlarging grows UPWARD into free space, never off the bottom edge', () => {
  it('focusing a viewer card opens the enlarged overlay pinned near the TOP margin, not the bottom', () => {
    useCombatStore.setState(battle())
    mount()
    const firstCard = document.querySelector(
      '.hud-combat-hands__cluster--viewer .hud-card',
    ) as HTMLElement | null
    expect(firstCard).not.toBeNull()

    act(() => {
      firstCard!.focus()
    })

    const overlay = document.querySelector('.hud-card-enlarged') as HTMLElement | null
    expect(overlay).not.toBeNull()
    const top = parseFloat(overlay!.style.top)
    // `Card.tsx`'s `ENLARGED_TOP_ANCHOR_FRACTION` lifts every 'preview'-anchored overlay by a full
    // viewport height before clamping, which pins it to the 12px top margin regardless of where the
    // hand card sits (`cardPosition.test.ts` proves the underlying maths) — well clear of the bottom
    // edge a naive centered-on-preview placement would have produced instead.
    expect(top).toBe(12)
    expect(top).toBeLessThan(window.innerHeight * 0.3)
  })
})

describe('CombatHands — a fan never crosses into the centre commands reserve (this task)', () => {
  // Mirrors the fixed literals `combatHandMaxFanWidthPx` (`combatHandConfig.ts`) reasons about and
  // `CombatHands.css`/`CombatHands.tsx` actually use: the cluster's own horizontal padding, and one
  // card's width — see this file's own header/`combatHandMaxFanWidthPx`'s doc comment for why a
  // cluster's centre-facing edge sits at exactly `EDGE_PADDING_PX + handContainerWidth(count, cfg)`
  // pixels in from the viewport edge.
  const EDGE_PADDING_PX = 24
  const CENTER_RESERVE_PX = 480 // COMBAT_COMMANDS_CENTER_RESERVE_PX, mirrored (not exported)
  const originalInnerWidth = window.innerWidth

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true })
  })

  /** The cluster's outer, centre-facing edge, measured from the viewport's own centre — i.e. how
   *  close to the middle of the screen this side's fan actually reaches, using the REAL
   *  `handContainerWidth` the component renders with (not a re-derivation of the fan maths). */
  function clusterReachFromCenter(viewportWidth: number, count: number): number {
    const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }
    const containerWidth = handContainerWidth(count, cfg)
    const edgeFromViewportEdge = EDGE_PADDING_PX + containerWidth
    return viewportWidth / 2 - edgeFromViewportEdge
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
    [1280, 5],
    [1414, 5], // the formula's own crossover point (`combatHandMaxFanWidthPx`'s doc comment) — both
    // budgets are close to equal right around here, so it is the tightest case to prove clear.
    [1600, 5],
    [1920, 10],
  ])('viewport %ipx, %i cards: a cluster edge stays clear of the reserve, with margin', (viewportWidth, count) => {
    const reachFromCenter = clusterReachFromCenter(viewportWidth, count)
    // Positive means the cluster's own edge is still short of the viewport's centre; comparing
    // against half the reserve proves it never enters `.hud-combat__commands`'s own reserved zone.
    expect(reachFromCenter).toBeGreaterThanOrEqual(CENTER_RESERVE_PX / 2)
  })

  it('caps the fan at 900px (narrow — the reported live defect) below the un-capped vw fraction', () => {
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

  it('rendered at 900×700 (the live repro): both clusters stay clear of a 480px centre reserve', () => {
    // A count large enough that `handRestStep`'s width budget — not the per-card overlap floor —
    // is the binding constraint, the same shape the live 900×700 repro hit.
    useCombatStore.setState(battle({ hands: { viewer: [V1, V2, V3], opponentCount: 6 } }))
    Object.defineProperty(window, 'innerWidth', { value: 900, configurable: true })
    mount()
    const viewerCluster = document.querySelector('.hud-combat-hands__cluster--viewer') as HTMLElement
    const opponentCluster = document.querySelector('.hud-combat-hands__cluster--opponent') as HTMLElement
    expect(viewerCluster).not.toBeNull()
    expect(opponentCluster).not.toBeNull()
    // `style.width` is the exact `handContainerWidth(...)` the component computed and rendered —
    // reading it back proves the ACTUAL DOM output, not just the pure function in isolation.
    const viewerWidth = parseFloat(viewerCluster.style.width)
    const opponentWidth = parseFloat(opponentCluster.style.width)
    expect(900 / 2 - (EDGE_PADDING_PX + viewerWidth)).toBeGreaterThanOrEqual(CENTER_RESERVE_PX / 2)
    expect(900 / 2 - (EDGE_PADDING_PX + opponentWidth)).toBeGreaterThanOrEqual(CENTER_RESERVE_PX / 2)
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

describe('CombatHands — ⭐ [Live feedback, this task] per-card hover lift ("bring it up a bit higher")', () => {
  // `vite.config.ts`'s `test.css: false` means jsdom never applies `CombatHands.css`, so — the same
  // instrument `combatBandOverflow.test.ts`/`hoverMediaQuery.test.ts` already use for this exact
  // reason — this is a text-content check against the real stylesheet, not a computed-style one.
  const css = readFileSync(resolve(__dirname, 'CombatHands.css'), 'utf8')

  it('every card wrapper carries a --combat-hand-hover-lift custom property, resting at 0px', () => {
    const rule = /\.hud-combat-hands__card\s*{([^}]*)}/.exec(css)?.[1] ?? ''
    expect(rule).toMatch(/--combat-hand-hover-lift:\s*0px;/)
  })

  it('the hover lift is gated behind @media (hover: hover) — mouse-only, same idiom as every other :hover rule in this codebase', () => {
    const mediaIndex = css.indexOf('@media (hover: hover)')
    expect(mediaIndex).toBeGreaterThan(-1)
    const beforeMedia = css.slice(0, mediaIndex)
    const fromMediaOn = css.slice(mediaIndex)
    // The negative-lift declaration (the actual hover value, as opposed to the 0px rest value on
    // the base `.hud-combat-hands__card` rule above) appears ONLY after the media query opens...
    const liftDecl = `--combat-hand-hover-lift: -${COMBAT_HAND_HOVER_LIFT_PX}px;`
    expect(beforeMedia).not.toContain(liftDecl)
    expect(fromMediaOn).toContain(liftDecl)
    // ...and specifically inside a `.hud-combat-hands__card:hover { ... }` rule within that block.
    expect(fromMediaOn).toMatch(
      new RegExp(`\\.hud-combat-hands__card:hover\\s*{[^}]*--combat-hand-hover-lift:\\s*-${COMBAT_HAND_HOVER_LIFT_PX}px;[^}]*}`),
    )
  })

  it('both clusters share the identical inline transform pattern (viewer and opponent alike) — the lift is not viewer-only', () => {
    useCombatStore.setState(battle({ hands: { viewer: [V1], opponentCount: 1 } }))
    mount()
    const viewerCard = document.querySelector(
      '.hud-combat-hands__cluster--viewer .hud-combat-hands__card',
    ) as HTMLElement
    const opponentCard = document.querySelector(
      '.hud-combat-hands__cluster--opponent .hud-combat-hands__card',
    ) as HTMLElement
    expect(viewerCard.style.transform).toContain('var(--combat-hand-hover-lift, 0px)')
    expect(opponentCard.style.transform).toContain('var(--combat-hand-hover-lift, 0px)')
  })
})

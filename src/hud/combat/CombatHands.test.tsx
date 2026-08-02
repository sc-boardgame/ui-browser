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
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import type { CardDef, PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { computeHandLayout, handRestStep } from '../common/handLayout'
import { PopLayerProvider } from '../common/PopLayer'
import { COMBAT_HAND_CONFIG, combatHandMaxFanWidthPx } from './combatHandConfig'
import { CombatHands } from './CombatHands'
import type { CombatState } from './combatTypes'

const V1 = cardId(101)
const V2 = cardId(102)
const V3 = cardId(103)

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

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <CombatHands />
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
      cards: { [V1]: cardDef(V1, 'Marine'), [V2]: cardDef(V2, 'Firebat'), [V3]: cardDef(V3, 'Wraith') },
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
      expect(style.transform).toBe(
        `translate(calc(-50% + ${expected.translateX}px), -50%) rotate(${expected.rotateDeg}deg)`,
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
      expect(style.transform).toBe(
        `translate(calc(-50% + ${-unmirrored.translateX}px), -50%) rotate(${-unmirrored.rotateDeg}deg)`,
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

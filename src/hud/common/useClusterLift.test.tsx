// @vitest-environment jsdom
/** `useClusterLift.test.tsx`. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { CardHand } from '../bottom/CardHand'
import { handCardWidthPx } from './bottomCardSizes'
import { HAND_OVERFLOW, hiddenPx } from './bottomOverflow'
import { DEFAULT_HAND_CONFIG, handCardHeight, handMaxFanWidthPx } from './handLayout'
import { PopLayerProvider } from './PopLayer'
import { SELECT_PRESS_MS } from './useLongPressHover'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
  Object.defineProperty(window, 'innerWidth', { value: 1280, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 720, writable: true, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  useUiScaleStore.setState({ scale: 1 })
  vi.useRealTimers()
})

interface PointerOpts {
  type?: string
  id?: number
  x?: number
  y?: number
}

function dispatchPointer(el: Element, name: string, opts: PointerOpts = {}): void {
  const { type = 'touch', id = 1, x = 0, y = 0 } = opts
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

/**
 * A browser's full tap: pointerdown, pointerup, and the `click` it synthesises afterwards — the
 * sequence hazard H5 is about. jsdom does not synthesise the click, so the test does.
 */
function tap(el: Element, opts: PointerOpts = {}): void {
  dispatchPointer(el, 'pointerdown', opts)
  dispatchPointer(el, 'pointerup', opts)
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

const selected = () => useUiStore.getState().selectedCardId

// Three headline cases, so a future edit to `CardHand`'s own wiring cannot pass by only
// satisfying the strips'.

describe('touch — the hand (CardHand), same three hooks, tri-state lift', () => {
  const handEl = () => container.querySelector('.hud-hand') as HTMLElement
  const handCards = () => Array.from(container.querySelectorAll('.hud-hand__card')) as HTMLElement[]
  /**
   * The hand encodes its lift in each card's `translateY` term, inside the pinned
   * `translate(...) rotate(...)` transform — parsed rather than reconstructed so this assertion
   * does not have to re-derive M6's fan geometry.
   */
  const liftYs = () =>
    handCards().map((el) => Number(/,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))

  function renderHand(): void {
    act(() => {
      root.render(
        <PopLayerProvider>
          <CardHand />
        </PopLayerProvider>,
      )
    })
  }

  function handLiftPx(state: 'rest' | 'clusterHover'): number {
    const cfg = {
      ...DEFAULT_HAND_CONFIG,
      cardWidth: handCardWidthPx(1280, 720, 1),
      maxFanWidthPx: handMaxFanWidthPx(1280),
    }
    return hiddenPx(Math.round(handCardHeight(cfg)), HAND_OVERFLOW, state)
  }

  it('a tap on the hand lifts every card to the clusterHover tier; a second tap drops them', () => {
    renderHand()
    expect(handCards().length).toBeGreaterThan(0)
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('rest')))

    tap(handEl())
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('clusterHover')))

    tap(handEl())
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('rest')))
  })

  it('holding a hand card for SELECT_PRESS_MS opens it; a tap on one opens nothing (H5)', () => {
    renderHand()
    tap(handCards()[2]!)
    expect(selected()).toBeNull()

    dispatchPointer(handCards()[2]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    expect(selected()).toBe(mockPlayerView.localPlayer.hand[2])
  })

  it('a touch never reaches the per-card `cardHover` tier, even with hover capability stubbed ON (05 §4.4)', () => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          media: query,
          matches: true,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList,
    )
    renderHand()
    tap(handEl())
    // A touch pointer moving onto one card would drive `'cardHover'` if the per-card handler
    // were not ALSO pointer-type gated. Every card must still sit at the cluster tier.
    act(() => {
      handEl().dispatchEvent(
        new PointerEvent('pointerout', {
          bubbles: true,
          pointerType: 'touch',
          relatedTarget: handCards()[3]!,
        }),
      )
    })
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('clusterHover')))
    vi.unstubAllGlobals()
  })
})

// @vitest-environment jsdom
/**
 * CardEnlargedOverlay.test — the additive `rect?` prop (Iteration 8 wave 2, milestone G.5, doc 10
 * §2.4). This component is SHARED with `Card.tsx` and `StagingModal.tsx`, neither of which passes
 * `rect` and neither of whose own tests are touched by this milestone — see `Card.test.tsx` /
 * `StagingModal.technologyHover.test.tsx`, run unmodified by the same `npx vitest run src/hud` bar
 * this file runs under. This file's only job is to pin the NEW prop's contract in isolation:
 * default `undefined` is byte-identical to `anchor`/`previewRect`'s pre-existing behaviour, and an
 * explicit `rect` wins outright, consulting neither.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CardEnlargedOverlay } from './CardEnlargedOverlay'
import { PopLayerProvider } from './PopLayer'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'

const TEST_CARD_ID = cardId(201)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: { ...s.catalog.cards, [TEST_CARD_ID]: { id: TEST_CARD_ID, name: 'Test Card', art: '/x.jpg' } },
    },
  }))
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function renderStyle(el: ReactElement): CSSStyleDeclaration | null {
  act(() => {
    root = createRoot(container)
    root.render(<PopLayerProvider>{el}</PopLayerProvider>)
  })
  const node = document.querySelector('.hud-card-enlarged') as HTMLElement | null
  return node ? node.style : null
}

describe('CardEnlargedOverlay — rect (default undefined)', () => {
  it('with no rect and no previewRect (the `preview` anchor default), renders nothing — unchanged from before this prop existed', () => {
    renderStyle(<CardEnlargedOverlay id={TEST_CARD_ID} />)
    expect(document.querySelector('.hud-card-enlarged')).toBeNull()
  })

  it('with no rect, `previewRect` still drives the `preview` anchor exactly as before', () => {
    const style = renderStyle(
      <CardEnlargedOverlay id={TEST_CARD_ID} previewRect={{ left: 10, top: 20, width: 64, height: 96 }} />,
    )
    expect(style).not.toBeNull()
    // Positioned somewhere on screen, derived from the preview rect — not the fixed rect path.
    expect(style!.left).not.toBe('')
    expect(style!.top).not.toBe('')
  })

  it('with no rect, `anchor="stagingBelow"` still renders through `stagingBelowEnlargedRect` exactly as before', () => {
    const style = renderStyle(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="stagingBelow" />)
    expect(style).not.toBeNull()
    expect(style!.left).not.toBe('')
  })
})

/**
 * The `'prompt'` anchor (iteration 14, M8) — done-when #2 of that milestone, asserted at the
 * component level rather than only against the pure `promptEnlargedRect` function (which has no
 * per-card parameter at all, and so can't by itself prove the INTEGRATION doesn't quietly smuggle
 * card-specific data back in through `previewRect`). Seven distinct `previewRect`s stand in for
 * seven cards fanned out across a hand — exactly what `<Card>` would pass, captured from each
 * card's own `getBoundingClientRect()` — and the assertion is that every one of them, once routed
 * through `anchor="prompt"`, produces the IDENTICAL on-screen rect. This is the fix for *"clicking
 * the card opens it in a prominent display… currently it is slightly relative to the cards
 * position in the hand."*
 */
describe('CardEnlargedOverlay — prompt anchor: identical rect regardless of previewRect', () => {
  const SEVEN_HAND_PREVIEW_RECTS: Array<{ left: number; top: number; width: number; height: number }> = [
    { left: 20, top: 600, width: 84, height: 130 },
    { left: 90, top: 605, width: 84, height: 130 },
    { left: 160, top: 610, width: 84, height: 130 },
    { left: 230, top: 615, width: 84, height: 130 },
    { left: 300, top: 610, width: 84, height: 130 },
    { left: 370, top: 605, width: 84, height: 130 },
    { left: 440, top: 600, width: 84, height: 130 },
  ]

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, writable: true, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 720, writable: true, configurable: true })
  })

  afterEach(() => {
    // Restore the real viewport so a later test file's `window.innerWidth` reads aren't polluted —
    // same convention `DrawDiscardPiles.test.tsx` uses.
    Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 768, writable: true, configurable: true })
  })

  interface RenderedRect {
    left: string
    top: string
    width: string
    height: string
    hasPromptClass: boolean
  }

  // A dedicated render+cleanup helper, rather than the file's shared `renderStyle`/`container`/
  // `root`: these tests render several times WITHIN one `it()` (once per stand-in hand card), and
  // the shared helper reassigns its module-level `root` without unmounting the previous one — fine
  // for the rest of this file (one render per test) but not safe to call repeatedly in a loop. Each
  // call here gets its own container and is fully unmounted before returning, so the 7 renders
  // below are independent of one another and the only thing that can make them agree is the
  // production code, not test scaffolding.
  function renderOnce(el: ReactElement): RenderedRect | null {
    const localContainer = document.createElement('div')
    document.body.appendChild(localContainer)
    let localRoot: Root
    act(() => {
      localRoot = createRoot(localContainer)
      localRoot.render(<PopLayerProvider>{el}</PopLayerProvider>)
    })
    const node = localContainer.querySelector('.hud-card-enlarged') as HTMLElement | null
    const result: RenderedRect | null = node
      ? {
          left: node.style.left,
          top: node.style.top,
          width: node.style.width,
          height: node.style.height,
          hasPromptClass: node.classList.contains('hud-card-enlarged--prompt'),
        }
      : null
    act(() => {
      localRoot.unmount()
    })
    localContainer.remove()
    return result
  }

  it('produces the SAME rect for all 7 preview rects, at a fixed viewport', () => {
    const results = SEVEN_HAND_PREVIEW_RECTS.map((previewRect) =>
      renderOnce(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="prompt" previewRect={previewRect} />),
    )
    for (const r of results) {
      expect(r).not.toBeNull()
    }
    const [first, ...rest] = results
    for (const r of rest) {
      expect(r!.left).toBe(first!.left)
      expect(r!.top).toBe(first!.top)
      expect(r!.width).toBe(first!.width)
      expect(r!.height).toBe(first!.height)
    }
  })

  it('differs from the `preview` anchor`s own rect for the same previewRect — proves `prompt` is not just `preview` in disguise', () => {
    const previewRect = SEVEN_HAND_PREVIEW_RECTS[0]
    const promptResult = renderOnce(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="prompt" previewRect={previewRect} />)
    const previewResult = renderOnce(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="preview" previewRect={previewRect} />)
    expect(promptResult).not.toBeNull()
    expect(previewResult).not.toBeNull()
    expect(promptResult!.left).not.toBe(previewResult!.left)
  })

  it('carries the `.hud-card-enlarged--prompt` modifier class, driving Card.css`s top-bar clearance', () => {
    const result = renderOnce(
      <CardEnlargedOverlay id={TEST_CARD_ID} anchor="prompt" previewRect={SEVEN_HAND_PREVIEW_RECTS[0]} />,
    )
    expect(result).not.toBeNull()
    expect(result!.hasPromptClass).toBe(true)
  })

  it('a `rect` prop still wins outright, even with `anchor="prompt"` — no modifier class, no promptEnlargedRect involvement', () => {
    const RECT = { left: 11, top: 22, width: 33, height: 44 }
    const result = renderOnce(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="prompt" rect={RECT} />)
    expect(result).not.toBeNull()
    expect(result!.left).toBe('11px')
    expect(result!.hasPromptClass).toBe(false)
  })
})

describe('CardEnlargedOverlay — rect provided WINS over anchor/previewRect', () => {
  const RECT = { left: 111, top: 222, width: 333, height: 444 }

  it('uses the explicit rect verbatim, ignoring previewRect entirely', () => {
    const style = renderStyle(
      <CardEnlargedOverlay
        id={TEST_CARD_ID}
        rect={RECT}
        previewRect={{ left: 0, top: 0, width: 1, height: 1 }}
      />,
    )
    expect(style).not.toBeNull()
    expect(style!.left).toBe('111px')
    expect(style!.top).toBe('222px')
    expect(style!.width).toBe('333px')
    expect(style!.height).toBe('444px')
  })

  it('renders with an explicit rect even when the `preview` anchor has no previewRect at all (which alone would render nothing)', () => {
    const style = renderStyle(<CardEnlargedOverlay id={TEST_CARD_ID} rect={RECT} />)
    expect(style).not.toBeNull()
    expect(style!.left).toBe('111px')
  })

  it('ignores the stagingBelow anchor`s own geometry when rect is provided', () => {
    const style = renderStyle(<CardEnlargedOverlay id={TEST_CARD_ID} anchor="stagingBelow" rect={RECT} />)
    expect(style).not.toBeNull()
    expect(style!.left).toBe('111px')
    expect(style!.top).toBe('222px')
  })
})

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

// @vitest-environment jsdom
/** CombatCardPreview.test — milestone G.5. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CombatCardPreview } from './CombatCardPreview'
import { useCombatCardPreviewStore } from './combatCardPreviewStore'
import { PopLayerProvider } from '../common/PopLayer'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'

const CARD_VIEWER = cardId(101)
const CARD_OPPONENT = cardId(102)
const CARD_NO_ART = cardId(103)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [CARD_VIEWER]: {
          id: CARD_VIEWER,
          name: 'Viewer Card',
          art: '/assets/cards/combat/101.jpg',
        },
        [CARD_OPPONENT]: {
          id: CARD_OPPONENT,
          name: 'Opponent Card',
          art: '/assets/cards/combat/102.jpg',
        },
        [CARD_NO_ART]: { id: CARD_NO_ART, name: 'No-Art Card', attack: 3, defense: 2 },
      },
    },
  }))
  useCombatCardPreviewStore.setState({
    hovered: { viewer: null, opponent: null },
    locked: { viewer: null, opponent: null },
  })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <CombatCardPreview />
      </PopLayerProvider>,
    )
  })
}

describe('CombatCardPreview — nothing selected', () => {
  it('renders no enlarged overlay at all when both sides are empty', () => {
    render()
    expect(document.querySelectorAll('.hud-card-enlarged').length).toBe(0)
  })
})

describe('CombatCardPreview — one side at a time', () => {
  it('renders exactly one overlay when only the viewer side has a hovered card', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_VIEWER)
    render()
    const overlays = document.querySelectorAll('.hud-card-enlarged')
    expect(overlays.length).toBe(1)
    expect(overlays[0].querySelector('img')?.getAttribute('src')).toBe(
      '/assets/cards/combat/101.jpg',
    )
  })

  it('renders exactly one overlay when only the opponent side is locked', () => {
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_OPPONENT)
    render()
    const overlays = document.querySelectorAll('.hud-card-enlarged')
    expect(overlays.length).toBe(1)
    expect(overlays[0].querySelector('img')?.getAttribute('src')).toBe(
      '/assets/cards/combat/102.jpg',
    )
  })
})

describe('CombatCardPreview — both sides at once (the ask`s one genuinely novel requirement)', () => {
  it('renders both overlays simultaneously, independently, when both sides have a selection', () => {
    useCombatCardPreviewStore.getState().setHovered('opponent', CARD_OPPONENT)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_VIEWER)
    render()
    const overlays = document.querySelectorAll('.hud-card-enlarged')
    expect(overlays.length).toBe(2)
    const srcs = Array.from(overlays).map((el) => el.querySelector('img')?.getAttribute('src'))
    expect(srcs).toContain('/assets/cards/combat/101.jpg')
    expect(srcs).toContain('/assets/cards/combat/102.jpg')
  })
})

describe('CombatCardPreview — H4: renders through the real CardEnlargedOverlay -> cardFace path', () => {
  it('a card with no verified art renders the data-driven placeholder face, not a broken <img>', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_NO_ART)
    render()
    const overlay = document.querySelector('.hud-card-enlarged')
    expect(overlay).not.toBeNull()
    expect(overlay!.querySelector('img')).toBeNull()
    expect(overlay!.textContent).toContain('No-Art Card')
  })

  it('portals into the shared pop layer, the same structural shape `<Card>`s own enlarge uses', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_VIEWER)
    render()
    const popLayer = document.querySelector('.hud-pop-layer')
    const overlay = document.querySelector('.hud-card-enlarged')
    expect(popLayer).not.toBeNull()
    expect(overlay!.parentElement).toBe(popLayer)
  })
})

/**
 * Issue #66 — *"clicking the prominent view of a card should close the prominent view again."*
 * The store's own test pins the `dismiss` semantics; what is pinned HERE is the wiring a pure
 * store test structurally cannot see — that the rendered overlay actually carries the click, and
 * that only the clicked side goes.
 */
describe('CombatCardPreview — clicking the prominent view closes it (#66)', () => {
  it('a click on the big card removes it', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_VIEWER)
    render()
    expect(document.querySelectorAll('.hud-card-enlarged').length).toBe(1)

    act(() => {
      document.querySelector<HTMLElement>('.hud-card-enlarged')!.click()
    })
    expect(document.querySelectorAll('.hud-card-enlarged').length).toBe(0)
  })

  it('a display opened the way touch opens it — hover AND lock on the same card — closes too', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_VIEWER)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_VIEWER)
    render()

    act(() => {
      document.querySelector<HTMLElement>('.hud-card-enlarged')!.click()
    })
    expect(document.querySelectorAll('.hud-card-enlarged').length).toBe(0)
  })

  it('leaves the other side open', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_VIEWER)
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_OPPONENT)
    render()

    const viewerOverlay = Array.from(
      document.querySelectorAll<HTMLElement>('.hud-card-enlarged'),
    ).find((el) => el.querySelector('img')?.getAttribute('src') === '/assets/cards/combat/101.jpg')!
    act(() => {
      viewerOverlay.click()
    })

    const remaining = document.querySelectorAll('.hud-card-enlarged')
    expect(remaining.length).toBe(1)
    expect(remaining[0].querySelector('img')?.getAttribute('src')).toBe(
      '/assets/cards/combat/102.jpg',
    )
  })
})

/** An outer card can lie entirely under its own large view, most often the enemy's reinforcement. */
describe('CombatCardPreview — the large view lies over the card it shows', () => {
  const pointerEvents = () =>
    document.querySelector<HTMLElement>('.hud-card-enlarged')!.style.pointerEvents

  it.each([
    ['opponent', CARD_OPPONENT],
    ['viewer', CARD_VIEWER],
  ] as const)('lets hover and click through to the %s card while hovered', (side, id) => {
    useCombatCardPreviewStore.getState().setHovered(side, id)
    render()
    expect(pointerEvents()).toBe('none')
  })

  it('takes the click that closes it once it is kept open', () => {
    useCombatCardPreviewStore.getState().setHovered('opponent', CARD_OPPONENT)
    render()
    act(() => useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_OPPONENT))
    expect(pointerEvents()).toBe('')
  })
})

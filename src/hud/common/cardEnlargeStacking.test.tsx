// @vitest-environment jsdom
/**
 * Pins the fix for the maintainer-reported defect: "Hovering over any card currently highlights
 * them BEHIND the inventory — it should be in front of it."
 *
 * Vitest's default `test.css: false` means imported `.css` files are never applied in a jsdom
 * render (verified empirically: `getComputedStyle` on an element styled only via an imported
 * stylesheet returns browser defaults, e.g. `zIndex: 'auto'` regardless of what the stylesheet
 * says) — see vite.config.ts's `test` block.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Card } from './Card'
import { Modal } from './Modal'
import { PopLayerProvider } from './PopLayer'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'

const __dirname = dirname(fileURLToPath(import.meta.url))

const TEST_CARD_ID = cardId(1)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: { ...s.catalog.cards, [TEST_CARD_ID]: { id: TEST_CARD_ID, name: 'Test Card' } },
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

describe('<Card> enlarge portal — structure', () => {
  it('mounts the enlarged overlay as a sibling of an open panel Modal, both direct children of the shared pop layer', () => {
    act(() => {
      root = createRoot(container)
      root.render(
        <PopLayerProvider>
          {/* Stands in for the Inventory/Staging/Resources panel — same `<Modal>` those use. */}
          <Modal open onClose={() => {}} ariaLabel="Inventory">
            <div>panel content</div>
          </Modal>
          {/* `forceEnlarged` mirrors CardHand's click-to-select trigger — bypasses hover timers so
              the portal is present synchronously, without simulating pointer/focus events. */}
          <Card id={TEST_CARD_ID} forceEnlarged />
        </PopLayerProvider>,
      )
    })

    const popLayer = document.querySelector('.hud-pop-layer')
    expect(popLayer).not.toBeNull()

    const panel = document.querySelector('.hud-modal')
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(panel).not.toBeNull()
    expect(enlarged).not.toBeNull()

    // Both portal into the ONE shared stacking authority, as direct children of it...
    expect(panel!.parentElement).toBe(popLayer)
    expect(enlarged!.parentElement).toBe(popLayer)
    // ...siblings of each other, not nested — the enlarged card is not somehow painted "inside"
    // the panel's own subtree (which would make this a non-question: it'd just be behind by
    // construction), and the panel isn't inside the card's overlay either.
    expect(panel!.contains(enlarged)).toBe(false)
    expect(enlarged!.contains(panel)).toBe(false)
  })

  it('does NOT mount the enlarged overlay inside the small in-context preview (the collapsed hand/tray card)', () => {
    act(() => {
      root = createRoot(container)
      root.render(
        <PopLayerProvider>
          <Card id={TEST_CARD_ID} forceEnlarged />
        </PopLayerProvider>,
      )
    })
    const preview = container.querySelector('.hud-card')
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(preview).not.toBeNull()
    expect(enlarged).not.toBeNull()
    expect(preview!.contains(enlarged)).toBe(false)
  })
})

describe('z-index tier source of truth', () => {
  const indexCss = readFileSync(resolve(__dirname, '..', '..', 'index.css'), 'utf8')
  const cardCss = readFileSync(resolve(__dirname, 'Card.css'), 'utf8')
  const modalCss = readFileSync(resolve(__dirname, 'Modal.css'), 'utf8')
  const confirmCss = readFileSync(resolve(__dirname, 'ConfirmModal.css'), 'utf8')

  it('defines --z-pop-raised and --z-pop-blocking as offsets ABOVE the shared panel baseline --z-hud-pop', () => {
    expect(indexCss).toMatch(/--z-pop-raised:\s*calc\(var\(--z-hud-pop\)\s*\+\s*5\)/)
    expect(indexCss).toMatch(/--z-pop-blocking:\s*calc\(var\(--z-hud-pop\)\s*\+\s*10\)/)
  })

  it('the Inventory/Staging/Resources panel baseline (`.hud-modal`) sits at --z-hud-pop, unchanged', () => {
    expect(modalCss).toMatch(/\.hud-modal\s*{[^}]*z-index:\s*var\(--z-hud-pop\)/)
  })

  it('the enlarged card overlay sits ABOVE the panel baseline, at --z-pop-raised', () => {
    expect(cardCss).toMatch(/\.hud-card-enlarged\s*{[^}]*z-index:\s*var\(--z-pop-raised\)/)
  })

  it('the confirm modal sits ABOVE the enlarged-card tier, at --z-pop-blocking — an enlarged card must never cover it', () => {
    expect(confirmCss).toMatch(/\.hud-modal--confirm\s*{[^}]*z-index:\s*var\(--z-pop-blocking\)/)
  })
})

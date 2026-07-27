// @vitest-environment jsdom
/**
 * Render test for `<ConfirmModal>` (Iteration 6, Stream G, doc 09 §6's last row: "`ConfirmModal.tsx`
 * itself needs [a render test]"). Everything else about the confirm lifecycle (settlement,
 * one-at-a-time, double-submit, unmount safety net) is pinned as PURE logic in
 * `state/confirmStore.test.ts` — this file only checks that the component wires that store to the
 * DOM correctly: it renders nothing when idle, renders the request's copy when pending, focuses
 * Deny (not Confirm) on open, and that clicking each button resolves the right way through the
 * real store (not a mock).
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library — not a repo
 * dependency) against a real `jsdom` DOM, per `vite.config.ts`'s own test-config comment
 * ("opt in per-file with a `// @vitest-environment jsdom` docblock").
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConfirmModal } from './ConfirmModal'
import { PopLayerProvider } from './PopLayer'
import { requestConfirm, useConfirmStore } from '../../state/confirmStore'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConfirmStore.setState({ pending: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <ConfirmModal />
      </PopLayerProvider>,
    )
  })
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

describe('<ConfirmModal>', () => {
  it('renders nothing while confirmStore has no pending request', () => {
    expect(document.querySelector('.hud-modal--confirm')).toBeNull()
  })

  it('renders the pending request’s title/detail and default Confirm/Deny labels', () => {
    act(() => {
      void requestConfirm({ title: 'Destroy this unit?', detail: 'Marine on Tarsonis' })
    })
    const panel = document.querySelector('.hud-modal--confirm')
    expect(panel).not.toBeNull()
    expect(panel?.textContent).toContain('Destroy this unit?')
    expect(panel?.textContent).toContain('Marine on Tarsonis')
    expect(document.querySelector('.confirm-modal__deny')?.textContent).toBe('Deny')
    expect(document.querySelector('.confirm-modal__confirm')?.textContent).toBe('Confirm')
  })

  it('renders custom confirmLabel/denyLabel when supplied, and omits the detail line when absent', () => {
    act(() => {
      void requestConfirm({
        title: 'Destroy this base?',
        confirmLabel: 'Destroy',
        denyLabel: 'Cancel',
      })
    })
    expect(document.querySelector('.confirm-modal__deny')?.textContent).toBe('Cancel')
    expect(document.querySelector('.confirm-modal__confirm')?.textContent).toBe('Destroy')
    expect(document.querySelector('.confirm-modal__detail')).toBeNull()
  })

  it('focuses the Deny button on open, not Confirm', () => {
    act(() => {
      void requestConfirm({ title: 'Destroy this transport?' })
    })
    expect(document.activeElement).toBe(document.querySelector('.confirm-modal__deny'))
  })

  it('clicking Confirm resolves the requestConfirm promise true and closes the modal', async () => {
    let result: boolean | undefined
    act(() => {
      void requestConfirm({ title: 'Destroy this unit?' }).then((v) => {
        result = v
      })
    })
    const confirmBtn = document.querySelector<HTMLButtonElement>('.confirm-modal__confirm')
    expect(confirmBtn).not.toBeNull()
    await act(async () => {
      confirmBtn?.click()
    })
    expect(result).toBe(true)
    expect(document.querySelector('.hud-modal--confirm')).toBeNull()
  })

  it('clicking Deny resolves the requestConfirm promise false and sends nothing else', async () => {
    let result: boolean | undefined
    act(() => {
      void requestConfirm({ title: 'Destroy this unit?' }).then((v) => {
        result = v
      })
    })
    const denyBtn = document.querySelector<HTMLButtonElement>('.confirm-modal__deny')
    await act(async () => {
      denyBtn?.click()
    })
    expect(result).toBe(false)
    expect(document.querySelector('.hud-modal--confirm')).toBeNull()
  })

  it('Escape denies (Modal’s built-in Escape handling routes to the same deny())', async () => {
    let result: boolean | undefined
    act(() => {
      void requestConfirm({ title: 'Destroy this unit?' }).then((v) => {
        result = v
      })
    })
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(result).toBe(false)
    expect(document.querySelector('.hud-modal--confirm')).toBeNull()
  })
})

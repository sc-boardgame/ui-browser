// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary, SceneCrashed } from './ErrorBoundary'

function BrokenModel(): never {
  throw new Error('Could not load WorldLRD.obj')
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('replaces only the failed map and keeps the HUD', () => {
    act(() =>
      root.render(
        <>
          <ErrorBoundary fallback={<SceneCrashed what="map" />}>
            <BrokenModel />
          </ErrorBoundary>
          <p>HUD</p>
        </>,
      ),
    )
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'The map could not be loaded',
    )
    expect(container.textContent).toContain('HUD')
  })

  it('renders its children when nothing fails', () => {
    act(() => root.render(<ErrorBoundary fallback="broken">fine</ErrorBoundary>))
    expect(container.textContent).toBe('fine')
  })
})

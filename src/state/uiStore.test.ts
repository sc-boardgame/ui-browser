import { beforeEach, describe, expect, it } from 'vitest'
import { useUiStore } from './uiStore'

/** Captured once at module load, before any test mutates the store — a full snapshot (data +
 *  stable action references) to `setState(initialState, true)` back to between cases. Mirrors
 *  `gameStore.test.ts`'s reset-via-store-call shape rather than mocking. */
const initialState = useUiStore.getState()

beforeEach(() => {
  useUiStore.setState(initialState, true)
})

describe('uiStore — resource modal open/ownership (docs .../iteration4/01 §2)', () => {
  it('openResourceModal("user") opens it and marks it user-owned', () => {
    useUiStore.getState().openResourceModal('user')
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('openResourceModal() defaults to "user"', () => {
    useUiStore.getState().openResourceModal()
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('openResourceModal("build") when closed opens it and marks it build-owned', () => {
    useUiStore.getState().openResourceModal('build')
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(true)
  })

  it('openResourceModal("build") when already user-owned and open leaves ownership unchanged', () => {
    useUiStore.getState().openResourceModal('user')
    useUiStore.getState().openResourceModal('build')
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('openResourceModal("build") when already build-owned and open leaves ownership unchanged', () => {
    useUiStore.getState().openResourceModal('build')
    useUiStore.getState().openResourceModal('build')
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(true)
  })

  it('closeResourceModal() closes it and clears ownership regardless of how it was opened', () => {
    useUiStore.getState().openResourceModal('build')
    useUiStore.getState().closeResourceModal()
    expect(useUiStore.getState().resourceModalOpen).toBe(false)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('closeResourceModal() is a no-op-safe close when nothing is open', () => {
    useUiStore.getState().closeResourceModal()
    expect(useUiStore.getState().resourceModalOpen).toBe(false)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('closeResourceModalIfBuildOwned() closes a build-owned modal', () => {
    useUiStore.getState().openResourceModal('build')
    useUiStore.getState().closeResourceModalIfBuildOwned()
    expect(useUiStore.getState().resourceModalOpen).toBe(false)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('closeResourceModalIfBuildOwned() leaves a user-owned open modal open', () => {
    useUiStore.getState().openResourceModal('user')
    useUiStore.getState().closeResourceModalIfBuildOwned()
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('closeResourceModalIfBuildOwned() is a no-op when nothing is open', () => {
    useUiStore.getState().closeResourceModalIfBuildOwned()
    expect(useUiStore.getState().resourceModalOpen).toBe(false)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
  })

  it('a full open/close-by-user round trip after a build-driven open behaves like the standalone flow', () => {
    // build overlay opens the modal, then the user opens it "again" via the compact panel while
    // it's already open (e.g. no-op click) — ownership should NOT flip back to build afterwards.
    useUiStore.getState().openResourceModal('build')
    useUiStore.getState().openResourceModal('user')
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(false)
    // now the build overlay unmounts — since ownership was reassigned to 'user', it must survive.
    useUiStore.getState().closeResourceModalIfBuildOwned()
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
  })
})

// ── [Iteration 11, M5] the build-overlay open request — a live/hud→hud state/-bridge ──────────
// APPEND-ONLY section — nothing above this line is touched.

describe('uiStore — buildOverlayOpenRequest (iteration 11, M5, .../iteration11/03-resolution-kinds/10-purchaseTechnology.md)', () => {
  it('starts at zero', () => {
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(0)
  })

  it('requestBuildOverlayOpen() bumps the counter by exactly one', () => {
    useUiStore.getState().requestBuildOverlayOpen()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
  })

  it('two requests in a row keep bumping — a pulse a listener can never mistake for "unchanged"', () => {
    useUiStore.getState().requestBuildOverlayOpen()
    useUiStore.getState().requestBuildOverlayOpen()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(2)
  })
})

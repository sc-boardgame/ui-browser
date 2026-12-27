// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

async function load(reducedOnDevice: boolean) {
  vi.resetModules()
  window.matchMedia = ((query: string) => ({
    matches: reducedOnDevice && query.includes('reduce'),
  })) as unknown as typeof window.matchMedia
  return (await import('./motionPref')).useMotionPref
}

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

it('follows the device until the player picks', async () => {
  expect((await load(false)).getState().on).toBe(true)
  expect((await load(true)).getState().on).toBe(false)
  expect(document.documentElement.dataset.motion).toBe('off')
})

it("remembers the player's choice over the device's", async () => {
  ;(await load(true)).getState().setOn(true)
  expect(document.documentElement.dataset.motion).toBe('on')
  expect((await load(true)).getState().on).toBe(true)
})

it('works without storage, as in private browsing', async () => {
  vi.stubGlobal('localStorage', undefined)
  const pref = await load(false)
  pref.getState().setOn(false)
  expect(pref.getState().on).toBe(false)
})

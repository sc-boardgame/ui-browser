import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let saved: Map<string, string>

async function load() {
  vi.resetModules()
  return await import('./settings')
}

beforeEach(() => {
  saved = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

it('starts at normal speed and remembers what the player changes', async () => {
  const first = await load()
  expect(first.useSettings.getState()).toEqual(first.DEFAULT_SETTINGS)
  expect(first.zoomFactor()).toBe(1)
  first.changeSettings({ rotationSpeed: 200, music: false })

  const next = await load()
  expect(next.useSettings.getState()).toEqual({
    ...next.DEFAULT_SETTINGS,
    rotationSpeed: 200,
    music: false,
  })
  expect(next.rotationFactor()).toBe(2)
})

it('ignores what it cannot use', async () => {
  saved.set('sc-ui.settings', '{"zoomSpeed":0,"rotationSpeed":"fast","musicVolume":900,"music":1}')
  expect((await load()).useSettings.getState()).toEqual({
    zoomSpeed: 25,
    rotationSpeed: 100,
    musicVolume: 100,
    music: true,
  })
  saved.set('sc-ui.settings', '{nonsense')
  const { useSettings, DEFAULT_SETTINGS } = await load()
  expect(useSettings.getState()).toEqual(DEFAULT_SETTINGS)
})

it('works without storage, as in private browsing', async () => {
  vi.stubGlobal('localStorage', undefined)
  const { changeSettings, useSettings } = await load()
  changeSettings({ musicVolume: 10 })
  expect(useSettings.getState().musicVolume).toBe(10)
})

// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RUNTIME_CONFIG_GLOBAL } from '../platform/runtimeConfig'
import { DEFAULT_SETTINGS, changeSettings, useSettings } from '../state/settings'
import { gainFor, startMusic, useMusicStatus } from './player'

class FakeAudio extends EventTarget {
  static made: FakeAudio[] = []
  static allowed = true
  src = ''
  loop = false
  crossOrigin: string | null = null
  paused = true
  currentTime = 0
  duration = 3825
  load = vi.fn()
  constructor() {
    super()
    FakeAudio.made.push(this)
  }
  play(): Promise<void> {
    if (!FakeAudio.allowed) return Promise.reject(new DOMException('', 'NotAllowedError'))
    this.paused = false
    return Promise.resolve()
  }
  pause(): void {
    this.paused = true
  }
}

const gain = { gain: { value: 1 }, connect: (next: unknown) => next }
class FakeContext {
  state = 'suspended'
  destination = {}
  createGain = () => gain
  createMediaElementSource = () => ({ connect: (next: unknown) => next })
  resume = async () => void (this.state = 'running')
  close = async () => {}
}

const audio = () => FakeAudio.made[0]!
const click = () => window.dispatchEvent(new Event('click'))
let hidden = false
let stop: () => void

beforeEach(() => {
  FakeAudio.made = []
  FakeAudio.allowed = true
  hidden = false
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  })
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('AudioContext', FakeContext)
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  useSettings.setState({ ...DEFAULT_SETTINGS, music: true })
  useMusicStatus.setState({ failed: false })
  stop = startMusic()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
})

it('starts with the first click, from the configured manager, and loops', () => {
  ;(globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL] = {
    managerUrl: 'https://manager.example/',
  }
  expect(FakeAudio.made).toHaveLength(0)
  click()
  expect(audio().src).toBe('https://manager.example/music/ost.mp3')
  expect(audio().loop).toBe(true)
  expect(audio().paused).toBe(false)
})

it('loads nothing while music is off', () => {
  changeSettings({ music: false })
  click()
  expect(FakeAudio.made).toHaveLength(0)
  changeSettings({ music: true })
  expect(audio().paused).toBe(false)
  changeSettings({ music: false })
  expect(audio().paused).toBe(true)
})

it('follows the volume', () => {
  click()
  expect(gain.gain.value).toBe(gainFor(DEFAULT_SETTINGS.musicVolume))
  changeSettings({ musicVolume: 0 })
  expect(gain.gain.value).toBe(0)
  changeSettings({ musicVolume: 100 })
  expect(gain.gain.value).toBe(1)
})

it('pauses while the page is hidden', () => {
  click()
  hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  expect(audio().paused).toBe(true)
  hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  expect(audio().paused).toBe(false)
})

it('goes on where it stopped on the last visit', () => {
  click()
  audio().currentTime = 754.6
  window.dispatchEvent(new Event('pagehide'))
  stop()
  FakeAudio.made = []
  stop = startMusic()
  click()
  audio().dispatchEvent(new Event('loadedmetadata'))
  expect(audio().currentTime).toBe(754)
})

it('tries again on the next click when the browser refuses', () => {
  FakeAudio.allowed = false
  click()
  expect(audio().paused).toBe(true)
  FakeAudio.allowed = true
  click()
  expect(audio().paused).toBe(false)
  expect(FakeAudio.made).toHaveLength(1)
})

it('gives up on a file that does not load until music is switched on again', () => {
  click()
  audio().pause()
  audio().dispatchEvent(new Event('error'))
  expect(useMusicStatus.getState().failed).toBe(true)
  click()
  expect(audio().paused).toBe(true)
  changeSettings({ music: false })
  changeSettings({ music: true })
  expect(audio().load).toHaveBeenCalledOnce()
  expect(audio().paused).toBe(false)
})

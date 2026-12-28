/**
 * Plays the soundtrack. The manager serves the file, because it is not ours to publish with this
 * repository.
 */
import { create } from 'zustand'
import { managerUrl } from '../platform/runtimeConfig'
import { withoutTrailingSlashes } from '../platform/url'
import { changeSettings, useSettings } from '../state/settings'

const POSITION_KEY = 'sc-ui.music-position'
/** Browsers allow sound only from one of these on. */
const GESTURES = ['pointerup', 'click', 'keydown'] as const

export const useMusicStatus = create<{ failed: boolean }>(() => ({ failed: false }))

/** The ear hears loudness on a curve: half the slider should sound half as loud. */
export const gainFor = (volume: number): number => (volume / 100) ** 2

function savedPosition(): number {
  try {
    const seconds = Number(localStorage.getItem(POSITION_KEY))
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  } catch {
    return 0
  }
}

function savePosition(seconds: number): void {
  try {
    localStorage.setItem(POSITION_KEY, String(Math.floor(seconds)))
  } catch {
    // Private browsing: the next visit starts at the beginning.
  }
}

interface Player {
  audio: HTMLAudioElement
  context: AudioContext
  gain: GainNode
}

function createPlayer(): Player {
  const audio = new Audio()
  audio.crossOrigin = 'anonymous'
  audio.loop = true
  audio.addEventListener(
    'loadedmetadata',
    () => {
      const position = savedPosition()
      if (position < audio.duration) audio.currentTime = position
    },
    { once: true },
  )
  audio.addEventListener('error', () => useMusicStatus.setState({ failed: true }))
  audio.src = `${withoutTrailingSlashes(managerUrl())}/music/ost.mp3`
  // iOS ignores `audio.volume`, so the volume is a gain of our own.
  const context = new AudioContext()
  const gain = context.createGain()
  context.createMediaElementSource(audio).connect(gain).connect(context.destination)
  return { audio, context, gain }
}

/** Follows the settings from the player's first click on. Returns what stops it. */
export function startMusic(): () => void {
  let player: Player | null = null
  let touched = false

  const sync = () => {
    const { music, musicVolume } = useSettings.getState()
    if (!music || document.hidden) {
      if (!player || player.audio.paused) return
      player.audio.pause()
      savePosition(player.audio.currentTime)
      return
    }
    if (!touched || useMusicStatus.getState().failed) return
    player ??= createPlayer()
    player.gain.gain.value = gainFor(musicVolume)
    if (player.context.state !== 'running') void player.context.resume().catch(() => {})
    // A refusal is no failure: the next click tries again.
    if (player.audio.paused) void player.audio.play().catch(() => {})
  }

  const onGesture = () => {
    touched = true
    sync()
  }
  const onLeave = () => {
    if (player) savePosition(player.audio.currentTime)
  }
  const unsubscribe = useSettings.subscribe((now, before) => {
    if (now.music && !before.music && useMusicStatus.getState().failed) {
      useMusicStatus.setState({ failed: false })
      player?.audio.load()
    }
    sync()
  })
  for (const type of GESTURES) window.addEventListener(type, onGesture, true)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', onLeave)
  // The keyboard's and headset's media keys, which would otherwise be undone by the next click.
  navigator.mediaSession?.setActionHandler('pause', () => changeSettings({ music: false }))
  navigator.mediaSession?.setActionHandler('play', () => changeSettings({ music: true }))

  return () => {
    unsubscribe()
    for (const type of GESTURES) window.removeEventListener(type, onGesture, true)
    document.removeEventListener('visibilitychange', sync)
    window.removeEventListener('pagehide', onLeave)
    navigator.mediaSession?.setActionHandler('pause', null)
    navigator.mediaSession?.setActionHandler('play', null)
    player?.audio.pause()
    void player?.context.close()
  }
}

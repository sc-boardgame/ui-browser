/** What the player sets under Menu > Settings, except animations (`motionPref.ts`). */
import { create } from 'zustand'

const STORAGE_KEY = 'sc-ui.settings'

/** In percent of the normal speed. */
export const SPEED_RANGE = { min: 25, max: 300, step: 25 }
export const VOLUME_RANGE = { min: 0, max: 100, step: 5 }

export interface Settings {
  zoomSpeed: number
  rotationSpeed: number
  music: boolean
  musicVolume: number
}

export const DEFAULT_SETTINGS: Settings = {
  zoomSpeed: 100,
  rotationSpeed: 100,
  music: true,
  musicVolume: 50,
}

function within(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(range.max, Math.max(range.min, value))
}

function stored(): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    // Nothing readable is stored.
  }
  return {
    zoomSpeed: within(saved?.zoomSpeed, SPEED_RANGE, DEFAULT_SETTINGS.zoomSpeed),
    rotationSpeed: within(saved?.rotationSpeed, SPEED_RANGE, DEFAULT_SETTINGS.rotationSpeed),
    music: typeof saved?.music === 'boolean' ? saved.music : DEFAULT_SETTINGS.music,
    musicVolume: within(saved?.musicVolume, VOLUME_RANGE, DEFAULT_SETTINGS.musicVolume),
  }
}

export const useSettings = create<Settings>(stored)

export function changeSettings(change: Partial<Settings>): void {
  useSettings.setState(change)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useSettings.getState()))
  } catch {
    // Private browsing: the choice lasts until the page closes.
  }
}

/** Factors for the camera, 1 = normal. */
export const zoomFactor = (): number => useSettings.getState().zoomSpeed / 100
export const rotationFactor = (): number => useSettings.getState().rotationSpeed / 100

/** Whether the game animates. Follows the device's "reduce motion" setting until the player picks. */
import { create } from 'zustand'

const STORAGE_KEY = 'sc-ui.animations'

function stored(): boolean | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === null ? null : value === 'on'
  } catch {
    return null
  }
}

function deviceAllowsMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface MotionPref {
  on: boolean
  setOn: (on: boolean) => void
}

export const useMotionPref = create<MotionPref>((set) => ({
  on: stored() ?? deviceAllowsMotion(),
  setOn: (on) => {
    try {
      localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
    } catch {
      // Private browsing: the choice lasts until the page closes.
    }
    set({ on })
  },
}))

export const motionOn = (): boolean => useMotionPref.getState().on

/** Lets the stylesheets follow the same choice, see `[data-motion]` in index.css. */
function publish(on: boolean): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.motion = on ? 'on' : 'off'
}
publish(motionOn())
useMotionPref.subscribe((s) => publish(s.on))

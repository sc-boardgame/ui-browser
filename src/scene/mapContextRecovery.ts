/** mapContextRecovery — the map's `<Canvas>` never stays dead. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { reportWebglContextLost } from '../state/webglContextBudget'

/**
 * How long to give the browser to restore the context on its own before remounting. Long enough
 * that a restore which was going to arrive has arrived (Chromium's own auto-restore runs on a short
 * timer), short enough that a player is not left looking at a blank board.
 */
export const MAP_CONTEXT_RESTORE_GRACE_MS = 1500

/**
 * Remounts allowed per session. A remount re-uploads every model and texture on the board, so this
 * is a bound on damage, not a retry budget to be spent freely: past it, the map waits for a restore
 * that a freed context will eventually allow.
 */
export const MAX_MAP_REMOUNTS = 3

export interface MapRemountInput {
  /** Did `webglcontextrestored` arrive before the grace period elapsed? */
  restored: boolean
  /** Remounts already performed this session. */
  remountsSoFar: number
}

/**
 * Whether to remount the map canvas once the grace period has elapsed. PURE.
 *
 * `false` when the browser restored the context by itself (the common, cheap case) and `false` once
 * `MAX_MAP_REMOUNTS` is spent.
 */
export function shouldRemountMapCanvas({ restored, remountsSoFar }: MapRemountInput): boolean {
  if (restored) return false
  return remountsSoFar < MAX_MAP_REMOUNTS
}

export interface MapContextRecovery {
  /** React `key` for the `<Canvas>`. Bumping it is the remount. */
  canvasKey: number
  /** Pass as the `<Canvas>`'s `onCreated`; binds the listeners to the real canvas element. */
  attach: (canvasEl: HTMLCanvasElement) => void
  /** True while the context is known to be lost — nothing renders on the map in this state. */
  lost: boolean
}

/**
 * Watch the map canvas for context loss and get it back.
 *
 * `attach` is called with the canvas element R3F created (via `onCreated`); it is called again after
 * every remount, and each call replaces the previous binding rather than stacking a second one.
 */
export function useMapContextRecovery(): MapContextRecovery {
  const [canvasKey, setCanvasKey] = useState(0)
  const [lost, setLost] = useState(false)
  const remounts = useRef(0)
  const detach = useRef<(() => void) | null>(null)
  const graceTimer = useRef<number | null>(null)
  /** Set by `webglcontextrestored`; read by the grace timer. A ref, not state, because the timer
   *  must see the value as of when it FIRES, not as of the render that scheduled it. */
  const restored = useRef(false)

  const clearGrace = useCallback(() => {
    if (graceTimer.current !== null) {
      window.clearTimeout(graceTimer.current)
      graceTimer.current = null
    }
  }, [])

  const attach = useCallback(
    (canvasEl: HTMLCanvasElement) => {
      detach.current?.()

      const onLost = () => {
        // NOT prevented here: three's own `webglcontextlost` handler already calls
        // `preventDefault()`, which is what makes the context restorable at all. Calling it twice
        // would be harmless but would also read as if this file were the one keeping that promise.
        setLost(true)
        restored.current = false
        // The device has just told us the ceiling. Tightening the tile budget both frees contexts
        // for the restore below and stops the next overlay re-creating the same situation.
        reportWebglContextLost()
        clearGrace()
        graceTimer.current = window.setTimeout(() => {
          graceTimer.current = null
          if (
            shouldRemountMapCanvas({ restored: restored.current, remountsSoFar: remounts.current })
          ) {
            remounts.current += 1
            setCanvasKey((k) => k + 1)
            setLost(false)
          }
        }, MAP_CONTEXT_RESTORE_GRACE_MS)
      }

      const onRestored = () => {
        restored.current = true
        setLost(false)
        clearGrace()
      }

      canvasEl.addEventListener('webglcontextlost', onLost)
      canvasEl.addEventListener('webglcontextrestored', onRestored)
      detach.current = () => {
        canvasEl.removeEventListener('webglcontextlost', onLost)
        canvasEl.removeEventListener('webglcontextrestored', onRestored)
        detach.current = null
      }
    },
    [clearGrace],
  )

  useEffect(
    () => () => {
      detach.current?.()
      clearGrace()
    },
    [clearGrace],
  )

  return { canvasKey, attach, lost }
}

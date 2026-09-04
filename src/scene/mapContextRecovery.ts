/**
 * mapContextRecovery — the map's `<Canvas>` never stays dead.
 *
 * ## What it is defending against
 *
 * A browser allows only a bounded number of live WebGL contexts per page, and enforces the bound by
 * **killing the oldest one**. The oldest context in this app is always the map: it is created at
 * boot (`MapViewport.tsx`) and never unmounted, while every mini-tile the build Inventory, the
 * Setup staging area, the event-card staging area and the combat staging area render creates a
 * younger one. Reported from a real Android handset, where the effective ceiling is lowest:
 * *"when opening the inventory on android, the planets and units and markers disappear on the
 * map"*, and *"when holding on a technology card in the inventory and starting drag, the map
 * background / the entire map asset just disappears."*
 *
 * `state/webglContextBudget.ts` is the half that stops the app over-committing in the first place.
 * This is the half that handles a loss anyway — from a cause the budget does not govern (a driver
 * reset, a tab restored from the background, GPU memory pressure from something other than
 * contexts) and from the one loss the budget's adaptive back-off *learns* from.
 *
 * ## Why three.js's own handling is necessary but not sufficient
 *
 * `WebGLRenderer` already attaches `webglcontextlost`/`webglcontextrestored` to the canvas: the
 * first calls `event.preventDefault()` (without which the context could never be restored at all)
 * and sets an internal flag that suppresses rendering; the second re-initialises every GL manager,
 * after which meshes, textures and programs re-upload lazily. So a restored context genuinely
 * recovers, and nothing here duplicates that.
 *
 * What three cannot do is make the restore *happen*. A context evicted to make room is only
 * restorable once there is room, so while an overlay holds a dozen tile contexts open the map's
 * `webglcontextrestored` may simply never arrive — and the player is looking at a blank board the
 * whole time. That is the reported symptom, and it is a scheduling problem, not a renderer one.
 *
 * ## The policy
 *
 * On loss: tell the budget (which backs off and evicts tiles, freeing contexts), then wait a short
 * grace period for the browser's own restore. If the restore has not arrived by then, **remount the
 * canvas** — a brand-new context, which by the browser's own oldest-first rule is now the LAST one
 * it would evict rather than the first.
 *
 * Two properties of that make it safe rather than clever:
 *
 *  - **It converges.** A remount can itself push the page over the ceiling and cost a TILE its
 *    context. A tile losing its canvas is a thumbnail without a model; the map losing its canvas is
 *    the game board disappearing. Trading the second for the first is the whole point, and it
 *    terminates because each loss also tightens the tile budget.
 *  - **It is bounded anyway.** `MAX_MAP_REMOUNTS` caps the remounts per session, so a device where
 *    remounting cannot help degrades to "the map is blank until something else frees a context"
 *    instead of thrashing the GPU in a loop. A remount is not free — every planet model and texture
 *    re-uploads — so this is a recovery path, never a routine one.
 *
 * The module is split the usual way: the decision is a pure function anyone can test, and the hook
 * is the wiring that feeds it real events.
 */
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

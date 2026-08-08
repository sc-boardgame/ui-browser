/**
 * canvasBudget — the WebGL context budget gate for `StagingTile.tsx` (Iteration 13, M11 — doc
 * `.../iteration13/04-milestones.md` §2 "M11", hazard H9).
 *
 * ## The measured problem (static, see the milestone report for the full method)
 *
 * Every `StagingTile` mounts its own `<Canvas>` — its own WebGL context — and today every tile in
 * a list mounts unconditionally, regardless of scroll position. Counting the components and their
 * real data (not estimating):
 *  - The build Inventory's Units page renders one `ModelTile` per unit in the FULL per-race roster
 *    at once (no track selector any more) — 9 for Terran, the largest race
 *    (`engine/fixtures/catalog.ts`'s `buildTracks`), stacked on top of the always-mounted map
 *    `<Canvas>` (`App.tsx`) and the Build overlay's own single parking `StagingCanvas`: **11**.
 *  - The combat staging area renders one tile per staged unit, in BOTH side panels at once. The
 *    app's own `EXAMPLE_BATTLE_WIDE` fixture (`hud/combat/fixtures/exampleBattle.ts`) — documented
 *    as a deliberately-modelled "rare event", not a test-only extreme — stages 11 viewer + 3
 *    opponent units, on top of the always-mounted map `<Canvas>` AND the combat viewport's own
 *    battlefield `<Canvas>` (`CombatViewport.tsx`, which does not replace the map's, only layers
 *    over it): **16**.
 * Both clear the plan's "~8 simultaneous contexts" line, so `StagingTile` — the ONE component every
 * one of these surfaces (`hud/build/ModelTile.tsx`, `hud/setup/SetupStaging.tsx`,
 * `hud/event/EventCardStaging.tsx`, `hud/combat/CombatStagingArea.tsx`) renders its mini-canvas
 * through — is where the bound belongs; fixing it here fixes every surface at once.
 *
 * ## The gate: mount only what's on screen (or about to be)
 *
 * `useCanvasMountGate` reports whether the caller's own element is inside — or within a small
 * preload margin of — the visible scroll window, via `IntersectionObserver`, and keeps reporting
 * as the answer changes in EITHER direction: a tile scrolled out of view is un-mounted, not just
 * never-mounted, which is what actually caps the LIVE count as a long list is scrolled through
 * (mounting once and never unmounting again would only help the first screenful; the running total
 * would still climb, unbounded, exactly like today).
 *
 * `StagingTile` uses the answer to decide whether to render its `<Canvas>` at all. The DOM tile
 * itself — box, label, frame, drag handler — is UNCHANGED either way: this gate governs the canvas
 * only, per the plan's own constraint ("no tile is removed, reordered, or resized… a tile whose
 * canvas is not yet mounted is still a working drag source").
 *
 * ## Degrade, never fail closed
 *
 * jsdom (every test in this repo) has no `IntersectionObserver` at all, and older/embedded browsers
 * may not either. Per the plan: "degrade to 'always mounted', never to 'never mounted'" — an
 * environment with no observer reports every tile visible, unconditionally, permanently. This gate
 * can therefore never be the reason a canvas fails to render in a test, or on a real device too old
 * to support the API; the one failure mode that matters is "showed nothing when it could have shown
 * something", never the reverse.
 */
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/** How far outside the actual visible viewport an element is still considered "on screen" for
 *  mounting purposes — a small preload margin so a tile's canvas is already live by the time a
 *  scroll brings it fully into view, rather than popping in a frame late. Kept small on purpose:
 *  the whole point of the gate is to bound the LIVE count, so a generous margin would just
 *  re-create the unbounded case one scroll-page at a time. */
const CANVAS_MOUNT_ROOT_MARGIN = '200px'

/**
 * True when this runtime has no `IntersectionObserver` constructor at all. Exported so a test can
 * assert the degrade path directly, rather than only inferring it from jsdom happening to lack the
 * API today.
 */
export function hasNoIntersectionObserver(): boolean {
  return typeof IntersectionObserver === 'undefined'
}

/**
 * Attach `ref` to the element whose visibility should govern the gate (`StagingTile`'s own canvas
 * box). Returns that ref, plus the current "should the canvas be mounted right now" verdict.
 *
 * Starts `true` (mounted) whenever `hasNoIntersectionObserver()` — the degrade rule above, checked
 * on every call so a test that stubs/deletes the constructor between renders is honoured rather
 * than cached from first mount. Starts `false` (not yet mounted) when the observer IS available;
 * the observer's first callback fires asynchronously, very shortly after `observe()` is called (the
 * spec queues an initial notification), so this is a one-frame gap, not a lasting one.
 */
export function useCanvasMountGate<T extends HTMLElement>(): {
  ref: RefObject<T | null>
  mounted: boolean
} {
  const ref = useRef<T | null>(null)
  const [mounted, setMounted] = useState<boolean>(() => hasNoIntersectionObserver())

  useEffect(() => {
    if (hasNoIntersectionObserver()) {
      // Degrade path: no observer to attach, so stay mounted unconditionally (matches the state
      // initializer above; re-asserted here for the environment-changes-between-renders case).
      setMounted(true)
      return
    }
    const el = ref.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        // One element observed ⇒ one entry per callback; take the latest if a browser ever batches.
        const entry = entries[entries.length - 1]
        if (entry) setMounted(entry.isIntersecting)
      },
      { rootMargin: CANVAS_MOUNT_ROOT_MARGIN, threshold: 0 },
    )
    observer.observe(el)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ref` is a stable object; re-observing
    // on every render would defeat the point (a fresh observer never reports "already visible" any
    // faster than the one it replaced).
  }, [])

  return { ref, mounted }
}

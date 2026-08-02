/**
 * CombatPanRail — the DOM rail that drives the x-axis pan (doc 03 §5.2).
 *
 * Milestone **B.3**. Owns this file and `CombatPanRail.css`. Lives in the chrome (band 3's bottom
 * gutter, `.hud-combat__pan-gutter`, `pointer-events: auto` — `CombatChrome.tsx`, B.1), but is
 * documented with the scene, because what it writes is `combatPan.ts`'s camera ref.
 *
 * Draggable left/right (the thumb only — the track itself is not a click-to-jump target, matching
 * the doc's "draggable left/right" and not inventing a second gesture), plus `←`/`→` arrow keys
 * while this component is mounted. "While the viewport has focus" (doc 03 §5.2) is interpreted the
 * same way `SetupStaging.tsx`'s own Escape-cancel listener already is: a component that exists only
 * while the relevant modal is open may listen on `window` for its whole mount lifetime without
 * checking `document.activeElement` — there is exactly one full-screen, click-away-proof modal open
 * at a time, so "mounted" and "has focus" coincide in practice.
 *
 * **Renders nothing when `limit <= 0`** — i.e. whenever the whole battlefield already fits, which
 * is the common case. The affordance appears only when it does something, the same rule
 * `live/hud/CommandsArea.tsx` follows (*"vanishing entirely when nothing is legal"*). Doc 06 §3.2's
 * `EXAMPLE_BATTLE_WIDE` fixture exists precisely so this is reachable in review without
 * hand-editing a fixture: `combatPanLimit > 0` for it and `=== 0` for the default
 * (`CombatViewport.test.tsx` already relies on the self-gate: with `combatPanLimit` mocked to `0`
 * it asserts the pan gutter's only children are none).
 *
 * ## No React state for the continuous drag/key position
 *
 * The thumb's on-screen position is written directly to the DOM (`thumbRef.current.style.left`),
 * never through `useState` — the same "imperative `style.transform` write, no per-pointermove
 * setState" discipline `hud/common/dnd/useDomDrag.ts`'s `moveFloatTo` uses, and for the identical
 * reason `combatPan.ts`'s own header gives: `panX` itself must never enter React state, and a rail
 * that re-rendered on every pixel of drag would defeat that even if the CAMERA stayed imperative.
 * `combatPan.ts` holds the actual pan arithmetic (`panXAfterDrag`/`panXAfterKey`); this component
 * only wires DOM events to it and mirrors the result onto the thumb.
 */
import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  getCombatPanX,
  panXAfterDrag,
  panXAfterKey,
  setCombatPanLimit,
  setCombatPanX,
} from './combatPan'
import './CombatPanRail.css'

export interface CombatPanRailProps {
  /** `combatPanLimit(halfExtentX, aspect, distance)`, world units. `0` (or non-positive) → render
   *  `null`. May change mid-battle (doc 03 §5.1's D.4 interaction — a supporter assigned to or
   *  unassigned from the widest row moves `cardColumnX` and grows/shrinks this). */
  limit: number
}

export function CombatPanRail({ limit }: CombatPanRailProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const thumbRef = useRef<HTMLDivElement | null>(null)

  function syncThumb(): void {
    const thumb = thumbRef.current
    if (!thumb) return
    const panX = getCombatPanX()
    const fraction = limit > 0 ? (panX / limit + 1) / 2 : 0.5 // 0..1 across the track
    thumb.style.left = `${Math.min(1, Math.max(0, fraction)) * 100}%`
    thumb.setAttribute('aria-valuenow', String(panX))
  }

  // The ONE place `combatPan.ts`'s stored limit is written (this file's header). Runs even on the
  // render where `limit <= 0` is about to make this component return `null` below — hooks run
  // unconditionally, and a limit that just dropped to 0 must still re-centre `panX` (`combatPan.ts`'s
  // own `setCombatPanLimit` contract), which needs this call to happen regardless of what renders.
  useEffect(() => {
    setCombatPanLimit(limit)
    syncThumb()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit])

  // ←/→ while mounted (this file's header explains the "has focus" interpretation). A no-op body
  // when `limit <= 0` (nothing to pan), still installed unconditionally per Rules of Hooks.
  useEffect(() => {
    if (limit <= 0) return
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      const direction = e.key === 'ArrowRight' ? 1 : -1
      setCombatPanX(panXAfterKey(getCombatPanX(), direction, limit))
      syncThumb()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit])

  function onThumbPointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (limit <= 0) return
    e.preventDefault()
    const startClientX = e.clientX
    const startPanX = getCombatPanX()
    const trackWidth = trackRef.current?.getBoundingClientRect().width ?? 0

    function onMove(ev: PointerEvent): void {
      setCombatPanX(panXAfterDrag(startPanX, ev.clientX - startClientX, trackWidth, limit))
      syncThumb()
    }
    function onUp(): void {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  if (limit <= 0) return null

  return (
    <div className="hud-combat-pan-rail">
      <div className="hud-combat-pan-rail__track" ref={trackRef}>
        <div
          className="hud-combat-pan-rail__thumb"
          ref={thumbRef}
          role="slider"
          aria-label="Pan battlefield"
          aria-orientation="horizontal"
          aria-valuemin={-limit}
          aria-valuemax={limit}
          tabIndex={0}
          style={{ left: '50%' }}
          onPointerDown={onThumbPointerDown}
        />
      </div>
    </div>
  )
}

/**
 * CombatPanRail — the DOM rail that drives the x-axis pan.
 *
 * "While the viewport has focus" is interpreted the same way `SetupStaging.tsx`'s own
 * Escape-cancel listener already is: a component that exists only while the relevant modal is
 * open may listen on `window` for its whole mount lifetime without checking
 * `document.activeElement` — there is exactly one full-screen, click-away-proof modal open at a
 * time, so "mounted" and "has focus" coincide in practice.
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
  /**
   * `combatPanLimit(halfExtentX, aspect, distance)`, world units. `0` (or non-positive) → render
   * `null`.
   */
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

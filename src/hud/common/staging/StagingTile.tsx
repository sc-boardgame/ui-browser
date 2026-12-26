/** StagingTile — ONE staged thing, as a plain DOM tile framing its REAL 3D asset. */
import { Canvas } from '@react-three/fiber'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { onEnter } from '../pressable'
import { PieceLights } from './PieceLights'
import { MODEL_TILE_CAMERA } from './stagingTileCamera'
import type { StagingTileCamera } from './stagingTileCamera'
import { useCanvasMountGate } from './canvasBudget'
import { useTileContextSlot } from './useTileContextSlot'
import { TILE_GL_SETTINGS, TILE_MAX_DPR } from './tileCanvasSettings'
import { ErrorBoundary } from '../../../shell/ErrorBoundary'
import './StagingTile.css'

export interface StagingTileProps<P> {
  /** The caller's own root class(es), added alongside `hud-staging-tile`. */
  className?: string
  /** The caller's own class for the canvas box, alongside `hud-staging-tile__canvas`. */
  canvasClassName?: string
  /** The caller's own class for the label, alongside `hud-staging-tile__label`. */
  labelClassName?: string
  /** The printed name of the thing staged here. Always rendered — a tile is never art-only. */
  label: string
  /** Accessible name; falls back to `label`. */
  ariaLabel?: string
  /** Native tooltip; falls back to `label`. */
  title?: string
  /** The drag payload this tile is a source for — opaque here, handed back to `onPress` verbatim. */
  payload: P
  /** Pointer-down anywhere on the tile. Omit (or set `disabled`) for a tile that is not a drag
   *  source; no handler is attached at all in that case, rather than a disabled one. */
  onPress?: (payload: P, e: ReactPointerEvent<HTMLDivElement>) => void
  /** Enter or Space on the focused tile. */
  onActivate?: (payload: P) => void
  /** Not a drag source, and not focusable (`hud/build/ModelTile.tsx`'s `locked` state). The visual
   *  treatment is the caller's own modifier class — this only governs behaviour/ARIA. */
  disabled?: boolean
  /** The REAL asset: R3F content rendered inside this tile's own mini `<Canvas>`, at the world
   *  origin. `undefined` renders an empty (lit) canvas rather than nothing, so a tile whose art is
   *  still resolving keeps its box. */
  model?: ReactNode
  /** Camera framing. */
  camera?: StagingTileCamera
  /** Extra DOM below the label (a hint, a "placed" badge, a status line). */
  children?: ReactNode
}

function classes(...names: (string | undefined)[]): string {
  return names.filter(Boolean).join(' ')
}

export function StagingTile<P>({
  className,
  canvasClassName,
  labelClassName,
  label,
  ariaLabel,
  title,
  payload,
  onPress,
  onActivate,
  disabled = false,
  model,
  camera = MODEL_TILE_CAMERA,
  children,
}: StagingTileProps<P>) {
  // `ref` goes on the canvas box itself, since that box's on-screen position is what "is this
  // tile visible" means here.
  const { ref: canvasBoxRef, mounted: onScreen } = useCanvasMountGate<HTMLDivElement>()
  // The second gate. Asked for only while the tile is on screen, so an off-screen tile can never
  // hold a context away from a visible one.
  const canvasMounted = useTileContextSlot(onScreen)
  return (
    <div
      className={classes('hud-staging-tile', className)}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel ?? label}
      title={title ?? label}
      // No handler at all when disabled — not a disabled one. There is no drag to start, so there
      // is nothing for a pointer-down to swallow either.
      onKeyDown={disabled || !onActivate ? undefined : onEnter(() => onActivate(payload))}
      onPointerDown={disabled || !onPress ? undefined : (e) => onPress(payload, e)}
    >
      <div ref={canvasBoxRef} className={classes('hud-staging-tile__canvas', canvasClassName)}>
        {canvasMounted && (
          <ErrorBoundary fallback={null}>
            <Canvas
              dpr={[1, TILE_MAX_DPR]}
              gl={TILE_GL_SETTINGS}
              camera={{ position: camera.position, fov: camera.fov, near: 0.01, far: 100 }}
              onCreated={({ camera: cam }) => cam.lookAt(...camera.target)}
            >
              <PieceLights />
              {model}
            </Canvas>
          </ErrorBoundary>
        )}
      </div>
      <span className={classes('hud-staging-tile__label', labelClassName)}>{label}</span>
      {children}
    </div>
  )
}

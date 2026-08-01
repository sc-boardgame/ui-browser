/**
 * StagingTile — ONE staged thing, as a plain DOM tile framing its REAL 3D asset.
 *
 * ## Why this exists
 *
 * Two surfaces stage pieces: the build flow's Inventory (`hud/build/ModelTile.tsx`) and the
 * Setup-phase staging area (`hud/setup/SetupStaging.tsx`). The first shipped the whole idiom — a
 * mini `<Canvas>` per tile, a label under it, and the whole tile as the drag source — and the
 * second re-implemented it as text labels (reported live: *"z-axis, bases and units do not show the
 * actual (3d) assets in the staging area"*). This component is that idiom, extracted to a location
 * neither feature owns, so a third surface reuses it instead of copying it a second time.
 *
 * ## The two idioms, and why this one
 *
 * The repo already has both:
 *  - ONE shared `<Canvas>` with every piece positioned inside it (`hud/build/StagingCanvas.tsx`) —
 *    which that file's own header explains is required THERE and only there: the build parking area
 *    is a FREE-DROP surface, so pieces need arbitrary positions in one shared scene.
 *  - One mini `<Canvas>` per DOM tile (`hud/build/ModelTile.tsx`) — for a LIST of independent,
 *    individually-labelled, individually-draggable tiles.
 * A staging area whose contents are a step-driven list (decision D5's table) is the second shape,
 * not the first: there are no free positions to preserve, each tile needs its own DOM label /
 * badge / hover affordance, and each is its own drag source. So this is the per-tile idiom.
 *
 * **Cost, stated rather than assumed.** Each tile is a real WebGL context. The counts here are
 * small and bounded by the surfaces' own data: the build Inventory already ships one per unit tile
 * (6 for the shipped Terran roster), and the Setup staging area shows at most the viewer's own
 * planets-in-hand plus one base (≤ ~4), one z-axis tile, or the starting-forces roster plus one
 * transport (a handful). Nothing here fans out with the board or the player count. If a future
 * surface needs dozens at once, the answer is `StagingCanvas`'s single-canvas idiom for THAT
 * surface — not a third rendering path.
 *
 * ## What it owns, and what it deliberately does not
 *
 * Owns: the tile box, the mini canvas + its camera + the shared light rig (`PieceLights`), the
 * label, and the press→drag-start plumbing (the WHOLE tile is the drag source, pointer-down
 * anywhere on it).
 *
 * Does NOT own: which model a kind resolves to, or what a drag MEANS. The 3D content arrives as
 * `model` (an R3F node) and the drag payload is generic (`P`), handed back to `onPress` verbatim —
 * so this component knows nothing about `PlacedItemKind`, `StagingItem`, commands or legality, and
 * neither feature has to import the other's internals to use it.
 *
 * ## Class names
 *
 * Every element carries its shared `hud-staging-tile*` class AND the caller's own — the build
 * flow's `.build-model-tile*` chrome (and the CSS-property chain `BuildOverlay.tileOverflow.test.ts`
 * pins) and Setup's `.setup-staging__tile*` chrome both keep working untouched, while the shared
 * stylesheet carries only the structure both need (see `StagingTile.css`).
 */
import { Canvas } from '@react-three/fiber'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { PieceLights } from './PieceLights'
import { MODEL_TILE_CAMERA } from './stagingTileCamera'
import type { StagingTileCamera } from './stagingTileCamera'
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
  /** Not a drag source, and not focusable (`hud/build/ModelTile.tsx`'s `locked` state). The visual
   *  treatment is the caller's own modifier class — this only governs behaviour/ARIA. */
  disabled?: boolean
  /** The REAL asset: R3F content rendered inside this tile's own mini `<Canvas>`, at the world
   *  origin. `undefined` renders an empty (lit) canvas rather than nothing, so a tile whose art is
   *  still resolving keeps its box. */
  model?: ReactNode
  /** Camera framing. Defaults to the framing the build `ModelTile` shipped — see
   *  `stagingTileCamera.ts` for the two families and why a flat piece needs the other one. */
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
  disabled = false,
  model,
  camera = MODEL_TILE_CAMERA,
  children,
}: StagingTileProps<P>) {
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
      onPointerDown={disabled || !onPress ? undefined : (e) => onPress(payload, e)}
    >
      <div className={classes('hud-staging-tile__canvas', canvasClassName)}>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: camera.position, fov: camera.fov, near: 0.01, far: 100 }}
          onCreated={({ camera: cam }) => cam.lookAt(...camera.target)}
        >
          <PieceLights />
          {model}
        </Canvas>
      </div>
      <span className={classes('hud-staging-tile__label', labelClassName)}>{label}</span>
      {children}
    </div>
  )
}

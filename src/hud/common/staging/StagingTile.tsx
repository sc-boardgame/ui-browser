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
 *
 * ## The WebGL context budget (Iteration 13, M11 — doc `.../iteration13/04-milestones.md` §2 "M11",
 * hazard H9)
 *
 * The canvas box below only mounts its `<Canvas>` while `canvasBudget.ts`'s `useCanvasMountGate`
 * says this tile is on screen (or near it) — see that module's header for the measured worst cases
 * that made this necessary (the build Inventory's Terran page and the combat staging area's own
 * `EXAMPLE_BATTLE_WIDE` fixture both clear the plan's "~8 simultaneous contexts" line by a wide
 * margin) and for the degrade rule (no `IntersectionObserver` ⇒ always mounted, never the reverse).
 * Every OTHER part of the tile — the box, the label, the drag handler — is unaffected: a tile whose
 * canvas hasn't mounted yet is still a real, working drag source, exactly as before this milestone.
 *
 * ⚠️ **That gate alone was not enough, and the gap was reported from a real Android handset**:
 * *"when opening the inventory on android, the planets and units and markers disappear on the
 * map."* Visibility bounds a SCROLLING list; it bounds nothing when a dozen tiles are visible
 * together, which is precisely the Inventory. The browser then enforces its own ceiling by killing
 * the OLDEST context — always the map, mounted at boot and never unmounted. So the canvas now
 * passes TWO gates, both of which must say yes: `useCanvasMountGate` ("on screen?") and
 * `useTileContextSlot` ("a context left to spend?" — `state/webglContextBudget.ts`). A tile refused
 * either one is identical to a tile refused the first: box, label, frame and drag source intact,
 * only the `<Canvas>` withheld.
 *
 * ## The canvas's own GL settings
 *
 * Every tile is a 3D view roughly 60–110 CSS px on a side showing one static model, so the three
 * `gl` settings below are chosen against that, not against the map's:
 *
 *  - `antialias: false` — MSAA allocates a multisampled colour + depth buffer per context, which is
 *    the single largest per-context memory item, and it buys almost nothing on a thumbnail. Paid
 *    once per tile, it is what turns a dozen thumbnails into real GPU pressure on a phone.
 *  - `powerPreference: 'low-power'` — the honest hint for a thumbnail. On a multi-GPU machine it
 *    keeps the tiles off the discrete GPU; where the hint is ignored it costs nothing.
 *  - `dpr={[1, TILE_MAX_DPR]}` — a 3x phone renders a 96px tile at 288px square for no visible
 *    gain; capping at 1.5 cuts each tile's framebuffer to roughly a quarter of the 3x area. The MAP
 *    keeps its own `[1, 2]`: it is the surface a player actually looks at.
 *
 * The values themselves live in `tileCanvasSettings.ts` — see that module for the full reasoning,
 * including the one optimization (`frameloop="demand"`) deliberately not taken yet and what blocks
 * it.
 */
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
  onActivate,
  disabled = false,
  model,
  camera = MODEL_TILE_CAMERA,
  children,
}: StagingTileProps<P>) {
  // [Iteration 13, M11] Gates the `<Canvas>` only — see this file's header section on the WebGL
  // context budget. `ref` goes on the canvas box itself, since that box's on-screen position is
  // what "is this tile visible" means here.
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

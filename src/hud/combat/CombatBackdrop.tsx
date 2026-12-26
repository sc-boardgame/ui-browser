/**
 * CombatBackdrop — **ONE** camera-facing image plane carrying the battle's 2D backdrop art
 * (doc 03 §6.1; README D5).
 *
 * ## ⚠ CORRECTION (Iteration 8, single-plane-backdrop task) — the two-mesh model is GONE
 *
 * The maintainer, verbatim: *"The background images are not correctly used. The background needs to
 * be refactored. Currently the background consists of 2 elements, however now we only have one 2d
 * image for the background. We need to refactor the background to only have one plain which has the
 * 2d image background asset."*
 *
 * Everything below replaces B.4's ground+wall pair and G.3's `Math.max` full-bleed width. **Three
 * approaches have now been tried on this surface; two were rejected by the maintainer. Read this
 * list before proposing a fourth:**
 *
 *  1. **B.4 — ground mesh + wall mesh, both flat colour.** A `y = 0` ground quad plus a vertical
 *     wall at `rowZ(0) - BACKDROP_SETBACK`. Fine as a placeholder; it was never art.
 *  2. **Splitting ONE photo across those two meshes by UV-cropping** (the background milestone's
 *     first attempt) — **flagged wrong by the maintainer mid-task and reverted.** One photo cut in
 *     two across two separately-sized, separately-positioned planes reads as a seam, not a scene.
 *  3. **Texturing the WALL only, leaving the ground flat `COMBAT_GROUND`** (what shipped, and what
 *     this file replaces) — **rejected: the two-mesh model itself is wrong.** Settled; not relitigated.
 *
 * ## What the images actually are — looked at, not assumed
 *
 * All 15 files in `public/assets/combat/backdrops/` are **1774–1782 × 883–887 px, i.e. 2.01 : 1**,
 * and they are *whole establishing shots*, not tileable ground or wall textures:
 *
 *  - the `desert*` / `asteroid_minerals` / `spacestation_*` sets paint a **ground filling the lower
 *    ~2/3 of the frame**, a rock/station wall band above it, and sky above that — the ground line
 *    (base of the wall) sits at roughly **0.32 of image height**;
 *  - `asteroid_space` and `spacestation_space` are **pure space: no ground line anywhere**.
 *
 * That second bullet is decisive and is why no "put the painted horizon on a geometric horizon"
 * scheme can work: two of the fifteen images have no horizon to place. The only treatment that is
 * coherent for *all* of them is the one they were authored for — **show the picture, whole,
 * undistorted, behind everything**, and let the units stand in front of it.
 *
 * ## The plane: camera-facing, world-static, frame-fitted
 *
 * One `planeGeometry`, one `MeshBasicMaterial`, oriented **perpendicular to the camera's view
 * axis** and centred on it, at along-axis depth `depth` (below). Three consequences, all of them
 * the point:
 *
 *  - **Orientation.** A plane perpendicular to the view axis is the *only* orientation that shows a
 *    2D image exactly as authored: its local X and Y axes come out exactly parallel to the camera's
 *    own right/up vectors (proved in `combatBackdropPlane` and asserted in the test), so there is no
 *    keystoning and no foreshortening — a rectangle on screen. A *vertical* plane at this camera's
 *    34° elevation would keystone it (a vertical plane's top edge is nearer the camera than its
 *    base, so the sky would render larger than the ground); a plane lying on `y = 0` would apply the
 *    camera's perspective on top of the perspective already painted into the photo. Both were
 *    considered and neither survives contact with the art.
 *  - **Depth — units and cards are ALWAYS in front, provably.** Every point of a view-perpendicular
 *    plane is at the *same* along-axis depth, so "in front" is one scalar comparison rather than a
 *    per-mesh sort. `depth` is set past the **visible extent of the entire `y = 0` half-space**:
 *    `d · sin e / (sin e − cos e · tan(fov/2))` is the along-axis depth of the ground point at the
 *    TOP EDGE of frame, i.e. the farthest ground the camera can see at all, and any point with
 *    `y ≥ 0` deeper than that projects above the top of frame (raising `y` only *reduces* along-axis
 *    depth). Every slot, every unit, every card and the drag ghost all sit at `y ≥ 0`, so all of
 *    them are in front of the plane at every row count, aspect and pan — this is a test, swept.
 *  - **Static in world space, centred on `x = 0`, so the pan gets parallax.** The plane does not
 *    follow `panX`; the camera slides across it and reveals different parts of the picture, which is
 *    what makes the backdrop read as *scenery the battle is standing in* rather than a sticker on
 *    the lens. The width term for that travel is `combatPanLimit(...)` — exact, because a pan is a
 *    pure X translation of the whole frustum (azimuth is fixed at 0, `combatSceneLayout.ts` §1).
 *
 * ## The crux: where the painted ground line falls relative to units standing at `y = 0`
 *
 * The plane is fitted to the **live** frame (`useThree(s => s.size)`), and the texture is
 * cover-cropped to the plane (`backdropCoverCrop`), so the picture is shown **at its own aspect,
 * filling the frame, never stretched** — exactly CSS `background-size: cover`, done on the texture's
 * `repeat`/`offset` instead of on the geometry so the geometry stays a plain static quad.
 *
 * The art is 2.01 : 1. For **every viewport aspect at or below that** — which is every real display
 * except an ultrawide (21:9 = 2.33) — the cover fit is **height-fitted**: `repeat.y === 1`, the
 * FULL image height is on screen, and the excess width is cropped symmetrically. So:
 *
 * > the painted ground line lands at a **fixed ≈ 0.32 of canvas height**, independent of window
 * > size, and the painted ground sweeps from there down past the bottom of frame.
 *
 * Now put the battlefield next to it. The canvas is full-bleed across all five bands (doc 02 §2),
 * and the measured band-3 window is **0.271 … 0.651** of canvas height (`combatSceneLayout.ts`'s
 * second-pass header — measured live, not stated). So the far row sits at ≈ 0.30, the near row at
 * ≈ 0.63, and the painted ground line at ≈ 0.32 falls **just below band 3's top edge, right at the
 * far row** — with the painted wall rising behind the far row and disappearing under the staging
 * band, and the painted ground running underneath every row to the bottom of frame. The units are
 * standing ON the painted ground, not floating in front of a poster.
 *
 * That is not a happy accident so much as a convergence: the ship-before-this hand-built the same
 * composition with `BACKDROP_SETBACK`, which put its wall's base at screen y **0.298** (measured in
 * the live smoke run). The art's own ground line is at ≈ 0.32. **Two independent derivations,
 * 0.02 of canvas height (~20 px at 900 px) apart** — which is why this file no longer needs
 * `BACKDROP_SETBACK` at all: the picture brings its own.
 *
 * **What is honestly NOT guaranteed:** ≈ 0.32 is a property of the *art*, measured by eye off the
 * `desert*` set, not something this file can assert. What the test CAN and does assert is the half
 * that is code: at every aspect ≤ the art's own, the cover fit crops **only** horizontally
 * (`repeat.y === 1`), so whatever that fraction is, it is the same fraction at every window size and
 * never moves under a resize. Past 2.01 : 1 the fit flips to width-fitted and the ground line rises;
 * on a 21:9 display the crop keeps 86% of the image height, so it rises by ~0.02 — visible in
 * principle, not a defect.
 *
 * ## Coverage
 *
 * `halfHeight = visibleHalfWidth(1, depth) · OVERSCAN` and
 * `halfWidth = visibleHalfWidth(aspect, depth) · OVERSCAN + combatPanLimit(halfExtentX, aspect, d)`.
 *
 * `visibleHalfWidth` (`combatSceneLayout.ts` §6) is the frustum's own half-extent at a given depth —
 * the very function the camera uses to size the pan rail — so `visibleHalfWidth(1, depth)` is
 * literally `depth · tan(fov/2)`, the half-HEIGHT, with the FOV read from one place and never
 * re-declared here. G.3's static worst-case bound (`BACKDROP_MAX_ASPECT = 3.0`,
 * `COMBAT_CAMERA_DISTANCE_MAX`) is **deliberately not carried over**: over-sizing was free for a
 * flat colour quad and is NOT free for a picture — a plane sized for aspect 3.0 and shown at 16:9
 * would throw away a third of the image height for everyone, to cover a display nobody has. Reading
 * the live `size` costs one R3F store subscription that fires on **resize only** (never per frame —
 * there is still no `useFrame` in this file), which buys back the whole picture at every real
 * aspect. `CombatDragGhost.tsx` already takes the same subscription in this same canvas.
 *
 * ## The `textureUrl` seam is unchanged (README D5)
 *
 * `textureUrl === null` — an unmapped (planet, area), `combatBackdropArt.ts` returning `null` —
 * still renders the flat `COMBAT_BACKDROP` colour and still constructs **no** `THREE.TextureLoader`
 * at all; `CombatBackdrop.test.tsx` spies on `TextureLoader.prototype.load` and asserts it is never
 * called, which is that guarantee made mechanical. The flat colour is `COMBAT_BACKDROP` rather than
 * B.4's `COMBAT_GROUND` because it is now the whole frame, and because `CombatViewport.css` already
 * paints `--combat-backdrop` under the modal as its pre-canvas fallback — so the fallback and the
 * clear colour now agree and there is no flash on open.
 *
 * ⚠ **Materials:** doc 08 §5.3 — `transparent` combined with a hard `alphaTest` **discards every
 * fragment** (opacity is multiplied into alpha before the comparison; this made a preview marker
 * *fully invisible* in Iteration 7). The material below is a plain opaque `MeshBasicMaterial` with
 * neither flag, and it is unlit on purpose (`PieceLights` must not tint a photograph).
 *
 * ⚠ **Texture filtering:** `anisotropy = BACKDROP_ANISOTROPY` (16), the value `CardMarker.tsx`
 * raised to after live smoke found severe banding on combat cards at this same shallow-elevation
 * camera. `WebGLTextures.js` clamps to the device max at upload, so 16 is a floor, never a ceiling.
 * (This plane faces the camera square-on, so it is the least grazing surface in the scene — but the
 * value is matched to `CardMarker.tsx` rather than lowered, for the reason that file's header gives.)
 *
 * ## Where the arithmetic lives
 *
 * `combatBackdropPlane.ts` — `combatBackdropPlane(distance, aspect, halfExtentX)` (position,
 * rotation, size, depth) and `backdropCoverCrop(imageAspect, planeAspect)`. Both are pure, import
 * nothing but `combatSceneLayout.ts`, and are tested in `CombatBackdrop.test.tsx` alongside the
 * rendered DOM they produce. They sit in their own module because `.oxlintrc.json`'s
 * `react/only-export-components` (`allowConstantExport: true`) is this codebase's standing statement
 * that a `.tsx` component file exports components and constants, not functions — the same rule every
 * other pure helper here already follows.
 *
 * **`combatSceneLayout.ts` is untouched** (H7 — the four camera constants and `ROW_PITCH` were
 * re-solved numerically against band 4's measured top edge and are frozen). Note that
 * `BACKDROP_SETBACK` was NOT removed even though this file no longer places a wall: it is still
 * referenced by `combatSceneLayout.test.ts`, so `grep` does not prove it dead. That test now guards
 * a relationship nothing renders; retiring it is a separate change, on that file's owner.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TEXTURE_BUDGET, loadCappedTexture } from '../../scene/lib/cappedTexture'
import { COMBAT_BACKDROP } from './combatLayout'
import { backdropCoverCrop, combatBackdropPlane } from './combatBackdropPlane'
import type { CombatSlotTable } from './combatTypes'

/**
 * [Iteration 8, single-plane-backdrop task] Texture filtering — see this file's header, "Texture
 * filtering", for the `CardMarker.tsx` precedent this matches verbatim.
 */
const BACKDROP_ANISOTROPY = 16

export interface CombatBackdropProps {
  /** `null` for the flat-colour fallback (an unmapped planet/area, or a caller/test that never
   *  supplies one); a URL once a per-(planet, area) backdrop image is resolved
   *  (`combatBackdropArt.ts`). README D5's seam, unchanged by the single-plane refactor. */
  textureUrl: string | null
  /** The battlefield geometry. Only `halfExtentX` is read — it sizes the pan-travel term of the
   *  plane's width (this file's header, "Coverage"). */
  table: CombatSlotTable
  /** `table.distance`, the SAME number `CombatCameraRig` puts the camera at
   *  — passed rather than re-derived so the backdrop and the camera cannot disagree about where the
   *  camera is, which is the one way this plane could end up in front of a unit. */
  distance: number
}

/** How much larger the plane has to be to still fill the window after the view moved by `shift`. */
function shiftCover(
  shift: readonly [number, number] | undefined,
  size: { width?: number; height?: number } | undefined,
): number {
  if (!shift || !size?.width || !size.height) return 1
  return 1 + 2 * Math.max(Math.abs(shift[0]) / size.width, Math.abs(shift[1]) / size.height)
}

export function CombatBackdrop({ textureUrl, table, distance }: CombatBackdropProps) {
  // Resize-only subscription (R3F updates `size` from its ResizeObserver, never per frame). Guarded
  // so a test that stubs `useThree` to a bare `{}` — the repo's common shallow mock — degrades to a
  // square frame instead of throwing.
  const size = useThree((s) => s.size) as { width?: number; height?: number } | undefined
  const aspect =
    size && Number.isFinite(size.width) && Number.isFinite(size.height) && (size.height ?? 0) > 0
      ? (size.width as number) / (size.height as number)
      : 1

  const plane = combatBackdropPlane(distance, aspect, table.halfExtentX, table.focus?.aimZ)
  const planeAspect = plane.width / plane.height

  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: COMBAT_BACKDROP, side: THREE.DoubleSide }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  // The loaded texture is held in a ref (the crop effect below mutates it) AND its aspect in state
  // (that is what has to re-run the crop) — `CardMarker.tsx`'s own `setAspect`-on-load shape.
  const textureRef = useRef<THREE.Texture | null>(null)
  const [imageAspect, setImageAspect] = useState<number | null>(null)

  // The seam (README D5). While `textureUrl` is null this effect's body never runs and
  // `THREE.TextureLoader` is never constructed — `CombatBackdrop.test.tsx` asserts exactly that.
  // Mirrors `CardMarker.tsx`'s load/dispose-on-unmount-or-url-change effect verbatim in shape.
  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    //
    // ⚠️ `fullscreen`, and it is load-bearing: this quad sits behind the WHOLE combat scene, so its
    // on-screen size is the viewport's. The first cut of the cap used one global 1024 for every
    // caller, which softened a 1774px-wide backdrop on any desktop — the asset is already smaller
    // than this surface can show, so it has to reach the GPU untouched. `fullscreen` (2048) clears
    // every committed backdrop outright, making this a no-op here by design.
    loadCappedTexture(
      textureUrl,
      (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = BACKDROP_ANISOTROPY
        texture = tex
        textureRef.current = tex
        material.map = tex
        material.color.set('#ffffff')
        material.needsUpdate = true
        const image = tex.image as { width?: number; height?: number } | null
        const w = image?.width ?? 0
        const h = image?.height ?? 0
        setImageAspect(w > 0 && h > 0 ? w / h : null)
      },
      { budget: TEXTURE_BUDGET.fullscreen },
    )
    return () => {
      disposed = true
      textureRef.current = null
      setImageAspect(null)
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(COMBAT_BACKDROP)
      material.needsUpdate = true
    }
  }, [textureUrl, material])

  // Cover-crop, re-applied whenever the image OR the plane's aspect changes — the latter is what
  // keeps the picture un-stretched across a window resize. No `needsUpdate` on the texture: THREE
  // recomputes a texture's UV matrix from `repeat`/`offset` every frame while `matrixAutoUpdate` is
  // on (the default), and `needsUpdate` would pointlessly re-upload the image.
  useEffect(() => {
    const texture = textureRef.current
    if (!texture) return
    const { repeat, offset } = backdropCoverCrop(imageAspect ?? planeAspect, planeAspect)
    texture.repeat.set(repeat[0], repeat[1])
    texture.offset.set(offset[0], offset[1])
  }, [imageAspect, planeAspect])

  return (
    <mesh
      position={plane.position}
      rotation={[plane.rotationX, 0, 0]}
      scale={shiftCover(table.focus?.shift, size)}
      material={material}
    >
      <planeGeometry args={[plane.width, plane.height]} />
    </mesh>
  )
}

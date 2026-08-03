/**
 * CombatBackdrop — the ground plane and the backdrop wall (doc 03 §6.1; README D5).
 *
 * Milestone **B.4** fills in the Wave-0 skeleton. Iteration 8 wave 2's **G.3** (item 5) widens both
 * meshes to fill the viewport regardless of battle width — see "Full-bleed width" below. Two meshes,
 * no shading (both `MeshBasicMaterial`, so neither reacts to `PieceLights` — a flat colour
 * placeholder should read as flat, not lit):
 *
 *  - **Ground** — a `planeGeometry` on `y = 0`, rotated flat, sized from `halfWidth` below across X
 *    and generously deep in Z (`GROUND_HALF_DEPTH`, sized off `combatSceneLayout.ts`'s own
 *    row/camera bounds, not this file's row count) so it runs off both the near and far edges of
 *    frame at any row count up to `MAX_RENDERED_ROWS` and any camera distance up to
 *    `COMBAT_CAMERA_DISTANCE_MAX`. Always `COMBAT_GROUND` — see "Which mesh gets the texture" below.
 *  - **Backdrop wall** — a vertical `planeGeometry` at `z = rowZ(0, table.rowCount) -
 *    BACKDROP_SETBACK` (item 5 is about extent, not placement — the base is untouched), `WALL_HEIGHT`
 *    tall (comfortably clears the top of frame at `COMBAT_CAMERA_DISTANCE_MAX`). This is the ask's
 *    *"stone wall / hill / mountain behind the units"*, and it is what makes the true horizon
 *    irrelevant to the framing — the true horizon sits off-screen above the wall (doc 03 §2.2/§6.1).
 *
 * ## Full-bleed width (Iteration 8 wave 2, item 5, milestone G.3)
 *
 * Before this milestone, `width = 2 * (table.halfExtentX + GROUND_MARGIN)` — a narrow battle got a
 * narrow strip of ground with `COMBAT_SKY` visible down both sides. The maintainer's ask is that the
 * ground and wall fill the viewport regardless of how wide the battle is.
 *
 * **What "fills the viewport" means here, worked out rather than guessed.** Three things vary at
 * render time and none of them are inputs to this component: the live canvas **aspect** (the user
 * resizes the window), the camera **distance** (`combatCameraDistance(rowCount)`, up to
 * `COMBAT_CAMERA_DISTANCE_MAX`), and **panX** (the x-axis pan rail, up to `combatPanLimit`). A
 * per-frame resize/pan-aware width was considered and rejected: the ground and wall are static,
 * unlit, opaque quads with no `useFrame` hook anywhere in this file, and adding one just to resize a
 * flat colour plane would be new per-frame work bought for nothing — the fix is a **derived static
 * bound** that provably covers the worst case instead.
 *
 * The bound, in two independent terms:
 *
 * ```ts
 * const halfWidth = Math.max(
 *   table.halfExtentX + GROUND_MARGIN,
 *   visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) + COMBAT_PAN_MARGIN,
 * )
 * ```
 *
 * `visibleHalfWidth(aspect, distance)` (§6, `combatSceneLayout.ts`) is *exactly* the half-width the
 * camera can see at the ground plane, for any aspect/distance pair — it is what the camera itself
 * uses to size the pan rail, so reusing it here cannot disagree with what the camera actually frames.
 * It is monotonically increasing in both `aspect` and `distance`, so evaluating it at the worst case
 * of each (`BACKDROP_MAX_ASPECT` = 3.0, past any real display — 21:9 is 2.33 — and
 * `COMBAT_CAMERA_DISTANCE_MAX`, the camera's own hard clamp) gives an upper bound on
 * `visibleHalfWidth` for every reachable `(aspect, distance)`, not a typical one.
 *
 * **Why the `Math.max` of two terms, and why that is provably sufficient at every pan position, not
 * just panX = 0.** The camera pans the viewing window across the ground, which is fixed and centred
 * on `x = 0`; the window at pan `p` spans `[p - v, p + v]` where `v = visibleHalfWidth(aspect,
 * distance)`. Two cases, both bounded by one of the two terms above:
 *
 *  - **The battlefield already fits the view** (`v >= table.halfExtentX + COMBAT_PAN_MARGIN`, so
 *    `combatPanLimit` returns 0 and `p = 0` always). The window is exactly `[-v, v]`, and the second
 *    term already bounds `v` (with `COMBAT_PAN_MARGIN` to spare), so `halfWidth >= v` covers it.
 *  - **The pan rail is engaged** (`v < table.halfExtentX + COMBAT_PAN_MARGIN`, so `p_max =
 *    table.halfExtentX + COMBAT_PAN_MARGIN - v > 0`). The far edge of the window at max pan is
 *    exactly `p_max + v = table.halfExtentX + COMBAT_PAN_MARGIN` — the pan rail is *designed* to
 *    bring the battlefield's own edge exactly to the frame edge, no further — which the FIRST term
 *    already covers (`GROUND_MARGIN` = `CARD_W` = 0.6 > `COMBAT_PAN_MARGIN` = 0.4). The near edge at
 *    max pan is `p_max - v = table.halfExtentX + COMBAT_PAN_MARGIN - 2v`; since `v <
 *    table.halfExtentX + COMBAT_PAN_MARGIN` in this branch, that is strictly less than
 *    `table.halfExtentX + COMBAT_PAN_MARGIN`, which the first term again covers. So **whenever
 *    panning is actually possible, the battle-derived term alone already bounds both edges** — the
 *    viewport term only has to do work in the no-pan case, which is exactly what it is sized for.
 *
 * Both directions of pan are covered by symmetry (the ground is centred on 0, and `visibleHalfWidth`
 * doesn't depend on the sign of `panX`). This is checked by tests sweeping aspect 0.5…3.0, every row
 * count 0…`MAX_RENDERED_ROWS`, and both pan extremes, all asserted against `visibleHalfWidth`/
 * `combatPanLimit` computed live — never a literal.
 *
 * A much larger plane than strictly needed is not a performance concern: both materials are flat,
 * unlit `MeshBasicMaterial`s with no texture sampling on the ground and one on the wall, the scene is
 * static (no per-frame geometry work), and the extra cost of a larger quad is purely rasterisation
 * fill-rate, which this two-triangle placeholder does not come close to being bound by.
 *
 * Every size and position above is DERIVED from `combatSceneLayout.ts`'s exports — nothing here is
 * a re-declared literal. `rowZ`/`BACKDROP_SETBACK`/`MAX_RENDERED_ROWS`/`ROW_PITCH`/
 * `COMBAT_CAMERA_DISTANCE_MAX`/`COMBAT_CAMERA_ELEVATION_DEG`/`CARD_W`/`visibleHalfWidth`/
 * `COMBAT_PAN_MARGIN` are that module's; this file only combines them. `combatSceneLayout.ts` is
 * frozen this wave (H7) — every one of those is imported, none is re-declared or retuned.
 *
 * ## The placeholder is a decision, not an omission (README D5) — now filled in with real art
 *
 * `textureUrl={null}` was the ONLY value the prototype ever passed; the component rendered flat
 * colour for it, and the same `null` drove a `[PLACEHOLDER]` badge in the header. Both are now
 * historical: `CombatScene.tsx` resolves a real per-(planet, area) backdrop image
 * (`combatBackdropArt.ts`) and passes it through, and the header's badge is removed (it existed for
 * exactly this reason — see `CombatHeader.tsx`'s own CORRECTION). `textureUrl={null}` is still a
 * live, reachable value — for a planet/area the maintainer's table doesn't cover — and still
 * degrades to the same flat colour it always did.
 *
 * ## Which mesh gets the texture (doc 03 §6.1's original B.4 call — confirmed, not revised)
 *
 * `combat-design-figma-ROUGH.png` draws the ground as a flat, textureless brown fill across all
 * three rows, and draws a DISTINCT photographic (cracked-stone) rectangle only in the gap between
 * the two staging panels — i.e. only where the backdrop wall stands. "A per-planet pre-generated
 * backdrop image" (README D5's own words — *backdrop*, not *ground*) names the wall's art, not the
 * ground's. **Checked against the real 15 images the maintainer supplied
 * (`public/assets/combat/backdrops/*.png`), not just the rough Figma**: they read as full
 * establishing shots (ground in the lower frame, a rock/station wall and sky above it), but there is
 * only ONE resolved image per battle (`combatBackdropArt.ts` returns a single `textureUrl`, not a
 * ground/wall pair) — splitting that one photo across the ground's AND the wall's separately-sized,
 * separately-positioned planes (two different meshes, two crops of one source image) was tried and
 * reverted: it reads as one photo awkwardly cut in two, not as one coherent scene, and doubles the
 * texture bookkeeping (a second `Texture` clone, a second crop rectangle to keep in sync) for a
 * worse result than simply committing to one surface. So: the WALL's material loads `textureUrl`
 * (mirrors `CardMarker.tsx`'s own load/dispose-on-unmount-or-url-change effect, the established
 * pattern for a texture-bearing flat quad in this codebase); the GROUND stays `COMBAT_GROUND`
 * unconditionally, textured or not — unchanged from B.4's original call. The wall is also the part
 * of frame the shallow camera elevation shows the most of (doc 03 §2.2/§6.1: the true horizon sits
 * off-screen above it), so it is where a real image reads best under this specific camera anyway.
 *
 * `textureUrl` is nonetheless still the ENTIRE seam (README D5): a caller passes a URL instead of
 * `null` and the wall shows a real image immediately — the load/dispose plumbing below already
 * exists and is exercised by `CombatBackdrop.test.tsx`, so "wire up the real background" was a
 * one-line change at the call site, not a code change here.
 *
 * ⚠ **Materials:** doc 08 §5.3 — `transparent` combined with a hard `alphaTest` **discards every
 * fragment** once opacity drops below the threshold (opacity is multiplied into alpha before the
 * comparison, and this made a preview marker *fully invisible*, not faint, in Iteration 7). Neither
 * material below sets `transparent` OR `alphaTest` — both are fully opaque `MeshBasicMaterial`s, so
 * that trap does not apply here.
 *
 * ⚠ **Texture filtering:** the wall's loaded texture sets `anisotropy = BACKDROP_ANISOTROPY` (16) —
 * the same value `CardMarker.tsx` raised to after live smoke found severe banding on placed combat
 * cards at this SAME shallow-elevation camera (`COMBAT_CAMERA_ELEVATION_DEG`,
 * `combatSceneLayout.ts`), a grazing-angle condition low anisotropy fails at. `WebGLTextures.js`
 * clamps to the real device max at upload time regardless, so 16 is a floor, never a ceiling, on any
 * device — `CardMarker.tsx`'s own header gives the full reasoning for why a hardcoded constant is
 * correct here rather than a live `gl.capabilities` query.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { COMBAT_BACKDROP, COMBAT_GROUND } from './combatLayout'
import {
  BACKDROP_SETBACK,
  CARD_W,
  COMBAT_CAMERA_DISTANCE_MAX,
  COMBAT_CAMERA_ELEVATION_DEG,
  COMBAT_PAN_MARGIN,
  MAX_RENDERED_ROWS,
  ROW_PITCH,
  rowZ,
  visibleHalfWidth,
} from './combatSceneLayout'
import type { CombatSlotTable } from './combatTypes'

/**
 * Clearance beyond the battlefield's outer edge before the ground/wall are cut off, world units.
 * `table.halfExtentX` already includes the outermost card's own half-width (`combatSceneLayout.ts`'s
 * `sideHalfExtentX`), so this is pure margin past that edge — one card-width, so the ground never
 * visibly ends flush with a card. Deliberately NOT the same number as `COMBAT_PAN_MARGIN`
 * (`combatSceneLayout.ts` §5.1): that constant answers "how much clearance before the camera needs
 * to pan", a camera-visibility question; this answers "how far past the last card does the ground
 * physically extend", a mesh-sizing question. They currently share an order of magnitude by
 * coincidence, not by derivation.
 */
export const GROUND_MARGIN = CARD_W

/**
 * Half-depth of the ground plane, world units. Generous enough to run off both the near and far
 * edges of frame at ANY rendered row count (1..`MAX_RENDERED_ROWS`) and any camera distance up to
 * `COMBAT_CAMERA_DISTANCE_MAX`: the full span the deepest possible battle could occupy
 * (`MAX_RENDERED_ROWS * ROW_PITCH`) plus the farthest back the camera itself can sit
 * (`COMBAT_CAMERA_DISTANCE_MAX`). The ground is centred on `z = 0` — same centring `rowZ` itself
 * uses — so this margin is generous in both directions regardless of the battle's actual row count,
 * which is deliberately NOT an input to this constant (unlike the wall, which tracks `rowZ(0,
 * table.rowCount)` exactly).
 */
const GROUND_HALF_DEPTH = MAX_RENDERED_ROWS * ROW_PITCH + COMBAT_CAMERA_DISTANCE_MAX

/**
 * Wall height, world units — tall enough that its top edge clears the top of frame at the deepest
 * camera distance. The camera's own maximum height above the ground plane is
 * `COMBAT_CAMERA_DISTANCE_MAX * sin(COMBAT_CAMERA_ELEVATION_DEG)` (the same trigonometry
 * `combatCameraPosition` itself uses); the wall stands close to row 0 — well inside the camera's
 * view axis, not out at the camera — so twice that height is a comfortable margin, not a tight fit.
 * A precise "reaches exactly the top pixel of frame at every distance" formula would need this
 * file to duplicate `combatCameraPosition`'s full projection, which is not warranted for a flat
 * placeholder wall whose only measured contract is its BASE position (`BACKDROP_SETBACK`, doc 03
 * §6.1) — the height is a generous constant on purpose.
 */
export const WALL_HEIGHT =
  2 * COMBAT_CAMERA_DISTANCE_MAX * Math.sin((COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180)

/**
 * The widest viewport aspect the backdrop is sized to cover (Iteration 8 wave 2, item 5). 3.0 is
 * well past any real display — 21:9 is 2.33 — and over-sizing a flat unlit quad is free, while
 * under-sizing it shows `COMBAT_SKY` down the sides. See this file's header, "Full-bleed width",
 * for the full derivation and the pan-coverage proof.
 */
export const BACKDROP_MAX_ASPECT = 3.0

/**
 * [Iteration 8, real-backdrop-art task] Texture filtering for the wall's loaded texture — see this
 * file's header, "Texture filtering", for the CardMarker.tsx precedent this matches verbatim.
 */
const BACKDROP_ANISOTROPY = 16

export interface CombatBackdropProps {
  /** `null` for the flat-colour fallback (an unmapped planet/area, or a caller/test that never
   *  supplies one); a URL once a per-(planet, area) backdrop image is resolved
   *  (`combatBackdropArt.ts`). Applied to the WALL only — see this file's header, "Which mesh gets
   *  the texture". */
  textureUrl: string | null
  /** The battlefield geometry the two meshes are sized against (`halfExtentX`, `rowCount`). */
  table: CombatSlotTable
}

export function CombatBackdrop({ textureUrl, table }: CombatBackdropProps) {
  const groundMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: COMBAT_GROUND, side: THREE.DoubleSide }),
    [],
  )
  useEffect(() => () => groundMaterial.dispose(), [groundMaterial])

  const wallMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: COMBAT_BACKDROP, side: THREE.DoubleSide }),
    [],
  )
  useEffect(() => () => wallMaterial.dispose(), [wallMaterial])

  // The seam (README D5). While textureUrl is null — an unmapped planet/area, or a test that never
  // supplies one — this effect's body never runs and `THREE.TextureLoader` is never constructed:
  // `CombatBackdrop.test.tsx` spies on `TextureLoader.prototype.load` and asserts it is uncalled for
  // the null-url render, which is the D5 honesty guarantee ("no stock image is sourced, generated,
  // or committed") made mechanical. Mirrors `CardMarker.tsx`'s own load/dispose-on-unmount-or-
  // url-change effect verbatim in shape.
  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = BACKDROP_ANISOTROPY
      texture = tex
      wallMaterial.map = tex
      wallMaterial.color.set('#ffffff')
      wallMaterial.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        wallMaterial.map = null
        texture.dispose()
      }
      wallMaterial.color.set(COMBAT_BACKDROP)
      wallMaterial.needsUpdate = true
    }
  }, [textureUrl, wallMaterial])

  // Full-bleed width (item 5, G.3) — see this file's header for the derivation and the proof this
  // covers every aspect/distance/panX combination, not just the typical one.
  const halfWidth = Math.max(
    table.halfExtentX + GROUND_MARGIN,
    visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) + COMBAT_PAN_MARGIN,
  )
  const width = 2 * halfWidth
  const wallZ = rowZ(0, table.rowCount) - BACKDROP_SETBACK

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} material={groundMaterial}>
        <planeGeometry args={[width, 2 * GROUND_HALF_DEPTH]} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT / 2, wallZ]} material={wallMaterial}>
        <planeGeometry args={[width, WALL_HEIGHT]} />
      </mesh>
    </>
  )
}

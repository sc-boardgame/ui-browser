/**
 * CombatBackdrop — the ground plane and the backdrop wall (doc 03 §6.1; README D5).
 *
 * Milestone **B.4** fills in the Wave-0 skeleton. Two meshes, no shading (both `MeshBasicMaterial`,
 * so neither reacts to `PieceLights` — a flat colour placeholder should read as flat, not lit):
 *
 *  - **Ground** — a `planeGeometry` on `y = 0`, rotated flat, sized `2 * (table.halfExtentX +
 *    GROUND_MARGIN)` across X (so a wide battle gets wide ground) and generously deep in Z
 *    (`GROUND_HALF_DEPTH`, sized off `combatSceneLayout.ts`'s own row/camera bounds, not this
 *    file's row count) so it runs off both the near and far edges of frame at any row count up to
 *    `MAX_RENDERED_ROWS` and any camera distance up to `COMBAT_CAMERA_DISTANCE_MAX`. Always
 *    `COMBAT_GROUND` — see "Which mesh gets the texture" below.
 *  - **Backdrop wall** — a vertical `planeGeometry` at `z = rowZ(0, table.rowCount) -
 *    BACKDROP_SETBACK`, `WALL_HEIGHT` tall (comfortably clears the top of frame at
 *    `COMBAT_CAMERA_DISTANCE_MAX`). This is the ask's *"stone wall / hill / mountain behind the
 *    units"*, and it is what makes the true horizon irrelevant to the framing — the true horizon
 *    sits off-screen above the wall (doc 03 §2.2/§6.1).
 *
 * Every size and position above is DERIVED from `combatSceneLayout.ts`'s exports — nothing here is
 * a re-declared literal. `rowZ`/`BACKDROP_SETBACK`/`MAX_RENDERED_ROWS`/`ROW_PITCH`/
 * `COMBAT_CAMERA_DISTANCE_MAX`/`COMBAT_CAMERA_ELEVATION_DEG`/`CARD_W` are that module's; this file
 * only combines them.
 *
 * ## The placeholder is a decision, not an omission (README D5)
 *
 * The ask defers the per-planet pre-generated backdrop image. `textureUrl={null}` is the **only**
 * value the prototype ever passes, and the component renders flat colour for it. **No stock image
 * is sourced, generated, or committed.** The same `null` drives the `[PLACEHOLDER]` badge in the
 * header (doc 02 §4).
 *
 * ## Which mesh gets the texture, and why that is a real (not arbitrary) choice
 *
 * `combat-design-figma-ROUGH.png` draws the ground as a flat, textureless brown fill across all
 * three rows, and draws a DISTINCT photographic (cracked-stone) rectangle only in the gap between
 * the two staging panels — i.e. only where the backdrop wall stands. "A per-planet pre-generated
 * backdrop image" (README D5's own words — *backdrop*, not *ground*) names the wall's art, not the
 * ground's. So: the WALL's material loads `textureUrl` (mirrors `CardMarker.tsx`'s own
 * load/dispose-on-unmount-or-url-change effect, the established pattern for a texture-bearing flat
 * quad in this codebase); the GROUND stays `COMBAT_GROUND` unconditionally, textured or not. This
 * is a B.4 judgement call, not something doc 03 §6.1 states outright — flagged here loudly for a
 * later milestone to revisit against a real screenshot if it disagrees.
 *
 * `textureUrl` is nonetheless still the ENTIRE seam (README D5): a future caller passes a URL
 * instead of `null` and the wall shows a real image immediately — the load/dispose plumbing below
 * already exists and is exercised by `CombatBackdrop.test.tsx`, so "wire up the real background" is
 * a one-line change at the call site, not a code change here.
 *
 * ⚠ **Materials:** doc 08 §5.3 — `transparent` combined with a hard `alphaTest` **discards every
 * fragment** once opacity drops below the threshold (opacity is multiplied into alpha before the
 * comparison, and this made a preview marker *fully invisible*, not faint, in Iteration 7). Neither
 * material below sets `transparent` OR `alphaTest` — both are fully opaque `MeshBasicMaterial`s, so
 * that trap does not apply here.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { COMBAT_BACKDROP, COMBAT_GROUND } from './combatLayout'
import {
  BACKDROP_SETBACK,
  CARD_W,
  COMBAT_CAMERA_DISTANCE_MAX,
  COMBAT_CAMERA_ELEVATION_DEG,
  MAX_RENDERED_ROWS,
  ROW_PITCH,
  rowZ,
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

export interface CombatBackdropProps {
  /** `null` for the prototype's flat-colour placeholder; a URL once a per-planet backdrop image
   *  exists. Applied to the WALL only — see this file's header, "Which mesh gets the texture". */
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

  // The seam (README D5). While textureUrl is null — the prototype's only value — this effect's
  // body never runs and `THREE.TextureLoader` is never constructed: `CombatBackdrop.test.tsx` spies
  // on `TextureLoader.prototype.load` and asserts it is uncalled for the null-url render, which is
  // the D5 honesty guarantee ("no stock image is sourced, generated, or committed") made mechanical.
  // Mirrors `CardMarker.tsx`'s own load/dispose-on-unmount-or-url-change effect verbatim in shape.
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

  const width = 2 * (table.halfExtentX + GROUND_MARGIN)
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

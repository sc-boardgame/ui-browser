/**
 * A planet's BASE marker — a `<Planet>` child, rendered when `PlanetState.base` is set: a
 * textured square (`square.obj` + the owning player's per-leader `base.jpg`,
 * `baseMarkerAssets.ts`) lying flat on the disc, SNAPPED to the base's own area centroid exactly
 * like a unit token (`position`, a planet-local `{x, z}` — passed down by `Planet.tsx`, which
 * looks it up from the SAME `areaSnappoints` array `UnitGroupTokens`/`AreaMarkers` already share;
 * see `baseMarkerGeometry.ts`'s header for the full placement rework and the `areaIndex ?? 0`
 * fallback for mock fixtures that don't carry a real area yet).
 *
 * Geometry pattern: `useBaseMarkerModel.ts` centers + scales `square.obj` but otherwise trusts
 * its AUTHORED uv — see that hook's header for the full "packed front/back asset" rationale (the
 * real `base.jpg` stacks two token faces in one image, exactly like `hexagon.obj`/order markers
 * do; an earlier version wrongly reassigned a full-image UV, squishing both stacked halves onto
 * one face). The slab's own top (+Y) and bottom (−Y) faces carry the model's two real geometric
 * sides, each already UV-mapped to its own packed half — so the "2 sides" requirement is met by
 * REAL geometry, not a `DoubleSide` material trick (see the material note below for why that
 * matters here specifically).
 *
 * [Texture rework] Was luma-alpha-keyed (`useBaseMarkerTexture.ts`, now removed) — but
 * `MeshStandardMaterial`'s default base color is WHITE, and a slow/failed/placeholder (this
 * environment's `base.jpg` is a git-lfs placeholder text file that won't decode) load left that
 * default showing through as a big white square. Switched to the simpler OPAQUE
 * `THREE.TextureLoader` pattern `Planet.tsx`'s own top-face texture / `RouteMarkerToken.tsx` both
 * already use (load + set `.map` + dispose on unmount/url-change, StrictMode-safe, no
 * alpha-key/cutout) — and, the actual fix for the white-square report: the material's base
 * `color` starts at the OWNER'S FACTION color (`FACTION_COLOR_BY_SLUG[leaderSlug]`,
 * `state/factions.ts`) instead of THREE's white default, so a missing/slow/undecodable texture
 * reads as "a colored base token for this faction" rather than a jarring white square. Once the
 * real texture actually loads, `color` is reset to white so the art shows its own true colors
 * un-tinted (a non-white base color would otherwise multiply against the map and discolor it).
 *
 * Material: `THREE.FrontSide` (the three.js default), NOT `DoubleSide` — `square.obj`'s top and
 * bottom faces are each a REAL triangle with its own authored uv pointing at its own packed half
 * of `base.jpg` (see the geometry note above); `DoubleSide` would render each face from BOTH
 * sides, showing that face's own uv mirrored/backwards from behind instead of letting the OTHER
 * (correctly-uv'd) face show through on the underside. No `transparent`/`alphaTest` — an ordinary
 * opaque material, same as `RouteMarkerToken`'s coin.
 *
 * [Iter. 6, Stream C, doc 04 §3.3] Draggable in LIVE mode only — a pointer-down starts a `'base'`
 * scene drag (`useUiStore.drag`) for `LiftBase`, following `UnitGroupTokens.tsx`'s handler exactly
 * (`e.button !== 0` guard, `e.stopPropagation()` so it never starts a camera pan or reaches
 * `Planet.tsx`'s planet-click handler). Mock mode never attaches the handler at all, so the base
 * marker stays inert there — byte-identical to before this stream. `planetId` doubles as the
 * drag's `entityId`: a base has no addressable id of its own (`BaseId` was not projected — see
 * `commandBridge.matchLiftBase`'s doc comment), and at most one base exists per planet, so naming
 * the PLANET is enough to name the drag. Coexists with `Planet.tsx`'s own `onClick` wrapper (the
 * Stream F destroy affordance) the same way `OrderSlots.tsx`'s top-token mesh already combines an
 * `onPointerDown` (stop-propagation only, no drag) with an `onClick` on one element — a plain
 * click still reaches `onClick` because that's a distinct DOM `click` event, not synthesized from
 * this drag machinery.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../../engine/types'
import { FACTION_COLOR_BY_SLUG, type LeaderSlug } from '../../../state/factions'
import { useUiStore } from '../../../state/uiStore'
import { useIsLiveMode } from '../../../live/liveReact'
import { TOKEN_Y } from '../../sceneConstants'
import { baseMarkerArt } from './baseMarkerAssets'
import { baseMarkerPosition } from './baseMarkerGeometry'
import { useBaseMarkerModel } from './useBaseMarkerModel'

const SQUARE_MODEL_URL = '/assets/models/square.obj'
/** Base color once the real texture has loaded — neutral so the jpg's own colors show un-tinted
 *  (see this file's header for why the material doesn't just start here). */
const LOADED_COLOR = '#ffffff'

export interface BaseMarkerProps {
  /** Owning player's leader identity — picks which per-leader `base.jpg` textures the token, and
   *  (via `FACTION_COLOR_BY_SLUG`) the fallback tint shown before/without that art. Resolved by
   *  the caller (`Planet.tsx`, via `resolveBaseMarkerLeaderSlug` in `baseMarkerOwner.ts`) — same
   *  convention as `RouteMarkerToken`'s own `leaderSlug` prop. */
  leaderSlug: LeaderSlug
  /** Planet-local `{x, z}` to snap the marker to — the base's own area centroid, looked up by
   *  `Planet.tsx` from the shared `areaSnappoints` array (see this file's header). */
  position: { x: number; z: number }
  /** [Iter. 6, Stream C, doc 04 §3.3] The planet this base sits on — the drag's `fromPlanet`
   *  origin. Optional: `<DragLayer/>`'s floating look-alike copy renders a bare `BaseMarker` with
   *  no planet of its own to drag FROM, so it omits this prop and gets no pointer-down handler —
   *  harmless, since nothing ever presses on the floating copy. */
  planetId?: PlanetId
  /** [sc-boardgame/ui-browser#32] THIS base's own ui id (`PlanetBase.id`) — the drag's `entityId`.
   *  It used to be the planet id, which could not distinguish two bases on one planet; `DragLayer`
   *  resolves the floating copy through it. Optional for the same reason as `planetId`, and both
   *  are required together before a drag starts. */
  baseUiId?: string
}

export function BaseMarker({ leaderSlug, position, planetId, baseUiId }: BaseMarkerProps) {
  const geometry = useBaseMarkerModel(SQUARE_MODEL_URL)
  const live = useIsLiveMode()
  const setDrag = useUiStore((s) => s.setDrag)
  const onPointerDown =
    live && planetId && baseUiId
      ? (e: ThreeEvent<PointerEvent>) => {
          if (e.button !== 0) return
          e.stopPropagation() // do not start a pan / planet focus
          setDrag({ entityId: baseUiId, kind: 'base', fromPlanet: planetId })
        }
      : undefined
  const url = baseMarkerArt(leaderSlug)
  const fallbackColor = FACTION_COLOR_BY_SLUG[leaderSlug]

  // --- material + texture (owned per-token; loaded + disposed here, StrictMode-safe) — follows
  // Planet.tsx's own top-face texture effect / RouteMarkerToken's coin material exactly. ---
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.FrontSide, // real geometric top/bottom faces carry the 2 sides — see header
        color: fallbackColor,
      }),
    // Deliberately NOT re-created when `fallbackColor` changes after mount — a leader-slug swap
    // on an existing token is not a real scenario (see the `[url, material]` effect below, which
    // DOES react to the url actually changing) and re-creating the material would drop whatever
    // texture the previous effect already loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(url, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set(LOADED_COLOR) // let the real art show its own colors, un-tinted
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(fallbackColor) // back to the faction tint once the art is gone
      material.needsUpdate = true
    }
  }, [url, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={baseMarkerPosition(position, TOKEN_Y)}>
      <mesh geometry={geometry} material={material} onPointerDown={onPointerDown} />
    </group>
  )
}

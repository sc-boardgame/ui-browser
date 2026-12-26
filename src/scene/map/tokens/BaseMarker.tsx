/**
 * A planet's BASE marker — a `<Planet>` child, rendered when `PlanetState.base` is set: a
 * textured square (`square.obj` + the owning player's per-leader `base.jpg`,
 * `baseMarkerAssets.ts`) lying flat on the disc, SNAPPED to the base's own area centroid exactly
 * like a unit token.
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
/** Base color once the real texture has loaded — neutral so the jpg's own colors show un-tinted. */
const LOADED_COLOR = '#ffffff'

export interface BaseMarkerProps {
  /** Owning player's leader identity — picks which per-leader `base.jpg` textures the token, and
   *  (via `FACTION_COLOR_BY_SLUG`) the fallback tint shown before/without that art. Resolved by
   *  the caller (`Planet.tsx`, via `resolveBaseMarkerLeaderSlug` in `baseMarkerOwner.ts`) — same
   *  convention as `RouteMarkerToken`'s own `leaderSlug` prop. */
  leaderSlug: LeaderSlug
  /**
   * Planet-local `{x, z}` to snap the marker to — the base's own area centroid, looked up by
   * `Planet.tsx` from the shared `areaSnappoints` array.
   */
  position: { x: number; z: number }
  /**
   * The planet this base sits on — the drag's `fromPlanet` origin. Optional: `<DragLayer/>`'s
   * floating look-alike copy renders a bare `BaseMarker` with no planet of its own to drag FROM,
   * so it omits this prop and gets no pointer-down handler — harmless, since nothing ever
   * presses on the floating copy.
   */
  planetId?: PlanetId
  /**
   * [sc-boardgame/ui-browser#32] THIS base's own ui id (`PlanetBase.id`) — the drag's
   * `entityId`. Optional for the same reason as `planetId`, and both are required together
   * before a drag starts.
   */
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
      material.color.set(fallbackColor)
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

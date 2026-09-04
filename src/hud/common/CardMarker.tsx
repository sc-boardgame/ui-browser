/**
 * A flat, ground-lying quad showing a whole CARD face at its own printed aspect — the parked
 * technology's renderer.
 *
 * **[Iteration 8, doc 05 §2] Moved verbatim from `hud/build/buildModels.tsx`**, exported, so the
 * combat viewport's placed cards (doc 03 §3) can reuse the same renderer rather than forking it.
 * Gains `rotationY` (default `0`, so `buildModels.tsx`'s call site — which passes nothing — is
 * byte-identical to before the move) and, later, `width` (see the CORRECTION below).
 *
 * > **[Iteration 8, G.2, doc 10 §2.3/H8] `CombatCardSlots.tsx` no longer passes `rotationY` at all.**
 * > Its own header used to say "both sides use the same rotation … no outer wrapping group is
 * > needed"; that paragraph is superseded (see that file's own `CORRECTION`) now that item 3 asks for
 * > the two sides' placed cards to lie horizontally with OPPOSITE in-plane spins. `rotationY`
 * > composes as `Rx(-90°) · Ry(rotationY)` here — it spins the quad while still STANDING, before the
 * > flatten, which mirrors rather than rotates in-plane (H8). `CombatCardSlots.tsx` gets the in-plane
 * > spin it needs from an OUTER `<group rotation={[0, θ, 0]}>` wrapping this component instead, and
 * > passes this component neither `position` nor `rotationY`. This component's own code and its
 * > `rotationY`/`width` defaults are unchanged by that — comment-only.
 *
 * > **CORRECTION (C.2, after the live smoke run + geometry retune — doc 03 §3.1's "CORRECTION 3").**
 * > A placed combat card was rendering at 83×20px against a predicted 79×65px (1:0.83) — visibly a
 * > near-edge-on sliver. Root cause, read rather than guessed: this component sized itself from its
 * > own private `CARD_MARKER_WIDTH` (0.411 world units, tuned for the build overlay's parked
 * > technology cards) UNCONDITIONALLY — `CombatCardSlots.tsx` passed only `position`, never
 * > `slot.half`, so a placed combat card ignored `CARD_W`/the slot table entirely, while its sibling
 * > `EmptyCardOutline` (same file) sized itself correctly off `slot.half`. Empty and filled slots in
 * > the same column were rendering at different sizes, and the drop hit-test footprint matched
 * > neither. The width constant itself was not the whole gap: `CARD_MARKER_WIDTH`'s own formula
 * > independently predicts ~54×45px, not 83×20 — investigated as a possible second bug in the
 * > texture-aspect path (`useState(1 / CARD_ASPECT)` → `height = width / aspect`); a targeted
 * > reproduction (a mocked texture load with the ACTUAL on-disk combat-card dimensions, 1354×2089)
 * > computed `height / width === 1.5428`, matching `CARD_ASPECT` (1.5427) to four decimal places —
 * > i.e. that formula is correct in isolation and is not an independent bug. The fix below (a `width`
 * > prop) is therefore the whole fix; the residual discrepancy is expected to close once measured
 * > again against a card that is actually sized from `CARD_W`, which this component could not do
 * > before this prop existed.
 * >
 * > **The fix: an OPTIONAL `width` prop**, undefined by default. `buildModels.tsx`'s call site
 * > passes nothing and keeps using `CARD_MARKER_WIDTH` exactly as before — byte-identical, per this
 * > file's own established contract for every prop added here. `CombatCardSlots.tsx` (C.2) is the
 * > one caller that passes it, computed from the same slot the empty outline uses
 * > (`slot.half[0] * 2`), which is what makes the two provably the same size — see
 * > `CardMarker.test.tsx`'s and `CombatCardSlots.test.tsx`'s own coverage of this equality.
 *
 * **Why not `PackedMarker` on `square.obj`, which is what shipped** (reported live: *"they are
 * displayed upside down and cropped in the staging area — looks like zoomed in on the card, the
 * card is not fully visible"*). That path is correct for the module/base/building marker families
 * and wrong for a card, for a reason specific to the model: `square.obj` is authored with a PACKED
 * UV — its top and bottom geometric faces each map to one HALF of a front-over-back marker scan
 * (see `useBaseMarkerModel.ts`'s header, which is why that hook deliberately preserves the authored
 * `uv` rather than reassigning a full-bleed one). Painting a whole-card image onto it therefore
 * shows one half of the card, stretched from the card's tall 1354×2089 shape onto a square face —
 * exactly the reported "zoomed in and cropped" — with its orientation decided by the marker UV, not
 * by the card. A technology card is not a two-sided token: it is one full-bleed image, so it needs
 * a full-bleed quad, which is what this is.
 *
 * The transform mirrors `buildModels.tsx`'s `WorkerMarker` exactly (`rotation={[-Math.PI / 2, 0,
 * 0]}` when `rotationY` is left at its default `0`, so the quad lies on the ground plane and the
 * texture's top edge points AWAY from the camera — i.e. up the screen under the Staging camera's
 * top-down view). `MeshBasicMaterial`, like `WorkerMarker` and unlike `PackedMarker`'s lit
 * `MeshStandardMaterial`: printed rules text should read at full contrast rather than being shaded
 * by the rig. Texture loading follows the same load/dispose-on-unmount-or-url-change effect every
 * other texture consumer here uses.
 */
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../scene/lib/cappedTexture'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { CARD_ASPECT } from './cardGeometry'

/** A parked technology card's on-screen WIDTH (world units) before `stagingModelScale` is applied.
 *  Sized off the same `UNIT_MODEL_HEIGHT` reference `WORKER_MARKER_WIDTH` uses, so the two flat
 *  families are proportioned against one number rather than two independently-tuned ones. Height is
 *  derived from the loaded texture's own aspect (falling back to the printed `CARD_ASPECT`), never
 *  assumed square. */
const CARD_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

/**
 * [Iteration 8, live-verification fix] The card texture's anisotropic filtering level.
 *
 * **Live smoke found severe horizontal banding/moiré on every placed combat card** — art present,
 * near-unreadable. Root cause, measured (not assumed): this file's every other loader in the repo
 * (`PlanetModel.tsx`, `RouteMarkerToken.tsx`, `BaseMarker.tsx`, `OrderSlots.tsx`,
 * `hud/build/buildModels.tsx`) hardcodes `anisotropy = 4`, this component included until this fix.
 * `mipmaps`/`minFilter`/`magFilter`/`generateMipmaps`/`needsUpdate` were all already correct —
 * `THREE.Texture`'s OWN constructor defaults are `generateMipmaps = true`,
 * `minFilter = LinearMipmapLinearFilter`, `magFilter = LinearFilter` (`node_modules/three/src/
 * textures/Texture.js`), nothing here ever overrides them away from that, and `TextureLoader.load`
 * itself sets `texture.needsUpdate = true` before invoking `onLoad` (`TextureLoader.js`) — so
 * `anisotropy` was the whole story for THIS component. 4 was adequate for this component's original
 * home, the build/staging canvas's steep 75° camera (`StagingCanvas.tsx`); the combat viewport's
 * camera sits at a shallow 34° (`combatSceneLayout.ts`'s `COMBAT_CAMERA_ELEVATION_DEG`), which is
 * exactly the grazing-angle condition low anisotropy fails at — a card's printed horizontal rules
 * lines are the fine repeating detail that beats against the under-sampled minification into visible
 * banding.
 *
 * Set generously high rather than queried off the live renderer (`gl.capabilities.
 * getMaxAnisotropy()` via `useThree`) for a structural reason, not laziness: `WebGLTextures.js`
 * already clamps `Math.min(texture.anisotropy, capabilities.getMaxAnisotropy())` **at apply time**,
 * inside the renderer, every time a texture is uploaded — so hardcoding a value at or above the real
 * device maximum produces the EXACT SAME rendered result a live query would, with no quality left on
 * the table on any device. The reason NOT to reach for `useThree` here: this component is
 * deliberately mountable through plain `react-dom` with no `<Canvas>` at all (`CardMarker.test.tsx`,
 * and — H4 reuse — `CombatCardSlots.test.tsx`, neither of which mocks `@react-three/fiber`), and
 * `useThree` outside a real `<Canvas>` throws unconditionally; there is no safe conditional-hook way
 * to use it that would not break those. A hardcoded, generous constant is therefore not a
 * compromise: it is strictly better than a live query would be, at both 75° and 34° alike, for zero
 * added risk.
 *
 * 16 is the conventional real-hardware ceiling (most desktop and modern mobile GPUs report 16 as
 * `MAX_TEXTURE_MAX_ANISOTROPY_EXT`); anything a device supports less of clamps down for free per the
 * paragraph above, so this never regresses a lower-end device relative to a live query either. */
const CARD_MARKER_ANISOTROPY = 16

export function CardMarker({
  textureUrl,
  fallbackColor,
  position,
  rotationY = 0,
  width: widthProp,
}: {
  textureUrl: string | null
  fallbackColor: string
  position?: [number, number, number]
  /** [Iteration 8, doc 05 §2] Radians around Y, applied on top of the fixed ground-lying pose below.
   *  Defaults to `0` — the build overlay's shipped, unrotated orientation — so a caller that never
   *  passes it (i.e. every existing `buildModels.tsx` call site) is byte-identical to before this
   *  prop existed. The combat viewport uses it so a card on the opponent's side of the board reads
   *  the same way "up-screen" as a card on the viewer's own side. */
  rotationY?: number
  /** [Iteration 8, C.2 live-smoke fix — see this file's header CORRECTION] World-space WIDTH
   *  override, in the same units as `position`. `undefined` (the default) keeps `CARD_MARKER_WIDTH`
   *  — every `buildModels.tsx` call site passes nothing and is byte-identical to before this prop
   *  existed. `CombatCardSlots.tsx` passes `slot.half[0] * 2`, so a placed card is sized from the
   *  SAME slot the empty-outline/drop-hit-test footprint already uses, instead of this component's
   *  own private constant. Height still derives from the loaded texture's own aspect (falling back
   *  to the printed `CARD_ASPECT`) exactly as before — only the width anchor changes. */
  width?: number
}) {
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: fallbackColor }),
    // Deliberately not re-created when `fallbackColor` changes after mount — mirrors
    // `PackedMarker`'s own identical choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // width / height. Starts at the PRINTED card ratio so an un-loaded (or art-less) card is already
  // card-shaped rather than briefly square; corrected to the real image's own ratio once loaded.
  const [aspect, setAspect] = useState(1 / CARD_ASPECT)

  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = CARD_MARKER_ANISOTROPY
      texture = tex
      material.map = tex
      material.color.set('#ffffff')
      material.needsUpdate = true
      const { width, height } = tex.image as { width: number; height: number }
      if (width > 0 && height > 0) setAspect(width / height)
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
  }, [textureUrl, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  const width = widthProp ?? CARD_MARKER_WIDTH
  const height = width / aspect

  return (
    <group position={position} rotation={[-Math.PI / 2, rotationY, 0]}>
      <mesh material={material}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}

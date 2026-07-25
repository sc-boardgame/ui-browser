# 02 — Stream A: marker art processing (worker, transport, building fronts)

**Items 2 + 3.** Two defects with one root cause: the per-leader marker JPGs under
`../assets/main/<race>/<leader>/marker/` are **scans of physical, two-sided cardboard tokens**.
They were never icons. Rendering them raw gives a doubled trapezoid at 64×64 (item 3); and the
build modal doesn't render the worker/transport ones at all — it renders solid-colour 3D models
instead, which is what the blue blobs in `building-ui.png` are (item 2).

The fix is an **offline processing step** that turns each scan into a front-face-only,
background-keyed, right-sized icon, plus the renderer changes that consume it.

## 1. What is actually on disk (measured, all six leaders)

`sharp` is already a `devDependency` (used today only by `scripts/assetDimensions.test.ts`), so no
new dependency is needed.

### 1.1 `marker/special/worker.jpg` — 1024×1024

One irregular faction-coloured marker blob on a black field, plus a **small solid faction-colour
swatch in the bottom-left corner** (a print-reference chip, not part of the token). Largest
content component, per leader:

| leader | blob bbox (`WxH+X+Y`) | swatch (bottom-left) |
|---|---|---|
| arcturusmengsk | `952x968+72+36` | `105x109+0+915` |
| jimraynor | `907x949+80+55` | `105x109+0+915` |
| aldaris | `973x1011+18+8` | `78x92+0+932` |
| tassadar | `1024x1024+0+0` † | `78x92+0+932` |
| queenofblades | `878x847+71+54` | `120x128+0+896` |
| theovermind | `878x847+71+54` | `120x128+0+896` |

† Tassadar's blob is bright yellow and touches the frame — a naive content-bbox trim yields the
whole image. This is why the recipe below **masks the swatch first, then trims**, rather than
relying on connected-component selection.

### 1.2 `marker/special/transport.jpg` — 672×280

Two round coin faces side by side, 336×280 each. Comparing the halves gives RMSE ≈ 0.28–0.33 for
every leader — that is scan/print noise, not two different designs. **Front/back does not matter
for the transport;** take the left half.

(The right half is already in use on the map: `coin8.obj`'s authored UVs map its two caps onto
these two faces — see `useTransportModel.ts`. Nothing here changes that path.)

### 1.3 `marker/buildings/*.jpg` — 1024×1024

A colour bar (rows **0–77** in every single file) then **two stacked trapezoid faces**. Row bands
of non-black content, measured per file (a race's two leaders share identical files — already
verified by `buildAssets.ts`'s header):

| file | upper band | lower band |
|---|---|---|
| `barracks2.jpg` | **92–1014 (merged — no dark gap)** | — |
| `barracks3.jpg` | 91–436 | 440–1012 |
| `factory1.jpg` | 88–550 | 554–1010 |
| `factory2.jpg` | 93–550 | 553–1014 |
| `factory3.jpg` | 84–550 | 552–1012 |
| `starport1.jpg` | 94–549 | 555–1021 |
| `starport2.jpg` | 90–399 | 440–1015 |
| `starport3.jpg` | 91–392 | 434–1016 |
| all 7 protoss files | 95–547 | 557–1009 |
| all 6 zerg files | 95–547 | 557–1009 |

**Do not hard-code a 50/50 split.** Four terran files break it (`barracks2` has no gap at all;
`barracks3`, `starport2`, `starport3` split around y≈400–440, not 550).

## 2. The processing step

### 2.1 Where it goes

A new pure module `scripts/buildArtCrop.mjs` (the geometry decisions: band detection, crop rects,
overrides) + its wiring into `scripts/prep-assets.mjs`'s existing copy pipeline, + a colocated
`scripts/buildArtCrop.test.ts` for the pure parts. This mirrors how `prep-assets.mjs` already
factors `copyObjStrippingLineElements` out as a named, documented transform rather than inlining
image work in the copy loop.

`prep-assets.mjs`'s header comment must gain a paragraph for the new outputs — that header is
hand-maintained on purpose ("so it's obvious what ships").

### 2.2 Recipe: worker icon

```
1. Blank the swatch: fill black over the rect x ∈ [0, 0.18·W), y ∈ (0.84·H, H]
   (covers every measured swatch above with margin; the blob never occupies that corner).
2. Trim to the content bbox at a luminance threshold of ~5% (sharp: .trim({ threshold }) or an
   explicit alpha-mask + .trim()).
3. Key the black field to alpha (threshold ~12% luminance) and write PNG.
4. Resize to fit 256×256, preserving aspect (`fit: 'inside'`).
```
→ `public/assets/markers/workers/<leader>-icon.png`

Deliberately a **new** filename suffix, not a replacement for the existing
`markers/workers/<leader>.jpg`: that copy step, its `assetDimensions.test.ts` case, and
`buildAssets.factionWorkerArt` all already exist and are referenced. Adding beside them is the
same "new namespace, never collide" discipline `prep-assets.mjs` used for the per-leader combat
cards and resource cards.

### 2.3 Recipe: building front face

```
1. Drop the colour bar: crop away rows [0, 85).
2. Split: scan row-mean luminance of the remainder; find the widest run of near-black rows
   (< 16/255) that is ≥ 8px tall and lies in the middle 60% of the remainder. That run is the
   seam; the band ABOVE it is the front.
3. If no such run exists (barracks2.jpg), fall back to the per-file override table (§2.4).
4. Trim the front band to its content bbox, key black to alpha, resize to fit 512×512.
```
→ `public/assets/markers/buildings/<leader>/<file-stem>-front.png`

**Front = the upper band.** Both faces carry the level badge; the upper band consistently carries
the *unlocked-unit silhouettes* and the lower band the blue/green *cost badges*.

**How to confirm this in five minutes, before writing the renderer** (do it — a wrong choice here
is invisible to every test):

```sh
cd ../assets/main/terran/arcturusmengsk/marker/buildings
magick montage barracks3.jpg factory3.jpg starport3.jpg -tile 3x1 -geometry 500x500+4+4 \
  -background gray /tmp/faces.png     # then open /tmp/faces.png
```

Each tile shows both faces stacked. Pick the one that reads as the face a player looks at on the
board; if it's the lower band, flip the constant below and re-run `npm run prep-assets`. Nothing
else changes.

Encode the choice as one exported constant so that flip is a one-line change:

```js
/** Which of the two stacked marker faces is the "front" shown in the build modal's track tabs.
 *  Upper = the unlocked-unit-silhouette face; lower = the cost-badge face. Flip this constant
 *  (and re-run prep-assets) if the physical tokens say otherwise. */
export const BUILDING_FRONT_BAND = 'upper'  // 'upper' | 'lower'
```

### 2.4 The override table

```js
/** Files whose two faces have no detectable dark seam, or whose seam the scan-based detector
 *  mis-places. Hand-verified against the measured band table in
 *  docs/agents/tasks/iteration4/02-marker-art-processing.md §1.3.
 *  Format: fileName -> { top, height } of the FRONT band, in source pixels. */
export const BUILDING_FRONT_OVERRIDE = {
  'barracks2.jpg': { top: 92, height: 461 },   // the two faces touch — split at the measured midpoint
}
```

`buildArtCrop.test.ts` asserts: every entry in `RACE_BUILDING_MARKER_FILES` either detects two
bands or has an override; no override names a file that isn't in that table (guards drift).

### 2.5 Recipe: transport icon

```
1. Crop the left half: 336×280 at +0+0.
2. Key the black corner field to alpha; resize to fit 256×256.
```
→ `public/assets/markers/special/transport/<leader>-icon.png`

(Again beside, not instead of, the existing `<leader>.jpg` — the map's coin texture needs the
two-face original untouched.)

## 3. Renderer changes — building modal

### 3.1 `src/hud/build/buildAssets.ts`

Add three resolvers next to the existing ones, same total/never-throws house style:

```ts
export function factionWorkerIconArt(leaderSlug: string | undefined): string
export function transportIconArt(leaderSlug: string | undefined): string
export function buildingMarkerFrontArt(leaderSlug: string | undefined, fileName: string): string
```

`buildingMarkerFrontArt('aldaris', 'gate3.jpg')` → `/assets/markers/buildings/aldaris/gate3-front.png`.
Extend `buildAssets.test.ts` for all three (it already pins the existing resolvers).

### 3.2 `BuildingModal.tsx` — the track tabs (item 3)

`TrackTab` swaps `buildingMarkerArt` → `buildingMarkerFrontArt`. Delete the stale
"the marker jpg is a git-lfs placeholder in this env (won't decode), so the building name is
always shown as a text label too" rationale from its doc comment — keep the label (it's useful),
but for the right reason (it names the track).

`BuildOverlay.css` — the icon box is currently square, which is the other half of why the art
reads tiny (`object-fit: contain` letterboxes a 1024×1024 two-face scan into 64×64). A trimmed
front band is ≈ 900×430 → aspect ≈ 2.1. Starting values, to be tuned against a screenshot:

```css
.build-track-tabs   { min-height: 116px; }         /* was 92px */
.build-track-tab__icon {
  width: 148px;                                     /* was 64px */
  height: 68px;                                     /* was 64px */
  object-fit: contain;
}
```

The existing `transform: scale(0.8)` on unselected tabs and `scale(1)` on the selected one already
gives the "selected big, flankers smaller" effect the modal was designed around — keep it; the
change is purely the base box size and aspect.

### 3.3 `BuildingModal.tsx` — the worker/transport tiles (item 2)

Replace the two `<ModelTile kind="worker" …>` / `<ModelTile kind="transport" …>` with a new
`<ImageTile>` in the same file (or `src/hud/build/ImageTile.tsx` if it grows): identical
drag-source contract (`useBuildDrag().startDrag` on `onPointerDown`, same
`build-model-tile` classes and label), but the visual is a plain `<img>` of the processed icon
instead of a mini `<Canvas>`.

Reasons to prefer an image here, worth writing into the component header:
- The brief names the *image assets* — a flat icon is what those files are.
- Each `ModelTile` mounts its own `<Canvas>` (WebGL context + a `min-content: 300px` intrinsic
  width the CSS already fights, see `BuildOverlay.css:163`). Two fewer contexts in a modal that
  also hosts the parking `<Canvas>` and sits over the map `<Canvas>`.
- The unit tiles below keep their `ModelTile`s — units genuinely have models; worker/transport
  markers genuinely have art.

### 3.4 `buildModels.tsx` — the parking-space representations

The parking space is a real 3D scene, so worker/transport still need meshes there. Both current
representations are workarounds for the "art is a placeholder" belief and both look wrong:

| kind | today | change |
|---|---|---|
| `transport` | `coin8.obj` with a **solid colour** material (`TransportCoin`), texture deliberately dropped | texture it with the real per-leader `transport.jpg` — i.e. reuse `RouteMarkerToken`'s existing textured-coin path rather than a second, untextured one |
| `worker` | the race's builder `.obj` (`scv`/`probe`/`drone`) via `UnitModel`, which **strips UVs and paints solid colour**, then a `WORKER_MODEL_SCALE = 0.074` fudge to undo the height normalisation inflating a flat marker disc ~19× | render a flat textured quad using the processed worker PNG (alpha-keyed), lying on the ground plane like the real marker — no model, no fudge factor |

Both drop a documented workaround. `WORKER_MODEL_SCALE` and its four-line justification comment go
away entirely.

## 4. Prep-assets + tests

- `scripts/prep-assets.mjs`: new copy/transform steps for the three icon families; header comment
  extended.
- `scripts/assetDimensions.test.ts`: the block headed *"building-modal markers — existence only
  (placeholder source art, no real dimensions yet)"* is **stale**. Replace `existsOnly` with real
  `metadataOf` assertions:
  - `markers/workers/<leader>-icon.png` — has alpha, both dimensions ≤ 256, both > 64.
  - `markers/special/transport/<leader>-icon.png` — has alpha, ≤ 256, roughly square (aspect
    within 336/280 ± 10% after trim).
  - `markers/buildings/<leader>/<file>-front.png` — has alpha, aspect **> 1.4** (a *front-only*
    band is landscape; a not-actually-cropped 1024×1024 scan would be 1.0 — this single assertion
    is what makes item 3 regression-proof).
- `scripts/buildArtCrop.test.ts` — the pure band-detection/override math (§2.3, §2.4).

## 5. Stale comments to correct while here

Grep for the claim and fix each; leaving them is how the wrong workarounds got built:

| File | The stale claim |
|---|---|
| `src/hud/build/buildModels.tsx` header | "the per-leader `transport.jpg` is a git-lfs placeholder in this environment (won't decode)" |
| `src/hud/build/BuildingModal.tsx` `TrackTab` doc | "The marker jpg is a git-lfs placeholder in this env (won't decode)" |
| `src/hud/build/ParkingSpaceModal.tsx` header | "The resource-cost marker art is shown alongside the numbers (a git-lfs placeholder in this env)" — Stream C rewrites this section anyway |
| `scripts/assetDimensions.test.ts` (~line 160) | "Source files under `assets/main/` are currently ASCII-text placeholders (tiny, not real JPGs)" |

## 6. Acceptance

- **Screenshot** of the build modal showing: the three track tabs each displaying a single,
  clearly readable trapezoid (front face only, no doubled image, no black letterboxing), the
  selected one visibly larger than its two flankers.
- **Screenshot** showing the Worker and Transport tiles rendering the real faction marker art —
  the SCV/probe/drone blob and the transport coin face — not a solid-colour blob.
- Parking space: a dropped worker reads as a flat faction marker disc; a dropped transport reads
  as a textured coin.
- `npm run prep-assets` is idempotent — re-running produces byte-identical outputs.

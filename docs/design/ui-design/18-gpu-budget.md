*Part of [UI Design — As-Built](../ui-design.md).*


## 18. The asset budget: shipped pixels, WebGL contexts, and keeping the map alive

This app is not one 3D surface. It is one always-on 3D surface — the map — plus a variable number
of small ones that appear and disappear with overlays, each of which is a real WebGL context of its
own. Both of the resources those compete for are bounded by the browser, and neither bound is
visible on a development machine:

| Resource | The bound | Who spends it |
|---|---|---|
| **Live WebGL contexts** | A per-page ceiling (Chromium's own constant; the plan this repo worked to assumed "~8"). Exceeding it does **not** fail the new context — the browser kills the **oldest** existing one | Every `<Canvas>`: the map, the build overlay's parking canvas, the combat battlefield, and one per mini-tile |
| **GPU memory** | Whatever the device has left. Exceeding it also costs a context | Textures, at `width × height × 4` bytes each (plus ~⅓ for mips) regardless of file size |

The oldest context is always the map: `MapViewport.tsx` creates it at boot and never unmounts it.
So both bounds, when reached, have the same symptom — **the board goes blank** — and the same
victim, whatever actually caused the pressure.

Four mechanisms hold the line, and they are independent on purpose: one bounds what is **shipped**
at all (§18.5), one bounds what any one texture costs the **GPU** (§18.1), one bounds how many
**contexts** exist (§18.2), and one **recovers** the map when something spends the budget anyway
(§18.3).

### 18.1 Texture size is capped before upload (`scene/lib/cappedTexture.ts`)

*The runtime backstop, and the last line of defence. [§18.5](#185-assets-are-shipped-at-the-size-their-surface-can-display)
applies the same rule at build time, where it reaches bytes and decode memory as well as GPU
pixels — so in practice this cap now fires only for an asset the build step deliberately ships
larger than one particular surface wants.*

This repo's committed art is scanned at print resolution, and a texture's GPU cost is its pixel
count, not its file size:

| Asset | Source pixels | Uploaded raw | Uploaded capped |
|---|---|---|---|
| `markers/special/worker.png` | 6000 × 9000 | **~216 MB** | ~2.8 MB |
| Order-marker scans (19 assets at 2048²) | 2048 × 2048 | ~17 MB each — and a four-player game loads three per leader, **~200 MB on the map canvas alone** | ~4 MB each |
| A technology / combat / leadership card scan | ~4267 × 4267 | **~73 MB** | ~4 MB |
| A per-leader building or base marker | 1024 × 1024 | ~4 MB | unchanged — already under the cap |

`MAX_TEXTURE_EDGE_PX` is **1024**. Nothing in this app draws a texture above a few hundred CSS
pixels — a marker on the board, a thumbnail in a staging tile, a card lying flat on the parking
surface — so the cap is well above what any surface can show and far below what the sources carry.
Full-resolution art is not wasted: the enlarged-card overlay renders card art as a DOM `<img>`,
which never becomes a texture and is untouched by any of this. **The cap governs the 3D path only.**

Two entry points, because there are two loading idioms:

- `loadCappedTexture(url, onLoad)` — a drop-in for the `new THREE.TextureLoader().load(…)` pair
  every texture call site previously wrote inline. Same callback timing, same ownership (the caller
  still disposes), one behaviour added.
- `capTextureSize(texture)` — for the suspense path, where `useLoader` owns the load and hands back
  a finished, globally-cached texture. Applied where the caller already sets
  `colorSpace`/`anisotropy` on it (`scene/map/tokens/OrderSlots.tsx`). Idempotent, which is what
  makes it safe against `useLoader`'s cache handing the same object to every render.

`textureCapSweep.test.ts` forbids a raw `THREE.TextureLoader` anywhere outside the capping module,
and requires any `useLoader(THREE.TextureLoader, …)` file to call `capTextureSize`. That drift alarm
is the load-bearing part: a new texture load written the obvious way works perfectly on every
desktop it is developed on.

Where no 2D canvas context exists (jsdom, canvas disabled) the source image is returned untouched
and the texture uploads exactly as it did before the module existed — *"could not optimise" must
never become "showed nothing"*, the same degrade rule `canvasBudget.ts` states for its observer.

### 18.2 Context count is capped by admission (`state/webglContextBudget.ts`)

A tile's `<Canvas>` passes **two** gates, and both must say yes:

| Gate | Question | Bounds |
|---|---|---|
| `canvasBudget.ts`'s `useCanvasMountGate` | *Is this tile on screen (or near it)?* | A long list as it scrolls |
| `useTileContextSlot` → `webglContextBudget` | *Is there a context left to spend?* | The absolute count |

The first was there already and is not sufficient alone: it bounds nothing when a dozen tiles are
genuinely visible together, which is exactly the build Inventory's Units page (9 for Terran) and the
combat staging area (14 in the app's own wide fixture).

**A tile refused a slot still renders** — box, label, frame and drag handler are untouched, and only
the `<Canvas>` is withheld. That is the same thing the visibility gate already withholds, and the
same contract: *a tile whose canvas is not mounted is still a working drag source.* The cost of the
cap is a thumbnail without a 3D model, never a missing or dead tile.

Slots are granted first-come. When the budget shrinks, grants are evicted **oldest-first**,
mirroring the browser's own policy — a tile the player scrolled past gives way to one they scrolled
to — and an evicted tile goes to the **front** of the waiting list, so it is re-admitted before
tiles that never held a slot. A tile releases its slot the moment it stops wanting one, including on
unmount, which is what hands every slot back at once when an overlay closes.

**Two capability signals, no device branch.** The repo's standing rule is that nothing keys off "is
this a phone"; the budget keeps it:

1. **`navigator.deviceMemory`**, where the engine reports it — a coarse RAM figure. `≤ 4 GiB` starts
   on the smaller budget (6); anything else, and every engine that never implemented the property
   (all of WebKit), takes the default (12). A capability probe in the same sense
   `navigator.standalone` is one in `platform/mobilePwa.ts`. A nonsense report (`0`, negative,
   `NaN`) is read as *no signal*, never as a very constrained device.
2. **An observed context loss** — the device's own answer, and the authoritative one. It backs the
   budget off below the level that just failed and evicts down to it, converging on a floor of 2
   rather than oscillating. Nothing has to be guessed about the ceiling because the device announces
   it; the cost of learning is one loss, which §18.3 recovers from.

**Deliberately not persisted.** A learned budget in `localStorage` would spare that one loss per
session, at the price of a stored number that goes stale against a different device on the same
origin, a private-mode write that throws, and a value no user can see or clear. The map recovers on
its own; a stale cap that silently blanks tiles forever is the worse failure.

### 18.3 The map recovers (`scene/mapContextRecovery.ts`)

three.js already handles context loss on its own canvas: `WebGLRenderer` calls
`event.preventDefault()` on `webglcontextlost` (without which the context could never be restored at
all) and re-initialises every GL manager on `webglcontextrestored`, after which meshes, textures and
programs re-upload lazily. Nothing here duplicates that.

What three cannot do is make the restore *happen*. A context evicted to make room is only restorable
once there **is** room — so while an overlay holds a dozen tile contexts open, the map's restore may
simply never arrive, and the player is looking at a blank board the whole time. That is a scheduling
problem, not a renderer one, and it is the reported symptom.

The policy, on loss:

1. **Tell the budget** (§18.2), which backs off and evicts tiles — freeing the very contexts the
   restore needs.
2. **Wait `MAP_CONTEXT_RESTORE_GRACE_MS` (1500 ms)** for the browser's own restore. If it arrives,
   nothing else happens: no remount, no re-upload.
3. **Otherwise remount the canvas** (a React `key` bump). The new context is the *youngest* on the
   page, so by the browser's own oldest-first rule it is now the last one that would be evicted
   rather than the first.

Two properties make step 3 safe rather than clever. It **converges**: a remount can itself push the
page over the ceiling and cost a *tile* its context, which is a thumbnail without a model traded for
a visible game board, and each loss also tightens the tile budget. And it is **bounded** —
`MAX_MAP_REMOUNTS` (3) per session — so a device where remounting cannot help degrades to "the map
waits for a freed context" instead of thrashing the GPU in a loop. A remount re-uploads every model
and texture on the board; this is a recovery path, never a routine one.

### 18.4 Per-surface renderer settings

| Surface | `dpr` | `antialias` | `powerPreference` | Why |
|---|---|---|---|---|
| The map (`MapViewport.tsx`) | `[1, 2]` | default (on) | default | The surface a player actually looks at, and there is one of it |
| Mini-tiles (`tileCanvasSettings.ts`) | `[1, 1.5]` | **off** | `low-power` | 60–110 CSS px showing one static model, by the dozen |
| Combat battlefield, build parking canvas | `[1, 2]` | default | default | One each, and full-panel |

The tile settings are the ones that matter, because each saving is paid per context. MSAA allocates
a multisampled colour **and** depth buffer per context — the largest single per-context memory item
— to smooth edges on a thumbnail. A 3× phone would otherwise render a 96 px tile at 288 px square
for no visible gain; capping DPR at 1.5 cuts each tile's framebuffer to roughly a quarter of the 3×
area.

**`frameloop="demand"` on the tiles is deliberately not taken yet**, and the reason is worth
recording because it looks like free money: nine to fourteen canvases each running a 60 fps loop to
redraw a model that never moves is the largest remaining waste on this surface. The blocker is that
several model components mutate `material.map` from an async texture callback with **no React state
change** — `hud/build/buildModels.tsx`'s `PackedMarker` is the clearest case — and under `demand`
nothing would repaint after that mutation: the tile would show its untextured fallback forever. The
prerequisite is an `invalidate()` at each of those call sites, audited one by one. A change worth
making; not one to make blind on a surface whose failure mode is silent.


### 18.5 Assets are shipped at the size their surface can display

§18.1 caps what reaches the **GPU**. It does nothing about what crosses the network or what the
browser decodes — a 4 MB card scan still costs 4 MB of transfer and a full-size bitmap in memory
before a single pixel is capped. That half is `scripts/prep-derivatives.mjs`, driven by
`src/assets/assetBudgets.ts`.

**The starting position.** `public/assets` is 893 MB across 795 files, and 722 MB of it is card
scans committed at print resolution (~1350 × 2100). One file per card, used at every size the app
has: a 40 px seat card, a 68 px draw-pile sliver, a ~100 px hand card, a 480 px enlarged view.

**The rule is the same one §18.1 states, applied to bytes:** never ship more pixels than the surface
can show. Each budget is `max CSS px the family is ever drawn at × the DPR ceiling`, which makes "no
visible quality loss" arithmetic rather than a judgement — the image still supplies at least one
source pixel per physical screen pixel.

**The counterintuitive part, and it is load-bearing: the card scans are not oversized for the
surface they exist for.** The largest a card is ever drawn is **480 CSS px wide** — a hard clamp
(`hud/common/cardEnlargeAnchor.ts`'s `MAX_WIDTH_PX`), the largest of the five enlarge paths:

| Device | Largest card, CSS px | × DPR | Device px needed |
|---|---|---|---|
| Desktop, 2× | 480 (the clamp) | 2 | **960** |
| Tablet, 2× | ~428 (height-bound at 1024×768) | 2 | 856 |
| Phone, 3× | ~212 (height-bound at 852×393, landscape-locked) | 3 | 636 |

So a single downscale buys little without eating the margin: 1024 is a 1.74× reduction, 1280 is
1.11×, and anything under ~960 is a visible regression on the one surface the scans are for. **The
waste is entirely in the small surfaces**, which is why cards get both a 1024w primary *and*
`@256w`/`@512w` variants.

**The browser picks, not the app.** `hud/common/cardSrcSet.ts` emits a `srcset` of `w` descriptors
plus a `sizes` equal to the element's own rendered width — which `<Card>`/`<CardBack>` know exactly,
because it is already a prop. The browser multiplies by its own device-pixel ratio and takes the
smallest candidate that covers it:

| Surface | Rendered | 1× desktop | 2× desktop | 3× phone |
|---|---|---|---|---|
| Seat card / draw pile | 40–68 px | 256 | 256 | 256 |
| Hand card | ~100 px | 256 | 256 | 512 |
| Leadership preview | 110–230 px | 256 | 512 | 1024 |
| Enlarged card | up to 480 px | 512 | 1024 | 1024 |

No device branch, no DPR read, no breakpoint — and it also covers cases no table enumerates (a 1.5×
Windows laptop, a browser weighing the network) and re-decides on zoom or a move between monitors.
The primary is always a candidate, which is what keeps the desktop enlarge at full quality.
`srcSetFor` returns nothing for anything that is not a card asset, so a placeholder, a data URI or an
art override outside `/assets/cards` renders with a plain `src` exactly as before.

**Two rules the generator follows, both learned from its own first output:**

- **Never upscale.** An asset under its budget is not blown up to it.
- **Never re-encode an image that already fits.** The first cut re-encoded unconditionally and both
  failure modes appeared at once: the PNG backdrops got *larger* (38 → 48 MB — sharp's encoder is
  not the one that produced them, and re-encoding lossless data can only add bytes), and the
  1024-square markers got *smaller*, which is worse — a second generation of lossy compression
  applied to an image nothing asked to change.

**Results, per family:**

| Family | Before | After | Why |
|---|---|---|---|
| `cards/combat` | 269 MB | 94 MB | 1024w primary + variants |
| `cards/technology` | 198 MB | 90 MB | ” |
| `cards/leadership` | 110 MB | 38 MB | ” |
| `resources/cards` | 66 MB | 41 MB | ” |
| `markers/orders` | 17 MB | 3 MB | 2048² → 1024, **provably identical output** — §18.1 already downscaled them to 1024 at load |
| `markers/special` | 19 MB | 1 MB | `worker.png`, 6000 × 9000, drawn at 60 px |
| `combat/backdrops` | 38 MB | 38 MB | untouched — already smaller than the viewport (§18.4) |
| `planets` | 4 MB | 4 MB | untouched — a planet is wider than the viewport at max zoom |
| **Total** | **893 MB** | **415 MB** | variants included |

A phone's hand of eight cards goes from ~14 MB to ~0.2 MB.

### 18.6 Why the originals are never touched

`public/assets` stays the pristine, print-resolution archive. The derived tree is built beside it
(`public-derived/`, gitignored) and `vite.config.ts` points `publicDir` there, so the dev server and
the production build serve identical files under the same `/assets/...` URLs — a size defect cannot
hide until deploy. Three reasons, each sufficient on its own:

1. **A lossy resize is not reversible**, and although the committed art is derived from a separate
   ~4 GB assets repo, this is the only copy this repo has.
2. **Crop rectangles are measured in the source files' own pixel space** —
   `hud/left/playerCardArt.ts`'s `WORKER_ICON_CROP` against 6000 × 9000,
   `hud/build/moduleBaseFrontCrop.ts`'s `sourceHeight`. `prep-assets.mjs` reads them at their
   committed size to *produce* cropped outputs; resizing under them would silently mis-crop.
3. **`.git` is already 908 MB.** Rewriting ~700 binaries would add the new blobs while orphaning the
   old ones.

`predev` and `prebuild` regenerate the tree; a file is rebuilt when it is missing, older than its
source, or older than the script or the budget table, so a cold run (CI, Docker) does everything in
~66 s parallel across cores and a warm run is seconds. The Docker context excludes the derived tree
so the image always builds it from the committed originals.

### 18.7 What the tests prove, and what they cannot

| Instrument | What it pins |
|---|---|
| `state/webglContextBudget.test.ts` | The admission/eviction/back-off state machine as arithmetic — the real scenarios (the Terran Units page, the Android sequence), that a loss tightens and converges rather than oscillating, and that no tile is ever dropped from the books |
| `hud/common/staging/useTileContextSlot.test.tsx` | The React wiring: a tile asks only while it wants one, releases on unmount as well as on scrolling out, and the granted count cannot drift upward across repeated mounts |
| `scene/lib/cappedTexture.test.ts` | `cappedSize` against this repo's real asset dimensions (including the MB figures above), and the degrade path where no 2D context exists |
| `scene/lib/textureCapSweep.test.ts` | The drift alarm: no raw `THREE.TextureLoader` outside the capping module, and every `useLoader(THREE.TextureLoader, …)` file calls `capTextureSize` |
| `scene/mapContextRecovery.test.tsx` | The decision as a pure function, then the hook driven by real `webglcontextlost`/`webglcontextrestored` events: the budget is told, a browser restore is honoured with no remount, a restore that never comes is answered with one, and the remount cap holds |
| `hud/common/staging/tileCanvasSettings.test.ts` | The values, and that `StagingTile` really passes them and really consults **both** gates |
| `assets/assetBudgets.test.ts` | The table's arithmetic, and then **every raster in `public/assets` measured with sharp** — each budget against the file it governs, that the backdrop budget is a no-op for every committed backdrop, and a pinned list of which families the budget actually shrinks, so a budget edit that starts shrinking a new one has to come and say so |
| `hud/common/cardSrcSet.test.ts` | The candidate list names exactly the widths the generator writes (shared table, so they cannot drift), the primary is always offered, and a non-card image gets *no* attributes rather than a guessed set |

**None of this is device-verified**, consistent with [§10](./10-known-limitations.md)'s standing
caveat. jsdom implements no WebGL at all: no test anywhere can create a context, lose one, measure a
framebuffer, or observe GPU memory — and it implements no `srcset` resolution either, so which
candidate a browser actually fetches is asserted nowhere. Nor can any test *look at a picture*: the
quality guarantee in §18.6 is arithmetic (the shipped image still supplies at least one source pixel
per physical screen pixel at the surface's own maximum size), not perceptual. The MB figures are arithmetic over measured source dimensions;
the loss handling is driven by dispatching the events a browser dispatches, which pins the app's
*answer* to that input rather than the browser's behaviour. The per-engine claims here are
statements about the engines, and they belong in the same unverified column as the rest of §10's
touch table until M12 runs on real hardware.

---

[← 17 · Platform input](./17-platform-input.md) · [Overview](../ui-design.md)

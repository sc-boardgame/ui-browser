*Part of [UI Design — As-Built](../ui-design.md).*


## 18. The GPU budget: WebGL contexts, texture size, and keeping the map alive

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

Three mechanisms hold the line, and they are independent on purpose: one stops the app spending too
much memory per context, one stops it opening too many, and one gets the map back when something
spends the budget anyway.

### 18.1 Texture size is capped before upload (`scene/lib/cappedTexture.ts`)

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

### 18.5 What the tests prove, and what they cannot

| Instrument | What it pins |
|---|---|
| `state/webglContextBudget.test.ts` | The admission/eviction/back-off state machine as arithmetic — the real scenarios (the Terran Units page, the Android sequence), that a loss tightens and converges rather than oscillating, and that no tile is ever dropped from the books |
| `hud/common/staging/useTileContextSlot.test.tsx` | The React wiring: a tile asks only while it wants one, releases on unmount as well as on scrolling out, and the granted count cannot drift upward across repeated mounts |
| `scene/lib/cappedTexture.test.ts` | `cappedSize` against this repo's real asset dimensions (including the MB figures above), and the degrade path where no 2D context exists |
| `scene/lib/textureCapSweep.test.ts` | The drift alarm: no raw `THREE.TextureLoader` outside the capping module, and every `useLoader(THREE.TextureLoader, …)` file calls `capTextureSize` |
| `scene/mapContextRecovery.test.tsx` | The decision as a pure function, then the hook driven by real `webglcontextlost`/`webglcontextrestored` events: the budget is told, a browser restore is honoured with no remount, a restore that never comes is answered with one, and the remount cap holds |
| `hud/common/staging/tileCanvasSettings.test.ts` | The values, and that `StagingTile` really passes them and really consults **both** gates |

**None of this is device-verified**, consistent with [§10](./10-known-limitations.md)'s standing
caveat. jsdom implements no WebGL at all: no test anywhere can create a context, lose one, measure a
framebuffer, or observe GPU memory. The MB figures are arithmetic over measured source dimensions;
the loss handling is driven by dispatching the events a browser dispatches, which pins the app's
*answer* to that input rather than the browser's behaviour. The per-engine claims here are
statements about the engines, and they belong in the same unverified column as the rest of §10's
touch table until M12 runs on real hardware.

---

[← 17 · Platform input](./17-platform-input.md) · [Overview](../ui-design.md)

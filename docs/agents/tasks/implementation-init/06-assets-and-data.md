# 06 — Assets & Mock Data

## 1. Asset policy

Only the asset sets listed below may be used this iteration. Everything else (faction logos, unit
portraits, module/resource icons, conquest chips, dice, UI chrome) is a **placeholder**
([`05`](./05-component-specs.md)). Proper art for those is coming in a future iteration and is explicitly
out of scope now.

| #              | Set                  | Source path (repo root)                                                   | Files                                                                   | Native size                                                     | Category                                                                                                                                     | Use                                                                                                                          |
| -------------- | -------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| A              | **Combat cards**     | `assets/main/terran/arcturusmengsk/cards/combat/`                         | `0.jpg`–`20.jpg` (21)                                                   | **1354×2089**, JPG, ~3.5–4.4 MB each                            | High-quality independent files                                                                                                               | Card hand faces, discard top ([`05`](./05-component-specs.md) §2.6–2.7)                                                      |
| B              | **Card back**        | `assets/main/terran/arcturusmengsk/cards/genericcardbg.jpg`               | 1                                                                       | **1356×2095**, JPG, ~4 MB                                       | High-quality independent file                                                                                                                | Card back for draw pile & collapsed hand                                                                                     |
| C              | **Planet markers**   | `assets/main/shared/marker/planetary/planets/`                            | 18 `*.jpg` + `typhon.png`                                               | **1024×1024** square JPG ~200 KB (typhon.png 1618×1408, 5.3 MB) | 2D texture → 3D model                                                                                                                        | Planet face texture mapped onto a World `.obj` ([`04`](./04-main-viewport.md) §6.1)                                          |
| D              | **World models**     | `assets/main/shared/models/World*.obj`                                    | `WorldUL/UR/UD/LR/ULR/ULD/ULRD/…`                                       | Blender OBJ, Y-up, ~0.2 tall                                    | 3D geometry                                                                                                                                  | The 3D "marker" body the planet texture maps onto ([`04`](./04-main-viewport.md) §6.1, [`02`](./02-tech-architecture.md) §4) |
| E              | **Event-card sheet** | `assets/main/shared/cards/event/eventcardsfront.jpg` (+ `eventbg1–3.png`) | 1 sheet (**5000×4900**), 45 cards, ~2 MB                                | Sprite sheet → cut                                              | Event-cards-in-play — slice **1–2 example cards** ([`05`](./05-component-specs.md) §2.5)                                                     |
| F _(optional)_ | **Token models**     | `assets/main/shared/models/*.obj`                                         | `hexagon`, `square`, `Trapezoid`, `Conquest`, `DefendToken`, `coin8`, … | Blender OBJ                                                     | Generic marker shapes for order slots / unit groups / conquest markers, _instead of_ primitive geometry ([`05`](./05-component-specs.md) §5) |

> Sets A–E are in scope (E only needs 1–2 sliced example cards — maintainer). F is an optional cohesion
> booster — use it only if the core is done; otherwise primitives are fine. Sets E and F are generic (card art / plain
> geometric shapes), not the deferred faction branding, so they're allowed.

There are **two distinct card-asset categories**, handled differently:

- **High-quality independent files** (A, B): one image per card, intentionally high resolution so cards
  look crisp when enlarged. **Do not do noticeable downscaling** (see §1.2).
- **Sprite-sheet cards** (E, and the resource sheets `assets/main/shared/cards/resources/*.jpg`): many
  cards packed into one lower-quality image; individual cards must be **cut out** (see §1.3).

### 1.1 Where assets live & how to reference them

The repo-root `assets/` folder is **outside** `ui-browser/`; do not point the app at it directly (no Vite
`fs.allow`/alias hacks). **Copy the permitted subset into the project** so the allowed set is explicit and
nothing disallowed leaks in:

- **Recommended:** `ui-browser/public/assets/{cards/combat, cards/back, planets, models, cards/event}/…` —
  served as static files by absolute URL (`/assets/planets/tarsonis.jpg`). Simple and cache-friendly; ideal
  for textures/OBJs loaded by `useTexture`/`useLoader` and for `<img>` cards.
- A small committed copy script (`ui-browser/scripts/prep-assets.mjs`) that copies (and, for the sprite
  sheet, slices — §1.3) from `../assets/...` into `public/assets/...` keeps this reproducible. Document the
  exact commands used.

### 1.2 Cards: preview + hover-enlarge, full quality on demand

Maintainer's card display model ([`05`](./05-component-specs.md) §4.1): **every card shows as a small preview
and enlarges to a full-quality readable view on hover.** The high-quality cards (A, B) must look crisp when
enlarged — so the **enlarged view is the full-res asset**, and cost is managed by loading it on demand, not
by degrading it:

- **Preview vs. enlarged.** The _preview_ is the card at its small in-context size (hand sliver, in-play
  row, discard slot) — it need not be pixel-perfect. The _enlarged_ view (on hover) must be **full
  quality**. Simplest correct implementation: one asset per card, displayed small then scaled up on hover;
  the browser downsamples the preview crisply and shows full detail enlarged. (An optional lighter preview
  copy is allowed to save bytes, but the enlarged view always resolves to the full-res asset.)
- **On-demand loading.** Never eagerly load all 21+ card images. Fetch a card's full-res asset only when it
  becomes visible and/or is hovered/enlarged. Use native `loading="lazy"` **plus** an `IntersectionObserver`
  gate for cards off-viewport or behind the collapsed-hand fold; prefetch on `pointerenter` so the enlarge
  feels instant. Cap concurrent fetches/decodes; `decoding="async"`; a blurred low-res placeholder avoids a
  blank flash while the full image arrives.
- **DOM, not GPU.** Cards are DOM `<img>`/background images, never WebGL textures — no VRAM pressure, only
  network + decode cost.
- **Format conversion is allowed only if visually lossless.** Re-encoding the ~4 MB JPGs to high-quality
  **WebP/AVIF at an imperceptible-difference quality** (typically 30–60% smaller) is encouraged — this is
  _not_ "noticeable downscaling". Keep original pixel dimensions (or reduce only marginally, e.g. ≤ ~1000 px
  wide, if testing shows no perceptible loss at the largest on-screen — i.e. enlarged — size). When in
  doubt, keep it big.
- **Don't ship what you don't show.** Only copy the card files the mock fixtures actually reference.

Net rule: **enlarged quality is non-negotiable; the preview + on-demand loading absorb the file size.** The
`<Card>` component + `useCardImage(id)` hook ([`05`](./05-component-specs.md) §4) centralize preview, enlarge,
and load in one place.

### 1.3 Sprite-sheet cards: cut into usable pieces

`eventcardsfront.jpg` is a **5000×4900 sprite sheet: a 10-column grid, 45 event cards** packed into the
top-left, each card ≈ **500 px wide × ~615 px tall** (rows 1–4 are full, row 5 has 5 cards; the lower ~40%
of the sheet is empty black). Individual cards are extracted by cutting cells from the sheet — the standard
digital-tabletop move (the same idea TableTop Simulator uses for "card sheets").

> **Scope (maintainer):** the prototype only needs **one or two example event cards** shown in the play
> area ([`05`](./05-component-specs.md) §2.5). So you only need to extract those 1–2 indices — no need to slice
> all 45. Still centralize the grid geometry so slicing more later is trivial.

- **Build-time slice (recommended):** a `sharp`/ImageMagick step in `prep-assets.mjs` crops the needed
  cell(s) to individual file(s) (`public/assets/cards/event/<index>.webp`) using a configured grid
  (`cols=10, cellW, cellH`, tuned against the sheet). Downstream code then treats event cards exactly like
  independent card files (they flow through `<Card>` like any other). Cleanest for DOM rendering.
- **Runtime crop (no pre-processing):** show a single card by cropping the sheet at render time —
  - DOM: a fixed-size element with `background-image: url(sheet)` + `background-position`/`background-size`
    computed from the card index (classic CSS sprite technique), or
  - Canvas/WebGL: `ctx.drawImage(sheet, sx, sy, sw, sh, …)` into a per-card canvas, or a three `Texture`
    with `.offset`/`.repeat` set to the card's cell (if ever used in-scene).

Because the sheet is lower quality anyway, either approach is fine. **Provide a single
`eventCardRect(index) → {x,y,w,h}`** helper so the grid geometry is defined once. (Exact cell metrics must
be confirmed by measuring the sheet; the numbers above are close estimates.) The resource sheets
(`resources.jpg`, `resources_depleted.jpg`) follow the same pattern if ever needed.

### 1.4 Planet textures & the black background — see [`04`](./04-main-viewport.md) §6.1

Planet markers are square JPGs with the planet disc inscribed in a **black background**. These are TTS
exports intended to be **mapped onto the World `.obj` models** (set D), which is how the 3D "marker" look
is achieved and how the black background is dealt with. The full technique (OBJ loading, UV/top-face
mapping, and black-background extraction options — geometry crop, luminance/chroma-key shader, or
canvas corner-flood-fill) is specified in [`04`](./04-main-viewport.md) §6.1. Asset-side notes only:

- Planet textures **can be used near-native** (1024²) since they're moderate-weight; optionally reduce to
  512² if profiling shows texture memory matters. Reduce or skip the oversized `typhon.png` (5.3 MB) —
  prefer the uniform square JPGs.
- Set `texture.colorSpace = THREE.SRGBColorSpace`, modest `anisotropy`, dispose on unmount.
- **No existing mapping** ties a planet image to a specific `World*.obj` or to route directions — we author
  that mapping in the mock data (§3): each planet declares its texture **and** its connection directions,
  which select the OBJ variant.

---

## 2. Faction / player model

Factions and their leaders (from the rules + asset directory names — for labels only, no leader art used):

| Race    | Leaders                                  | Placeholder color suggestion |
| ------- | ---------------------------------------- | ---------------------------- |
| Terran  | Jim Raynor, Arcturus Mengsk              | red / orange                 |
| Protoss | Aldaris, Tassadar                        | blue / cyan                  |
| Zerg    | Queen of Blades (Kerrigan), The Overmind | green / purple               |

The prototype's local player is **Arcturus Mengsk** (Terran) to match the mockup and the available combat
cards. Opponents are a mix (e.g. Aldaris, Queen of Blades) to populate the Left rail.

### Player color palette (fixed, per seat)

`['#d64545' (red), '#3f78c9' (blue), '#4caf6b' (green), '#e0b53a' (yellow), '#d98336' (orange), '#8b5cc9' (purple)]`
— assign by seat index; reuse everywhere a player color is needed (badges, conquest chips, unit-group tokens,
base markers). Put this in `src/state/palette.ts`.

---

## 3. Mock data model (TypeScript sketch)

Lives in `src/engine/fixtures/`. These are **hand-authored subsets** shaped like the eventual `PlayerView`

- catalog ([`01`](./01-integration-context.md)). Field names are suggestions; keep them stable and documented.

```ts
// --- ids (opaque; bare scalars per engine convention) ---
type PlayerId = string // leader name, e.g. "arcturusmengsk"
type PlanetId = string
type CardId = number
type UnitDefId = string

// --- catalog subset (static reference) ---
interface Catalog {
  units: Record<UnitDefId, UnitDef> // buildable units (name only for prototype)
  cards: Record<CardId, CardDef> // combat cards: id -> { name, art: '/assets/cards/combat/5.jpg' }
  cardBackArt: string // '/assets/cards/back/genericcardbg.jpg' (shared card back, set B)
  planetsMeta: Record<PlanetId, PlanetMeta>
}
interface UnitDef {
  id: UnitDefId
  name: string /* 'Marine' */
}
interface CardDef {
  id: CardId
  name: string
  art: string
  attack?: number
  defense?: number
}
interface PlanetMeta {
  name: string // 'Tarsonis'
  faceArt: string // '/assets/planets/tarsonis.jpg' (2D texture, set C)
  // model is DERIVED from PlanetState.directions at load time (directions -> World*.obj filename),
  // so it usually need not be stored here; include an override only if a planet needs a specific model.
  modelOverride?: string // e.g. '/assets/models/World with moon.obj'
}

// --- player-view subset (per-player redacted snapshot) ---
interface PlayerView {
  phase: 'PLANNING' | 'EXECUTION' | 'REGROUPING'
  round: number
  localPlayerId: PlayerId
  players: PlayerSummary[] // includes local + opponents
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][] // adjacency for routes
  localPlayer: LocalPlayerState // richer data for the bottom bar
}
interface PlayerSummary {
  id: PlayerId
  name: string
  leader: string // 'Arcturus Mengsk'
  race: 'terran' | 'protoss' | 'zerg'
  colorIndex: number
  conquestPoints: number // maintainer: "conquest", not "siege"
  isActive: boolean // whose turn / priority (red marker)
}
type Direction = 'U' | 'D' | 'L' | 'R' // cardinal route directions (match World*.obj naming)
interface PlanetState {
  id: PlanetId
  pos: { x: number; z: number } // world/map coords (on a coarse grid — see 02 §4)
  directions: Direction[] // which sides have routes; SELECTS the World*.obj variant
  //   e.g. ['U','L','R','D'] -> WorldULRD.obj, ['L','R'] -> WorldLR.obj
  rotationY?: number // optional extra yaw if the chosen model must be spun to
  //   align its routes with neighbor directions
  orderSlots: OrderSlot[] // 0..3
  unitGroups: UnitGroup[] // colored count tokens (draggable)
  base?: { ownerId: PlayerId } // base marker
  conquestMarker?: number // yellow '5' half-circle, optional
}
interface OrderSlot {
  id: string
  ownerId: PlayerId
  kind?: 'mobilize' | 'build' | 'research' | 'unknown'
}
interface UnitGroup {
  id: string
  ownerId: PlayerId
  count: number
}
interface LocalPlayerState {
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: { id: string; value: number }[]
  hand: CardId[] // face-up to the local player (combat-card art)
  eventCardsInPlay: CardId[]
  drawCount: number
  discardCount: number
}
```

### 3.1 Fixture content to author

- **~5–7 planets** on a **coarse grid** (see [`02`](./02-tech-architecture.md) §4) so neighbors sit in cardinal
  directions, roughly echoing the mockup's cluster, plus at least **one planet placed off the initial
  view** to prove panning reaches it. For each planet, set a real marker filename (Tarsonis, Bhekar Ro,
  Vyctor V, Erebus Station, etc.) **and** its `directions` consistent with `connections` (a route to the
  planet on its right ⇒ include `'R'`, and that neighbor includes `'L'`). The `directions` set selects the
  `World*.obj` variant. Author the planet-image ↔ model ↔ directions mapping here — none exists yet.
- **3–4 players**: local = Arcturus Mengsk; 2–3 opponents with varied races/colors and conquest points
  `5/6/7` (matching the mockup). Set one opponent `isActive`.
- **A handful of unit groups** on planets (colored by owner) so there's something draggable.
- **A local hand** of ~5–9 combat cards (`CardId`s resolving to full-quality card art; preview +
  hover-enlarge, collapsed→open per [`05`](./05-component-specs.md) §2.6), **1–2 example event cards in play**
  (sliced from the event sheet), `drawCount: 9` (draw pile shows the card back), some `discardCount`.
- **Buildable units** list (Marine…Battlecruiser), a small module-slot grid (mostly empty), a few resource
  cards with numbers.

Keep fixtures in one place, typed against the model, so the whole UI is data-driven and the eventual real
`PlayerView` drops in with minimal change.

---

## 4. Where colors/tokens are defined (single sources of truth)

- `src/state/palette.ts` — player colors, race→default color.
- `src/scene/constants.ts` — world scale (planet/model radius, grid spacing so route stubs meet), the
  `directions → World*.obj` filename map, camera angle/FOV/zoom bounds.
- `src/index.css` (or `src/hud/tokens.css`) — layout vars + chrome colors ([`03`](./03-layout-system.md) §1, §5).

No magic numbers scattered in components — pull from these.

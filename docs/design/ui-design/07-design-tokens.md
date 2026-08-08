*Part of [UI Design — As-Built](../ui-design.md).*


## 7. Design tokens & visual language

| Category | Values | Source |
|---|---|---|
| Chrome background | `#0b0e14` → `#12151d` gradient/alt | `index.css` `--chrome-bg[-alt]`, `scene/constants.ts` `CHROME_BG[_ALT]` |
| Accent / play boundary | `#3ad0b0` (cyan-green) | `--panel-accent`, `PANEL_ACCENT`, `PLAY_BOUNDARY_COLOR` |
| Space background | `#05060a` | `SPACE_BACKGROUND` (Canvas clear color) |
| Player palette | red/blue/green/yellow/orange/purple, listed above — **as of the unit-models/faction-colors branch, assigned by FACTION (the leader slug parsed from `PlayerSummary.heroArt`), not by `colorIndex`/seat** — see §6's faction registry | `state/palette.ts` (raw values), `state/factions.ts` (faction assignment) |
| Faction accent (HUD) | `--faction-accent`, defaults to `var(--panel-accent)` | `index.css`, set at runtime by `hud/useFactionTheme.ts` from `factionAccentColor(players, localPlayerId)` (`state/factionTheme.ts`) — see the note below the faction-color table |
| Radii | `2px` (sm), `6px` (md) | `--radius-sm/-md` |
| Spacing | `4px`, `8px` steps | `--space-1/-2` |
| Card aspect | `2089/1354 ≈ 1.543` | `hud/common/cardGeometry.ts` `CARD_ASPECT` (shared by every card size everywhere) |

### Faction → color (`src/state/factions.ts`)

| Faction | Leader slug (`heroArt` basename) | Color |
|---|---|---|
| RAYNOR | `jimraynor` | `#3f78c9` (blue) |
| MENGSK | `arcturusmengsk` | `#d64545` (red) |
| KERRIGAN | `queenofblades` | `#8b5cc9` (purple) |
| OVERMIND | `theovermind` | `#4caf6b` (green) |
| ALDARIS | `aldaris` | `#d98336` (orange) |
| TASSADAR | `tassadar` | `#e0b53a` (yellow) |

These are exactly the six `PLAYER_COLORS` values, reassigned from seat order to faction identity
(§6). HUD accents (the `PlayBoundary` frame, `TopBar`'s active-phase highlight,
`PlayerOverviewCard`'s active-player indicator, a `FactionPanel` accent edge) follow the **local**
player's faction via `--faction-accent`; console/card/resource chrome deliberately stayed cyan
(`--panel-accent`).

### Placeholder-vs-real-asset policy, as actually built

| Set | Real asset | Files present |
|---|---|---|
| A — Combat cards | **Real** | `public/assets/cards/combat/0.jpg`…`6.jpg` (7 of the 21 available — only what fixtures reference) |
| B — Card back | **Real** | `public/assets/cards/back/genericcardbg.jpg` |
| C — Planet markers | **Real** | `public/assets/planets/{erebusstation,vyctorv,tarsonis,bhekarro}.jpg` — the 4-planet Iteration 2 cluster (down from 7 in Iteration 1, see §6); source filenames encode direction/areaCount (`planetManifest.ts`) but are copied to these stable public names |
| D — World models | **Real** | `public/assets/models/{WorldLR,WorldLRD,WorldULD,WorldUD}.obj` — the 4 direction-combos the current fixtures resolve to (Iteration 2 dropped `WorldUR.obj`, added `WorldULD.obj`/`WorldUD.obj`), not the full permitted set |
| E — Event cards | **Real (individual files, iter. 2)** | `public/assets/cards/event/{101,102,103}.jpg` — 3 high-quality phase-sorted cards, copied as-is; **the old sprite-sheet-slicing pipeline (set E in Iteration 1) is retired** — see §5's event-card note. `eventCardGrid.ts` remains in the tree, unused |
| F — Token OBJs | **Real, as of the unit-models branch** | `hexagon.obj` (order markers, since Iteration 2.1) plus `public/assets/models/units/*.obj` (35 per-race unit models — see the "Unit models" row below); no longer "not used" |
| Unit models (unit-models branch) | **Real** | `public/assets/models/units/*.obj` — 35 per-race models (12 terran, 11 protoss, 12 zerg — see `scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`), copied by `scripts/prep-assets.mjs`'s `UNIT_MODEL_FILES`; each unit-group token renders its own unit's model (fallback: the owner's race-representative marine/zealot/zergling), painted solid in the owner's faction color — no textures, since the source OBJs ship none |
| Z-axis markers (iter. 2) | **Real (textured)** | `public/assets/z-axis/yellow.jpg` (1024², no alpha) — the only color shipped; see §4.4 |
| Resource cards + headers (iter. 2) | **Real** | `public/assets/resources/{header-crystal.png, header-gas.png, bhekarro-{1,2,3}.jpg, vyctorv-1.jpg, tarsonis-{1,2}.jpg}` — renamed on copy from spaced source filenames (e.g. `Bhekar Ro 1.jpg` → `bhekarro-1.jpg`). `header-crystal.png`/`header-gas.png` (592×208 / 592×223, `catalog.resourceHeaders.crystal`/`.gas`) were copied and dimension-tested since Iteration 2 for the since-retired `ResourceCards.tsx`, then had no live consumer once Iteration 3's `ResourceSummaryPanel` replaced it — **Iteration 3.1 (item 6B) wires them into `<ResourceModal>`** as the default-resource column headers, so they're actually rendered again, with no new asset files added |
| Worker/resource-summary blanks (iter. 3) | **Real** | `public/assets/resources/workerpool.png` (1415×501, RGBA — one image, both labelled halves), `resources/crystal-blank.png` (592×208, RGBA), `resources/gas-blank.png` (592×223, RGBA) — backgrounds for the compact `ResourceSummaryPanel`'s worker-pool strip and crystal/gas fields; measured dimensions asserted in `scripts/assetDimensions.test.ts`'s `worker/resource blanks` block |
| Worker symbol (iter. 3) | **Real, oversized source** | `public/assets/markers/special/worker.png` — copied from the Arcturus Terran marker set (race-generic for this prototype) but shipped at its full **6000×9000px / ~17MB** source resolution even though it's only ever drawn as a small icon (compact panel + draggable modal token); see [§10](./10-known-limitations.md) for the follow-up note |
| Build-modal raw marker scans (build-modal task, corrected Iteration 4) | **Real** | `public/assets/markers/workers/<leader>.jpg` (1024², one irregular faction-colored marker blob + a small faction-color swatch), `public/assets/markers/special/transport/<leader>.jpg` (672×280, two round coin faces side by side), `public/assets/markers/buildings/<leader>/<file>.jpg` (1024² for every leader **except** `arcturusmengsk/barracks2.jpg`, 4267² — a colour bar + two stacked trapezoid faces, front + back) — all six leaders, verified full-quality progressive JPEGs. These were long documented in this codebase as git-lfs placeholders that "won't decode"; **that was never true** — see [§10](./10-known-limitations.md) and [`08-deviations.md`](./08-deviations.md) |
| Build-modal PROCESSED icons (Iteration 4, item 2/3, NEW) | **Real, processed** | Three families derived from the raw scans above by `scripts/buildArtCrop.mjs` (offline, `sharp`), background-keyed to alpha, copied BESIDE the raw originals (never replacing them): `markers/workers/<leader>-icon.png` (trimmed, resized to fit 256×256 — e.g. `jimraynor-icon.png` is 256×251), `markers/special/transport/<leader>-icon.png` (the coin's LEFT face only, resized to fit 256×256 — e.g. `jimraynor-icon.png` is 256×213), `markers/buildings/<leader>/<stem>-front.png` (colour bar dropped, back face cropped away, resized to fit 512×512 — e.g. `jimraynor/barracks2-front.png` is 512×232). Dimension/alpha/aspect-ratio assertions (`aspect > 1.4` for building fronts — the regression guard against "not actually cropped") live in `scripts/assetDimensions.test.ts`; see [`06-data-contracts.md`](./06-data-contracts.md) and [`13-build-modal.md`](./13-build-modal.md) §13.7 for the source→public path table |
| Hero/faction logos (iter. 2) | **Real** | `public/assets/heroes/{arcturusmengsk,aldaris,queenofblades,jimraynor}.png` — near-square but wildly different native resolutions (382²–1126² px); rendered via `<FactionBadge imageSrc>` (`object-fit: contain`) |
| Route-marker placeholder (iter. 3) | **`[PLACEHOLDER]`, by design** | No art added — `RouteMarkerToken` is a neutral primitive mesh (`ROUTE_MARKER_COLOR = '#c9d1dc'`, a thin hex prism), matching the plan's explicit "no real art this iteration" scope for the snappable placeholder marker |
| Everything else | **`[PLACEHOLDER]`** | Module slots, active-player indicator, menu popover, icon stubs — still CSS/geometry/text, explicitly commented `[PLACEHOLDER]` at each component. (Faction badges and resource cards moved from this row to real-asset rows above in Iteration 2; the old conquest-chip placeholder is gone, replaced by the real textured z-axis marker. Iteration 3's `ResourceSummaryPanel` used to render one explicit `[PLACEHOLDER]` module-slot stub as its leading element, mirroring — not replacing — the real `<ModuleSlots>` in `BottomBar`; **Iteration 3.1 (item 1) removed that duplicate stub entirely** — the panel is now just its four resource fields. **Unit-models branch**: on-map unit-group tokens moved from this row to the real-asset "Unit models" row above — unit *portraits* elsewhere in the HUD, if any, are unaffected by this branch.) |

### New design tokens (Iteration 3)

| Category | Values | Source |
|---|---|---|
| Modal placement/size | `--modal-inset: 16px`, `--modal-w: 25vw`, `--modal-h: 80vh` | `index.css`, consumed by `src/hud/common/Modal.css`'s default (far-left/far-top) placement |
| Resource accent colors | `--resource-crystal-accent: #35c7e6` (blue), `--resource-gas-accent: #3fbf5a` (green), `--worker-count-accent: #f0902a` | `index.css`, consumed by `ResourceSummary.css`'s per-type value-number coloring |
| Hand shift | `--hand-shift-left: 28px` | `index.css`, applied as `margin-right` on `.hud-hand` in `BottomBar.css` (D2 — keeps the hover-widened fan clear of `<DrawDiscardPiles>`) |

### New design tokens (Iteration 3.1)

| Category | Values | Source |
|---|---|---|
| Worker icon size | `--worker-icon-size: 52px` (compact panel, was a 26px inline literal), `--worker-icon-size-detail: 60px` (modal, was a 30px inline literal) | `index.css`, consumed by `ResourceSummary.css`'s `.resource-summary__worker-icon` and `ResourceModal.css`'s `.resource-modal__worker-icon` respectively — items 2/6A, doubled after the worker symbol read too small in both contexts; two separate tokens since the two contexts render at different overall scales |

### New design tokens (Iteration 6)

| Category | Values | Source |
|---|---|---|
| Bar-aware modal bottom edge (Stream D) | `--hud-safe-bottom: calc(var(--bottom-h) + 8px)` (bar height + a small breathing gap) | `index.css`, consumed by `hud/build/buildLayout.ts`'s `BUILDING_PLACEMENT`/`RESOURCE_BUILD_PLACEMENT` (`bottom: var(--hud-safe-bottom); height: auto`) and by `index.css`'s own bar-aware `--modal-h` (docs `.../iteration6/06-build-resource-modal-fixes.md` §2.2) — the one shared var so the two fixed side panels and the standalone-modal default can't drift apart, and a future change to `--bottom-h` propagates automatically. Deliberately **not** applied to `STAGING_PLACEMENT` (the Staging modal) — see [`13-build-modal.md`](./13-build-modal.md) §13.13 |
| Confirm-modal danger accent (Stream G) | `--confirm-danger: #e6453a` | `index.css`, consumed by `src/hud/common/ConfirmModal.css`'s `.hud-modal--confirm` (the "red, dotted border, immediately grasping attention" destructive-confirmation treatment, docs .../iteration6/09-confirm-modal.md §4). Intended to be reused by doc 08's (future) entity-hover affordance for a destroyable unit/base/transport, so the two read as one action |

### New design tokens (Iteration 13)

Iteration 13 made the app work on a phone. Its governing rule was **"a phone gets the same UI,
smaller; when smaller is not enough, it scrolls; it is never a different UI"** — so it introduced no
breakpoint, no device branch, and no mobile-only token. Everything below is capability-gated
(`env()`, `pointerType`, `@media (hover: …)`, a finger count) and therefore also correct on a
hybrid touchscreen laptop.

**The load-bearing property of this whole set: at any viewport ≥ 1280×720, `--ui-scale` is exactly
`1`, every `calc(Npx * 1)` resolves to `Npx`, and nothing on desktop moves by a pixel.** That is
what makes iteration 13 a fit change rather than a restyle, and every fit milestone carries a
`@1280`/`@1920` regression assertion to hold it.

| Category | Values | Source |
|---|---|---|
| Global UI scale | `--ui-scale: 1` (static default), resolved at runtime to `min(1, max(0.5, min(vw/1280, vh/720)))` | `index.css` declares the static `1` so a non-app context — or the very first paint — is the desktop layout. The real value is written twice, in order: a **synchronous inline `<head>` script in `index.html`** (before first paint and before any module loads — a React effect runs after first commit, so without it a phone paints the desktop layout and reflows), then `src/hud/UiScale.tsx`'s render-nothing effect on every later resize/`orientationchange`/`visualViewport` resize, debounced ~100 ms. `src/state/uiScale.ts`'s pure `computeUiScale` is the source of truth; the inline script is a deliberate duplicate **pinned against it by `uiScale.test.ts`**, which reads `index.html`'s literal text |
| Font scale | `--ui-font-scale: max(0.85, var(--ui-scale))` | `index.css`. Geometry may halve; 11px text may not become 5.5px. Text that is scaled at all multiplies by *this*, never `--ui-scale`. Most text in this app is already at its floor, so the default is to leave font sizes alone — the token exists so the decision is expressible, not because every rule needs it |
| Safe-area insets | `--safe-top`/`--safe-bottom`/`--safe-left`/`--safe-right: env(safe-area-inset-*, 0px)` | `index.css`. Requires `viewport-fit=cover` in `index.html`'s viewport meta, without which `env()` returns `0px` on a notched iPhone and the whole mechanism is dead code. Consumed **additively** by the edge-anchored surfaces (`TopBar`, `BottomBar`, `LeftRail`, `PlayBoundary`), so they resolve identically on any non-notched device. Landscape on iPhone puts a ~44px inset on the notch side — exactly where the LeftRail lives in one of the two landscape orientations |
| Scaled layout tokens | `--rail-w: clamp(calc(140px * var(--ui-scale)), 12.5vw, calc(220px * var(--ui-scale)))`; `--bottom-h` and `--topbar-h` likewise; `--hud-gap: calc(8px * var(--ui-scale))`; `--space-1`/`--space-2` likewise | `index.css`. **Only the fixed px terms scale; the proportional `vw`/`vh` terms are untouched** — that split is the entire retune. The pre-iteration-13 floors (`--rail-w` never below 140px, `--bottom-h` never below 120px) were desktop floors that predate phones being considered; they consumed ~36% of a portrait phone's width. After scaling that drops to ~17.8%. ⚠️ One non-obvious result: at 393×852 `--bottom-h` binds on the scaled **maximum** (100px), not the scaled minimum, because `16.5vh` of an 852px-tall phone is 140.6px |
| Bar-aware anchors, amended | `--hud-safe-bottom: calc(var(--bottom-h) + var(--safe-bottom) + 8px)`; `--hud-safe-top: calc(var(--topbar-h) + var(--safe-top) + 8px)` | `index.css`. The Iteration 6 row above gave `--hud-safe-bottom` as `calc(var(--bottom-h) + 8px)`; iteration 13 added the inset term. **This token is deliberately the single propagation point** — one line reaches `buildLayout.ts`'s placement constants, `--modal-h` and `CommandsArea`, which is why the inset belongs here rather than in each consumer. Omitting it cleared the bar height but not the notch, on four surfaces at once, invisibly to every test |
| Fit-corrected widths | `--modal-w: min(92vw, max(calc(258px * var(--ui-scale)), 25vw))`; `--console-panel-w: min(480px, max(320px, 34vw), 92vw)`; `--console-panel-h: min(620px, max(calc(280px * var(--ui-scale)), 70vh), 88dvh, calc(100dvh - var(--topbar-h) - var(--safe-top) - var(--hud-gap) - var(--hud-safe-bottom)))` | `index.css`. `min(fixed, proportional)` is a **desktop cap** — it stops a panel getting silly-wide on a 4K screen. On a phone the proportional term is the smaller one, so the cap silently became a floor-less shrink (`min(480px, 34vw)` = 133px at 393px wide). The corrected shape `min(<desktop cap>, max(<content minimum>, <proportional>), 92vw)` preserves the desktop value exactly while giving the phone a real floor. **Whether the floor itself takes `--ui-scale` depends on the surface, not on symmetry** — the deciding question is "do this surface's contents scale, or do they clip?". `--modal-w`'s does (the resource modal's contents scale) and `--console-panel-h`'s does (a minimum height with no fixed-px content behind it, corrected after a live device report where the unscaled `280px` pushed the panel 5.6px under the bottom bar at 740x360). `--console-panel-w`'s floor deliberately does NOT: the console's chrome is fixed 10/11/12px and clips rather than reflowing, so a scaled 160px frame at `--ui-scale: 0.5` cuts the Overview tab off entirely — chrome that does not fit is made to SCROLL instead (`.console-connect`/`.console-tabbar`, `overflow-x: auto` + `touch-action: pan-x`). `--console-panel-h`'s fourth term is the one that actually keeps the panel on a phone screen: the first three are proportions of the viewport and none knew the bottom bar existed, so with an address bar showing (`dvh` < `vh`) the panel went through the bar by up to 48px; the fourth is an `--modal-h`-shaped fill to `--hud-safe-bottom`, inert on desktop. `modalWidths.test.ts` pins the desktop identity, that non-binding, and the resulting box's fit on both axes at six viewports in both `dvh` models |
| `dvh` for fills only | `#app-root` `height: 100vh; height: 100dvh`; `--modal-h: calc(100dvh - …)`; `COMBAT_PLACEMENT.height: '100dvh'`; `LeftRail`/`ConsolePanel` likewise | The rule: **`dvh` for anything that must reach the bottom edge, `vh` for anything that is a proportion.** `100vh` is the *large* viewport height (address bar hidden), so a `position: fixed; bottom: 0` bar sits below the fold while the bar is showing — and `overflow: hidden` prevents scrolling to it. The proportional terms (`--bottom-h`'s `16.5vh`, the four combat band heights) stay `vh` **deliberately**: making them dynamic would resize every band as the address bar slides, re-deriving the combat camera's projection *mid-drag*, and the drag's hit test is that projection's exact inverse. Pinned by a grep test |

---

[← 6 · Data & contracts](./06-data-contracts.md) · [Overview](../ui-design.md) · [8 · Deviations from the original plan →](./08-deviations.md)

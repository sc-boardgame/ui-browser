*Part of [UI Design — As-Built](../ui-design.md).*


## 7. Design tokens & visual language

| Category | Values | Source |
|---|---|---|
| Chrome background | `#0b0e14` → `#12151d` gradient/alt | `index.css` `--chrome-bg[-alt]`, `scene/constants.ts` `CHROME_BG[_ALT]` |
| Accent / play boundary | `#3ad0b0` (cyan-green) | `--panel-accent`, `PANEL_ACCENT`, `PLAY_BOUNDARY_COLOR` |
| Space background | `#05060a` | `SPACE_BACKGROUND` (Canvas clear color) |
| Player palette | red/blue/green/yellow/orange/purple, listed above | `state/palette.ts` |
| Radii | `2px` (sm), `6px` (md) | `--radius-sm/-md` |
| Spacing | `4px`, `8px` steps | `--space-1/-2` |
| Card aspect | `2089/1354 ≈ 1.543` | `hud/common/cardGeometry.ts` `CARD_ASPECT` (shared by every card size everywhere) |

### Placeholder-vs-real-asset policy, as actually built

| Set | Real asset | Files present |
|---|---|---|
| A — Combat cards | **Real** | `public/assets/cards/combat/0.jpg`…`6.jpg` (7 of the 21 available — only what fixtures reference) |
| B — Card back | **Real** | `public/assets/cards/back/genericcardbg.jpg` |
| C — Planet markers | **Real** | `public/assets/planets/{erebusstation,vyctorv,tarsonis,bhekarro}.jpg` — the 4-planet Iteration 2 cluster (down from 7 in Iteration 1, see §6); source filenames encode direction/areaCount (`planetManifest.ts`) but are copied to these stable public names |
| D — World models | **Real** | `public/assets/models/{WorldLR,WorldLRD,WorldULD,WorldUD}.obj` — the 4 direction-combos the current fixtures resolve to (Iteration 2 dropped `WorldUR.obj`, added `WorldULD.obj`/`WorldUD.obj`), not the full permitted set |
| E — Event cards | **Real (individual files, iter. 2)** | `public/assets/cards/event/{101,102,103}.jpg` — 3 high-quality phase-sorted cards, copied as-is; **the old sprite-sheet-slicing pipeline (set E in Iteration 1) is retired** — see §5's event-card note. `eventCardGrid.ts` remains in the tree, unused |
| F — Token OBJs | **Not used** | No files copied; every planet attachment is a primitive mesh (see §4.4) |
| Z-axis markers (iter. 2) | **Real (textured)** | `public/assets/z-axis/yellow.jpg` (1024², no alpha) — the only color shipped; see §4.4 |
| Resource cards + headers (iter. 2) | **Real** | `public/assets/resources/{header-crystal.png, header-gas.png, bhekarro-{1,2,3}.jpg, vyctorv-1.jpg, tarsonis-{1,2}.jpg}` — renamed on copy from spaced source filenames (e.g. `Bhekar Ro 1.jpg` → `bhekarro-1.jpg`). `header-crystal.png`/`header-gas.png` (592×208 / 592×223, `catalog.resourceHeaders.crystal`/`.gas`) were copied and dimension-tested since Iteration 2 for the since-retired `ResourceCards.tsx`, then had no live consumer once Iteration 3's `ResourceSummaryPanel` replaced it — **Iteration 3.1 (item 6B) wires them into `<ResourceModal>`** as the default-resource column headers, so they're actually rendered again, with no new asset files added |
| Worker/resource-summary blanks (iter. 3) | **Real** | `public/assets/resources/workerpool.png` (1415×501, RGBA — one image, both labelled halves), `resources/crystal-blank.png` (592×208, RGBA), `resources/gas-blank.png` (592×223, RGBA) — backgrounds for the compact `ResourceSummaryPanel`'s worker-pool strip and crystal/gas fields; measured dimensions asserted in `scripts/assetDimensions.test.ts`'s `worker/resource blanks` block |
| Worker symbol (iter. 3) | **Real, oversized source** | `public/assets/markers/special/worker.png` — copied from the Arcturus Terran marker set (race-generic for this prototype) but shipped at its full **6000×9000px / ~17MB** source resolution even though it's only ever drawn as a small icon (compact panel + draggable modal token); see [§10](./10-known-limitations.md) for the follow-up note |
| Hero/faction logos (iter. 2) | **Real** | `public/assets/heroes/{arcturusmengsk,aldaris,queenofblades,jimraynor}.png` — near-square but wildly different native resolutions (382²–1126² px); rendered via `<FactionBadge imageSrc>` (`object-fit: contain`) |
| Route-marker placeholder (iter. 3) | **`[PLACEHOLDER]`, by design** | No art added — `RouteMarkerToken` is a neutral primitive mesh (`ROUTE_MARKER_COLOR = '#c9d1dc'`, a thin hex prism), matching the plan's explicit "no real art this iteration" scope for the snappable placeholder marker |
| Everything else | **`[PLACEHOLDER]`** | Unit tiles, module slots, active-player indicator, menu popover, icon stubs — still CSS/geometry/text, explicitly commented `[PLACEHOLDER]` at each component. (Faction badges and resource cards moved from this row to real-asset rows above in Iteration 2; the old conquest-chip placeholder is gone, replaced by the real textured z-axis marker. Iteration 3's `ResourceSummaryPanel` used to render one explicit `[PLACEHOLDER]` module-slot stub as its leading element, mirroring — not replacing — the real `<ModuleSlots>` in `BottomBar`; **Iteration 3.1 (item 1) removed that duplicate stub entirely** — the panel is now just its four resource fields.) |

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

---

[← 6 · Data & contracts](./06-data-contracts.md) · [Overview](../ui-design.md) · [8 · Deviations from the original plan →](./08-deviations.md)

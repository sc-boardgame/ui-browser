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
| Resource cards + headers (iter. 2) | **Real** | `public/assets/resources/{header-crystal.png, header-gas.png, bhekarro-{1,2,3}.jpg, vyctorv-1.jpg, tarsonis-{1,2}.jpg}` — renamed on copy from spaced source filenames (e.g. `Bhekar Ro 1.jpg` → `bhekarro-1.jpg`) |
| Hero/faction logos (iter. 2) | **Real** | `public/assets/heroes/{arcturusmengsk,aldaris,queenofblades,jimraynor}.png` — near-square but wildly different native resolutions (382²–1126² px); rendered via `<FactionBadge imageSrc>` (`object-fit: contain`) |
| Everything else | **`[PLACEHOLDER]`** | Unit tiles, module slots, active-player indicator, menu popover, icon stubs — still CSS/geometry/text, explicitly commented `[PLACEHOLDER]` at each component. (Faction badges and resource cards moved from this row to real-asset rows above in Iteration 2; the old conquest-chip placeholder is gone, replaced by the real textured z-axis marker.) |

---

[← 6 · Data & contracts](./06-data-contracts.md) · [Overview](../ui-design.md) · [8 · Deviations from the original plan →](./08-deviations.md)

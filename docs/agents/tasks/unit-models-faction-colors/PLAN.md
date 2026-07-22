# Implementation Plan — Real unit models + faction color scheme

**Goal:** replace the placeholder unit-group box tokens on planets with the real per-race `.obj`
models from the `assets` repo, painted in each player's **faction color**, and re-theme the HUD so
its accents follow the local player's faction.

## Faction registry (single source of truth)

Identity is the **leader slug** = basename of `PlayerSummary.heroArt`
(`/assets/heroes/arcturusmengsk.png` → `arcturusmengsk`). This is already the canonical, always-in-
sync identity used by `orderMarkerAssets.ts` (works in both mock and live mode; `PlayerSummary.leader`
is a display string in mock and a raw wire id in live, so it is NOT usable — `heroArt` is).

| leader slug     | faction  | race    | color             | representative unit model |
|-----------------|----------|---------|-------------------|---------------------------|
| `jimraynor`     | RAYNOR   | terran  | blue   `#3f78c9`  | Marine.obj                |
| `arcturusmengsk`| MENGSK   | terran  | red    `#d64545`  | Marine.obj                |
| `queenofblades` | KERRIGAN | zerg    | purple `#8b5cc9`  | Zergling.obj              |
| `theovermind`   | OVERMIND | zerg    | green  `#4caf6b`  | Zergling.obj              |
| `aldaris`       | ALDARIS  | protoss | orange `#d98336`  | zealot.obj                |
| `tassadar`      | TASSADAR | protoss | yellow `#e0b53a`  | zealot.obj                |

The six hexes are exactly the existing `PLAYER_COLORS` entries (`src/state/palette.ts`), so no new
color values are introduced — only the *assignment* changes from seat/`colorIndex` to faction.
Two leaders share each race's model (blue/red Marine, purple/green Zergling, orange/yellow zealot);
the solid faction-color material differentiates them.

## Current state (verified by reading code)

- Units render as `UnitChip` = a `boxGeometry` + count `<Text>`, colored by `makeColorOf` which maps
  `ownerId → colorIndex → playerColor` (`src/scene/map/ownerColor.ts`). Used by
  `UnitGroupTokens.tsx` (on-planet) and `DragLayer.tsx` (floating drag copy).
- OBJ load/normalize/cache pattern to mirror: `src/scene/map/useWorldModel.ts` (module cache) and
  `src/scene/map/tokens/OrderSlots.tsx` (hexagon.obj single-geometry load).
- Colors also appear in DOM: `PlayerOverviewCard.tsx`, `FactionPanel.tsx` (via `playerColor`),
  `BuildableUnits.tsx` (via `raceColor`), plus `TokenChip`/`FactionBadge` (receive a resolved color).
- HUD accent is a fixed cyan `--panel-accent: #3ad0b0` (`src/index.css`); the active play boundary is
  `src/hud/PlayBoundary.tsx` + `.css`.
- Unit `.obj` files are **real git content** (not LFS); only `.jpg/.png` are LFS. Units are painted
  with a solid material → **no textures needed**.
- Baseline: `npm test` → 768 pass; `scripts`/`live` all green EXCEPT one **pre-existing** failure
  `src/live/projection/cardArtManifest.test.ts` (jimraynor combat-card JPGs absent from the assets
  snapshot — unrelated to this task). `npx tsc -b` clean, `npm run lint` clean. ui-console must be
  built (`/home/user/ui-console`, `npm run build`) for the live/console tests to resolve.
- `server` repo: **no changes** — colors/models are purely client-side.

## Work streams

- **A1 — Faction registry & color resolution** (ui-browser, foundation). New `src/state/factions.ts`
  (slug→faction/race/color/model, `leaderSlugFromHeroArt`, `factionColorFromHeroArt`,
  `unitModelUrlFromHeroArt`) + exhaustive test. Switch `ownerColor.ts` and the DOM call sites
  (`PlayerOverviewCard`, `FactionPanel`, `BuildableUnits`) from `colorIndex`/`race` to faction color.
- **B1 — Unit-model asset pipeline** (ui-browser + assets). Extend `scripts/prep-assets.mjs` to copy
  the 3 unit OBJs → `public/assets/models/units/{marine,zealot,zergling}.obj`; run it; commit the real
  files; add an existence/parse test. Add a mapping note in the assets repo.
- **B2 — Unit-model rendering** (ui-browser, needs A1+B1). Pure `unitModelGeometry.ts`
  (normalize transform) + test; `useUnitModel.ts` (merge+normalize+cache); `UnitModel.tsx`
  (faction-painted mesh + count). Wire into `UnitGroupTokens.tsx` and `DragLayer.tsx`; retire
  `UnitChip`.
- **B3 — HUD faction theming** (ui-browser, needs A1). `--faction-accent` driven by the local
  player's faction color; apply to play boundary, active-phase highlight, faction panel, active-player
  indicator. Pure `factionAccentColor(players, localId)` helper + test.
- **C — Docs** (ui-browser). Update `docs/design/ui-design/04,06,07` + `ui-design.md`.

## Orchestration & safety

All of A1/B2/B3 and B1's prep step edit the **same ui-browser working tree**, so agents are
**serialized** (A1 → B1 → B2 → B3 → C) to avoid git index / working-tree races; each commits+pushes
its own slice on `claude/unit-models-faction-colors-hbxhgs`. Gate after every stream:
`npm test` (no new failures beyond the pre-existing cardArtManifest one), `npx tsc -b`, `npm run lint`.

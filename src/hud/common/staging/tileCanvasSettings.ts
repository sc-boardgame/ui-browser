/**
 * tileCanvasSettings — the renderer settings every `StagingTile` mini-`<Canvas>` is created with.
 *
 * Its own module rather than constants beside the component, for two reasons: a `.tsx` file that
 * exports non-components loses React Fast Refresh (oxlint's `react(only-export-components)` says
 * so), and these values are asserted by name in `StagingTile.contextBudget.test.tsx` rather than
 * copied into it as literals.
 *
 * A tile is a 3D view roughly 60–110 CSS px on a side showing ONE static model, and each one is a
 * real WebGL context — the build Inventory's Units page mounts nine at once for the Terran roster,
 * the combat staging area up to fourteen. So these are chosen against a thumbnail's needs, not the
 * map's, and the saving is paid per tile:
 *
 *  - **`antialias: false`** — MSAA allocates a multisampled colour AND depth buffer per context,
 *    the largest single per-context memory item, to smooth edges on a model the player is looking
 *    at from across the room. A dozen of those is what turns thumbnails into real GPU pressure on a
 *    phone, and pressure is what makes a browser start killing contexts (see
 *    `state/webglContextBudget.ts`).
 *  - **`powerPreference: 'low-power'`** — the honest hint for a thumbnail. On a multi-GPU machine
 *    it keeps the tiles off the discrete GPU; where the hint is ignored it costs nothing.
 *  - **`TILE_MAX_DPR`** — a 3× phone would otherwise render a 96 px tile at 288 px square for no
 *    visible gain. Capping at 1.5 cuts each tile's framebuffer to roughly a quarter of the 3× area.
 *
 * The MAP deliberately keeps its own `dpr={[1, 2]}` and its default antialiasing: it is the surface
 * a player actually looks at, and there is exactly one of it.
 *
 * ## What is NOT here, and why
 *
 * `frameloop="demand"` — nine to fourteen canvases each running a 60 fps loop to redraw a model
 * that never moves is the largest remaining waste on this surface, and it is deliberately not taken
 * yet. Several model components mutate `material.map` from an async texture callback with no React
 * state change (`hud/build/buildModels.tsx`'s `PackedMarker` is the clearest case), and under
 * `demand` nothing would repaint after that mutation: the tile would show its untextured fallback
 * forever. The prerequisite is an `invalidate()` at each of those call sites, audited one by one —
 * a change worth making, but not one to make blind on a surface whose failure mode is silent.
 */

/** Upper bound on a tile canvas's device-pixel ratio. */
export const TILE_MAX_DPR = 1.5

/** Per-tile renderer settings. Module scope so the object identity is stable across renders — a
 *  fresh `gl` object every render is a prop change R3F would have to reconcile. */
export const TILE_GL_SETTINGS = { antialias: false, powerPreference: 'low-power' } as const

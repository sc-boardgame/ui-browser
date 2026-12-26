/**
 * tileCanvasSettings — the renderer settings every `StagingTile` mini-`<Canvas>` is created
 * with.
 *
 * Its own module rather than constants beside the component, for two reasons: a `.tsx` file that
 * exports non-components loses React Fast Refresh (oxlint's `react(only-export-components)` says
 * so), and these values are asserted by name in `StagingTile.contextBudget.test.tsx` rather than
 * copied into it as literals.
 * - **`antialias: false`** — MSAA allocates a multisampled colour AND depth buffer per context,
 *   the largest single per-context memory item, to smooth edges on a model the player is looking
 *   at from across the room.
 * - **`powerPreference: 'low-power'`** — the honest hint for a thumbnail.
 * - **`TILE_MAX_DPR`** — a 3× phone would otherwise render a 96 px tile at 288 px square for no
 *   visible gain.
 */

/** Upper bound on a tile canvas's device-pixel ratio. */
export const TILE_MAX_DPR = 1.5

/** Per-tile renderer settings. Module scope so the object identity is stable across renders — a
 *  fresh `gl` object every render is a prop change R3F would have to reconcile. */
export const TILE_GL_SETTINGS = { antialias: false, powerPreference: 'low-power' } as const

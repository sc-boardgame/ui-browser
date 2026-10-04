/**
 * Board-installation token art (Brood War, engine BW4 / `INST-BW-040`) — the square token a placed
 * `GameState.installations` entry is drawn as (`InstallationMarker.tsx`), and the staging tile the
 * owing player drags it from (`hud/installation/InstallationStaging.tsx`).
 * [sc-boardgame/ui-browser#100]
 *
 * Same shape as `baseMarkerAssets.ts` (itself modelled on `transportArt.ts`): a source table
 * `scripts/prep-assets.mjs` copies from, plus a pure `(type, ownerLeader) -> public url` resolver
 * the renderer calls. Keyed by the WIRE `InstallationDefId` (`InstallationId.type`, the catalog key
 * — `overmind_token`, `warp_gate_token`, `cerebrate_token`, `infested_command_center`; rulesEngine
 * `CatalogFixtures.installations()`), so a marker picks its art from `type` directly, as
 * `docs/agents/tasks/iteration17/03-new-surfaces.md` §3 planned.
 *
 * **Every file is the SAME packed layout as `base.jpg`** (verified by eye on all five scans): a
 * 1024×1024 image holding the token's two faces stacked vertically, each framed by the colour bars
 * of a box unwrap. `square.obj`'s authored UV already maps its top and bottom faces onto exactly
 * those two halves (`useBaseMarkerModel.ts`'s header), so the RAW scan is the right texture — no
 * crop, no processed front-only copy, exactly like the map's base marker.
 *
 * Who prints which token:
 *  - *The Overmind* (Stage I) and *Cerebrate Doggath* (Stage II) are the Overmind's own cards, so
 *    their tokens exist only in `main/zerg/theovermind/marker/special/`.
 *  - *Warp Gate* is Tassadar's card — `main/protoss/tassadar/marker/special/warpgate.jpg`.
 *  - The Infested Command Center is printed by BOTH Zerg leaders, and the two scans genuinely differ
 *    (`cmp` — the Queen of Blades' copy is framed in her purple). It is chosen by the OWNER's leader;
 *    any owner that is not the Queen of Blades gets the Overmind's copy, since the token is a Zerg
 *    component and those are the only two printings.
 */
import type { LeaderSlug } from '../../../state/factions.ts'

/** The wire `InstallationDefId`s the engine catalog defines (rulesEngine `CatalogFixtures`). */
export const OVERMIND_TOKEN = 'overmind_token'
export const WARP_GATE_TOKEN = 'warp_gate_token'
export const CEREBRATE_TOKEN = 'cerebrate_token'
export const INFESTED_COMMAND_CENTER = 'infested_command_center'

/** One file `scripts/prep-assets.mjs` copies: `src` under `../assets/`, `dest` under `public/`. */
export interface InstallationArtJob {
  src: string
  /** The public url (`/assets/...`) — what `installationMarkerArt` returns for this file. */
  url: string
}

/** The single-printing installations: def id → the one source scan and its public url. */
const SINGLE_PRINTING: Readonly<Record<string, InstallationArtJob>> = {
  [OVERMIND_TOKEN]: {
    src: 'main/zerg/theovermind/marker/special/overmind.jpg',
    url: '/assets/markers/installations/overmind.jpg',
  },
  [WARP_GATE_TOKEN]: {
    src: 'main/protoss/tassadar/marker/special/warpgate.jpg',
    url: '/assets/markers/installations/warpgate.jpg',
  },
  [CEREBRATE_TOKEN]: {
    src: 'main/zerg/theovermind/marker/special/cerebrate.jpg',
    url: '/assets/markers/installations/cerebrate.jpg',
  },
}

/** The Infested Command Center's two printings, one per Zerg leader (see this file's header). */
const INFESTED_COMMAND_CENTER_BY_LEADER: Readonly<Record<'theovermind' | 'queenofblades', InstallationArtJob>> = {
  theovermind: {
    src: 'main/zerg/theovermind/marker/special/infestedcommandcenter.jpg',
    url: '/assets/markers/installations/infestedcommandcenter-theovermind.jpg',
  },
  queenofblades: {
    src: 'main/zerg/queenofblades/marker/special/infestedcommandcenter.jpg',
    url: '/assets/markers/installations/infestedcommandcenter-queenofblades.jpg',
  },
}

/**
 * `(installation type, owner's leader)` → the public url of its token art, or `null` for a type
 * this table does not know — the caller then draws the owner-coloured placeholder token rather
 * than a guessed image (the same "recognisable placeholder, never a broken image" rule `BaseMarker`
 * follows). `ownerLeader` only matters for the Infested Command Center.
 */
export function installationMarkerArt(type: string, ownerLeader?: LeaderSlug): string | null {
  if (type === INFESTED_COMMAND_CENTER) {
    return INFESTED_COMMAND_CENTER_BY_LEADER[ownerLeader === 'queenofblades' ? 'queenofblades' : 'theovermind'].url
  }
  return SINGLE_PRINTING[type]?.url ?? null
}

/** Every file `scripts/prep-assets.mjs` copies for this family, in a stable order. */
export function installationArtJobs(): InstallationArtJob[] {
  return [...Object.values(SINGLE_PRINTING), ...Object.values(INFESTED_COMMAND_CENTER_BY_LEADER)]
}

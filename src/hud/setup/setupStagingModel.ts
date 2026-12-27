/**
 * setupStagingModel — the pure, step-driven contents of the Setup staging area.
 * `SetupStaging.tsx` is a thin renderer over `setupStagingItems`; every decision about WHAT
 * appears lives here, in a table keyed on `SetupFrame.step`, so "the z-axis only shows up after
 * planet placement" is a table row, not a conditional buried in JSX.
 */
import { planetId } from '../../engine/types'
import type { Catalog, PlanetInHand, SetupStep, StartingForcesRosterRow } from '../../engine/types'

/** One thing the local player can drag out of the staging area. */
export type StagingItem =
  | { kind: 'planet'; engineId: string; uiId: string; label: string; art: string | undefined }
  | { kind: 'base' }
  // Produced once the z-axis matchers/geometry land — see `setupStagingItems`'s
  // `PLACE_Z_AXIS_ROUTES` case below.
  | { kind: 'zaxis' }
  // From `sc-console/core`'s `startingForcesRows`, read live-side and passed in as
  // `StartingForcesRosterRow[]` — see `setupStagingItems`'s `PLACE_STARTING_FORCES` case below.
  | { kind: 'unit'; rosterIndex: number; unitDefId: string; label: string; hero?: boolean }
  | { kind: 'transport' }

/**
 * The facts `setupStagingItems` switches on, precomputed live-side (`live/setupFrameFlow.ts`'s
 * `setupFrameInfo`) so this module never needs `sc-console/core`'s wire `SetupFrame`/
 * `PendingBaseDecision` shapes — `hud/**` may not import `sc-console/core` at all
 * (`importBoundary.test.ts`), not even for a type.
 */
export interface SetupStagingContext {
  /** `SetupFrame.step` — the ONLY thing decision D5's table switches on. */
  step: SetupStep
  /** True exactly when `SetupFrame.pendingBaseDecision.player` is ME. */
  pendingBaseDecisionForMe: boolean
  /**
   * `GAL-BG-120` ("not enough slots ⇒ neither end is placed, route returned to the box")
   * surfaces as an EMPTY candidate set on my own turn, indistinguishable from "not your turn"
   * from the client — so the z-axis staging item renders ONLY while this is true, and a player
   * whose route went back in the box simply never sees it.
   */
  hasLegalZAxisRoute: boolean
  /** Whether a transport comes with the starting forces; a scenario can leave it out. */
  startingTransport: boolean
}

/**
 * Steps that have a row in decision D5's table at all — the mount gate `SetupStaging.tsx` uses
 * (`setupStepHasStagingRow`), independent of whether `setupStagingItems` currently resolves any
 * items for that step (it may legitimately be `[]` — e.g. round 2 with nothing left to place and
 * no pending base decision, or a not-yet-filled seam like `PLACE_Z_AXIS_ROUTES` today).
 */
const STEPS_WITH_STAGING_ROW: ReadonlySet<SetupStep> = new Set([
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_PLANETS_ROUND_3',
  'PLACE_Z_AXIS_ROUTES',
  'PLACE_STARTING_FORCES',
])

/**
 * Whether `step` has a row in decision D5's table (`SetupStaging.tsx`'s render gate) — kept as
 * its own tested predicate rather than inlined, so the gate and the table can never drift apart
 * silently (a step added to one without the other would be a one-line diff either way).
 */
export function setupStepHasStagingRow(step: SetupStep): boolean {
  return STEPS_WITH_STAGING_ROW.has(step)
}

/**
 * One `'planet'` staging item, or `null` (+ a `console.warn` diagnostic) when `p.uiId` has no
 * matching `Catalog.planetsMeta` entry — see this file's header for why that's possible at all
 * and why it's never defaulted.
 */
function planetStagingItem(p: PlanetInHand, catalog: Catalog): StagingItem | null {
  const meta = catalog.planetsMeta[planetId(p.uiId)]
  if (!meta) {
    console.warn(
      `[setupStagingModel] planet '${p.uiId}' (engine id '${p.engineId}') has no Catalog.planetsMeta ` +
        'entry — omitted from the Setup staging area rather than defaulted.',
    )
    return null
  }
  return {
    kind: 'planet',
    engineId: p.engineId,
    uiId: p.uiId,
    label: meta.name,
    art: meta.faceArt || undefined,
  }
}

/**
 * Decision D5's step table, made concrete. Returns `[]` for any step with no row.
 * @param context The step + "is the pending base decision mine" facts (`SetupStagingContext`).
 * @param planetsInHand `LocalPlayerState.planetsInHand` — the viewer's own drawn-and-unplaced
 * planets, in engine order.
 * @param catalog The live-projected `Catalog` — read only for `planetsMeta` (planet label +
 * art).
 * Only consulted for `PLACE_STARTING_FORCES`; ignored (and safe to pass `[]`) for every other
 * step, mirroring `planetsInHand`'s own "irrelevant outside its one step" contract.
 */
export function setupStagingItems(
  context: SetupStagingContext,
  planetsInHand: readonly PlanetInHand[],
  catalog: Catalog,
  startingForcesRoster: readonly StartingForcesRosterRow[],
): StagingItem[] {
  switch (context.step) {
    case 'PLACE_PLANETS_ROUND_1':
    case 'PLACE_PLANETS_ROUND_2':
    case 'PLACE_PLANETS_ROUND_3': {
      const items: StagingItem[] = []
      for (const p of planetsInHand) {
        const item = planetStagingItem(p, catalog)
        if (item) items.push(item)
      }
      // [Doc 03 §6] The base token, while a decision is pending.
      if (context.pendingBaseDecisionForMe) items.push({ kind: 'base' })
      return items
    }
    case 'PLACE_Z_AXIS_ROUTES':
      // One item, both ends, IFF a `PlaceZAxisRoute` is legal for me right now — see
      // `SetupStagingContext.hasLegalZAxisRoute`'s own doc comment for why an empty legal set
      // (not-my-turn OR GAL-BG-120) must never be told apart client-side.
      return context.hasLegalZAxisRoute ? [{ kind: 'zaxis' }] : []
    case 'PLACE_STARTING_FORCES': {
      // A scenario places the base of each force first.
      if (context.pendingBaseDecisionForMe) return [{ kind: 'base' }]
      // One `'unit'` item per roster row, in the roster's own order, plus the transport. `startingForcesRoster` is already the viewer's own
      // faction's roster (resolved live-side) — this is a plain, order-preserving map, nothing
      // filtered here.
      const items: StagingItem[] = startingForcesRoster.map((r) => ({
        kind: 'unit',
        rosterIndex: r.rosterIndex,
        unitDefId: r.unitDefId,
        label: r.label,
        ...(r.hero ? { hero: true } : {}),
      }))
      if (context.startingTransport) items.push({ kind: 'transport' })
      return items
    }
    default:
      // Every other step (including the five "zero-player-agency" ones the engine folds
      // automatically, iteration 7 README's scope note): no row, nothing staged.
      return []
  }
}

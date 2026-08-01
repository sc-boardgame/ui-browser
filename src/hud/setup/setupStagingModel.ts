/**
 * setupStagingModel — the pure, step-driven contents of the Setup staging area (Iteration 7,
 * Stream B, decision D5 / doc 03 §3). `SetupStaging.tsx` is a thin renderer over
 * `setupStagingItems`; every decision about WHAT appears lives here, in a table keyed on
 * `SetupFrame.step`, so "the z-axis only shows up after planet placement" is a table row, not a
 * conditional buried in JSX (doc 03 §3's own framing).
 *
 * ── The `StagingItem` union — declared WHOLE, now ──────────────────────────────────────────────
 * Doc 06 §2.1 names this file a shared collision file: Stream B lands it first (milestone B.1 —
 * the `'planet'`/`'base'` rows, for real), Stream B adds `'zaxis'` next (doc 04, milestone
 * B.7 — landed: see `setupStagingItems`'s `PLACE_Z_AXIS_ROUTES` case and
 * `SetupStagingContext.hasLegalZAxisRoute`), and Stream C adds `'unit'`/`'transport'` last (doc 05,
 * milestone C.1 — landed: see `setupStagingItems`'s `PLACE_STARTING_FORCES` case below). Do NOT
 * guess at how either row derives its items independent of what's documented here — the z-axis row
 * is Stream B's own read of `sc-console/core` (`live/**` only), the starting-forces row is Stream
 * C's.
 *
 * ── `'unit'`/`'transport'` (Iteration 7, Stream C, milestone C.1, doc 05 §2) ───────────────────
 * Driven by `StartingForcesRosterRow[]` — the ui-local mirror of `sc-console/core`'s
 * `startingForcesRows` (`engine/types.ts`'s own doc comment has the full boundary story), computed
 * live-side (`live/liveReact.ts`'s `useStartingForcesRoster`) and passed in as its own narrow
 * parameter, exactly like `planetsInHand`/`catalog` above — never a whole `LocalPlayerState`, per
 * doc 06 §2.1's instruction for this exact seam. **Never sort, never collapse**: `rosterIndex` is
 * the join key of the whole feature (`PlaceStartingForces.unitAreaIndexes`' own index —
 * `startingForcesStore.ts`'s header has the full reasoning), so two identical `unitDefId` rows stay
 * two separate `StagingItem`s. Exactly one `'transport'` item is emitted, UNCONDITIONALLY, whenever
 * this step is open — never driven by `catalog.startingTransports` (doc 05 §2: "the transport
 * count is structural, not data" — the command's one bare `transportRoute` field enforces "exactly
 * one" by construction, so counting anything here would invent a data dependency the command shape
 * doesn't have). This function does NOT filter out already-placed roster entries or an
 * already-chosen transport — it is a plain, order-preserving map from its inputs to `StagingItem`s,
 * exactly like the `planetsInHand`/`catalog` rows above. That is deliberate, not an oversight:
 * unlike a placed PLANET (removed server-side from the hand once it lands), a starting-forces
 * assignment is purely client-local until Confirm, so its staging tile stays put and re-draggable —
 * dragging it again reassigns; releasing it off any legal target unassigns (`SetupStaging.tsx`'s
 * own header has the full drop-handling account, doc 05 §1 step 5).
 *
 * ── Never sort, never guess ─────────────────────────────────────────────────────────────────────
 * `planetsInHand` is rendered in the order the projection gives it (engine order — see
 * `PlanetInHand`'s own doc comment, `engine/types.ts`); this module never re-sorts it. A planet
 * whose ui id has no matching `Catalog.planetsMeta` entry is OMITTED with a diagnostic
 * (`console.warn`), never defaulted to a guessed label/art — the same "never guess" policy
 * `projectView.ts`/`galaxyLayout.ts` apply to an unknown planet id. In practice this can't happen
 * for a `PlanetInHand` entry itself (`projectView.ts`'s own loop already filters to
 * manifest-known ids before ever pushing one), but the catalog is a SEPARATE wire structure
 * (`catalog.raw.planets`, projected independently in `projectCatalog.ts`) that could in principle
 * disagree with it — this is that seam, guarded rather than assumed away.
 *
 * ── Why `art` comes from `Catalog.planetsMeta`, not `PLANET_MANIFEST_BY_ID[uiId].sourceFile` ────
 * Doc 03 §3 says to reuse "the planet marker texture the map already loads
 * (`PLANET_MANIFEST_BY_ID[uiId].sourceFile`)". That citation has drifted: `sourceFile` is a
 * SOURCE-TREE filename (`main/shared/marker/planetary/planets/<sourceFile>`), only meaningful to
 * `scripts/prep-assets.mjs`'s build-time copy step, which renames it on the way into
 * `public/assets/planets/<uiId>.jpg`. The map itself never reads `sourceFile` at runtime — `Planet.
 * tsx`'s `faceArt` prop comes from `Catalog.planetsMeta[uiId].faceArt` (`projectCatalog.ts`:
 * `` `/assets/planets/${uiId}.jpg` ``), which is the ACTUAL "texture the map already loads". Using
 * `sourceFile` directly here would point an `<img>` at a path `prep-assets` never copies to,
 * exactly the "guess an asset path and render a possibly-broken `<img>`" the hookup guide's asset
 * policy (§1.4) forbids. `catalog.planetsMeta[...]?.faceArt` is used instead — identical to what
 * the map itself renders for the same planet once placed, so it can never be "unreachable" in a
 * way the map's own render wouldn't also suffer from. See this file's own report for the full
 * drift note.
 */
import { planetId } from '../../engine/types'
import type { Catalog, PlanetInHand, SetupStep, StartingForcesRosterRow } from '../../engine/types'

/**
 * One thing the local player can drag out of the staging area. Doc 03 §3's full union — see this
 * file's header for why `'zaxis'`/`'unit'`/`'transport'` are declared but not yet produced.
 */
export type StagingItem =
  | { kind: 'planet'; engineId: string; uiId: string; label: string; art: string | undefined }
  | { kind: 'base' }
  // [Doc 04, Stream B, milestone B.7] Produced once the z-axis matchers/geometry land — see
  // `setupStagingItems`'s `PLACE_Z_AXIS_ROUTES` case below.
  | { kind: 'zaxis' }
  // [Doc 05, Stream C, milestone C.1 — produced below] From `sc-console/core`'s
  // `startingForcesRows`, read live-side and passed in as `StartingForcesRosterRow[]` — see
  // `setupStagingItems`'s `PLACE_STARTING_FORCES` case below.
  | { kind: 'unit'; rosterIndex: number; unitDefId: string; label: string }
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
   * [Doc 04 §5, milestone B.7] True exactly when at least one `PlaceZAxisRoute` is legal for me
   * right now — the turn signal (decision D1) doubling as the ONLY honest way to know whether MY
   * route is still in play. `GAL-BG-120` ("not enough slots ⇒ neither end is placed, route
   * returned to the box") surfaces as an EMPTY candidate set on my own turn, indistinguishable
   * from "not your turn" from the client (doc 04 §5) — so the z-axis staging item renders ONLY
   * while this is true, and a player whose route went back in the box simply never sees it. No
   * "could not be placed" message is ever written; that would be a client-side guess about which
   * of the two indistinguishable cases this is. Computed live-side (`liveReact.
   * useHasLegalZAxisRoute`), never here — this module stays `sc-console/core`-free.
   */
  hasLegalZAxisRoute: boolean
}

/** Steps that have a row in decision D5's table at all — the mount gate `SetupStaging.tsx` uses
 *  (`setupStepHasStagingRow`), independent of whether `setupStagingItems` currently resolves any
 *  items for that step (it may legitimately be `[]` — e.g. round 2 with nothing left to place and
 *  no pending base decision, or a not-yet-filled seam like `PLACE_Z_AXIS_ROUTES` today). */
const STEPS_WITH_STAGING_ROW: ReadonlySet<SetupStep> = new Set([
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_Z_AXIS_ROUTES',
  'PLACE_STARTING_FORCES',
])

/** Whether `step` has a row in decision D5's table (`SetupStaging.tsx`'s render gate) — kept as
 *  its own tested predicate rather than inlined, so the gate and the table can never drift apart
 *  silently (a step added to one without the other would be a one-line diff either way). */
export function setupStepHasStagingRow(step: SetupStep): boolean {
  return STEPS_WITH_STAGING_ROW.has(step)
}

/** One `'planet'` staging item, or `null` (+ a `console.warn` diagnostic) when `p.uiId` has no
 *  matching `Catalog.planetsMeta` entry — see this file's header for why that's possible at all
 *  and why it's never defaulted. */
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
 * Decision D5's step table, made concrete. Returns `[]` for any step with no row (including every
 * "zero-player-agency" Setup step, doc 06 §5's "steps with no UI" acceptance row — this function
 * needs no special case for them; they simply aren't in `STEPS_WITH_STAGING_ROW`/this switch).
 *
 * @param context The step + "is the pending base decision mine" facts (`SetupStagingContext`).
 * @param planetsInHand `LocalPlayerState.planetsInHand` — the viewer's own drawn-and-unplaced
 *   planets, in engine order. Passed as its own narrow array (not the whole `LocalPlayerState`)
 *   so this function's real dependency is legible at the call site; Stream C's roster/transport
 *   rows take their own equally-narrow parameters when they're added here, per doc 06 §2.1.
 * @param catalog The live-projected `Catalog` — read only for `planetsMeta` (planet label + art).
 * @param startingForcesRoster [Iteration 7, Stream C, doc 05 §2] The viewer's own faction's
 *   starting-unit roster, in catalog order — `live/liveReact.ts`'s `useStartingForcesRoster()`.
 *   Only consulted for `PLACE_STARTING_FORCES`; ignored (and safe to pass `[]`) for every other
 *   step, mirroring `planetsInHand`'s own "irrelevant outside its one step" contract.
 */
export function setupStagingItems(
  context: SetupStagingContext,
  planetsInHand: readonly PlanetInHand[],
  catalog: Catalog,
  startingForcesRoster: readonly StartingForcesRosterRow[],
): StagingItem[] {
  switch (context.step) {
    case 'PLACE_PLANETS_ROUND_1':
    case 'PLACE_PLANETS_ROUND_2': {
      const items: StagingItem[] = []
      for (const p of planetsInHand) {
        const item = planetStagingItem(p, catalog)
        if (item) items.push(item)
      }
      // [Doc 03 §6] The base token, while a decision is pending. `DeclineBasePlacement`'s own
      // surface is the Commands-area bar (`commandsArea.ts`, untouched by this milestone) — this
      // is only the drag-a-base-onto-an-area affordance, additive to the pre-existing click.
      if (context.pendingBaseDecisionForMe) items.push({ kind: 'base' })
      return items
    }
    case 'PLACE_Z_AXIS_ROUTES':
      // [Doc 04 §5, milestone B.7] One item, both ends, IFF a `PlaceZAxisRoute` is legal for me
      // right now — see `SetupStagingContext.hasLegalZAxisRoute`'s own doc comment for why an
      // empty legal set (not-my-turn OR GAL-BG-120) must never be told apart client-side.
      return context.hasLegalZAxisRoute ? [{ kind: 'zaxis' }] : []
    case 'PLACE_STARTING_FORCES': {
      // [Doc 05, Stream C, milestone C.1] One `'unit'` item per roster row, in the roster's own
      // order (never sorted, never collapsed — see this file's header), plus exactly one
      // `'transport'` item, unconditionally. `startingForcesRoster` is already the viewer's own
      // faction's roster (resolved live-side) — this is a plain, order-preserving map, nothing
      // filtered here (see this file's header for why staying put is correct).
      const items: StagingItem[] = startingForcesRoster.map((r) => ({
        kind: 'unit',
        rosterIndex: r.rosterIndex,
        unitDefId: r.unitDefId,
        label: r.label,
      }))
      items.push({ kind: 'transport' })
      return items
    }
    default:
      // Every other step (including the five "zero-player-agency" ones the engine folds
      // automatically, iteration 7 README's scope note): no row, nothing staged.
      return []
  }
}

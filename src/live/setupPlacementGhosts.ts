/**
 * setupPlacementGhosts — turn the server's offered `PlacePlanet` candidates into the set of places
 * a dragged planet may be dropped (Iteration 7, Stream B, docs .../iteration7/03 §4, milestone B.4).
 *
 * PURE and deterministic: same inputs ⇒ same outputs. No React, no store access, no I/O. Unknown
 * planets and unresolvable attachments are recorded as diagnostics and DROPPED, never defaulted —
 * the same policy `deriveGalaxyLayout` applies to an unknown route endpoint.
 *
 * ── The one thing this module must get right ────────────────────────────────────────────────
 * The geometry here decides *which offered candidate a drop meant*, **never whether a placement is
 * legal**. Every candidate it consumes was enumerated by the engine's own `legalPlacePlanets`
 * (doc 01 §3 — the full `existing planet x 4 existing sides x 4 new sides` cross product, filtered
 * through the real `decide`), and the submit is that candidate VERBATIM. That is what keeps the
 * "no client-side rules" boundary intact even though the UI is doing arithmetic.
 *
 * ── Why `placeNeighbour`, and why the frames matter (risk R1) ────────────────────────────────
 * The position/rotation come from `galaxyLayout.placeNeighbour` — **the very function
 * `deriveGalaxyLayout` calls** to seat a planet across a route. Feeding it the same inputs the
 * next re-seed will feed it means the ghost is not a prediction: it is the same computation, and
 * `setupPlacementGhosts.test.ts`'s round-trip property asserts exactly that.
 *
 * Both of `placeNeighbour`'s side arguments are in the **PRINTED (tile-local) frame**, and both of
 * `Attachment`'s side components are already printed (`existingPlanetPrintedSide` /
 * `newPlanetPrintedSide` — and the legacy `existingSide` names the same component, see
 * `commandBridge.placePlanetAttachmentSides`). They are passed straight through.
 *
 * > **Doc 03 §4 is wrong on this point and the round-trip test is what proves it.** It instructs
 * > the caller to pass "the compass direction of `existingPlanetPrintedSide` (i.e.
 * > `rotateDirection(printedDir, existingPlacement.quarterTurns)`)". `placeNeighbour`'s FIRST line
 * > already does that rotation itself; pre-rotating applies `quarterTurns` twice and puts the ghost
 * > on the wrong side of the existing planet for every non-zero rotation — a plausible-looking,
 * > board-shaped, wholly incorrect highlight. That is precisely the "subtly-rotated ghost" of risk
 * > R1. `setupPlacementGhosts.test.ts` pins the correct frame with a property test AND with an
 * > explicit negative control that reproduces the doc's arithmetic and shows it disagreeing.
 */
import type { Command } from 'sc-console/core'
import type { PlacementGhost } from '../state/setupPlacementStore'
import type { PlanetIdMapping } from './projection/planetIdMap'
import type { GalaxyLayout } from './projection/galaxyLayout'
import { SIDE_TO_DIR, placeNeighbour, rotationYForQuarterTurns } from './projection/galaxyLayout'
import { placePlanetAttachmentSides } from './commandBridge'

/** What the drag's whole candidate list resolved to. */
export interface SetupPlacementGhosts {
  /** One ghost per candidate that resolved to a position, in candidate order. */
  ghosts: PlacementGhost[]
  /**
   * Index of the single `attachment: null` candidate (the empty map), or `null` when there is
   * none. Kept separate from `ghosts` because it has NO geometry: the engine centres the first
   * planet, so there is nothing to draw and nothing for the client to choose — a drop anywhere on
   * the board submits it (doc 03 §4's empty-map case).
   */
  emptyMapCommandIndex: number | null
  /** Non-fatal problems (a candidate dropped for an unknown planet / unreadable attachment).
   *  Empty on a clean candidate list. */
  diagnostics: string[]
}

const EMPTY: SetupPlacementGhosts = { ghosts: [], emptyMapCommandIndex: null, diagnostics: [] }

/**
 * Derive the drop destinations for one dragged planet.
 *
 * `candidates` is the output of `matchPlacePlanet(...).candidates` — already filtered to the one
 * planet being dragged — and every returned `commandIndex` indexes back into THAT SAME array. The
 * caller must therefore keep the array it passed in (captured once at drag start) and submit
 * `candidates[commandIndex]` unchanged.
 *
 * Two candidates can legitimately produce the same `{grid, quarterTurns}` — two different placed
 * planets can offer the same free cell from opposite sides. Both ghosts are emitted (each stands
 * for a genuinely different server-offered command); they render on top of one another and the
 * nearest-target search picks one. Harmless: both place the same planet in the same cell at the
 * same rotation, which is the only thing the player can see.
 */
export function deriveSetupPlacementGhosts(
  candidates: readonly Command[],
  layout: GalaxyLayout,
  planetIdMap: PlanetIdMapping,
): SetupPlacementGhosts {
  if (candidates.length === 0) return EMPTY

  const ghosts: PlacementGhost[] = []
  const diagnostics: string[] = []
  let emptyMapCommandIndex: number | null = null

  for (let i = 0; i < candidates.length; i++) {
    const cmd = candidates[i]!
    if (cmd['@type'] !== 'PlacePlanet') {
      diagnostics.push(`candidate ${i}: not a PlacePlanet ('${cmd['@type']}') — skipped`)
      continue
    }
    if (cmd.attachment === null) {
      // The empty-map candidate. First one wins; the generator only ever offers one per planet.
      if (emptyMapCommandIndex === null) emptyMapCommandIndex = i
      continue
    }

    const sides = placePlanetAttachmentSides(cmd)
    if (!sides) {
      // Neither wire spelling of the existing-planet side was present — a third rename. Report
      // absence; never guess a side (see `placePlanetAttachmentSides`' own doc comment).
      diagnostics.push(
        `candidate ${i}: attachment carries no readable existing-planet side — skipped`,
      )
      continue
    }

    const existingUiId = planetIdMap.toUi(sides.existingEnginePlanetId)
    if (!existingUiId) {
      diagnostics.push(
        `candidate ${i}: unknown existing planet '${sides.existingEnginePlanetId}' (not in the planet manifest) — skipped`,
      )
      continue
    }
    const existingPlacement = layout.planets.get(existingUiId)
    if (!existingPlacement) {
      diagnostics.push(
        `candidate ${i}: existing planet '${existingUiId}' has no derived placement yet — skipped`,
      )
      continue
    }

    // BOTH printed (tile-local). `placeNeighbour` rotates the first into the world frame itself —
    // see this module's header before adding a `rotateDirection` here.
    const existingPrintedDir = SIDE_TO_DIR[sides.existingPrintedSide]
    const newPrintedDir = SIDE_TO_DIR[sides.newPrintedSide]

    const placed = placeNeighbour(
      {
        x: existingPlacement.pos.x,
        z: existingPlacement.pos.z,
        quarterTurns: existingPlacement.quarterTurns,
      },
      existingPrintedDir,
      newPrintedDir,
    )

    ghosts.push({
      key: `${existingUiId}-${existingPrintedDir}-${newPrintedDir}`,
      grid: { x: placed.x, z: placed.z },
      quarterTurns: placed.quarterTurns,
      rotationY: rotationYForQuarterTurns(placed.quarterTurns),
      commandIndex: i,
    })
  }

  return { ghosts, emptyMapCommandIndex, diagnostics }
}

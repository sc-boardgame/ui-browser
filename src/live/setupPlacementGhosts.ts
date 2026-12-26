/**
 * setupPlacementGhosts — turn the server's offered `PlacePlanet` candidates into the set of
 * places a dragged planet may be dropped.
 *
 * Unknown planets and unresolvable attachments are recorded as diagnostics and DROPPED, never
 * defaulted — the same policy `deriveGalaxyLayout` applies to an unknown route endpoint.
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
   * planet, so there is nothing to draw and nothing for the client to choose — a drop anywhere
   * on the board submits it.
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
 * The caller must therefore keep the array it passed in (captured once at drag start) and submit
 * `candidates[commandIndex]` unchanged.
 *
 * Harmless: both place the same planet in the same cell at the same rotation, which is the only
 * thing the player can see.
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

    // BOTH printed (tile-local).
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

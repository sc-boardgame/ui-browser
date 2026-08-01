/**
 * The load-bearing test of iteration 7 (doc 06 §3: "the ghost round-trip test (B.4) is the
 * load-bearing one … a rotated ghost is exactly the kind of bug that survives review and shows up
 * in a live game", risk R1).
 *
 * ── How the round trip is built, and what it proves ──────────────────────────────────────────
 * A `PlacePlanet` candidate and the `NavigationRoute` the engine creates when it accepts that
 * candidate describe the SAME join, in the same printed frame: the attachment's
 * `{existingPlanet, existingPrintedSide, newPlanetPrintedSide}` becomes a `NormalRoute` with
 * `a = {existingPlanet, existingPrintedSide}` and `b = {newPlanet, newPlanetPrintedSide}`. So for
 * any candidate we can *actually apply it* on the client side of the wire — append that route and
 * re-derive the whole galaxy from scratch — and compare where the planet really lands against
 * where the ghost said it would.
 *
 * Each case therefore does:
 *   1. seed a two-planet galaxy with one route, at every one of the 4x4 seed side pairs (this is
 *      what gives the ATTACHED-TO planet all four `quarterTurns` values — a ghost derivation that
 *      confuses the printed and compass frames is correct at `quarterTurns === 0` and wrong
 *      everywhere else, so a single-rotation fixture would pass while shipping the bug);
 *   2. derive the ghost for a candidate attaching a third planet, at every one of the 4x4
 *      (existing printed side x new printed side) pairs;
 *   3. append the equivalent `NormalRoute` and re-run `deriveGalaxyLayout` — the exact function the
 *      next re-seed runs;
 *   4. assert the placed planet's `{pos, quarterTurns, rotationY}` equals the ghost's own
 *      `{grid, quarterTurns, rotationY}`.
 *
 * 256 cases. If the ghost and the result can ever disagree, this test says so — which is the
 * property doc 03 §4 asks for ("if the two ever disagree the ghost is wrong and a test should say
 * so"). The `NEGATIVE CONTROL` block below then proves the test is not vacuous by reproducing doc
 * 03 §4's literally-specified (and wrong) pre-rotation and showing it disagreeing.
 */
import { describe, expect, it } from 'vitest'
import type { Command, NavigationRoute, Side } from 'sc-console/core'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import {
  SIDE_TO_DIR,
  deriveGalaxyLayout,
  placeNeighbour,
  rotateDirection,
  rotationYForQuarterTurns,
} from './projection/galaxyLayout'
import { deriveSetupPlacementGhosts } from './setupPlacementGhosts'

const SIDES: readonly Side[] = ['NORTH', 'EAST', 'SOUTH', 'WEST']

/** Three real base-game tiles (all in `PLANET_MANIFEST` / `PLANET_ID_MAPPING`). */
const SEED_A = 'tarsonis'
const SEED_B = 'braken'
const NEW_PLANET = 'halcyon'

function normal(id: number, aP: string, aS: Side, bP: string, bS: Side): NavigationRoute {
  return { '@kind': 'NormalRoute', id, a: { planet: aP, side: aS }, b: { planet: bP, side: bS } }
}

/** A `PlacePlanet` exactly as the engine's `legalPlacePlanets` offers it. `spelling` selects which
 *  of the two wire names the existing-planet side arrives under (doc 01 §2's rename hazard). */
function placePlanet(
  planet: string,
  attachment:
    | null
    | { existing: string; existingSide: Side; newSide: Side; spelling?: 'current' | 'legacy' },
): Command {
  if (attachment === null) {
    return { '@type': 'PlacePlanet', player: 'p1', planet, attachment: null } as unknown as Command
  }
  const sideKey =
    attachment.spelling === 'legacy' ? 'existingSide' : 'existingPlanetPrintedSide'
  return {
    '@type': 'PlacePlanet',
    player: 'p1',
    planet,
    attachment: {
      existingPlanet: attachment.existing,
      [sideKey]: attachment.existingSide,
      newPlanetPrintedSide: attachment.newSide,
    },
  } as unknown as Command
}

/** The layout of a two-planet galaxy joined by one route at the given printed sides. */
function seedLayout(seedSideA: Side, seedSideB: Side) {
  const routes = [normal(1, SEED_A, seedSideA, SEED_B, seedSideB)]
  return { routes, layout: deriveGalaxyLayout(routes, [SEED_A, SEED_B]) }
}

describe('deriveSetupPlacementGhosts — the round-trip property (doc 03 §4, risk R1)', () => {
  it('places every ghost exactly where deriveGalaxyLayout later places the planet (256 cases)', () => {
    let checked = 0
    for (const seedSideA of SIDES) {
      for (const seedSideB of SIDES) {
        const { routes, layout } = seedLayout(seedSideA, seedSideB)

        for (const existingSide of SIDES) {
          for (const newSide of SIDES) {
            const candidate = placePlanet(NEW_PLANET, {
              existing: SEED_B,
              existingSide,
              newSide,
            })

            const { ghosts, diagnostics } = deriveSetupPlacementGhosts(
              [candidate],
              layout,
              PLANET_ID_MAPPING,
            )
            expect(diagnostics).toEqual([])
            expect(ghosts).toHaveLength(1)
            const ghost = ghosts[0]!

            // ── apply the candidate, exactly as the engine would: the accepted attachment IS a
            //    NormalRoute between the two named printed sides.
            const applied = deriveGalaxyLayout(
              [...routes, normal(2, SEED_B, existingSide, NEW_PLANET, newSide)],
              [SEED_A, SEED_B, NEW_PLANET],
            )
            const placed = applied.planets.get(NEW_PLANET)
            const label = `seed ${seedSideA}/${seedSideB}, attach ${existingSide}->${newSide}`

            expect(placed, label).toBeDefined()
            expect(placed!.pos, `${label}: grid cell`).toEqual(ghost.grid)
            expect(placed!.quarterTurns, `${label}: quarter turns`).toBe(ghost.quarterTurns)
            expect(placed!.rotationY, `${label}: rotationY`).toBe(ghost.rotationY)
            checked++
          }
        }
      }
    }
    expect(checked).toBe(256)
  })

  it('exercises all four quarter-turn values of the ATTACHED-TO planet (the fixture is not degenerate)', () => {
    const seen = new Set<number>()
    for (const seedSideA of SIDES) {
      for (const seedSideB of SIDES) {
        const { layout } = seedLayout(seedSideA, seedSideB)
        seen.add(layout.planets.get(SEED_B)!.quarterTurns)
      }
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })

  // ── NEGATIVE CONTROL ───────────────────────────────────────────────────────────────────────
  // Doc 03 §4 instructs the caller to feed `placeNeighbour` "the compass direction of
  // `existingPlanetPrintedSide` (i.e. `rotateDirection(printedDir, existingPlacement.
  // quarterTurns)`)". `placeNeighbour` performs that rotation on its own first line, so following
  // the doc applies `quarterTurns` twice. This reproduces the doc's arithmetic and shows it
  // disagreeing with the real layout — i.e. proves the round-trip test above would have caught the
  // mistake had it been made, rather than passing regardless.
  it('the pre-rotation doc 03 §4 specifies produces a DIFFERENT (wrong) placement', () => {
    let disagreements = 0
    let comparisons = 0
    for (const seedSideA of SIDES) {
      for (const seedSideB of SIDES) {
        const { routes, layout } = seedLayout(seedSideA, seedSideB)
        const existingPlacement = layout.planets.get(SEED_B)!
        for (const existingSide of SIDES) {
          for (const newSide of SIDES) {
            const base = {
              x: existingPlacement.pos.x,
              z: existingPlacement.pos.z,
              quarterTurns: existingPlacement.quarterTurns,
            }
            const docsWay = placeNeighbour(
              base,
              rotateDirection(SIDE_TO_DIR[existingSide], existingPlacement.quarterTurns),
              SIDE_TO_DIR[newSide],
            )
            const truth = deriveGalaxyLayout(
              [...routes, normal(2, SEED_B, existingSide, NEW_PLANET, newSide)],
              [SEED_A, SEED_B, NEW_PLANET],
            ).planets.get(NEW_PLANET)!
            comparisons++
            if (
              docsWay.x !== truth.pos.x ||
              docsWay.z !== truth.pos.z ||
              docsWay.quarterTurns !== truth.quarterTurns
            ) {
              disagreements++
            }
          }
        }
      }
    }
    expect(comparisons).toBe(256)
    // Measured: 192 of the 256 cases disagree. The 64 that agree are exactly the four seed pairs
    // that leave the attached-to planet at `quarterTurns === 0` (4 seed pairs x 16 attach pairs),
    // where the double rotation is a no-op — which is precisely why a fixture with one unrotated
    // planet would have shipped this bug. Asserted as an exact number so a change that quietly
    // makes the two arithmetics agree (i.e. removes the distinction this test exists to make)
    // fails here rather than silently weakening the control.
    expect(disagreements).toBe(192)
  })
})

describe('deriveSetupPlacementGhosts — candidate → ghost mapping', () => {
  const { layout } = seedLayout('NORTH', 'SOUTH')

  it('emits one ghost per attached candidate, in candidate order, with the right commandIndex', () => {
    const candidates = [
      placePlanet(NEW_PLANET, { existing: SEED_B, existingSide: 'NORTH', newSide: 'SOUTH' }),
      placePlanet(NEW_PLANET, { existing: SEED_B, existingSide: 'EAST', newSide: 'WEST' }),
      placePlanet(NEW_PLANET, { existing: SEED_A, existingSide: 'WEST', newSide: 'EAST' }),
    ]
    const { ghosts, emptyMapCommandIndex } = deriveSetupPlacementGhosts(
      candidates,
      layout,
      PLANET_ID_MAPPING,
    )
    expect(ghosts.map((g) => g.commandIndex)).toEqual([0, 1, 2])
    expect(emptyMapCommandIndex).toBeNull()
  })

  it('mints a stable key of `<existingUiId>-<existingPrintedDir>-<newPrintedDir>`', () => {
    const { ghosts } = deriveSetupPlacementGhosts(
      [placePlanet(NEW_PLANET, { existing: SEED_B, existingSide: 'EAST', newSide: 'WEST' })],
      layout,
      PLANET_ID_MAPPING,
    )
    // EAST -> 'R', WEST -> 'L' (galaxyLayout's SIDE_TO_DIR, pinned by planetIdMap.test.ts).
    expect(ghosts[0]!.key).toBe(`${SEED_B}-R-L`)
  })

  it('is deterministic — the same inputs give byte-identical ghosts', () => {
    const candidates = [
      placePlanet(NEW_PLANET, { existing: SEED_B, existingSide: 'NORTH', newSide: 'SOUTH' }),
    ]
    expect(deriveSetupPlacementGhosts(candidates, layout, PLANET_ID_MAPPING)).toEqual(
      deriveSetupPlacementGhosts(candidates, layout, PLANET_ID_MAPPING),
    )
  })

  it('reads BOTH wire spellings of the existing-planet side to the same ghost', () => {
    const current = deriveSetupPlacementGhosts(
      [placePlanet(NEW_PLANET, { existing: SEED_B, existingSide: 'EAST', newSide: 'WEST' })],
      layout,
      PLANET_ID_MAPPING,
    )
    const legacy = deriveSetupPlacementGhosts(
      [
        placePlanet(NEW_PLANET, {
          existing: SEED_B,
          existingSide: 'EAST',
          newSide: 'WEST',
          spelling: 'legacy',
        }),
      ],
      layout,
      PLANET_ID_MAPPING,
    )
    expect(legacy).toEqual(current)
    expect(legacy.diagnostics).toEqual([])
  })

  it('rotationY is always `rotationYForQuarterTurns(quarterTurns)`', () => {
    for (const existingSide of SIDES) {
      for (const newSide of SIDES) {
        const { ghosts } = deriveSetupPlacementGhosts(
          [placePlanet(NEW_PLANET, { existing: SEED_B, existingSide, newSide })],
          layout,
          PLANET_ID_MAPPING,
        )
        expect(ghosts[0]!.rotationY).toBe(rotationYForQuarterTurns(ghosts[0]!.quarterTurns))
      }
    }
  })
})

describe('deriveSetupPlacementGhosts — the empty map and the honest-absence cases', () => {
  const { layout } = seedLayout('NORTH', 'SOUTH')
  const emptyLayout = deriveGalaxyLayout([], [])

  it('an empty map yields zero ghosts and names the attachment:null candidate instead', () => {
    const { ghosts, emptyMapCommandIndex, diagnostics } = deriveSetupPlacementGhosts(
      [placePlanet(NEW_PLANET, null)],
      emptyLayout,
      PLANET_ID_MAPPING,
    )
    expect(ghosts).toEqual([])
    expect(emptyMapCommandIndex).toBe(0)
    expect(diagnostics).toEqual([])
  })

  it('an empty candidate list is inert', () => {
    expect(deriveSetupPlacementGhosts([], layout, PLANET_ID_MAPPING)).toEqual({
      ghosts: [],
      emptyMapCommandIndex: null,
      diagnostics: [],
    })
  })

  it('drops (with a diagnostic) a candidate naming a planet outside the manifest', () => {
    const { ghosts, diagnostics } = deriveSetupPlacementGhosts(
      [placePlanet(NEW_PLANET, { existing: 'not_a_planet', existingSide: 'NORTH', newSide: 'SOUTH' })],
      layout,
      PLANET_ID_MAPPING,
    )
    expect(ghosts).toEqual([])
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]).toContain('not_a_planet')
  })

  it('drops (with a diagnostic) a candidate whose existing planet is not on the board yet', () => {
    const { ghosts, diagnostics } = deriveSetupPlacementGhosts(
      [placePlanet(NEW_PLANET, { existing: 'torus', existingSide: 'NORTH', newSide: 'SOUTH' })],
      layout,
      PLANET_ID_MAPPING,
    )
    expect(ghosts).toEqual([])
    expect(diagnostics[0]).toContain('no derived placement')
  })

  it('drops (with a diagnostic) an attachment carrying NEITHER spelling — never a guessed side', () => {
    const broken = {
      '@type': 'PlacePlanet',
      player: 'p1',
      planet: NEW_PLANET,
      attachment: { existingPlanet: SEED_B, newPlanetPrintedSide: 'SOUTH' },
    } as unknown as Command
    const { ghosts, diagnostics } = deriveSetupPlacementGhosts([broken], layout, PLANET_ID_MAPPING)
    expect(ghosts).toEqual([])
    expect(diagnostics[0]).toContain('no readable existing-planet side')
  })

  it('ignores a non-PlacePlanet command with a diagnostic rather than throwing', () => {
    const { ghosts, diagnostics } = deriveSetupPlacementGhosts(
      [{ '@type': 'DeclineBasePlacement', player: 'p1' } as unknown as Command],
      layout,
      PLANET_ID_MAPPING,
    )
    expect(ghosts).toEqual([])
    expect(diagnostics[0]).toContain('not a PlacePlanet')
  })
})

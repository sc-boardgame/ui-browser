/**
 * Fixture invariant tests — guards the whole data-driven UI. These fixtures are what
 * both the Scene and HUD agents render from; a silent inconsistency here (a direction
 * missing for a real connection, a card id with no catalog entry, an asset URL that
 * was never actually copied to public/assets/) would surface as a visual bug far from
 * its root cause. Keep these green whenever the fixtures change.
 */
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DIRECTION_AXIS, worldModelUrl } from '../../scene/constants'
import { ORDER_MARKER_KINDS, ORDER_MARKER_LEADERS, orderMarkerArt } from '../../scene/map/tokens/orderMarkerAssets'
import { zAxisColorArt } from '../../scene/map/tokens/zAxisMarkerAssets'
import { LEADER_SLUGS, cardBackArtPath } from '../../state/cardBackArt'
import { planetId } from '../types'
import type { Direction } from '../types'
import { mockCatalog } from './catalog'
import { mockPlayerView } from './playerView'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/engine/fixtures -> ui-browser root is three levels up.
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')

/** '/assets/foo/bar.jpg' -> <ui-browser>/public/assets/foo/bar.jpg (see public/ serving convention). */
function assetUrlToFsPath(url: string): string {
  return join(UI_BROWSER_ROOT, 'public', url)
}

function expectAssetShipped(url: string, context: string) {
  const fsPath = assetUrlToFsPath(url)
  expect(existsSync(fsPath), `${context}: expected ${url} to exist at ${fsPath}`).toBe(true)
}

const planetsById = new Map(mockPlayerView.planets.map((p) => [p.id, p]))

describe('planet directions <-> connections consistency', () => {
  it('every connection references two planets that exist in the fixture', () => {
    for (const [a, b] of mockPlayerView.connections) {
      expect(planetsById.has(a), `connection references unknown planet ${a}`).toBe(true)
      expect(planetsById.has(b), `connection references unknown planet ${b}`).toBe(true)
    }
  })

  it('has no duplicate connection entries (either order)', () => {
    const seen = new Set<string>()
    for (const [a, b] of mockPlayerView.connections) {
      const key = [a, b].sort().join('|')
      expect(seen.has(key), `duplicate connection between ${a} and ${b}`).toBe(false)
      seen.add(key)
    }
  })

  it("each connected pair's directions match the fixed axis convention (A's side <-> B's opposite side)", () => {
    for (const [aId, bId] of mockPlayerView.connections) {
      const a = planetsById.get(aId)!
      const b = planetsById.get(bId)!

      const dx = b.pos.x - a.pos.x
      const dz = b.pos.z - a.pos.z
      // Fixtures only use axis-aligned single-step grid neighbors (see scene/constants.ts
      // GRID_SPACING / gridToWorld) — a connection must move along exactly one axis.
      expect(
        (dx !== 0 && dz === 0) || (dx === 0 && dz !== 0),
        `${aId}->${bId} must be an axis-aligned single-step neighbor, got pos delta {x:${dx}, z:${dz}}`,
      ).toBe(true)

      // Find the Direction whose DIRECTION_AXIS unit vector points from A toward B.
      const aToB = (Object.keys(DIRECTION_AXIS) as Direction[]).find((d) => {
        const axis = DIRECTION_AXIS[d]
        return Math.sign(axis.x) === Math.sign(dx) && Math.sign(axis.z) === Math.sign(dz)
      })
      expect(
        aToB,
        `no Direction in DIRECTION_AXIS matches the offset from ${aId} to ${bId}`,
      ).toBeDefined()

      const OPPOSITE: Record<Direction, Direction> = { U: 'D', D: 'U', L: 'R', R: 'L' }
      const bToA = OPPOSITE[aToB!]

      expect(
        a.directions,
        `${aId} connects toward ${bId} (${aToB}) but is missing '${aToB}' in directions`,
      ).toContain(aToB)
      expect(
        b.directions,
        `${bId} connects toward ${aId} (${bToA}) but is missing '${bToA}' in directions`,
      ).toContain(bToA)
    }
  })
})

describe('planet areas <-> areaCount consistency (iteration 2)', () => {
  it('every planet has areas.length === areaCount', () => {
    for (const planet of mockPlayerView.planets) {
      expect(
        planet.areas.length,
        `${planet.id}: areas.length (${planet.areas.length}) !== areaCount (${planet.areaCount})`,
      ).toBe(planet.areaCount)
    }
  })

  it('every area index is 0-based and sequential', () => {
    for (const planet of mockPlayerView.planets) {
      expect(planet.areas.map((a) => a.index)).toEqual(planet.areas.map((_, i) => i))
    }
  })
})

describe('zAxisStubs <-> directions consistency (iteration 2)', () => {
  it('every zAxisStubs entry is a member of the planet directions', () => {
    for (const planet of mockPlayerView.planets) {
      for (const stub of planet.zAxisStubs ?? []) {
        expect(
          planet.directions,
          `${planet.id}: zAxisStubs entry '${stub}' is not in directions [${planet.directions.join(', ')}]`,
        ).toContain(stub)
      }
    }
  })
})

describe('zAxisRouteMarkers (real z-axis routes, distinct from the deprecated zAxisStubs)', () => {
  it('every zAxisRouteMarkers entry is a member of the planet directions', () => {
    for (const planet of mockPlayerView.planets) {
      for (const marker of planet.zAxisRouteMarkers ?? []) {
        expect(
          planet.directions,
          `${planet.id}: zAxisRouteMarkers direction '${marker.direction}' is not in directions [${planet.directions.join(', ')}]`,
        ).toContain(marker.direction)
      }
    }
  })

  it("every zAxisRouteMarkers colorName resolves to a shipped z-axis marker jpg", () => {
    for (const planet of mockPlayerView.planets) {
      for (const marker of planet.zAxisRouteMarkers ?? []) {
        expectAssetShipped(zAxisColorArt(marker.colorName), `${planet.id} zAxisRouteMarkers (${marker.colorName})`)
      }
    }
  })

  it("square.obj (the z-axis marker model) is shipped", () => {
    expectAssetShipped('/assets/models/square.obj', 'z-axis marker model')
  })

  it('the mockup pair (vyctorv D / tarsonis U) is seeded and shares one color', () => {
    const vyctorv = planetsById.get(planetId('vyctorv'))!
    const tarsonis = planetsById.get(planetId('tarsonis'))!
    expect(vyctorv.zAxisRouteMarkers).toEqual([{ direction: 'D', colorName: 'yellow' }])
    expect(tarsonis.zAxisRouteMarkers).toEqual([{ direction: 'U', colorName: 'yellow' }])
  })
})

describe('planet directions -> World*.obj resolution', () => {
  it('every planet resolves to a model file actually shipped in public/assets/models (or has a modelOverride)', () => {
    for (const planet of mockPlayerView.planets) {
      const meta = mockCatalog.planetsMeta[planet.id]
      const modelUrl = meta?.modelOverride ?? worldModelUrl(planet.directions)
      expectAssetShipped(modelUrl, `planet ${planet.id} model`)
    }
  })
})

describe('catalog asset URLs are all actually shipped under public/assets/', () => {
  it('cardBackArt exists', () => {
    expectAssetShipped(mockCatalog.cardBackArt, 'catalog.cardBackArt')
  })

  it('every card def art exists', () => {
    for (const card of Object.values(mockCatalog.cards)) {
      // `CardDef.art` is optional (hookup Phase 3 — live cards render a placeholder face), but
      // the MOCK catalog always sets it; assert the shipped path for every card that has one.
      if (card.art) expectAssetShipped(card.art, `card ${card.id} (${card.name})`)
    }
  })

  it('every planet meta faceArt exists', () => {
    for (const [id, meta] of Object.entries(mockCatalog.planetsMeta)) {
      expectAssetShipped(meta.faceArt, `planetsMeta ${id} faceArt`)
    }
  })

  // [Live-testing bug fix] Every base-game leader's order-marker set was copied per-leader
  // (scripts/prep-assets.mjs), not just Arcturus Mengsk's — guard against a leader/kind gap
  // silently falling back to a missing texture (see orderMarkerAssets.ts).
  it('every leader has a shipped order-marker asset for every kind (incl. the face-down stand-in)', () => {
    for (const leader of ORDER_MARKER_LEADERS) {
      for (const kind of ORDER_MARKER_KINDS) {
        expectAssetShipped(orderMarkerArt(leader, kind), `order marker ${leader}/${kind}`)
      }
    }
  })

  // Draw-pile-uses-local-faction-back task: every base-game leader's own card back (per
  // `src/state/cardBackArt.ts`) must actually be copied, not just the shared fallback above —
  // otherwise the draw pile would silently 404 for any leader other than Arcturus Mengsk.
  it('every leader has a shipped card-back asset', () => {
    for (const leader of LEADER_SLUGS) {
      expectAssetShipped(cardBackArtPath(leader), `card back ${leader}`)
    }
  })
})

describe('PlanetId <-> PlanetMeta coverage', () => {
  it('every planet in the view has a catalog planetsMeta entry', () => {
    for (const planet of mockPlayerView.planets) {
      expect(mockCatalog.planetsMeta[planet.id], `no planetsMeta for ${planet.id}`).toBeDefined()
    }
  })
})

describe('CardId references resolve in the catalog', () => {
  it('every hand card id resolves', () => {
    for (const id of mockPlayerView.localPlayer.hand) {
      expect(mockCatalog.cards[id], `hand card ${id} has no catalog entry`).toBeDefined()
    }
  })

  it('every event-card-in-play id resolves', () => {
    for (const id of mockPlayerView.localPlayer.eventCardsInPlay) {
      expect(mockCatalog.cards[id], `event card ${id} has no catalog entry`).toBeDefined()
    }
  })

  // Iteration 6, Stream H3 (doc `.../iteration6/10-technology-purchase.md` §9.3): the frozen-
  // contract lockstep rule — a `playAreaTechnologies` entry with no matching `mockCatalog.cards`
  // entry would render `TechnologiesInPlay.tsx`'s region with a card `<Card>` can't resolve,
  // silently doing nothing rather than proving the region actually renders in mock mode.
  it('every play-area-technology id resolves', () => {
    for (const id of mockPlayerView.localPlayer.playAreaTechnologies) {
      expect(mockCatalog.cards[id], `play-area technology ${id} has no catalog entry`).toBeDefined()
    }
  })

  it('discardTopId, if present, resolves in the catalog', () => {
    // LocalPlayerState.discardTopId is optional (Phase 7 addition) — the engine may
    // legitimately expose only a `discardCount` and no top-card id, in which case
    // `<DrawDiscardPiles>` falls back to a neutral empty/count-only placeholder slot (the
    // discard is public/face-up, so there's no face-down card back to show instead). When
    // discardTopId IS present it must resolve, same as hand/event-card ids.
    const { discardTopId } = mockPlayerView.localPlayer
    if (discardTopId === undefined) return
    expect(
      mockCatalog.cards[discardTopId],
      `discardTopId ${discardTopId} has no catalog entry`,
    ).toBeDefined()
  })
})

describe('unit group / order slot owners are real players', () => {
  const playerIds = new Set(mockPlayerView.players.map((p) => p.id))

  it('every unit group owner is a player in the view', () => {
    for (const planet of mockPlayerView.planets) {
      for (const group of planet.unitGroups) {
        expect(
          playerIds.has(group.ownerId),
          `unit group ${group.id} on ${planet.id} has unknown owner ${group.ownerId}`,
        ).toBe(true)
      }
    }
  })

  it('every order slot owner is a player in the view', () => {
    for (const planet of mockPlayerView.planets) {
      for (const slot of planet.orderSlots) {
        expect(
          playerIds.has(slot.ownerId),
          `order slot ${slot.id} on ${planet.id} has unknown owner ${slot.ownerId}`,
        ).toBe(true)
      }
    }
  })

  it('every base owner is a player in the view', () => {
    for (const planet of mockPlayerView.planets) {
      for (const base of planet.bases) {
        expect(
          playerIds.has(base.ownerId),
          `base on ${planet.id} has unknown owner ${base.ownerId}`,
        ).toBe(true)
      }
    }
  })
})

describe('routeMarkers <-> connections consistency (iteration 3, A5/B3)', () => {
  // Valid route ids a marker may sit on: a real connection's midpoint (A5) OR a flagged
  // z-axis stub's snappoint (B3, `zaxis-<planetId>-<direction>`, see scene/map/zAxis.ts).
  const connectionRouteIds = new Set(
    mockPlayerView.connections.map(([a, b]) => `route-${a}-${b}`),
  )
  const zAxisRouteIds = new Set(
    mockPlayerView.planets.flatMap((p) =>
      (p.zAxisStubs ?? []).map((d) => `zaxis-${p.id}-${d}`),
    ),
  )

  it('every seeded route marker sits on a real connection route or a z-axis stub snap', () => {
    for (const marker of mockPlayerView.routeMarkers ?? []) {
      expect(
        connectionRouteIds.has(marker.routeId) || zAxisRouteIds.has(marker.routeId),
        `route marker ${marker.id} references unknown route ${marker.routeId}`,
      ).toBe(true)
    }
  })

  it('route marker ids are unique', () => {
    const ids = (mockPlayerView.routeMarkers ?? []).map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('localPlayerId sanity', () => {
  it('localPlayerId matches a player in players[]', () => {
    expect(mockPlayerView.players.some((p) => p.id === mockPlayerView.localPlayerId)).toBe(true)
  })
})

// --- iteration 3: worker pool + resource summary + per-card workersPlaced (03 §2) ---
describe('localPlayer worker/resource fields present (iteration 3)', () => {
  const local = mockPlayerView.localPlayer

  it('localPlayer.workers has numeric available + unavailable', () => {
    expect(typeof local.workers.available).toBe('number')
    expect(typeof local.workers.unavailable).toBe('number')
  })

  it('localPlayer.resourceSummary has a numeric value + workers per resource type', () => {
    for (const type of ['crystal', 'gas'] as const) {
      const summary = local.resourceSummary[type]
      expect(summary, `resourceSummary.${type} missing`).toBeDefined()
      expect(typeof summary.value).toBe('number')
      expect(typeof summary.workers).toBe('number')
    }
  })

  it('every resource card has a numeric workersPlaced (>= 0)', () => {
    for (const card of local.resourceCards) {
      expect(typeof card.workersPlaced, `${card.id}.workersPlaced not a number`).toBe('number')
      expect(card.workersPlaced).toBeGreaterThanOrEqual(0)
    }
  })

  it('the compact summary is an INDEPENDENT aggregate, not a sum of workersPlaced (cardinal rule)', () => {
    // The fixture deliberately seeds summary.gas.workers (3) different from the sum of gas
    // cards' workersPlaced (2) — the UI must never derive one from the other.
    const gasPlacedSum = local.resourceCards
      .filter((c) => c.type === 'gas')
      .reduce((n, c) => n + c.workersPlaced, 0)
    expect(local.resourceSummary.gas.workers).not.toBe(gasPlacedSum)
  })
})

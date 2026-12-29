/** Everything that can appear, move or vanish on the map, by a key that survives a move. */
import type { PlayerView } from '../../engine/types'
import type { ProjectionIndex } from '../projection/projectView'

export type PieceKind =
  | 'planet'
  | 'unit'
  | 'transport'
  | 'base'
  | 'installation'
  | 'guardToken'
  | 'conquestToken'
  | 'order'
  | 'depletion'

export type PieceOrderKind = 'build' | 'mobilize' | 'research' | 'star' | 'unknown'

export interface Piece {
  key: string
  kind: PieceKind
  /** What the scene draws it under. A unit's changes when others in its group come and go. */
  tokenId: string
  /** The area, planet or route it is on; a different one means it moved. */
  place: string
  planetId: string | null
  ownerId: string | null
  /** The wire id's fields joined up, as `wireIdsIn` spells them; null for pieces without one. */
  wireId: string | null
  unitDefId?: string
  hero?: boolean
  heroArt?: string
  orderKind?: PieceOrderKind
  /** Whether a face-up order token is a special order's golden one. */
  orderSpecial?: boolean
}

export const unitTokenId = (groupId: string, member: number): string => `${groupId}#${member}`
export const planetTokenId = (planetId: string): string => `planet-${planetId}`
export const depletionTokenId = (planetId: string, area: number): string =>
  `depletion-${planetId}-a${area}`

interface WireId {
  owner?: unknown
  type?: unknown
  index?: unknown
}

/** One spelling for a wire id wherever it turns up, whatever order its fields are in. */
export function wireIdKey(id: WireId): string {
  return `${String(id.owner)}|${typeof id.type === 'string' ? id.type : ''}|${String(id.index)}`
}

export function boardPieces(
  view: Pick<PlayerView, 'planets' | 'routeMarkers' | 'players'>,
  index: Pick<ProjectionIndex, 'unitsByGroup' | 'baseIdByUiBase' | 'transportIdByUiMarker'>,
): Map<string, Piece> {
  const pieces = new Map<string, Piece>()
  const heroArt = new Map(view.players.map((p) => [p.id as string, p.heroArt]))
  const add = (piece: Omit<Piece, 'heroArt'>): void => {
    const art = piece.ownerId === null ? undefined : heroArt.get(piece.ownerId)
    pieces.set(piece.key, { ...piece, heroArt: art })
  }

  for (const planet of view.planets) {
    const planetId = planet.id as string
    const areaOf = (i: number | undefined): string => `${planetId}#${i ?? 0}`
    const onPlanet = { planetId, wireId: null }
    add({
      ...onPlanet,
      key: planetTokenId(planetId),
      kind: 'planet',
      tokenId: planetTokenId(planetId),
      place: planetId,
      ownerId: null,
    })
    for (const group of planet.unitGroups) {
      const members = index.unitsByGroup.get(group.id) ?? []
      members.forEach((id, i) => {
        add({
          key: `unit:${wireIdKey(id)}`,
          kind: 'unit',
          tokenId: unitTokenId(group.id, i),
          place: areaOf(group.areaIndex),
          planetId,
          ownerId: group.mindControlledBy ?? group.ownerId,
          wireId: wireIdKey(id),
          unitDefId: group.unitDefId,
          hero: group.hero,
        })
      })
    }
    for (const base of planet.bases) {
      const id = index.baseIdByUiBase.get(base.id)
      add({
        ...onPlanet,
        // `base.id` names the area, and a base can lift off to another one.
        key: id ? `base:${wireIdKey(id)}` : base.id,
        kind: 'base',
        tokenId: base.id,
        place: areaOf(base.areaIndex),
        ownerId: base.ownerId,
        wireId: id ? wireIdKey(id) : null,
      })
    }
    const tokens = [
      ['installation', planet.installations],
      ['guardToken', planet.guardTokens],
      ['conquestToken', planet.conquestPointTokens],
    ] as const
    for (const [kind, list] of tokens) {
      for (const token of list ?? []) {
        add({
          ...onPlanet,
          key: token.id,
          kind,
          tokenId: token.id,
          place: areaOf(token.areaIndex),
          ownerId: token.ownerId,
        })
      }
    }
    for (const slot of planet.orderSlots) {
      add({
        ...onPlanet,
        key: slot.id,
        kind: 'order',
        tokenId: slot.id,
        place: planetId,
        ownerId: slot.ownerId,
        orderKind: slot.kind ?? 'unknown',
        orderSpecial: slot.special,
      })
    }
    for (const area of planet.areas) {
      if (!area.depletion || area.depletion === 'NONE') continue
      const tokenId = depletionTokenId(planetId, area.index)
      add({
        ...onPlanet,
        // A second depletion is a new marker on the same spot.
        key: `${tokenId}-${area.depletion}`,
        kind: 'depletion',
        tokenId,
        place: areaOf(area.index),
        ownerId: null,
      })
    }
  }

  for (const marker of view.routeMarkers ?? []) {
    const id = index.transportIdByUiMarker.get(marker.id)
    pieces.set(marker.id, {
      key: marker.id,
      kind: 'transport',
      tokenId: marker.id,
      place: marker.routeId,
      planetId: null,
      ownerId: id?.owner ?? null,
      wireId: id ? wireIdKey(id) : null,
      heroArt: marker.heroArt,
    })
  }
  return pieces
}

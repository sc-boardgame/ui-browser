/**
 * What the hero staging tile shows (`hud/hero/HeroStaging.tsx`): which hero the server is
 * waiting for the viewer to put on the board right now, its figure, and whether it may be
 * declined.
 *
 * Two engine windows, both read as a presence check over `legal` (never a frame-field or phase
 * test, the same discipline `grantedUnits.ts` follows):
 * - **place** — a revealed Stage II hero card (`HERO-BW-020`,
 *   `RegroupingFrame.pendingHeroPlacements`): the engine offers `PlaceHero`s, each naming the
 *   card.
 * - **respawn** — Torrasque's end-of-Regrouping respawn (`HERO-BW-030`): `RespawnHero`s, which
 *   name no card (a player holds exactly one Stage II card), plus `DeclineHeroRespawn`.
 *
 * The figure comes from the card's own `GrantsHero.figure` in the served catalog — never guessed
 * from a faction. When the card cannot be resolved the offer still renders, label-only.
 */
import type {
  CatalogIndex,
  Command,
  LeadershipCardEffectJson,
  LeadershipCardId,
  PlayerView as WirePlayerView,
} from 'sc-console/core'
import { heroPlacementsFromLegal, matchDeclineHeroRespawn } from './commandBridge'

export interface HeroPlacementOffer {
  mode: 'place' | 'respawn'
  /** The hero's printed card name (`Fenix`), or a generic label when the catalog can't name it. */
  name: string
  /** The hero's figure as a raw wire unit id (`protoss_dragoon`); `undefined` when unknown. */
  figure: string | undefined
  /** Torrasque's respawn may be declined; a revealed hero must be placed. */
  canDecline: boolean
  /** Whether any area accepts the hero right now (`false` = only the decline is on offer). */
  placeable: boolean
}

function grantsHero(
  catalog: CatalogIndex | undefined,
  card: LeadershipCardId,
): LeadershipCardEffectJson | undefined {
  return catalog?.leadershipCard(card)?.effects.find((e) => e.kind === 'GrantsHero')
}

/** The viewer's own hero card for a respawn — their chosen Leadership card whose `GrantsHero`
 *  respawns at the end of Regrouping (Torrasque), else any hero card they chose. */
function ownRespawnCard(
  catalog: CatalogIndex | undefined,
  view: WirePlayerView | undefined,
): LeadershipCardId | undefined {
  const me = view?.state.players.find((p) => p.value.id === view.player)?.value
  const cards = me?.chosenLeadershipCards ?? []
  return (
    cards.find((c) => grantsHero(catalog, c)?.respawnsAtEndOfRegrouping === true) ??
    cards.find((c) => grantsHero(catalog, c) !== undefined)
  )
}

export function heroPlacementOffer(
  legal: readonly Command[],
  catalog: CatalogIndex | undefined,
  view: WirePlayerView | undefined,
): HeroPlacementOffer | null {
  const placements = heroPlacementsFromLegal(legal)
  const canDecline = matchDeclineHeroRespawn(legal).candidates.length > 0
  if (placements.length === 0 && !canDecline) return null

  const first = placements[0]
  const mode = first?.['@type'] === 'PlaceHero' ? 'place' : 'respawn'
  const card = first?.['@type'] === 'PlaceHero' ? first.card : ownRespawnCard(catalog, view)
  const figure = card ? grantsHero(catalog, card)?.figure : undefined
  const name = (card && catalog?.leadershipCardName(card)) || 'Hero'
  return {
    mode,
    name,
    figure: typeof figure === 'string' ? figure : undefined,
    canDecline,
    placeable: placements.length > 0,
  }
}

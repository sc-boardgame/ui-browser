/**
 * Pure derivation of the LOCAL player's faction accent color (Stream B3, HUD theming). Kept
 * separate from `factions.ts` (which is heroArt-keyed, not player/store-aware) and from
 * `useFactionTheme.ts` (which applies this to the DOM) so the lookup itself stays trivially
 * testable without a store or React.
 */
import type { PlayerId, PlayerSummary } from '../engine/types'
import { factionColorFromHeroArt } from './factions'

/** Find the local player in `players` (by `localPlayerId`) and return their faction color.
 *  Missing/unmatched local player falls through to `factionColorFromHeroArt(undefined)`'s
 *  fallback — never throws. */
export function factionAccentColor(
  players: PlayerSummary[],
  localPlayerId: PlayerId | string | null | undefined,
): string {
  const local = players.find((p) => p.id === localPlayerId)
  return factionColorFromHeroArt(local?.heroArt)
}

/**
 * leadershipResolution — composing the extra choices two Brood War Leadership cards ask for, so
 * they are made on the board rather than typed into the console:
 *
 *  - **Storage Facilities** (`GrantsResourceTokensAtGameStartAndEachRegroupingPhase`): committing
 *    it REQUIRES a `GrantsResourceTokensChoice` whose counts sum to the card's `atGameStart`
 *    (`LeadershipDecider.validStorageFacilitiesGameStartResolution`, rulesEngine). The server never
 *    offers it bare, so this is the one place a `ChooseLeadershipCard` is assembled rather than
 *    selected — exactly the fields the console's own composer asks for, nothing more.
 *  - **Storage Facilities, each Regrouping** (`ChooseRegroupingResourceTokens`, `RES-BW-105`):
 *    `legal` offers two canonical candidates, all mineral or all gas, at the full cap. The cap is
 *    read off those candidates, and the split re-uses the offered command with its `tokens` swapped.
 *  - **Emperor Arcturus I** (`SelectsOwnStartingPlanetsAndMayReassignFirstPlayer`): both powers are
 *    optional, so the bare legal candidate is the starting point and the resolution is layered on
 *    it (two distinct reachable planets and/or a seated new first player — api-reference §8.2).
 *  - **Teeming Spawn, Subtle Influence, The Swarm Flies** (the Zerg Stage III cards): `legal` offers
 *    one candidate per target (a planet each, or the Swarm Flies' "destroy none" / "destroy one
 *    per route" pair). The player picks one of those offered candidates on the card
 *    (`offeredResolutionChoices`); nothing is ever chosen for them — sending the first candidate
 *    unasked once built Teeming Spawn's order on whichever planet sorted first (ui-browser #121).
 *
 * Pure: imports `sc-console/core` types only.
 */
import type {
  ChooseLeadershipCard,
  ChooseRegroupingResourceTokens,
  Command,
  MapEntry,
  PlanetDefJson,
  PlayerView as WirePlayerView,
  ResourceType,
} from 'sc-console/core'

/** What the board composed for a card's resolution, in `hud/**`-safe terms. */
export type LeadershipResolutionDraft =
  /** Storage Facilities' game-start grant, split between the two token types. */
  | { kind: 'tokens'; mineral: number; gas: number }
  /** Emperor Arcturus I: `planets` (exactly two) and `newFirstPlayer` are each `null` to decline. */
  | { kind: 'arcturus'; planets: readonly string[] | null; newFirstPlayer: string | null }
  /** One of the candidates `legal` offers for the card, by its `offeredResolutionChoices` key. */
  | { kind: 'offered'; key: string }

/** The wire `Map<ResourceType, Integer>` for a split, zero counts left out. */
export function resourceTokenEntries(
  mineral: number,
  gas: number,
): MapEntry<ResourceType, number>[] {
  const entries: MapEntry<ResourceType, number>[] = []
  if (mineral > 0) entries.push({ key: 'MINERAL', value: mineral })
  if (gas > 0) entries.push({ key: 'GAS', value: gas })
  return entries
}

function sameCard(
  c: ChooseLeadershipCard,
  card: { faction: string; stage: string; index: number },
): boolean {
  return (
    c.card.faction === card.faction && c.card.stage === card.stage && c.card.index === card.index
  )
}

/** Arcturus' planet pick is either declined (`null`) or exactly two distinct planets. */
export function arcturusPlanetsValid(planets: readonly string[] | null): boolean {
  return (
    planets === null ||
    (planets.length === 2 && planets[0] !== planets[1] && planets.every((p) => p !== ''))
  )
}

/**
 * The `ChooseLeadershipCard` to submit for `card`, or `null` when nothing can be sent:
 *  - no draft — the offered bare candidate; never a targeted candidate picked for the player;
 *  - `'offered'` — the offered candidate the player picked on the card;
 *  - `'arcturus'` — that bare candidate with the composed resolution (bare again if both powers
 *    are declined);
 *  - `'tokens'` — a command built for a card the server never offers bare. Still gated on `legal`
 *    offering me SOME `ChooseLeadershipCard`, so it is only ever sent while the roster awaits me.
 */
/** The one stable spelling of an offered candidate's resolution — `'none'` for the bare one. */
export function offeredResolutionKey(c: ChooseLeadershipCard): string {
  return c.resolution == null ? 'none' : JSON.stringify(c.resolution)
}

/** One target the player can pick on the card, as offered by the server. */
export interface OfferedResolutionChoice {
  key: string
  label: string
}

/**
 * The targets `legal` offers for `card`, when its commit is a choice among offered candidates
 * (`ChoosesPlanet`, `DestroysTransports`); `null` for every card that is committed bare or composed
 * on the card instead (Emperor Arcturus I, Storage Facilities). `planetNames` maps a wire planet id
 * to its printed name; an unknown id is shown as is.
 */
export function offeredResolutionChoices(
  legal: readonly Command[] | null,
  card: { faction: string; stage: string; index: number },
  planetNames: ReadonlyMap<string, string>,
): OfferedResolutionChoice[] | null {
  const forCard = (legal ?? []).filter(
    (c): c is ChooseLeadershipCard => c['@type'] === 'ChooseLeadershipCard' && sameCard(c, card),
  )
  const targeted = forCard.some(
    (c) =>
      c.resolution?.['@kind'] === 'ChoosesPlanet' ||
      c.resolution?.['@kind'] === 'DestroysTransports',
  )
  if (!targeted) return null
  return forCard.map((c) => ({
    key: offeredResolutionKey(c),
    label: offeredResolutionLabel(c, planetNames),
  }))
}

function offeredResolutionLabel(
  c: ChooseLeadershipCard,
  planetNames: ReadonlyMap<string, string>,
): string {
  const r = c.resolution
  if (r == null) return 'Destroy no transports'
  switch (r['@kind']) {
    case 'ChoosesPlanet':
      return planetNames.get(r.planet) ?? r.planet
    case 'DestroysTransports': {
      const n = r.transports?.length ?? 0
      return `Destroy ${n} enemy transport${n === 1 ? '' : 's'} (one per route)`
    }
    default:
      return offeredResolutionKey(c)
  }
}

export function leadershipCommitCommand(
  legal: readonly Command[],
  card: { faction: string; stage: string; index: number },
  draft?: LeadershipResolutionDraft,
): ChooseLeadershipCard | null {
  const offered = legal.filter(
    (c): c is ChooseLeadershipCard => c['@type'] === 'ChooseLeadershipCard',
  )
  const forCard = offered.filter((c) => sameCard(c, card))
  const bare = forCard.find((c) => c.resolution == null) ?? null
  if (!draft) return bare
  if (draft.kind === 'offered') {
    return forCard.find((c) => offeredResolutionKey(c) === draft.key) ?? null
  }
  if (draft.kind === 'arcturus') {
    if (!bare || !arcturusPlanetsValid(draft.planets)) return null
    if (draft.planets === null && draft.newFirstPlayer === null) return bare
    return {
      ...bare,
      resolution: {
        '@kind': 'SelectsStartingPlanetsAndReassignsFirstPlayer',
        chosenPlanets: draft.planets === null ? null : [...draft.planets],
        newFirstPlayer: draft.newFirstPlayer,
      },
    }
  }
  const player = offered[0]?.player
  if (player === undefined || draft.mineral < 0 || draft.gas < 0) return null
  return {
    '@type': 'ChooseLeadershipCard',
    player,
    card: {
      faction: card.faction,
      stage: card.stage,
      index: card.index,
    } as ChooseLeadershipCard['card'],
    resolution: {
      '@kind': 'GrantsResourceTokensChoice',
      tokens: resourceTokenEntries(draft.mineral, draft.gas),
    },
  }
}

// ── Storage Facilities, each Regrouping Phase ───────────────────────────────────────────────

export interface RegroupingTokenChoice {
  /** How many tokens may be taken: `min(available workers, maxPerRegroupingPhase)`, as offered. */
  cap: number
  /** One offered candidate — the template the composed split is laid onto. */
  offered: ChooseRegroupingResourceTokens
}

function tokenTotal(tokens: readonly MapEntry<ResourceType, number>[] | undefined): number {
  return (tokens ?? []).reduce((sum, e) => sum + e.value, 0)
}

/** The open Regrouping token grant, or `null` when `legal` offers none to this seat. */
export function regroupingTokenChoice(
  legal: readonly Command[] | null,
): RegroupingTokenChoice | null {
  let best: RegroupingTokenChoice | null = null
  for (const cmd of legal ?? []) {
    if (cmd['@type'] !== 'ChooseRegroupingResourceTokens') continue
    const cap = tokenTotal(cmd.tokens)
    if (!best || cap > best.cap) best = { cap, offered: cmd }
  }
  return best
}

/** The offered command with `mineral` minerals and the rest of the cap as gas. */
export function regroupingTokensCommand(
  choice: RegroupingTokenChoice,
  mineral: number,
): ChooseRegroupingResourceTokens {
  const m = Math.max(0, Math.min(choice.cap, Math.trunc(mineral)))
  return { ...choice.offered, tokens: resourceTokenEntries(m, choice.cap - m) }
}

// ── Emperor Arcturus I's choices ────────────────────────────────────────────────────────────

export interface PlanetOption {
  /** The wire `PlanetDefId`. */
  id: string
  name: string
}

/** What Emperor Arcturus I's editor offers: the reachable planets and the seats. */
export interface ArcturusOptions {
  /** Catalog planets that exist under this ruleset (`CatalogAvailabilityQuery.reachable`), by name. */
  planets: PlanetOption[]
  /** Every seated player, in turn order. */
  seats: string[]
  /** Who holds the first-player token now (`Flow.firstPlayer`), if known. */
  firstPlayer: string | null
}

export function arcturusOptions(
  view: WirePlayerView,
  planets: readonly PlanetDefJson[] | undefined,
): ArcturusOptions {
  const broodWar = view.state.ruleset?.broodWar === true
  const available = (a: string | undefined) =>
    a === undefined || a === 'BOTH' || a === (broodWar ? 'BROOD_WAR_ONLY' : 'BASE_ONLY')
  return {
    planets: (planets ?? [])
      .filter((p) => available(p.availability))
      .map((p) => ({ id: p.id, name: p.printedName }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    seats: [...(view.state.flow.turnOrder ?? [])],
    firstPlayer: view.state.flow.firstPlayer ?? null,
  }
}

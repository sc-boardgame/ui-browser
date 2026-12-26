/**
 * Brood War installation tokens — `PlaceInstallation` [sc-boardgame/ui-browser#100]: the legal-set
 * matcher and the "what does the viewer owe" read behind the staging tile (`commandBridge.ts`'s
 * installation section), and the live gesture layer on top of them (`liveGestures.ts`'s section of
 * the same name) — the area drop/tap submit and its accept predicate.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import {
  installationFallbackName,
  installationPlacementOffer,
  matchPlaceInstallation,
} from './commandBridge'
import {
  handleInstallationAreaClick,
  liveAcceptsInstallationDrop,
  liveInstallationPlacement,
  submitInstallationDrop,
} from './liveGestures'
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'

const place = (planet: string, areaIndex: number): Command =>
  ({ '@type': 'PlaceInstallation', player: 'p1', planet, areaIndex }) as unknown as Command
const other = { '@type': 'PassBuildStep', player: 'p1' } as unknown as Command

/** A wire view whose stack holds `frame` (a `RegroupingFrame`/`SetupFrame` with a decision). */
function wire(frame: Record<string, unknown> | null): WirePlayerView {
  return {
    player: 'p1',
    state: { flow: { stack: frame ? [frame] : [] } },
  } as unknown as WirePlayerView
}
const regrouping = (installation: string | null) =>
  wire({
    '@kind': 'RegroupingFrame',
    step: 'RESOLVE_LEADERSHIP_CARDS',
    pendingInstallationDecision: installation ? { player: 'p1', installation } : null,
  })
const setup = (installation: string) =>
  wire({
    '@kind': 'SetupFrame',
    step: 'PLACE_STARTING_FORCES',
    pendingInstallationDecision: { player: 'p1', installation },
  })

describe('matchPlaceInstallation — an area → the legal PlaceInstallation into it', () => {
  const legal = [place('tarsonis', 0), place('tarsonis', 2), place('vyctor_v', 1), other]

  it('matches exactly the command for that planet and area', () => {
    expect(
      matchPlaceInstallation(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 2 }).candidates,
    ).toEqual([place('tarsonis', 2)])
  })

  it('compares planets in UI id space (engine vyctor_v is ui vyctorv)', () => {
    expect(
      matchPlaceInstallation(legal, { toUiPlanetId: 'vyctorv', toAreaIndex: 1 }).candidates,
    ).toEqual([place('vyctor_v', 1)])
    expect(
      matchPlaceInstallation(legal, { toUiPlanetId: 'vyctor_v', toAreaIndex: 1 }).candidates,
    ).toEqual([])
  })

  it('is inert on an area the engine does not offer, and never needs the console confirm', () => {
    expect(
      matchPlaceInstallation(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 }).candidates,
    ).toEqual([])
    expect(
      matchPlaceInstallation(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 0 }).needsConfirm,
    ).toBe(false)
  })
})

describe('installationPlacementOffer — what the viewer owes, gated on legal', () => {
  it('names the Cerebrate token the RegroupingFrame decision carries, with the offered area count', () => {
    expect(
      installationPlacementOffer(
        [place('tarsonis', 0), place('tarsonis', 2)],
        regrouping('cerebrate_token'),
      ),
    ).toEqual({
      installation: 'cerebrate_token',
      areaCount: 2,
    })
  })

  it("reads Setup's decision too (The Overmind / Warp Gate)", () => {
    expect(
      installationPlacementOffer([place('tarsonis', 0)], setup('overmind_token'))?.installation,
    ).toBe('overmind_token')
  })

  it('is null whenever no PlaceInstallation is legal — even with a decision on the frame (another seat owes it)', () => {
    expect(installationPlacementOffer([other], regrouping('cerebrate_token'))).toBeNull()
    expect(installationPlacementOffer([], regrouping('cerebrate_token'))).toBeNull()
    expect(installationPlacementOffer(null, regrouping('cerebrate_token'))).toBeNull()
  })

  it('still offers the placement when no frame names the type, rather than hiding a legal move', () => {
    expect(installationPlacementOffer([place('tarsonis', 0)], regrouping(null))).toEqual({
      installation: null,
      areaCount: 1,
    })
    expect(installationPlacementOffer([place('tarsonis', 0)], null)).toEqual({
      installation: null,
      areaCount: 1,
    })
  })
})

describe('installationFallbackName', () => {
  it('turns a def id into a readable name', () => {
    expect(installationFallbackName('cerebrate_token')).toBe('Cerebrate')
    expect(installationFallbackName('warp_gate_token')).toBe('Warp Gate')
    expect(installationFallbackName('infested_command_center')).toBe('Infested Command Center')
  })
})

describe('the live installation gesture (drop on an area, or tap one)', () => {
  const submit = vi.fn()
  const session = {
    submit,
    catalog: {
      installation: (id: string) =>
        id === 'cerebrate_token' ? { printedName: 'Cerebrate' } : undefined,
    },
  }

  beforeEach(() => {
    submit.mockReset()
    submit.mockResolvedValue({ ok: true, events: [] })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(session as never)
    useLiveStore.getState().setProjection(regrouping('cerebrate_token'), {} as never)
    useLiveStore.getState().setLegal([place('tarsonis', 0), place('tarsonis', 2)], 1, 'p1')
  })

  it('liveInstallationPlacement names the owed token by its printed catalog name', () => {
    expect(liveInstallationPlacement()).toEqual({
      installation: 'cerebrate_token',
      name: 'Cerebrate',
    })
  })

  it('is null outside live mode and once nothing is owed', () => {
    useConsoleStore.setState({ activeSeat: null })
    expect(liveInstallationPlacement()).toBeNull()
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setLegal([other], 2, 'p1')
    expect(liveInstallationPlacement()).toBeNull()
  })

  it('accepts exactly the offered areas', () => {
    expect(liveAcceptsInstallationDrop('tarsonis', 0)).toBe(true)
    expect(liveAcceptsInstallationDrop('tarsonis', 2)).toBe(true)
    expect(liveAcceptsInstallationDrop('tarsonis', 1)).toBe(false)
    expect(liveAcceptsInstallationDrop('bhekarro', 0)).toBe(false)
  })

  it('a drop on an offered area submits that one PlaceInstallation verbatim', async () => {
    const outcome = await submitInstallationDrop('tarsonis', 2)
    expect(outcome.kind).toBe('ok')
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(place('tarsonis', 2))
  })

  it('a drop on an area not offered submits nothing and reports an error', async () => {
    const outcome = await submitInstallationDrop('tarsonis', 1)
    expect(outcome.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('a tap on an offered area places it; a tap elsewhere falls through unconsumed', async () => {
    expect(handleInstallationAreaClick('tarsonis', 1)).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    expect(handleInstallationAreaClick('tarsonis', 0)).toBe(true)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(place('tarsonis', 0)))
  })
})

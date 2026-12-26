// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>` — the R4a/R4b buttons.
 * - **no Decline affordance here, ever** — even with `DeclineEventCards` sitting in `legal` and
 *   a card selected.
 * - **an unsupported card never sends the player to the console** — a plain reason line plus the
 *   server's offered answers as ordinary buttons, each submitting its `legal` element directly.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  PlayerView as WirePlayerView,
  SubmitResult,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { cardId } from '../../engine/types'
import type { CardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import {
  HINT_GRANTED_UNIT_STAGING,
  HINT_OVERLAY_TECHNOLOGY,
  HINT_OVERLAY_UPGRADES,
  LABEL_CANCEL_TARGETING,
  REASON_NEEDS_EDITOR,
  REASON_NON_EXHAUSTIVE_CANDIDATES,
} from '../eventCardPlay'
// Read-only import, used ONLY to temporarily un-wire 'area' for the one test below that predates
// the targeting layer and still exercises Refinery Bombardement as a plain bucket-B button list
// — see that test's own comment.
import { WIRED_TARGET_KINDS } from '../eventCardTargets'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Engine ids for the three designs this file drives, and their ui `CardId` counterparts. */
const STALLING_TACTIC = 30 // bucket A — no resolution at all
const REFINERY_BOMBARDEMENT = 31 // bucket B — `DepleteAreas(1, false)`, the §2.1 regression card
const REFINERY_SABOTAGE = 32 // bucket C — `DepleteAreas(2, true)`, non-exhaustive candidates
const TECHNOLOGICAL_ADVANCE = 33 // bucket C — `GrantsTechnology(false)`, the handoff
const SCOUTING_PARTY = 35 // bucket C — `GainUnits`, the staging handoff
const BASE_CONSTRUCTION = 36 // bucket C — `GrantsBuildingOrModule(false)`, the handoff

const UI: Record<number, CardId> = {
  [STALLING_TACTIC]: cardId(uiEventCardId(STALLING_TACTIC)),
  [REFINERY_BOMBARDEMENT]: cardId(uiEventCardId(REFINERY_BOMBARDEMENT)),
  [REFINERY_SABOTAGE]: cardId(uiEventCardId(REFINERY_SABOTAGE)),
  [TECHNOLOGICAL_ADVANCE]: cardId(uiEventCardId(TECHNOLOGICAL_ADVANCE)),
  [SCOUTING_PARTY]: cardId(uiEventCardId(SCOUTING_PARTY)),
  [BASE_CONSTRUCTION]: cardId(uiEventCardId(BASE_CONSTRUCTION)),
}

function def(
  id: number,
  printedName: string,
  effects: EventCardDefJson['effects'],
): EventCardDefJson {
  return {
    id,
    printedName,
    kind: 'NORMAL',
    stage: 'I',
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  } as unknown as EventCardDefJson
}

const DEFS: Record<number, EventCardDefJson> = {
  [STALLING_TACTIC]: def(STALLING_TACTIC, 'Stalling Tactic', [
    { kind: 'GrantsConquestPointAndReshufflesIntoDeck', amount: 1 },
  ]),
  [REFINERY_BOMBARDEMENT]: def(REFINERY_BOMBARDEMENT, 'Refinery Bombardement', [
    { kind: 'DepleteAreas', maxAreas: 1, optional: false },
  ]),
  [REFINERY_SABOTAGE]: def(REFINERY_SABOTAGE, 'Refinery Sabotage', [
    { kind: 'DepleteAreas', maxAreas: 2, optional: true },
  ]),
  [TECHNOLOGICAL_ADVANCE]: def(TECHNOLOGICAL_ADVANCE, 'Technological Advance', [
    { kind: 'GrantsTechnology', free: false },
  ]),
  [SCOUTING_PARTY]: def(SCOUTING_PARTY, 'Scouting Party', [
    { kind: 'GainUnits', options: [{}, {}, {}] },
  ]),
  [BASE_CONSTRUCTION]: def(BASE_CONSTRUCTION, 'Base Construction', [
    { kind: 'GrantsBuildingOrModule', free: false },
  ]),
}

/** A session recording submits and carrying just enough `CatalogIndex` for `liveLabelCtx()`. */
function recordingSession(
  result: SubmitResult = { ok: true, events: [] } as unknown as SubmitResult,
) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  const catalog = {
    eventCardDef: (id: number) => DEFS[id],
    eventCardName: (id: number) => DEFS[id]?.printedName ?? `event card #${id}`,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
  return { session: { submit, catalog } as never, submit }
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'PLAY_EVENT_CARDS',
            owesDiscard: [],
            pendingStrategyChoices: [],
          },
        ],
      },
      players: [],
      routes: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

function play(cards: number[], areas: { planet: string; areaIndex: number }[][] = []): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards,
    resolutions: areas.map((a) => ({
      key: cards[0]!,
      value: { '@kind': 'DepleteAreasChoice', areas: a },
    })),
  })
}

function setHand(cards: CardId[]) {
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: cards } }))
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({
    activeSeat: 'p1',
    mapLive: true,
    pendingConfirm: null,
    open: false,
    notices: [],
  })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useUiStore.setState({ buildOverlayOpenRequest: 0 })
  setHand([])
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  useLiveStore.getState().clear()
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

/** The card's own buttons, without "Back" and "Show map". */
function rows(): HTMLButtonElement[] {
  return [
    ...container.querySelectorAll<HTMLButtonElement>(
      '.live-commands__row:not(.live-commands__map-toggle)',
    ),
  ].filter((b) => b.textContent !== LABEL_CANCEL_TARGETING)
}

function hint() {
  return container.querySelector('.event-card-options__hint')
}

/** Live at Step 8, with `cards` in hand, `legal` offered, and `selected` picked in the tray. */
function seed(cards: number[], legal: Command[], selected: number | null) {
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  setHand(cards.map((c) => UI[c]!))
  useEventCardPlayStore.setState({ selectedCardId: selected === null ? null : UI[selected]! })
}

describe('<EventCardOptionsRow> via <CommandsArea> — R4a: one confirmation button', () => {
  it('renders nothing at all while no card is selected, even with a PlayEventCard legal', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([STALLING_TACTIC], [play([STALLING_TACTIC])], null)
    render()
    expect(rows()).toHaveLength(0)
  })

  it('a bucket-A card shows exactly ONE button, and clicking it submits the legal element itself', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    const offered = play([STALLING_TACTIC])
    seed([STALLING_TACTIC], [play([99]), offered], STALLING_TACTIC)

    render()

    expect(rows()).toHaveLength(1)
    act(() => {
      rows()[0]!.click()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe` — the command the server offered, by identity, never a reconstruction.
    expect(submit.mock.calls[0]![0]).toBe(offered)
    // ...and never through the console.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })
})

describe('<EventCardOptionsRow> via <CommandsArea> — R4b: all the options as buttons', () => {
  it('Refinery Bombardement: N buttons for N legal candidates, each submitting its own command', () => {
    // This file predates the targeting layer and pins the GENERIC bucket-B "N candidates ⇒ N
    // buttons" wiring through the real component tree, using Refinery Bombardement as its
    // example card.
    const kinds = WIRED_TARGET_KINDS as Set<string>
    const had = kinds.has('area')
    kinds.delete('area')
    try {
      const { session, submit } = recordingSession()
      setLiveSession(session)
      const offers = [0, 1, 2, 3].map((i) =>
        play([REFINERY_BOMBARDEMENT], [[{ planet: 'char', areaIndex: i }]]),
      )
      seed([REFINERY_BOMBARDEMENT], offers, REFINERY_BOMBARDEMENT)

      render()

      expect(rows()).toHaveLength(4)
      // Labelled by the candidate's own `describeResolution`, never a hand-written string.
      expect(rows()[2]!.textContent).toBe('Deplete char area 3')
      act(() => {
        rows()[2]!.click()
      })
      expect(submit).toHaveBeenCalledTimes(1)
      expect(submit.mock.calls[0]![0]).toBe(offers[2])
      // No editor, no console: the buttons ARE this card's resolution UI (the §2.1 regression).
      expect(useConsoleStore.getState().open).toBe(false)
      expect(hint()).toBeNull()
    } finally {
      if (had) kinds.add('area')
    }
  })
})

describe('<EventCardOptionsRow> via <CommandsArea> — honest degradation', () => {
  it('an unsupported card shows its reason plus the offered answers as buttons — no console row', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    const offered = play([REFINERY_SABOTAGE], [[{ planet: 'char', areaIndex: 0 }]])
    // The bare test view has no planets, so the multi-area composer degrades (see
    // `eventCardPlay.test.ts`'s "resolutionModelsFor throws" case) to the honest reason.
    seed([REFINERY_SABOTAGE], [offered], REFINERY_SABOTAGE)

    render()

    expect(hint()?.textContent).toBe(REASON_NON_EXHAUSTIVE_CANDIDATES)
    expect(container.textContent).not.toMatch(/console/i)
    expect(rows()).toHaveLength(1)
    act(() => {
      rows()[0]!.click()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('a card `legal` is not offering says so plainly instead of vanishing', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([STALLING_TACTIC], [], STALLING_TACTIC)
    render()
    expect(hint()?.textContent).toContain("can't play this card now")
  })
})

describe('<EventCardOptionsRow> — the negative that must stay true (README D2)', () => {
  it('NO Decline-labelled affordance exists in this row, even with DeclineEventCards legal', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    const decline = cmd({ '@type': 'DeclineEventCards', player: 'p1' })
    seed([STALLING_TACTIC], [play([STALLING_TACTIC]), decline], STALLING_TACTIC)

    render()

    const optionsTier = container.querySelector('.live-commands__tier--event-cards')
    expect(optionsTier, 'the options row rendered at all').not.toBeNull()
    const optionButtons = [...optionsTier!.querySelectorAll('button')]
    expect(optionButtons.length).toBeGreaterThan(0)
    for (const button of optionButtons) {
      expect(button.textContent ?? '').not.toMatch(/decline|skip/i)
    }
    // Skipping every card comes back with "Back", once no single card is chosen.
    expect(rows().filter((r) => r.textContent === 'Skip')).toHaveLength(0)
    act(() => useEventCardPlayStore.getState().clearSelection())
    expect(rows().filter((r) => r.textContent === 'Skip')).toHaveLength(1)
  })

  it('a selection that has left the hand hides the row rather than reporting on a card nobody can see', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([], [play([STALLING_TACTIC])], STALLING_TACTIC)
    render()
    expect(rows()).toHaveLength(0)
  })
})

// ── [, M4] The pending drawn card classifies against ResolveDrawnEventCard ──

function setPending(card: number | null) {
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      pendingEventCardResolution: card === null ? undefined : UI[card]!,
    },
  }))
}

describe('<EventCardOptionsRow> via <CommandsArea> — M4: the ResolveDrawnEventCard round trip', () => {
  afterEach(() => setPending(null))

  it('a selected pending card is classified against ResolveDrawnEventCard, not PlayEventCard', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    const drawn = cmd({
      '@type': 'ResolveDrawnEventCard',
      player: 'p1',
      card: STALLING_TACTIC,
      resolutions: [],
    })
    seed([], [drawn], null)
    setPending(STALLING_TACTIC)
    useEventCardPlayStore.setState({ selectedCardId: UI[STALLING_TACTIC]! })

    render()

    expect(rows()).toHaveLength(1)
    act(() => {
      rows()[0]!.click()
    })
    expect(submit.mock.calls[0]![0]).toBe(drawn)
  })

  it('cf028d6: with the SAME card offered under both @types, the pending selection takes the drawn offer', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    const asPlay = play([STALLING_TACTIC])
    const asDrawn = cmd({
      '@type': 'ResolveDrawnEventCard',
      player: 'p1',
      card: STALLING_TACTIC,
      resolutions: [],
    })
    seed([], [asPlay, asDrawn], null)
    setPending(STALLING_TACTIC)
    useEventCardPlayStore.setState({ selectedCardId: UI[STALLING_TACTIC]! })

    render()

    // One button, and it is the drawn offer — the two offers did not merge into two buttons.
    expect(rows()).toHaveLength(1)
    act(() => {
      rows()[0]!.click()
    })
    expect(submit.mock.calls[0]![0]).toBe(asDrawn)
    expect(submit.mock.calls[0]![0]).not.toBe(asPlay)
  })

  it('a drawn card the server is not offering says so — no client-side pre-empt, no invented button', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seed([], [], null)
    setPending(STALLING_TACTIC)
    useEventCardPlayStore.setState({ selectedCardId: UI[STALLING_TACTIC]! })

    render()

    expect(hint()?.textContent).toContain("can't play this card now")
    expect(submit).not.toHaveBeenCalled()
  })
})

// ── [ — CORRECTED, M12] the technology handoff ──

describe('<EventCardOptionsRow> via <CommandsArea> — M12: the technology handoff opens itself', () => {
  it("a handoff card shows NO button — only the plan's own hint line", () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    render()

    // OLD contract: `rows` had length 1, the "Buy a technology…" button. NEW contract: no button
    // at all — the same shape `grantedUnitStaging` already used.
    expect(rows()).toHaveLength(0)
    expect(hint()?.textContent).toBe(HINT_OVERLAY_TECHNOLOGY)
  })

  it('selecting the card alone bumps uiStore.buildOverlayOpenRequest — never a submit, never the console', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    // OLD contract: `buildOverlayOpenRequest` stayed 0 until a button CLICK.
    // NEW contract: selection alone is the trigger — the overlay opens itself.
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(0)
    render()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
    // Still not a submit and still not the console — only the trigger changed.
    expect(submit).not.toHaveBeenCalled()
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('the free variant (Technological Breakthrough) hands off to the SAME target with the SAME hint', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    const BREAKTHROUGH = 34
    DEFS[BREAKTHROUGH] = def(BREAKTHROUGH, 'Technological Breakthrough', [
      { kind: 'GrantsTechnology', free: true },
    ])
    UI[BREAKTHROUGH] = cardId(uiEventCardId(BREAKTHROUGH))
    seed([BREAKTHROUGH], [play([BREAKTHROUGH])], BREAKTHROUGH)

    render()

    // Same hint, same auto-open — `free` is not a branch (this file's own DEFS, and
    // `eventCardPlay.test.ts`'s pure-logic pin of the same claim).
    expect(rows()).toHaveLength(0)
    expect(hint()?.textContent).toBe(HINT_OVERLAY_TECHNOLOGY)
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
  })

  it('re-rendering with the SAME card still selected does not bump the request a second time', () => {
    // The steady-state half of the no-loop property: an unrelated re-render (a fresh `legal`
    // array reference, same content) must not re-trigger the effect, which is what would let a
    // player who closed the overlay find it sprung back open on the next server frame.
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    render()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)

    act(() => {
      useLiveStore.getState().setLegal([play([TECHNOLOGICAL_ADVANCE])], 2, 'p1')
    })
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
  })
})

// ── the granted-unit staging handoff ──

describe('<EventCardOptionsRow> via <CommandsArea> — the granted-unit staging handoff', () => {
  it('shows the staging hint line, never the old "use the console" reason, and no button', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seed([SCOUTING_PARTY], [play([SCOUTING_PARTY])], SCOUTING_PARTY)

    render()

    expect(hint()?.textContent).toBe(HINT_GRANTED_UNIT_STAGING)
    expect(hint()?.textContent).not.toBe(REASON_NEEDS_EDITOR)
    // No button at all for this target — see `EventCardOptionsRow.tsx`'s header: a button here
    // would be a second surface for what the (independently-mounted) staging area already opened.
    expect(rows()).toHaveLength(0)
    expect(submit).not.toHaveBeenCalled()
    // ...and the console is never touched either — this is a hint line, not a degradation.
    expect(useConsoleStore.getState().open).toBe(false)
  })
})

// ── [ — CORRECTED, M12] the buildings/modules handoff ──

describe('<EventCardOptionsRow> via <CommandsArea> — M12: the buildings/modules handoff opens itself', () => {
  it("a handoff card shows NO button — only the plan's own hint line", () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([BASE_CONSTRUCTION], [play([BASE_CONSTRUCTION])], BASE_CONSTRUCTION)

    render()

    // OLD contract: `rows` had length 1, the "Buy a building or module…" button.
    expect(rows()).toHaveLength(0)
    expect(hint()?.textContent).toBe(HINT_OVERLAY_UPGRADES)
  })

  it('selecting the card alone bumps uiStore.buildOverlayOpenRequest — never a submit — the SAME bridge overlayTechnology uses', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seed([BASE_CONSTRUCTION], [play([BASE_CONSTRUCTION])], BASE_CONSTRUCTION)

    // OLD contract: `buildOverlayOpenRequest` stayed 0 until a button CLICK.
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(0)
    render()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
    expect(submit).not.toHaveBeenCalled()
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

// ── [, M12] the auto-open effect's own edge cases ──

describe('<EventCardOptionsRow> — M12 hazards: no open/close loop, and ordinary purchases untouched', () => {
  it('switching from one purchase handoff to a DIFFERENT one reopens, even though the target kind is the same', () => {
    // Technological Advance (`overlayTechnology`) then Base Construction (`overlayUpgrades`) is
    // already a target CHANGE and reopens trivially; the harder case is switching between two
    // designs that hand off to the SAME target — `isPurchaseHandoff` alone never flips, so the
    // effect must be keyed on `selectedCardId` too (see `usePurchaseHandoffAutoOpen`'s own header).
    const { session } = recordingSession()
    setLiveSession(session)
    const ANOTHER_ADVANCE = 37
    DEFS[ANOTHER_ADVANCE] = def(ANOTHER_ADVANCE, 'A Second Technological Advance', [
      { kind: 'GrantsTechnology', free: false },
    ])
    UI[ANOTHER_ADVANCE] = cardId(uiEventCardId(ANOTHER_ADVANCE))
    seed(
      [TECHNOLOGICAL_ADVANCE, ANOTHER_ADVANCE],
      [play([TECHNOLOGICAL_ADVANCE]), play([ANOTHER_ADVANCE])],
      TECHNOLOGICAL_ADVANCE,
    )

    render()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)

    act(() => {
      useEventCardPlayStore.getState().select(UI[ANOTHER_ADVANCE]!)
    })
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(2)
  })

  it('deselecting then reselecting the SAME purchase card reopens it — the way back after a cancel', () => {
    // This is the actual cancel path: the player has no Cancel row for a `handoff` plan (unlike
    // `target`/`branch`), so the way back to a dismissed overlay is deselecting the card in the
    // tray (the SAME escape `EventCardStaging.tsx`'s own no-op `onClose` relies on) and picking it
    // again — never automatic, always a fresh player action.
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    render()
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)

    act(() => {
      useEventCardPlayStore.getState().clearSelection()
    })
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1) // deselecting never itself opens anything

    act(() => {
      useEventCardPlayStore.getState().select(UI[TECHNOLOGICAL_ADVANCE]!)
    })
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(2)
  })

  it('ordinary purchases are unaffected: with no event card selected, nothing bumps the request and the bar does not mount', () => {
    const { session, submit } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], null) // nothing selected

    render()

    expect(rows()).toHaveLength(0)
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(0)
    expect(submit).not.toHaveBeenCalled()

    act(() => {
      useUiStore.getState().requestBuildOverlayOpen()
    })
    expect(useUiStore.getState().buildOverlayOpenRequest).toBe(1)
  })
})

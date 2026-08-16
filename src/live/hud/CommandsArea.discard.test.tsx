// @vitest-environment jsdom
/**
 * CommandsArea.discard.test.tsx — the Commands-bar half of the Regrouping Step 9 discard hookup:
 * `DiscardHandCardsRow`, the *"Discard X/Y selected cards"* button.
 *
 * Its own file rather than more cases in `CommandsArea.test.tsx`, on `EventCardOptionsRow.*`'s
 * precedent in this same folder: a gesture-owned row is a sibling surface with its own source, its
 * own store and its own tests, and that file is scoped to the Strategy-family rows.
 *
 * Everything about WHICH cards compose into a command is pinned as PURE logic in
 * `../handDiscard.test.ts`. This file covers the three things only the DOM can answer:
 *
 *  1. the row exists exactly when the server is offering a discard — and, critically, is NOT one of
 *     `commandsAreaEntries`' plain candidate buttons (`DiscardCombatCards` stays excluded);
 *  2. its label and its enablement track the selection;
 *  3. pressing it submits the composed command ONCE, and — the point of the whole hookup —
 *     the CARDS THE PLAYER PICKED, not the server's canonical set.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { useHandDiscardStore } from './handDiscardStore'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Mirrors `CommandsArea.test.tsx`'s own local helper (kept local there by design, so kept local
 *  here too rather than exported across the two files). */
function recordingSession(result: SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

const HAND = [10, 11, 12, 13, 14]

/** A Step-9 `RegroupingFrame` view carrying this seat's five-card hand. */
function step9WireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'DISCARD_COMBAT_CARDS',
            owesDiscard: ['p1'],
            pendingStrategyChoices: [],
          },
        ],
      },
      players: [{ key: 'p1', value: { hand: HAND, discardPile: [], combatCardDrawPile: [] } }],
      routes: [],
    },
  } as unknown as WirePlayerView
}

/** The server's canonical offer: its `cards.length` is Y, its contents are the lowest-id cards. */
function discardOffer(cards: number[]): Command {
  return cmd({ '@type': 'DiscardCombatCards', player: 'p1', cards })
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useHandDiscardStore.setState({ selected: new Set() })
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useHandDiscardStore.setState({ selected: new Set() })
  setLiveSession(null)
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

/** Every row this bar rendered, by its text — the shape all the assertions below read. */
function rowTexts(): string[] {
  return [...container.querySelectorAll('.live-commands__row')].map((el) => el.textContent ?? '')
}

function discardButton(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')].find((b) =>
    b.textContent?.startsWith('Discard '),
  )
}

/** Seed `legal` + the projection the row reads its hand from. */
function seedStep9(legal: Command[]): void {
  useLiveStore.getState().setProjection(step9WireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

function pick(...ids: number[]): void {
  act(() => {
    for (const id of ids) useHandDiscardStore.getState().toggle(cardId(id))
  })
}

describe('DiscardHandCardsRow — visibility', () => {
  it('does not render when no discard is offered — the bar stays empty', () => {
    seedStep9([])
    render()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  it('renders as soon as the server offers a discard, even with nothing picked yet', () => {
    seedStep9([discardOffer([10, 11])])
    render()
    expect(discardButton()).toBeDefined()
    expect(rowTexts()).toEqual(['Discard 0/2 selected cards'])
  })

  /**
   * The structural claim behind `commandsArea.ts` keeping `DiscardCombatCards` in
   * `EXCLUDED_COMMAND_TYPES`: this row is gesture-owned, so the bar must render exactly ONE row for
   * the offer — never also a plain `commandsAreaEntries` candidate button, which would submit the
   * server's canonical (lowest-id) card set verbatim, pitching cards the player never chose.
   */
  it('renders exactly one row for the offer — never a second, plain candidate button', () => {
    seedStep9([discardOffer([10, 11])])
    render()
    expect(rowTexts()).toHaveLength(1)
    expect(rowTexts()[0]).toMatch(/^Discard /)
  })
})

describe('DiscardHandCardsRow — the X/Y count and enablement', () => {
  beforeEach(() => seedStep9([discardOffer([10, 11])]))

  it('is disabled while fewer than Y cards are picked', () => {
    render()
    expect(discardButton()!.disabled).toBe(true)
    pick(13)
    expect(discardButton()!.textContent).toBe('Discard 1/2 selected cards')
    expect(discardButton()!.disabled).toBe(true)
  })

  it('enables at exactly Y', () => {
    render()
    pick(13, 14)
    expect(discardButton()!.textContent).toBe('Discard 2/2 selected cards')
    expect(discardButton()!.disabled).toBe(false)
  })

  it('disables again past Y — over-discarding is not this button\'s job', () => {
    render()
    pick(12, 13, 14)
    expect(discardButton()!.textContent).toBe('Discard 3/2 selected cards')
    expect(discardButton()!.disabled).toBe(true)
  })

  it('says "card", singular, when exactly one is owed', () => {
    useLiveStore.getState().setLegal([discardOffer([10])], 2, 'p1')
    render()
    expect(discardButton()!.textContent).toBe('Discard 0/1 selected card')
  })
})

describe('DiscardHandCardsRow — submitting', () => {
  it('submits the PLAYER\'S cards, once, not the server\'s canonical set', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    // The engine offers the two lowest ids; the player picks two entirely different cards.
    seedStep9([discardOffer([10, 11])])
    render()
    pick(13, 14)

    await act(async () => {
      discardButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; player: string; cards: number[] }
    expect(sent['@type']).toBe('DiscardCombatCards')
    expect(sent.player).toBe('p1')
    expect(sent.cards).toEqual([13, 14])
  })

  it('clears the picks on a successful submit — the cards are gone', async () => {
    const { session } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    seedStep9([discardOffer([10, 11])])
    render()
    pick(13, 14)

    await act(async () => {
      discardButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(useHandDiscardStore.getState().selected.size).toBe(0)
  })

  /**
   * `submitStartingForces`'s own rule, inherited deliberately: on a rejection the player's picks are
   * the only thing they'd lose, and the toast already explains what happened. Losing them would
   * mean re-picking from scratch to retry.
   */
  it('keeps the picks intact on a rejection, and reports it', async () => {
    const { session } = recordingSession({ ok: false, rejection: { '@type': 'CardNotInHand' } } as unknown as SubmitResult)
    setLiveSession(session)
    seedStep9([discardOffer([10, 11])])
    render()
    pick(13, 14)

    await act(async () => {
      discardButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(useHandDiscardStore.getState().selected.size).toBe(2)
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  /**
   * `DiscardCombatCards` carries `editable: ['cardSet']`, so routing it through `submitAndReport`
   * would open the console's `CardSetEditor` (`consoleStore.pendingConfirm`) and ask the player to
   * re-pick the cards he just picked. `submitHandDiscard` deliberately bypasses that — this is the
   * DOM-level pin of that bypass, mirroring `liveGestures.test.ts`'s `submitStrategyChoice` pin.
   */
  it('never hands off to the console confirm/editor flow', async () => {
    const { session } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    seedStep9([discardOffer([10, 11])])
    render()
    pick(13, 14)

    await act(async () => {
      discardButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('sends nothing at all while the button is disabled', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    seedStep9([discardOffer([10, 11])])
    render()
    pick(13)

    await act(async () => {
      discardButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(submit).not.toHaveBeenCalled()
  })
})

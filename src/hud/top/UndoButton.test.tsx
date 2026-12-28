// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { Command, SubmitResult } from 'sc-console/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { useLiveStore } from '../../live/liveStore'
import { NO_RETREAT_DRAFT, useRetreatDraftStore } from '../../live/retreatDraft'
import { setLiveSession } from '../../live/sessionRegistry'
import { resetSubmitGuard } from '../../live/submitGuard'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useGameStore } from '../../state/gameStore'
import { UndoButton } from './UndoButton'

let container: HTMLDivElement
let root: Root
let sent: Command[]
let answer: SubmitResult
const before = { console: useConsoleStore.getState(), game: useGameStore.getState() }

function show(undoableMoves: number | undefined, variants = ['UNDO'], phase = 'EXECUTION') {
  act(() => {
    useConsoleStore.setState({ activeSeat: 'a', seats: ['a'], mapLive: true })
    useGameStore.setState({ phase: phase as 'EXECUTION' })
    useLiveStore
      .getState()
      .setProjection(
        { player: 'a', state: { ruleset: { broodWar: false, variants } }, undoableMoves } as never,
        {} as never,
      )
    root.render(<UndoButton />)
  })
  return container.querySelector('button')
}

beforeEach(() => {
  resetSubmitGuard()
  sent = []
  answer = { ok: true, events: [] }
  setLiveSession({
    submit: (cmd: Command) => {
      sent.push(cmd)
      return Promise.resolve(answer)
    },
  } as never)
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  setLiveSession(null)
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useRetreatDraftStore.setState(NO_RETREAT_DRAFT, true)
  useConsoleStore.setState(before.console, true)
  useGameStore.setState(before.game, true)
})

describe('the undo button', () => {
  it('is only there in games with undo that are still going on', () => {
    expect(show(1, [])).toBeNull()
    expect(show(undefined)).toBeNull()
    expect(show(1, ['UNDO'], 'GAME_OVER')).toBeNull()
    expect(show(1)).not.toBeNull()
  })

  it('takes one move back for each press', async () => {
    const button = show(2)!
    await act(async () => button.click())
    await act(async () => button.click())
    expect(sent).toEqual([{ '@type': 'Undo', player: 'a' }])
    // The board after the first undo is here.
    act(() => useLiveStore.getState().setLegal([], 2, 'a'))
    await act(async () => button.click())
    expect(sent).toHaveLength(2)
  })

  it('can not be pressed when there is nothing to undo', () => {
    expect(show(0)!.disabled).toBe(true)
  })

  it('drops what was staged for the position that is gone', async () => {
    useBuildStagingStore.setState({ staged: { x: 1 } as never })
    useRetreatDraftStore.setState({ units: [{} as never] })
    const button = show(1)!
    await act(async () => button.click())
    expect(useBuildStagingStore.getState().staged).toEqual({})
    expect(useRetreatDraftStore.getState()).toBe(NO_RETREAT_DRAFT)
  })

  it('says why it did not work', async () => {
    answer = {
      ok: false,
      rejection: { '@kind': 'NothingToUndo', player: 'a', rule: 'VAR_BG_150' },
    } as never
    const button = show(1)!
    await act(async () => button.click())
    expect(useLiveToastStore.getState().toasts).toHaveLength(1)
  })
})

// @vitest-environment jsdom
/** The message line of a replayed battle: nothing of a long message is cut off. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useReplayMode } from '../../state/replayMode'
import { cssRule } from '../common/cssTestkit'
import { CombatReplayLine } from './CombatReplayLine'

const before = useReplayMode.getState()
let container: HTMLDivElement
let root: Root

const say = (...texts: string[]) =>
  act(() => useReplayMode.setState({ lines: texts.map((text) => ({ player: null, text })) }))
const line = () => container.querySelector('p')!

beforeEach(() => {
  container = document.createElement('div')
  root = createRoot(container)
  act(() => root.render(<CombatReplayLine />))
})
afterEach(() => {
  act(() => root.unmount())
  useReplayMode.setState(before, true)
})

describe('the message line of a replayed battle', () => {
  it('scrolls instead of cutting a long message off', () => {
    const rule = cssRule(
      readFileSync(resolve(import.meta.dirname, 'CombatCommands.css'), 'utf8'),
      '.combat-commands__replay-line',
    )
    expect(rule).toMatch(/max-height:/)
    expect(rule).toMatch(/overflow-y:\s*auto/)
    expect(rule).not.toMatch(/line-clamp/)
  })

  it('starts each new message at its top', () => {
    say('Skirmish 3 resolved', 'Marine was destroyed')
    expect(line().textContent).toBe('Marine was destroyed. Skirmish 3 resolved')
    line().scrollTop = 40
    say('Battle over')
    expect(line().textContent).toBe('Battle over')
    expect(line().scrollTop).toBe(0)
  })
})

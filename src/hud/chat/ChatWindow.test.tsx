// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpStatusError, type ChatMessage, type GameSession } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useChatStore } from '../../state/chatStore'
import { usePlayerNamesStore } from '../../state/playerNames'
import { ChatWindow } from './ChatWindow'

const say = vi.fn<(text: string) => Promise<ChatMessage>>()

const message = (id: number, from: string, text: string, ai = false): ChatMessage => ({
  id,
  from,
  ai,
  text,
  at: new Date(Date.UTC(2026, 11, 27, 20, 0, id)).toISOString(),
})

let container: HTMLDivElement
let root: Root

const tab = () => container.querySelector<HTMLButtonElement>('.chat-tab')
const chat = () => container.querySelector('.chat-window')
const count = () => container.querySelector('.chat-tab__count')?.textContent
const arrive = (...messages: ChatMessage[]) =>
  act(() => useChatStore.getState().setMessages(messages))
const click = (selector: string) =>
  act(() => container.querySelector<HTMLButtonElement>(selector)!.click())

function type(text: string) {
  const input = container.querySelector('input')!
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = () =>
  act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  })
  say.mockReset()
  setLiveSession({ say } as unknown as GameSession)
  useConsoleStore.setState({ activeSeat: 'player1', seats: ['player1'], mapLive: true })
  usePlayerNamesStore.setState({ names: { player1: 'Ann', player2: 'Ben' } })
  useChatStore.getState().enter('https://game.example.com')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() => root.render(<ChatWindow />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  setLiveSession(null)
  usePlayerNamesStore.setState({ names: {} })
  useConsoleStore.setState({ activeSeat: null, seats: [], mapLive: false })
})

describe('the chat', () => {
  it('is not offered on a server that has none', () => {
    expect(tab()).toBeNull()
    arrive()
    expect(tab()).not.toBeNull()
  })

  it('starts closed and only counts what others write', () => {
    arrive(message(1, 'player2', 'hello'), message(2, 'player1', 'hi'))
    expect(chat()).toBeNull()
    expect(count()).toBe('1')
    expect(tab()!.getAttribute('aria-label')).toBe('Chat, 1 new message')
  })

  it('opens with everything said so far and has nothing new after closing', () => {
    arrive(message(1, 'player2', 'hello'), message(2, 'player2', 'anyone?'))
    click('.chat-tab')
    expect([...container.querySelectorAll('.chat-message p')].map((p) => p.textContent)).toEqual([
      'hello',
      'anyone?',
    ])
    expect(container.querySelectorAll('.chat-message__head')).toHaveLength(1)
    click('[aria-label="Close chat"]')
    expect(tab()).not.toBeNull()
    expect(count()).toBeUndefined()
  })

  it('remembers across a reload what was read, per game', () => {
    arrive(message(1, 'player2', 'hello'))
    click('.chat-tab')
    act(() => useChatStore.getState().enter('https://game.example.com'))
    arrive(message(1, 'player2', 'hello'), message(2, 'player2', 'more'))
    expect(count()).toBe('1')
    act(() => useChatStore.getState().enter('https://other.example.com'))
    arrive(message(1, 'player2', 'hello'))
    expect(count()).toBe('1')
  })

  it('shows names and marks an AI, and never treats text as markup', () => {
    arrive(
      message(1, 'player2', '<img src=x onerror=alert(1)> player1'),
      message(2, 'player1', 'mine'),
      message(3, 'player3', 'Nice try, player2.', true),
    )
    click('.chat-tab')
    const heads = [...container.querySelectorAll('.chat-message__head b')]
    expect(heads.map((b) => b.textContent)).toEqual(['Ben', 'You', 'Player 3'])
    const texts = [...container.querySelectorAll('.chat-message p')].map((p) => p.textContent)
    expect(texts[0]).toBe('<img src=x onerror=alert(1)> player1')
    expect(texts[2]).toBe('Nice try, Ben.')
    expect(container.querySelector('.chat-window img')).toBeNull()
    expect(container.querySelectorAll('.chat-message__tag')).toHaveLength(1)
  })

  it('sends a message and clears the field', async () => {
    say.mockResolvedValue(message(1, 'player1', 'gg'))
    arrive()
    click('.chat-tab')
    type('gg')
    await submit()
    expect(say).toHaveBeenCalledWith('gg')
    expect(container.querySelector('input')!.value).toBe('')
  })

  it('keeps the text and says why when it is not sent', async () => {
    say.mockRejectedValue(new HttpStatusError(429, ''))
    arrive()
    click('.chat-tab')
    type('gg')
    await submit()
    expect(container.querySelector('[role="alert"]')!.textContent).toBe('Too fast. Wait a moment.')
    expect(container.querySelector('input')!.value).toBe('gg')
  })

  it('tells spectators from players', () => {
    arrive(message(1, 'spectator', 'go Ben'), message(2, 'spectator', 'go Ann'))
    expect(count()).toBe('2')
    click('.chat-tab')
    const heads = [...container.querySelectorAll('.chat-message--spectator b')]
    expect(heads.map((b) => b.textContent)).toEqual(['Spectator', 'Spectator'])
  })

  it('shows a spectator which messages are their own', async () => {
    act(() => useConsoleStore.setState({ activeSeat: 'spectator', seats: ['spectator'] }))
    const own = message(2, 'spectator', 'hi')
    say.mockResolvedValue(own)
    arrive(message(1, 'spectator', 'hello'))
    expect(count()).toBe('1')
    click('.chat-tab')
    type('hi')
    await submit()
    arrive(message(1, 'spectator', 'hello'), own)
    const heads = [...container.querySelectorAll('.chat-message__head b')]
    expect(heads.map((b) => b.textContent)).toEqual(['Spectator', 'You'])
  })

  it('keeps its keys and presses to itself', () => {
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    document.addEventListener('pointerdown', heard)
    arrive()
    click('.chat-tab')
    const input = container.querySelector('input')!
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      input.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    document.removeEventListener('keydown', heard)
    document.removeEventListener('pointerdown', heard)
    expect(heard).not.toHaveBeenCalled()
    expect(chat()).toBeNull()
  })
})

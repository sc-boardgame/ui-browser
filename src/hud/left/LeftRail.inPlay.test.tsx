// @vitest-environment jsdom
/** Every opponent's card has a button that opens the cards they have in play. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { cssAtRule, cssRule, hasCssRule, readCss } from '../common/cssTestkit'
import { PHONE_MEDIA_QUERY } from '../common/phoneViewport'
import { PlayerInPlayPanelHost } from '../inplay/PlayerInPlayPanel'
import { useInPlayPanelStore } from '../inplay/inPlayPanelStore'
import { LeftRail } from './LeftRail'

const EVENT = cardId(101)
const TECHNOLOGY = cardId(201)
const LEADERSHIP = cardId(301)

const player = (id: string, name: string, over: Partial<PlayerSummary> = {}) =>
  ({
    id,
    name,
    leader: name,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
    ...over,
  }) as unknown as PlayerSummary

let container: HTMLDivElement
let root: Root
const initial = useGameStore.getState()

beforeEach(() => {
  useInPlayPanelStore.setState({ openPlayerId: null })
  usePlayerCardStore.setState({ enlargedPlayerId: null })
  useGameStore.setState({
    localPlayerId: 'me' as typeof initial.localPlayerId,
    players: [
      player('me', 'Me'),
      player('ann', 'Ann', {
        eventCardsInPlay: [EVENT],
        playAreaTechnologies: [TECHNOLOGY],
        leadershipCardsInPlay: [LEADERSHIP],
      }),
      player('bob', 'Bob'),
    ],
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() =>
    root.render(
      <>
        <LeftRail />
        <PlayerInPlayPanelHost />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(initial, true)
})

const button = (name: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label^="${name}'s cards in play"]`)
const press = (name: string) => act(() => button(name)!.click())
const panel = () => container.querySelector('.inplay-panel--player')

describe('the cards an opponent has in play', () => {
  it('has a button on every opponent’s card, with cards in play or without', () => {
    expect(button('Ann')!.textContent).toContain('3')
    expect(button('Bob')!.textContent).toContain('0')
  })

  it('opens their Event, Technology and Leadership cards, and closes them again', () => {
    press('Ann')
    const sections = [...panel()!.querySelectorAll('.inplay-section')]
    expect(sections.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Event cards',
      'Technology',
      'Leadership',
    ])
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
    press('Ann')
    expect(panel()).toBeNull()
  })

  it('says so when they have nothing in play, and stays open when the last card leaves', () => {
    press('Bob')
    expect(panel()!.textContent).toBe('Nothing in play')
    press('Ann')
    act(() =>
      useGameStore.setState((s) => ({
        players: s.players.map((p) => (p.name === 'Ann' ? player('ann', 'Ann') : p)),
      })),
    )
    expect(panel()!.textContent).toBe('Nothing in play')
  })
})

describe('the button looks like one', () => {
  const css = readCss('../inplay/InPlay.css', import.meta.url)
  const phone = cssAtRule(css, PHONE_MEDIA_QUERY)

  it('stands out from the plate of the card beside it', () => {
    const tab = cssRule(css, '.player-seat__tabs .inplay-toggle:not(.inplay-toggle--open)')
    expect(tab).toMatch(/background:\s*var\(--plate-hover\)/)
    expect(tab).toMatch(/border-color:\s*var\(--line-strong\)/)
  })

  it('keeps its arrow on every screen, and its name beside opponents’ cards on a desktop', () => {
    for (const sheet of [css, phone])
      expect(hasCssRule(sheet, '.inplay-toggle--right .inplay-toggle__arrow')).toBe(false)
    expect(cssRule(css, '.inplay-toggle--right .inplay-toggle__label')).not.toMatch(
      /display:\s*none/,
    )
  })
})

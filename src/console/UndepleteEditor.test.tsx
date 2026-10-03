// @vitest-environment jsdom
/**
 * ui-browser #72: picking the collapsed "un-deplete resource cards" leaf in the console blacked
 * out the page. `UndepleteResourceCards` was tagged with the `areaList` aspect, so ConfirmSend
 * opened `StartingForcesEditor`, which read the missing `unitAreaIndexes` and threw during render.
 * The command now carries its own `resourceCardSet` aspect and `UndepleteEditor`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView } from 'sc-console/core'
import { editableAspects } from './menuNav'
import { UndepleteEditor } from './UndepleteEditor'

const area = (planet: string, areaIndex: number) => ({
  '@kind': 'AreaResourceCardId' as const,
  planet,
  areaIndex,
})

/** The reporting seat's board: three own area cards, only Halcyon area 2 partially depleted. */
function issueView(): PlayerView {
  const card = (planet: string, areaIndex: number, owner: string) => ({
    key: area(planet, areaIndex),
    value: { id: area(planet, areaIndex), owner },
  })
  return {
    player: 'player1',
    state: {
      players: [
        {
          key: 'player1',
          value: { chosenLeadershipCards: [{ faction: 'ALDARIS', stage: 'I', index: 2 }] },
        },
      ],
      planets: [
        {
          key: 'halcyon',
          value: { id: 'halcyon', depletion: ['NONE', 'NONE', 'PARTIALLY_DEPLETED'] },
        },
        {
          key: 'paladino_belt',
          value: { id: 'paladino_belt', depletion: ['NONE', 'NONE', 'NONE', 'NONE'] },
        },
      ],
      resourceCards: [
        card('halcyon', 1, 'player1'),
        card('halcyon', 2, 'player1'),
        card('paladino_belt', 0, 'player1'),
      ],
    },
  } as unknown as PlayerView
}

const decline = {
  '@type': 'UndepleteResourceCards',
  player: 'player1',
  cards: [],
} as unknown as Command

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('UndepleteResourceCards in the console', () => {
  it('opens the resource-card editor, not the starting-forces one', () => {
    expect(editableAspects(decline)).toEqual(['resourceCardSet'])
  })

  it('renders the partially depleted cards from the representative decline leaf and sends the ticked set', () => {
    const onConfirm = vi.fn()
    act(() =>
      root.render(
        <UndepleteEditor
          command={decline}
          view={issueView()}
          catalog={undefined}
          onConfirm={onConfirm}
          onCancel={() => {}}
        />,
      ),
    )
    const boxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    expect(boxes).toHaveLength(1)
    expect(container.textContent).toContain('halcyon area 2')
    expect(container.textContent).toContain('decline')

    act(() => boxes[0]!.click())
    const confirm = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Confirm',
    )!
    act(() => confirm.click())
    expect(onConfirm).toHaveBeenCalledWith({ ...decline, cards: [area('halcyon', 2)] })
  })

  it('confirming with nothing ticked sends the empty set, the decline', () => {
    const onConfirm = vi.fn()
    act(() =>
      root.render(
        <UndepleteEditor
          command={decline}
          view={issueView()}
          catalog={undefined}
          onConfirm={onConfirm}
          onCancel={() => {}}
        />,
      ),
    )
    const confirm = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Confirm',
    )!
    act(() => confirm.click())
    expect(onConfirm).toHaveBeenCalledWith(decline)
  })
})

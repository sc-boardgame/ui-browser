import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { toggleEventCard } from './scenarioEventCards'

const [a, b, c] = [cardId(1), cardId(2), cardId(3)]

describe('toggleEventCard', () => {
  it('picks a card and puts it back', () => {
    expect(toggleEventCard([a], b, 2)).toEqual([a, b])
    expect(toggleEventCard([a, b], a, 2)).toEqual([b])
  })

  it('takes no more than allowed, and never drops an earlier pick for a later one', () => {
    expect(toggleEventCard([a, b], c, 2)).toEqual([a, b])
  })
})

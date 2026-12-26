import { describe, it, expect } from 'vitest'
import { cardFace } from './cardFace'
import { cardId } from '../../engine/types'

describe('cardFace', () => {
  it('renders real art when the CardDef has art', () => {
    const face = cardFace({
      id: cardId(5),
      name: 'Assault',
      art: '/assets/cards/combat/5.jpg',
      attack: 3,
      defense: 2,
    })
    expect(face).toEqual({ kind: 'art', src: '/assets/cards/combat/5.jpg', name: 'Assault' })
  })

  it('renders a placeholder face (name + values) when the CardDef has no art', () => {
    const face = cardFace({ id: cardId(5), name: 'Assault', attack: 3, defense: 2 })
    expect(face).toEqual({ kind: 'placeholder', name: 'Assault', attack: 3, defense: 2 })
  })

  it('keeps attack/defense undefined for a valueless card in the placeholder', () => {
    const face = cardFace({ id: cardId(8), name: 'Backup' })
    expect(face).toEqual({
      kind: 'placeholder',
      name: 'Backup',
      attack: undefined,
      defense: undefined,
    })
  })
})

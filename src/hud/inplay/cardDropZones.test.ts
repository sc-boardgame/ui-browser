import { afterEach, describe, expect, it } from 'vitest'
import {
  SNAP_PAD_PX,
  cardDropZoneAt,
  registerCardDropZone,
  resetCardDropZones,
  useCardDropHoverStore,
} from './cardDropZones'

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect

afterEach(() => {
  resetCardDropZones()
  useCardDropHoverStore.setState({ hoveredCardKey: null, acceptingCardKeys: new Set() })
})

describe('cardDropZones', () => {
  it('hits a card inside its rect and within the snap padding, misses beyond it', () => {
    registerCardDropZone('a', () => rect(100, 100, 50, 70))
    expect(cardDropZoneAt(120, 130)).toBe('a')
    expect(cardDropZoneAt(100 - SNAP_PAD_PX + 1, 130)).toBe('a')
    expect(cardDropZoneAt(100 - SNAP_PAD_PX - 1, 130)).toBeNull()
  })

  it('picks the nearest centre when padded rects overlap, and honours the accepting set', () => {
    registerCardDropZone('a', () => rect(100, 100, 50, 70))
    registerCardDropZone('b', () => rect(155, 100, 50, 70))
    expect(cardDropZoneAt(148, 130)).toBe('a')
    expect(cardDropZoneAt(157, 130)).toBe('b')
    expect(cardDropZoneAt(148, 130, new Set(['b']))).toBe('b')
  })

  it('unregisters, and an unmounted card (null rect) never hits', () => {
    const off = registerCardDropZone('a', () => rect(0, 0, 50, 70))
    registerCardDropZone('b', () => null)
    off()
    expect(cardDropZoneAt(10, 10)).toBeNull()
  })

  it('the hover store only writes on change', () => {
    const s = useCardDropHoverStore.getState()
    s.setHovered('a')
    const before = useCardDropHoverStore.getState()
    useCardDropHoverStore.getState().setHovered('a')
    expect(useCardDropHoverStore.getState()).toBe(before)
  })
})

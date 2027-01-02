import { expect, it, vi } from 'vitest'
import { sampleCatalog, sampleWireView } from '../live/projection/__fixtures__/sampleWireView'
import { useGameStore } from '../state/gameStore'
import { showDrawnArt, showMoment, showSeat } from './showMoment'
import type { Timeline } from './timeline'

it('a card drawn during a replay appears without moving on', () => {
  const moment = { view: sampleWireView(), seq: 1, eventCount: 0, visible: true }
  const timeline = {
    seat: 'raynor',
    events: [],
    moments: [moment],
    rounds: [],
    battles: [],
  } as unknown as Timeline
  const catalog = sampleCatalog()
  showSeat(timeline, catalog)
  showMoment(timeline, 0, catalog, 'jump')
  const before = useGameStore.getState()
  const seed = vi.spyOn(before, 'seed')
  showDrawnArt(timeline, 0, catalog)
  const after = useGameStore.getState()
  expect(seed).toHaveBeenCalledOnce()
  expect(after.round).toBe(before.round)
  // A new list, so that the cards look their pictures up again.
  expect(after.catalog).not.toBe(before.catalog)
  expect(after.catalog).toEqual(before.catalog)
})

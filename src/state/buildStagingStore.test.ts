import { beforeEach, describe, expect, it } from 'vitest'
import { useBuildStagingStore } from './buildStagingStore'

describe('buildStagingStore', () => {
  beforeEach(() => {
    useBuildStagingStore.setState({ staged: {} })
  })

  it('place stages a worker via the pure stageWorker reducer', () => {
    useBuildStagingStore.getState().place('res-tarsonis-1', 1, 5)
    expect(useBuildStagingStore.getState().staged).toEqual({ 'res-tarsonis-1': 1 })
  })

  describe('consume — Iteration 4 live-defect fix: only the SPENT workers leave staging', () => {
    it('removes only the spent ui-card ids/amounts, leaving surplus staged', () => {
      useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5, 'res-braken-1': 2 } })
      useBuildStagingStore.getState().consume({ 'res-tarsonis-1': 2 })
      expect(useBuildStagingStore.getState().staged).toEqual({
        'res-tarsonis-1': 3,
        'res-braken-1': 2,
      })
    })

    it('fully spending a card removes it, but other staged cards remain — this is NOT clear()', () => {
      useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 2, 'res-braken-1': 4 } })
      useBuildStagingStore.getState().consume({ 'res-tarsonis-1': 2 })
      expect(useBuildStagingStore.getState().staged).toEqual({ 'res-braken-1': 4 })
    })
  })

  describe('clear — the genuine reset (build overlay closing, doc 03 §9)', () => {
    it('wipes everything staged, unlike consume', () => {
      useBuildStagingStore.setState({ staged: { 'res-tarsonis-1': 5, 'res-braken-1': 2 } })
      useBuildStagingStore.getState().clear()
      expect(useBuildStagingStore.getState().staged).toEqual({})
    })
  })
})

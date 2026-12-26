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

  it('setStaged (the Auto allocation) replaces the workers but keeps marked resource tokens', () => {
    useBuildStagingStore.setState({ staged: { 'token:crystal': 1, 'res-tarsonis-1': 2 } })
    useBuildStagingStore.getState().setStaged({ 'default-crystal': 1 })
    expect(useBuildStagingStore.getState().staged).toEqual({
      'default-crystal': 1,
      'token:crystal': 1,
    })
  })

  it('placeToken marks and unmarks a token, clamped at what is held', () => {
    const { placeToken } = useBuildStagingStore.getState()
    placeToken('gas', 1, 1)
    placeToken('gas', 1, 1)
    expect(useBuildStagingStore.getState().staged).toEqual({ 'token:gas': 1 })
    placeToken('gas', -1, 1)
    expect(useBuildStagingStore.getState().staged).toEqual({})
  })
})

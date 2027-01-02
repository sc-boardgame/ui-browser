import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useConfirmStore } from '../../state/confirmStore'
import { useBuildStore } from './buildStore'
import { confirmAdvanceWithStagedItems } from './advanceConfirm'

beforeEach(() => {
  useConfirmStore.setState({ pending: null })
  useBuildStore.setState({ items: [] })
})
afterEach(() => {
  useConfirmStore.getState().clear()
  useBuildStore.setState({ items: [] })
})

describe('confirmAdvanceWithStagedItems — the Next-step guard', () => {
  it('advances without asking when nothing staged belongs to the current step', async () => {
    useBuildStore.setState({ items: [{ id: 'p1', kind: 'unit', unitDefId: 'marine', x: 0, y: 0 }] })
    await expect(confirmAdvanceWithStagedItems('UPGRADES')).resolves.toBe(true)
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('asks when the current step still has staged items, and stays on Deny', async () => {
    useBuildStore.setState({ items: [{ id: 'p1', kind: 'unit', unitDefId: 'marine', x: 0, y: 0 }] })
    const answer = confirmAdvanceWithStagedItems('UNITS')
    const pending = useConfirmStore.getState().pending
    expect(pending?.request.title).toBe('Go on without building?')
    expect(pending?.request.detail).toContain('1 item in the staging is not built yet')
    expect(pending?.request.detail).toContain('Units')
    useConfirmStore.getState().deny()
    await expect(answer).resolves.toBe(false)
  })

  it('advances once the player confirms', async () => {
    useBuildStore.setState({
      items: [
        { id: 'p1', kind: 'building', buildingDefId: 'b', x: 0, y: 0 },
        { id: 'p2', kind: 'module', x: 0, y: 0 },
      ],
    })
    const answer = confirmAdvanceWithStagedItems('UPGRADES')
    expect(useConfirmStore.getState().pending?.request.detail).toContain(
      '2 items in the staging are not built yet',
    )
    useConfirmStore.getState().confirm()
    await expect(answer).resolves.toBe(true)
  })

  it('asks before skipping a Research order with a technology staged', async () => {
    useBuildStore.setState({
      items: [{ id: 'p1', kind: 'technology', technologyId: 'Stim', x: 0, y: 0 }],
    })
    const answer = confirmAdvanceWithStagedItems('TECHNOLOGY')
    expect(useConfirmStore.getState().pending?.request.confirmLabel).toBe('Skip anyway')
    useConfirmStore.getState().confirm()
    await expect(answer).resolves.toBe(true)
  })

  it('never asks without a page', async () => {
    useBuildStore.setState({ items: [{ id: 'p1', kind: 'unit', unitDefId: 'marine', x: 0, y: 0 }] })
    await expect(confirmAdvanceWithStagedItems(null)).resolves.toBe(true)
  })
})

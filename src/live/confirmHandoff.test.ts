import { NO_PAYMENT } from 'sc-console/core'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { openConfirmFor } from './confirmHandoff'

function resetConsoleStore(): void {
  useConsoleStore.setState({ open: false, pendingConfirm: null })
}

beforeEach(resetConsoleStore)

describe('openConfirmFor', () => {
  it('sets consoleStore.pendingConfirm to the given command', () => {
    const cmd = {
      '@type': 'BuildUnit',
      player: 'p1',
      unit: 'marine',
      areaIndex: 0,
      payment: NO_PAYMENT,
    } as unknown as Command
    openConfirmFor(cmd)
    expect(useConsoleStore.getState().pendingConfirm).toBe(cmd)
  })

  it('opens the console panel', () => {
    expect(useConsoleStore.getState().open).toBe(false)
    const cmd = { '@type': 'BuildUnit' } as unknown as Command
    openConfirmFor(cmd)
    expect(useConsoleStore.getState().open).toBe(true)
  })

  it('a second call replaces the pending command (last write wins)', () => {
    const first = { '@type': 'BuildUnit', unit: 'marine' } as unknown as Command
    const second = { '@type': 'BuildUnit', unit: 'zealot' } as unknown as Command
    openConfirmFor(first)
    openConfirmFor(second)
    expect(useConsoleStore.getState().pendingConfirm).toBe(second)
  })
})

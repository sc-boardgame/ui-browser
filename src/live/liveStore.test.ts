import { beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView } from 'sc-console/core'
import { useLiveStore } from './liveStore'
import { sampleCatalog, sampleWireView } from './projection/__fixtures__/sampleWireView'
import { projectView } from './projection/projectView'

function reset(): void {
  useLiveStore.setState({ wireView: null, index: null, legal: null, legalSeq: 0 })
}

beforeEach(reset)

describe('liveStore: initial shape', () => {
  it('starts empty', () => {
    const s = useLiveStore.getState()
    expect(s.wireView).toBeNull()
    expect(s.index).toBeNull()
    expect(s.legal).toBeNull()
    expect(s.legalSeq).toBe(0)
  })
})

describe('liveStore: setProjection', () => {
  it('records the wire view and the projection index together', () => {
    const wire: PlayerView = sampleWireView()
    const { index } = projectView(wire, sampleCatalog())

    useLiveStore.getState().setProjection(wire, index)

    const s = useLiveStore.getState()
    expect(s.wireView).toBe(wire)
    expect(s.index).toBe(index)
  })

  it('overwrites a previous projection (idempotent-by-overwrite, doc 02 §2.3)', () => {
    const wire1: PlayerView = sampleWireView()
    const { index: index1 } = projectView(wire1, sampleCatalog())
    useLiveStore.getState().setProjection(wire1, index1)

    const wire2: PlayerView = { ...wire1, player: wire1.player }
    const { index: index2 } = projectView(wire2, sampleCatalog())
    useLiveStore.getState().setProjection(wire2, index2)

    expect(useLiveStore.getState().wireView).toBe(wire2)
    expect(useLiveStore.getState().index).toBe(index2)
  })
})

function samplePassCommand(): Command {
  return {
    '@type': 'PassMobilizeStep',
    player: 'raynor',
    order: { owner: 'raynor', type: 'MOBILIZE', special: false, index: 0 },
  }
}

describe('liveStore: setLegal', () => {
  it('records the legal command set at the seq it was fetched at', () => {
    const cmds: Command[] = [samplePassCommand()]
    useLiveStore.getState().setLegal(cmds, 5)

    const s = useLiveStore.getState()
    expect(s.legal).toBe(cmds)
    expect(s.legalSeq).toBe(5)
  })
})

describe('liveStore: clear', () => {
  it('resets wireView/index/legal/legalSeq to the initial empty state', () => {
    const wire = sampleWireView()
    const { index } = projectView(wire, sampleCatalog())
    useLiveStore.getState().setProjection(wire, index)
    useLiveStore.getState().setLegal([samplePassCommand()], 7)

    useLiveStore.getState().clear()

    const s = useLiveStore.getState()
    expect(s.wireView).toBeNull()
    expect(s.index).toBeNull()
    expect(s.legal).toBeNull()
    expect(s.legalSeq).toBe(0)
  })
})

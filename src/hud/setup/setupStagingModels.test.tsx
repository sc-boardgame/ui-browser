/**
 * `SetupPieceModel` — every Setup staging kind resolves to a REAL asset renderer.
 *
 * This is the regression guard for the exact defect the live report named: *"z-axis, bases and
 * units do not show the actual (3d) assets in the staging area"*. Four of the five kinds used to
 * render a `<span>` of text and the fifth a flat `<img>`, while a working renderer for each already
 * shipped in this repo. The assertions below are deliberately about WHICH COMPONENT each kind
 * resolves to — a future edit that replaces one with a label, a swatch or an `<img>` fails here.
 *
 * The component is INVOKED as a plain function rather than rendered: its return value is an R3F
 * element tree (meshes, not DOM), so there is nothing for jsdom to mount and no WebGL context to
 * need. It calls no hooks, which is what makes that legal.
 */
import { describe, expect, it } from 'vitest'
import type { ReactElement } from 'react'
import { ModelView } from '../build/buildModels'
import { PlanetModel } from '../../scene/map/tokens/PlanetModel'
import { ZAxisMarkers } from '../../scene/map/tokens/ZAxisMarkers'
import { SetupPieceModel } from './setupStagingModels'
import type { SetupPieceVisuals } from './setupPieceVisuals'
import type { StagingItem } from './setupStagingModel'

const VISUALS: SetupPieceVisuals = { race: 'terran', color: '#2f6fd0', leaderSlug: 'jimraynor' }

/** The rendered tree, with `<Suspense>`/`<group>` wrappers peeled off — what a kind actually
 *  resolves to, regardless of how many boundaries it is nested in. */
function assetsIn(node: unknown, found: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const child of node) assetsIn(child, found)
    return found
  }
  if (!node || typeof node !== 'object') return found
  const el = node as ReactElement<{ children?: unknown }>
  if (typeof el.type === 'function') found.push(el.type)
  if (el.props && 'children' in el.props) assetsIn(el.props.children, found)
  return found
}

const modelFor = (item: StagingItem) => assetsIn(SetupPieceModel({ item, visuals: VISUALS }))

describe('SetupPieceModel — the real asset for every staged kind', () => {
  it('renders a planet as the map`s own PlanetModel (never a flat <img>)', () => {
    const item: StagingItem = {
      kind: 'planet',
      engineId: 'tarsonis',
      uiId: 'tarsonis',
      label: 'Tarsonis',
      art: '/assets/planets/tarsonis.jpg',
    }
    expect(modelFor(item)).toContain(PlanetModel)
  })

  it('renders a base as the shared kind→mesh dispatcher`s base branch (never <span>Base</span>)', () => {
    expect(modelFor({ kind: 'base' })).toContain(ModelView)
  })

  it('renders a roster unit as its own model, resolved from the unitDefId it already carried', () => {
    const item: StagingItem = { kind: 'unit', rosterIndex: 0, unitDefId: 'terran_marine', label: 'Marine' }
    const tree = SetupPieceModel({ item, visuals: VISUALS }) as ReactElement<{ unitDefId?: string }>
    expect(assetsIn(tree)).toContain(ModelView)
    expect(tree.props.unitDefId).toBe('terran_marine')
  })

  it('renders the transport as the map`s own route-marker coin (never <span>Transport</span>)', () => {
    const tree = SetupPieceModel({ item: { kind: 'transport' }, visuals: VISUALS }) as ReactElement<{
      kind?: string
    }>
    expect(assetsIn(tree)).toContain(ModelView)
    expect(tree.props.kind).toBe('transport')
  })

  it('renders the z-axis route as the SAME marker the map draws (never the words "Z-Axis Route")', () => {
    expect(modelFor({ kind: 'zaxis' })).toContain(ZAxisMarkers)
  })

  it('renders NOTHING for a planet whose art is unreachable — the [PLACEHOLDER] tile`s case', () => {
    const item: StagingItem = {
      kind: 'planet',
      engineId: 'tarsonis',
      uiId: 'tarsonis',
      label: 'Tarsonis',
      art: undefined,
    }
    expect(SetupPieceModel({ item, visuals: VISUALS })).toBeNull()
  })

  it('renders NOTHING for a planet ui id with no printed connectors to pick a model with', () => {
    const item: StagingItem = {
      kind: 'planet',
      engineId: 'nowhere',
      uiId: 'not-a-real-planet',
      label: 'Nowhere',
      art: '/assets/planets/nowhere.jpg',
    }
    expect(SetupPieceModel({ item, visuals: VISUALS })).toBeNull()
  })
})

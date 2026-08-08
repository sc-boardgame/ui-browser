// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>` — the `branch` plan, driven end to end for a REAL split-effect design
 * (iteration 12, M8; `04-milestones.md` §2.6's M8 row, `07-implementation-seams.md` §3/§4).
 *
 * ── Why this file exists beside `EventCardOptionsRow.targeting.test.tsx` ─────────────────────────
 * That file (M1) proves the `branch` RENDERER — a real `pointerdown`+`click` sets `branch` and
 * `model` together and submits nothing — but does it against a hand-BUILT `EventCardPlayPlan`,
 * because M1 shipped the shape before anything ever produced one. **M8's own job is the
 * DERIVATION** — deciding WHEN a card becomes `{kind:'branch'}` — and that half is untested until a
 * REAL classifier output reaches this component. So this file mounts `<EventCardTray>` +
 * `<CommandsArea>` exactly as that one does, but drives them off Emergency Rerouting's actual
 * catalog effect (`RelocatesOrGrantsTransports`) and a REAL `RelocateTransportsChoice` candidate,
 * and lets `useEventCardPlayOptions()` → `eventCardPlayPlan()` decide for itself. If the derivation
 * ever regresses to `unsupported` or `handoff`, this file fails for that reason alone.
 *
 * Every press below dispatches a real `pointerdown` before `click` (hazard H1) — `.click()` alone
 * would pass even if the tray's click-away had already unmounted the row underneath it, which is
 * the exact iteration-11 defect class this whole iteration exists to stop reintroducing.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { toResolution } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import { LABEL_CANCEL_TARGETING } from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { CommandsArea } from './CommandsArea'
import { PopLayerProvider } from '../../hud/common/PopLayer'
import { EventCardTray } from '../../hud/event/EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Emergency Rerouting — `RelocatesOrGrantsTransports`: the one shipped design whose effect gives
 *  `resolutionModelsFor` TWO models (07-implementation-seams.md §3 step 1), and therefore R-D's one
 *  actual branch step today (Invasion Preparation's `GainUnitsOrTransports` is claimed first by the
 *  granted-unit staging `handoff` — see `eventCardPlay.ts`'s `branchPlanFor` header). */
const EMERGENCY_REROUTING = 5
const UI = cardId(uiEventCardId(EMERGENCY_REROUTING))

const DEF = {
  id: EMERGENCY_REROUTING,
  printedName: 'Emergency Rerouting',
  kind: 'NORMAL',
  stage: 'I',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'RelocatesOrGrantsTransports', maxTransportsToRelocate: 2, transportRouteCount: 1 }],
} as unknown as EventCardDefJson

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
    },
  } as unknown as WirePlayerView
}

function catalog() {
  return {
    units: {},
    cards: { [UI]: { id: UI, name: 'Emergency Rerouting' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

/** A real `RelocateTransportsChoice` — `moves: {key: TransportId, value: RouteId}[]`, the ONLY
 *  wire `@kind` `resolutionModelsFor`'s `relocateTransports` half reads. */
const relocateOneTransport = (): EventCardResolution =>
  res({ '@kind': 'RelocateTransportsChoice', moves: [{ key: { owner: 'p1', index: 0 }, value: 4 }] })

function play(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [EMERGENCY_REROUTING],
    resolutions: [{ key: EMERGENCY_REROUTING, value: resolution }],
  })
}

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

/** Live at Regrouping Step 8 with Emergency Rerouting selected and its (only) candidate offered. */
function seedSelected(): { offered: Command } {
  const offered = play(relocateOneTransport())
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal([offered], 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI })
  return { offered }
}

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
        <CommandsArea />
      </PopLayerProvider>,
    )
  })
}

/** A real press: `pointerdown` (what the tray's click-away listens for) and then `click` (H1). */
function press(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  act(() => {
    el.click()
  })
}

function rows(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')]
}

function rowNamed(text: string): HTMLButtonElement | undefined {
  return rows().find((b) => b.textContent === text)
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  useGameStore.setState({ catalog: catalog() })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === EMERGENCY_REROUTING ? DEF : undefined),
      eventCardName: () => 'Emergency Rerouting',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

describe('Emergency Rerouting — a REAL split-effect card — becomes a `branch` plan (R-D)', () => {
  it('shows exactly two branch rows, labelled by `branchLabel`, plus Cancel — no third row', () => {
    seedSelected()
    mount()

    // `Move up to 2 transports` / `Gain 1 free transport` — `branchLabel`'s own table
    // (07-implementation-seams.md §4) over this design's printed bounds
    // (`maxTransportsToRelocate: 2`, `transportRouteCount: 1`). Nothing here writes that text: it
    // is the SAME string `eventCardBranchLabels.test.ts` pins for those exact model fields.
    expect(rowNamed('Move up to 2 transports')).toBeDefined()
    expect(rowNamed('Gain 1 free transport')).toBeDefined()
    expect(rowNamed(LABEL_CANCEL_TARGETING)).toBeDefined()
    expect(rows()).toHaveLength(3)
  })

  it('a real pointerdown+click on a branch row sets `branch` AND `model`, and submits nothing (H1, H10)', () => {
    seedSelected()
    mount()

    const button = rowNamed('Move up to 2 transports')!
    press(button)

    // The row survives its own pointerdown — the exact defect class (H1) that made iteration 11's
    // feature inert would have unmounted it before `click` ever landed.
    expect(container.contains(button)).toBe(true)
    expect(useEventCardComposeStore.getState().branch).toBe('transportMoves')
    const model = useEventCardComposeStore.getState().model
    expect(model?.kind).toBe('relocateTransports')
    expect(submit).not.toHaveBeenCalled()
  })

  it('the OTHER row carries the OTHER model — pressing it never mixes the two up (H10)', () => {
    seedSelected()
    mount()

    press(rowNamed('Gain 1 free transport')!)

    expect(useEventCardComposeStore.getState().branch).toBe('route')
    expect(useEventCardComposeStore.getState().model?.kind).toBe('gainTransports')
  })

  it('the model carried into the store is the one `toResolution` must use — pinned against a kind mismatch (H10)', () => {
    seedSelected()
    mount()

    press(rowNamed('Move up to 2 transports')!)
    const relocateModel = useEventCardComposeStore.getState().model!
    // The RIGHT selection kind composes cleanly...
    expect(() => toResolution(relocateModel, { kind: 'relocateTransports', moves: [] } as never)).not.toThrow()
    // ...but the model from the OTHER branch throws at runtime on the same selection — exactly the
    // failure `eventCardComposeStore.setBranch`'s one-call pairing exists to make unreachable.
    expect(() => toResolution(relocateModel, { kind: 'gainTransports', routes: [] } as never)).toThrow(
      /does not match model/,
    )
  })

  it('Cancel clears the selection and the composition, and submits nothing', () => {
    seedSelected()
    mount()
    press(rowNamed('Move up to 2 transports')!)
    expect(useEventCardComposeStore.getState().branch).toBe('transportMoves')

    press(rowNamed(LABEL_CANCEL_TARGETING)!)

    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    expect(useEventCardComposeStore.getState().branch).toBeNull()
    expect(useEventCardComposeStore.getState().model).toBeNull()
    expect(submit).not.toHaveBeenCalled()
  })
})

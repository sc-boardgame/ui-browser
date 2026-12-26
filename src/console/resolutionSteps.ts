/**
 * resolutionSteps — the pure "which cards in this `PlayEventCard`/`ResolveDrawnEventCard` need a
 * resolution editor, and what model(s) does each need" computation that `ResolutionEditor.tsx`
 * drives. Factored out of the `.tsx` file per this repo's stated convention (pure module +
 * colocated test over a DOM test — see `screenBuilders.ts`/`menuNav.ts`/`contextBanner.ts`), and
 * because it's the one place this stream's "no client-side rulebook" and "never silently
 * truncate" rules are actually exercised — worth testing without a DOM.
 */
import {
  nextResolutionStep,
  pruneUnreachedResolutions,
  toResolution,
  withResolution,
} from 'sc-console/core'
import type {
  CatalogIndex,
  Command,
  EventCardId,
  EventCardResolution,
  PlayEventCard,
  PlayerView,
  ResolveDrawnEventCard,
  ResolutionModel,
  ResolutionSelection,
} from 'sc-console/core'

export interface ResolutionStep {
  card: EventCardId
  /** The card that executes this one (The End Draws Near, Informant), when it is not one of the
   *  command's own cards. */
  executedBy?: EventCardId
  /**
   * 1 element for every design but the two printed-OR ones: the frontend picks the branch before
   * the shape it needs.
   */
  models: ResolutionModel[]
  /** This card's own offered candidates among `candidates` — the seed for `seedSelection`. */
  candidates: EventCardResolution[]
}

/**
 * Either command that carries a nested `EventCardResolution` map. Both declare the same
 * `editable: ['eventCardResolution']` aspect in `catalogOfCommands.ts`, so both open THIS
 * editor.
 */
export type ResolvableEventCommand = PlayEventCard | ResolveDrawnEventCard

/**
 * The ordered subset of the command's own cards that actually need a resolution editor —
 * skipping any card whose effect needs none.
 *
 * Which cards those are comes from the core's own `resolvedCardsOf`, never from reading `.cards`
 * here, so `ResolveDrawnEventCard`'s single-`card` shape needs no branch of its own.
 */
export function buildResolutionSteps(
  cmd: ResolvableEventCommand,
  candidates: readonly Command[],
  view: PlayerView | undefined,
  catalog: CatalogIndex | undefined,
): ResolutionStep[] {
  const steps: ResolutionStep[] = []
  const done: EventCardId[] = []
  for (
    let step = nextEditorStep(cmd, done, candidates, view, catalog);
    step;
    step = nextEditorStep(cmd, done, candidates, view, catalog)
  ) {
    steps.push(step)
    done.push(step.card)
  }
  return steps
}

/**
 * The next card `ResolutionEditor` must ask about, given the cards already answered (`done`) and
 * their answers on `cmd` — or `undefined` when the walk is complete.
 */
export function nextEditorStep(
  cmd: ResolvableEventCommand,
  done: readonly EventCardId[],
  candidates: readonly Command[],
  view: PlayerView | undefined,
  catalog: CatalogIndex | undefined,
): ResolutionStep | undefined {
  const step = nextResolutionStep(cmd, done, candidates, { view, catalog, player: cmd.player })
  if (!step) return undefined
  const models = step.models.map((model) => onlyOfferedUnitOptions(model, step.candidates))
  return step.executedBy === undefined
    ? { card: step.card, models, candidates: step.candidates }
    : { card: step.card, executedBy: step.executedBy, models, candidates: step.candidates }
}

/** The finished command: drops answers for cards the walk no longer reaches. */
export function finishResolutions<T extends ResolvableEventCommand>(
  cmd: T,
  done: readonly EventCardId[],
  catalog: CatalogIndex | undefined,
): T {
  return pruneUnreachedResolutions(cmd, done, catalog)
}

/**
 * A unit gift's printed branch list, narrowed to the branches the server actually offered (issue
 * #38).
 */
function onlyOfferedUnitOptions(
  model: ResolutionModel,
  candidates: readonly EventCardResolution[],
): ResolutionModel {
  if (model.kind !== 'gainUnits') return model
  const offered = new Set<number>()
  for (const c of candidates) if (c['@kind'] === 'GainUnitsChoice') offered.add(c.optionIndex)
  if (offered.size === 0) return model
  const items = model.options.items.filter((o) => offered.has(o.index))
  return { ...model, options: { ...model.options, items, total: items.length } }
}

/**
 * Apply one step's selection onto `cmd`, returning the updated command — `toResolution` +
 * `withResolution` composed, so `ResolutionEditor.tsx` never has to call either directly. Asserting
 * `model.kind === selection.kind` is `toResolution`'s own job (it throws on a mismatch); this
 * function does nothing extra.
 */
export function applyResolutionStep<T extends ResolvableEventCommand>(
  cmd: T,
  card: EventCardId,
  model: ResolutionModel,
  selection: ResolutionSelection,
): T {
  return withResolution(cmd, card, toResolution(model, selection))
}

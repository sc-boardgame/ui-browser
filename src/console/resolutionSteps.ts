/**
 * resolutionSteps — the pure "which cards in this `PlayEventCard`/`ResolveDrawnEventCard` need a
 * resolution editor, and
 * what model(s) does each need" computation that `ResolutionEditor.tsx` drives (iteration 5, doc 05
 * §3). Factored out of the `.tsx` file per this repo's stated convention (pure module + colocated
 * test over a DOM test — see `screenBuilders.ts`/`menuNav.ts`/`contextBanner.ts`), and because it's
 * the one place this stream's "no client-side rulebook" and "never silently truncate" rules are
 * actually exercised — worth testing without a DOM.
 *
 * Mirrors `ui-console/src/tui/editors.ts`'s `runResolutionEditor` loop exactly — one card at a
 * time, skipping any card whose effect needs no resolution — with one deliberate difference: the
 * TUI re-fetches `ctx.session.legalCommands()` itself; this module is handed the list `DoMenu`
 * already fetched to build the menu tree (see `editorTypes.ts`'s header comment for why — the
 * `ui-console` sibling is a read-only checkout for this stream, so doc 05 §4.1's literal
 * recommendation of a `MenuNode.collapsedCommands` extension isn't ours to make; threading the
 * already-fetched list through `EditorProps.candidates` gets the same "no second fetch, no
 * `legalSeq` race" property doc 05 asks for).
 */
import {
  candidateResolutionsFor,
  resolutionModelsFor,
  resolvedCardsOf,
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
  /**
   * 1 element for every design but the two printed-OR ones (Invasion Preparation, Emergency
   * Rerouting — doc 03 §6's deviation from a single `resolutionModelFor`): the frontend picks the
   * branch before the shape it needs.
   */
  models: ResolutionModel[]
  /** This card's own offered candidates among `candidates` — the seed for `seedSelection`. */
  candidates: EventCardResolution[]
}

/**
 * Either command that carries a nested `EventCardResolution` map. `PlayEventCard` names a BATCH of
 * `cards`; `ResolveDrawnEventCard` (rulesEngine cf028d6 — Accelerated Progress's draw is no longer
 * resolved atomically inside the play that triggered it) names the single `card` the engine already
 * drew and parked at `EventCardLocation.DrawnForImmediateExecution`. Both declare the same
 * `editable: ['eventCardResolution']` aspect in `catalogOfCommands.ts`, so both open THIS editor.
 */
export type ResolvableEventCommand = PlayEventCard | ResolveDrawnEventCard

/**
 * The ordered subset of the command's own cards that actually need a resolution editor — skipping
 * any card whose effect needs none. This only matters for a multi-card play (e.g. Versatile
 * Strategy raising the execution limit past one): a single-card `PlayEventCard` whose card needs no
 * resolution never collapses into an editor-opening leaf in the first place (`grouping.ts`'s
 * `buildMenuTree` contributes exactly one plain command for it), so in practice this returns
 * exactly the cards that DO need one — but a two-card play can mix one card that does with one that
 * doesn't, and this is where that gets sorted out, one card at a time, same as the TUI.
 *
 * Which cards those are comes from the core's own `resolvedCardsOf`, never from reading `.cards`
 * here, so `ResolveDrawnEventCard`'s single-`card` shape needs no branch of its own. The `@type` is
 * passed to `candidateResolutionsFor` too: after cf028d6 the same Event card can be offered under
 * BOTH types at once (played from hand, or finishing a draw), and those are different offers that
 * must not merge.
 */
export function buildResolutionSteps(
  cmd: ResolvableEventCommand,
  candidates: readonly Command[],
  view: PlayerView | undefined,
  catalog: CatalogIndex | undefined,
): ResolutionStep[] {
  const steps: ResolutionStep[] = []
  const cards = resolvedCardsOf(cmd)
  for (const card of cards) {
    const cardCandidates = candidateResolutionsFor(candidates, cards, card, cmd['@type'])
    const models = resolutionModelsFor(card, catalog?.eventCardDef(card), cardCandidates, { view, catalog })
    if (models.length === 1 && models[0]!.kind === 'none') continue
    steps.push({ card, models, candidates: cardCandidates })
  }
  return steps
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

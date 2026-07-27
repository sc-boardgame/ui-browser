/**
 * resolutionSteps — the pure "which cards in this `PlayEventCard` need a resolution editor, and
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
import { candidateResolutionsFor, resolutionModelsFor, toResolution, withResolution } from 'sc-console/core'
import type {
  CatalogIndex,
  Command,
  EventCardId,
  EventCardResolution,
  PlayEventCard,
  PlayerView,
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
 * The ordered subset of `cmd.cards` that actually need a resolution editor — skipping any card
 * whose effect needs none. This only matters for a multi-card play (e.g. Versatile Strategy raising
 * the execution limit past one): a single-card `PlayEventCard` whose card needs no resolution never
 * collapses into an editor-opening leaf in the first place (`grouping.ts`'s `buildMenuTree`
 * contributes exactly one plain command for it), so in practice this returns exactly the cards that
 * DO need one — but a two-card play can mix one card that does with one that doesn't, and this is
 * where that gets sorted out, one card at a time, same as the TUI.
 */
export function buildResolutionSteps(
  cmd: PlayEventCard,
  candidates: readonly Command[],
  view: PlayerView | undefined,
  catalog: CatalogIndex | undefined,
): ResolutionStep[] {
  const steps: ResolutionStep[] = []
  for (const card of cmd.cards) {
    const cardCandidates = candidateResolutionsFor(candidates, cmd.cards, card)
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
export function applyResolutionStep(
  cmd: PlayEventCard,
  card: EventCardId,
  model: ResolutionModel,
  selection: ResolutionSelection,
): PlayEventCard {
  return withResolution(cmd, card, toResolution(model, selection))
}

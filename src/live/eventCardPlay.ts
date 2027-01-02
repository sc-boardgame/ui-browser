/**
 * eventCardPlay — the PURE "what can I do with the event card I just selected?" classifier.
 *
 * They read the SAME plan, so the row can never enable a card the options row then has nothing
 * to show for — the property `unitDropCandidates` already guarantees for the hover highlight vs.
 * the drop.
 */
import {
  candidateResolutionsFor,
  cardsGroupKey,
  describeResolution,
  idKey,
  labelCommand,
  needsResolution,
  needsResolutionEditor,
  resolutionModelsFor,
  resolvedCardsOf,
  // the compose → submit path.
  toResolution,
  withResolution,
} from 'sc-console/core'
import type {
  AreaResourceCardId,
  Command,
  EventCardDefJson,
  EventCardId,
  EventCardResolution,
  LabelCtx,
  LeadershipCardId,
  PlanetId,
  PlayEventCard,
  ResolutionBearingCommand,
  ResolutionCtx,
  ResolutionModel,
  ResolutionSelection,
  ResolveDrawnEventCard,
  UnitId,
} from 'sc-console/core'
// ── the targeting layer's own import. ──
// has no dependency of its own, so this line adds no transitive weight to the classifier.
import { WIRED_TARGET_KINDS, projectResolutionTarget } from './eventCardTargets'
import type { EventCardBoardTargetKind, EventCardTarget } from './eventCardTargets'
// ── the branch derivation's own import. APPEND ──
import { branchLabel } from './eventCardBranchLabels'

/** The two resolution-bearing commands this iteration classifies. */
export type EventCardPlayCommandType = 'PlayEventCard' | 'ResolveDrawnEventCard'

/**
 * Where a bucket-C ("form") card's resolution is composed instead — a surface that already
 * exists.
 */
export type HandoffTarget = 'overlayTechnology' | 'overlayUpgrades' | 'grantedUnitStaging'

/** One button in the options row. `command` is an element of the input `legal`, by reference. */
export interface EventCardPlayOption {
  label: string
  command: Command
}

/**
 * One R-D branch row — the choice between two *kinds* of action, which has no board referent and
 * therefore belongs in the button area.
 *
 * ⚠ **`model` is load-bearing, not informational.**
 */
export interface EventCardBranchOption {
  /** The target kind pressing this row enters. */
  kind: EventCardBoardTargetKind
  /** From `branchLabel(model, ctx)` — never a hand-written string (`07` §4). */
  label: string
  /** ⚠ See this interface's header. */
  model: ResolutionModel
}

/** One pointable option: the board thing, and the offered command behind it. */
export interface EventCardTargetOption {
  target: EventCardTarget
  /** An element of the input `legal`, by reference — the legality rule is unchanged. */
  command: Command
}

/**
 * `min`/`max` are read straight off the `ResolutionModel` — never off `candidates.length`.
 *
 * Building this object is the ONE place that happens; every later caller
 * (`EventCardOptionsRow.tsx`, `eventCardComposeStore` consumers) only ever calls `confirm`,
 * never `toResolution`/`withResolution` directly.
 */
export interface EventCardComposeSession {
  /** `0` when the model is `optional` (a composition of nothing is itself a valid answer), else `1`. */
  min: number
  /** Read off `model.max` / `model.count` — never off how many candidates happened to be listed. */
  max: number
  /** ⚠ See this interface's header — carried through to `confirm`, never re-derived. */
  model: ResolutionModel
  /**
   * Builds the command the accumulated `picked` targets submit, or `null` when they are out of
   * `[min, max]`, name a target kind this session cannot compose, or match no real offered
   * candidate.
   */
  confirm: (picked: readonly EventCardTarget[]) => Command | null
}

export type EventCardPlayPlan =
  /** R4a — nothing to choose. One button: the offered command, labelled by `labelCommand`. */
  | { kind: 'confirm'; command: Command; label: string }
  /**
   * R4b — N complete answers. N buttons, each submitting its own offered command verbatim.
   *
   * It is kept rather than deleted because removing a fail-open shape to prove a point is how
   * the next engine card breaks the UI.
   */
  | { kind: 'pick'; options: readonly EventCardPlayOption[] }
  /** R4c/R4d — hand off to a surface that already exists. */
  | { kind: 'handoff'; target: HandoffTarget; hint: string }
  /**
   * R-D's branch step. Offered when one card's candidates project to MORE THAN ONE board target
   * kind (ignoring abstentions).
   */
  | { kind: 'branch'; options: readonly EventCardBranchOption[] }
  /**
   * The board is now the input surface.
   *
   * Its bounds come from the `ResolutionModel` (`model.max` / `model.optional` / `model.count`)
   * and **never** from `candidates.length` — `depleteAreasChoices` offers a deliberately
   * non-exhaustive sample (14 of 79 possible ≤2-subsets), so counting candidates would silently
   * cap the player at what the server happened to list.
   */
  | {
      kind: 'target'
      targetKind: EventCardBoardTargetKind
      targets: readonly EventCardTargetOption[]
      abstentions: readonly EventCardPlayOption[]
      compose: EventCardComposeSession | null
    }
  /**
   * A form composed in the button area itself, for designs whose answer names more than one thing
   * and has no board surface: Surprise Assault, Inspiring Leadership. See {@link EventCardForm}.
   */
  | { kind: 'form'; form: EventCardForm }
  /** Honest degradation: the reason, plus every offered complete answer as a plain button (capped
   *  at {@link UNSUPPORTED_OPTION_CAP}; the reason says so when it is). */
  | { kind: 'unsupported'; reason: string; options: readonly EventCardPlayOption[] }

export interface EventCardPlayInput {
  /** The live legal set, verbatim. Every command in the returned plan comes out of THIS array. */
  legal: readonly Command[]
  /** The engine `EventCardId` of the selected card (ui `CardId`s are converted by the caller). */
  card: EventCardId
  /** Which command is being composed — see this file's header on why it is an input. */
  type: EventCardPlayCommandType
  /** The design, from `CatalogIndex.eventCardDef`. `undefined` ⇒ `unsupported` (fail-safe). */
  def: EventCardDefJson | undefined
  /** The one label source the whole app uses (`liveLabelCtx()`), never a hand-written string. */
  labelCtx: LabelCtx
}

// ── the reason strings, exported so the row and its tests read the SAME text ─────────────────

/** The server is not offering this card right now — e.g. a pending recursive resolution has
 *  precedence (`Rejection.RecursiveEventCardResolutionMustBeResolvedFirst`), or the per-turn
 *  execution limit is already spent. Stated as an OBSERVATION of `legal`, never as a client-side
 *  rule: this module computes no limit and pre-empts no rejection. */
export const REASON_NOT_OFFERED = "You can't play this card now."

/** The catalog does not know this design, so we cannot tell a 4-entry pick from a 3,000-entry
 *  cross product. `needsResolutionEditor(undefined)` answers `true` for the same reason (`:543`)
 *  and this inherits its polarity: unknown never becomes a single confirm button — the offered
 *  answers are listed as they are, one button each. */
export const REASON_UNKNOWN_DESIGN =
  "this card's design isn't in the catalog — choose one of the offered resolutions below"

/** A genuine cross product of independently-chosen components (R4c/R4d) that no surface composes. */
export const REASON_NEEDS_EDITOR =
  "this card's choices can't be composed here — choose one of the offered resolutions below"

/** For the cards that buy something. The button beside it says "Inventory". */
export const HINT_PURCHASE = 'Pick one.'

/**
 * The `grantedUnitStaging` handoff's hint text — NOT a button label. `EventCardStaging.tsx`
 * opens itself, unconditionally, off a presence check on `legal`.
 */
export const HINT_GRANTED_UNIT_STAGING = 'Drag the unit above onto the map.'

/**
 * The one line the button area shows while the BOARD is the input surface — per target kind, so
 * the sentence names the actual gesture.
 *
 * A `Record` keyed by the target kind rather than a `switch`, so adding a target kind to
 * `EventCardTarget` fails to compile until this table has a row for it — the sentence can never
 * silently go missing for a newly-wired kind.
 */
export const HINT_TARGET_BY_KIND: Readonly<Record<EventCardBoardTargetKind, string>> = {
  area: 'Pick a lit area on the map.',
  route: 'Pick a lit route on the map.',
  routeEnd: 'Pick a lit end of a route on the map.',
  inPlayCard: 'Pick one of the event cards.',
  unitsToArea: 'Drag the lit units to another area.',
  transportMoves: 'Drag a transport onto a lit route.',
}

export type EventCardMapPick = Extract<EventCardPlayPlan, { kind: 'target' }>

/** Whether the next press belongs on the map, so that only a line and the way back are left to show. */
export function isMapPick(plan: EventCardPlayPlan): plan is EventCardMapPick {
  return plan.kind === 'target' && plan.abstentions.length === 0
}

export type EventCardPurchase = Extract<EventCardPlayPlan, { kind: 'handoff' }>

/** Whether the card buys something, which is chosen and paid for in the Inventory. */
export function isPurchase(plan: EventCardPlayPlan): plan is EventCardPurchase {
  return (
    plan.kind === 'handoff' &&
    (plan.target === 'overlayTechnology' || plan.target === 'overlayUpgrades')
  )
}

/**
 * The way back out of a targeting plan, and it is **mandatory**, not a courtesy:
 * `eventCardTrayToggleVisible` answers `false` once a card is selected, so with the tray
 * auto-hidden there is no other affordance that can restore it.
 */
export const LABEL_CANCEL_TARGETING = 'Back'

/**
 * The Confirm row's label for a `target` plan whose `compose` is non-null — UI chrome, the same
 * class of hand-written string as {@link LABEL_CANCEL_TARGETING}, never a command description
 * (those always come from `labelCommand`/`describeResolution`). Exported so the row and its
 * tests read the SAME text.
 */
export const LABEL_CONFIRM_COMPOSE = 'Confirm'

/** `DepleteAreas` with more than one area, or an optional one. */
export const REASON_NON_EXHAUSTIVE_CANDIDATES =
  'this card allows more combinations than the server pre-lists — choose one of the offered ones below'

/** The design says it has a resolution, but the offered command carries no candidate for THIS
 *  card. Defensive: it would mean the engine offered a resolution-bearing command with an empty
 *  `resolutions` entry for the card it names. Degrades to a plain line rather than to a bare
 *  "confirm" that would submit an unresolved command. */
export const REASON_NO_CANDIDATES =
  'the server offered this card but listed no options for it, so it cannot be played right now'

/** How many offered answers an `unsupported` plan lists before it stops (a form's cross product
 *  can run to thousands). The reason line names the total when the list is cut. */
export const UNSUPPORTED_OPTION_CAP = 30

/** `{kind:'unsupported'}` over `offers`, each listed verbatim with its `labelCommand` label. */
function unsupportedWithOffers(
  reason: string,
  offers: readonly Command[],
  labelCtx: LabelCtx,
): EventCardPlayPlan {
  const shown = offers.slice(0, UNSUPPORTED_OPTION_CAP)
  const suffix =
    offers.length > shown.length ? ` (showing ${shown.length} of ${offers.length})` : ''
  return {
    kind: 'unsupported',
    reason: reason + suffix,
    options: shown.map((c) => ({ label: labelCommand(c, labelCtx), command: c })),
  }
}

// ── the classifier ───────────────────────────────────────────────────────────────────────────

/**
 * The offered commands of `type` whose own card list names `card`.
 *
 * The cast happens AFTER the `@type` check, never before it — exactly as
 * `candidateResolutionsFor` does it, and for the same reason: sibling command variants print an
 * unrelated `card` field of a different id type.
 */
function offeredCommandsFor(
  legal: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
): Command[] {
  return legal.filter(
    (c) =>
      c['@type'] === type &&
      resolvedCardsOf(c as unknown as ResolutionBearingCommand).includes(card),
  )
}

/** This command's own card group, as `candidateResolutionsFor`'s `cards` argument wants it. */
function cardGroupOf(cmd: Command): readonly EventCardId[] {
  return resolvedCardsOf(cmd as unknown as ResolutionBearingCommand)
}

/** Whether `cmd` files exactly `resolution` under `card`. Identity is by `idKey`, the same
 *  structural key `candidateResolutionsFor` de-duplicates with, so the two can never disagree
 *  about which offered command a listed candidate came from. */
function carriesResolution(
  cmd: Command,
  card: EventCardId,
  resolution: EventCardResolution,
): boolean {
  const wanted = idKey(resolution)
  for (const entry of (cmd as unknown as ResolutionBearingCommand).resolutions ?? []) {
    if (entry.key !== card) continue
    if (idKey(entry.value) === wanted) return true
  }
  return false
}

/** One offered candidate, paired with the `legal` element that carries it (by reference). */
interface OfferedCandidate {
  candidate: EventCardResolution
  command: Command
}

/**
 * Every candidate the offered commands list for `card`, each paired with its carrier.
 *
 * Grouped by `cardsGroupKey` because `PlayEventCard.cards` is a BATCH, so the same card can be
 * offered inside more than one batch and each batch is a separate offer with its own candidate
 * list.
 */
function offeredCandidates(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
): OfferedCandidate[] {
  const out: OfferedCandidate[] = []
  const seenGroups = new Set<string>()
  for (const offer of offers) {
    const group = cardGroupOf(offer)
    const groupKey = cardsGroupKey(group)
    if (seenGroups.has(groupKey)) continue
    seenGroups.add(groupKey)
    const inGroup = offers.filter((c) => cardsGroupKey(cardGroupOf(c)) === groupKey)
    // Explicit `type` — never the `'PlayEventCard'` default.
    for (const candidate of candidateResolutionsFor(legal, group, card, type)) {
      const command = inGroup.find((c) => carriesResolution(c, card, candidate))
      // Unreachable: the candidate came out of this very group's commands. Skipped rather than
      // asserted so a plan can never contain an option with no `legal` element behind it.
      if (!command) continue
      out.push({ candidate, command })
    }
  }
  return out
}

/**
 * The candidates for `card`. Several The End Draws Near played together give one benefit, so the
 * server lists the options on one of them only: they are the options of every card of the batch.
 */
function candidatesOrTheOtherCards(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
): OfferedCandidate[] {
  const own = offeredCandidates(legal, offers, card, type)
  if (own.length > 0) return own
  return [...new Set(offers.flatMap(cardGroupOf))].flatMap((other) =>
    other === card ? [] : offeredCandidates(legal, offers, other, type),
  )
}

/**
 * Bucket B — one button per offered candidate, labelled by the candidate's OWN
 * `describeResolution` and carrying the offered command it came out of, verbatim.
 */
function pickOptions(
  candidates: readonly OfferedCandidate[],
  labelCtx: LabelCtx,
): EventCardPlayOption[] {
  return candidates.map(({ candidate, command }) => ({
    label: describeResolution(candidate, labelCtx),
    command,
  }))
}

/**
 * The board plan for a set of offered candidates — or `null`, meaning *"not from the board; fall
 * through to the pre-iteration-12 behaviour"*.
 *
 * There are four distinct reasons this answers `null`, and each is a deliberate fail-safe rather
 * than an oversight.
 */
function targetPlan(
  candidates: readonly OfferedCandidate[],
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  const targets: EventCardTargetOption[] = []
  const abstentions: EventCardPlayOption[] = []
  const kinds = new Set<EventCardBoardTargetKind>()
  for (const { candidate, command } of candidates) {
    const projected = projectResolutionTarget(candidate)
    if (projected === null) return null // (1) unknown `@kind`
    for (const target of projected) {
      if (target.kind === 'overlay') return null // (2) the Build overlay already owns this
      if (target.kind === 'none') {
        abstentions.push({ label: describeResolution(candidate, labelCtx), command })
        continue
      }
      kinds.add(target.kind)
      targets.push({ target, command })
    }
  }
  if (kinds.size !== 1) return null
  const targetKind = [...kinds][0]!
  if (!WIRED_TARGET_KINDS.has(targetKind)) return null // (4) the sequencing device
  return { kind: 'target', targetKind, targets, abstentions, compose: null }
}

/** WORDING ONLY, for a card `needsResolutionEditor` has ALREADY classified as a form. */
function formReason(def: EventCardDefJson): string {
  for (const effect of def.effects ?? []) {
    if (effect.kind === 'DepleteAreas') return REASON_NON_EXHAUSTIVE_CANDIDATES
  }
  return REASON_NEEDS_EDITOR
}

/**
 * Which existing surface a form-classified design's resolution is composed on, keyed off the
 * design's OWN effect KIND — never off a flag inside that effect.
 *
 * A design whose effect kind has no row here falls through to `undefined`, and the caller
 * degrades it honestly via {@link formReason} — this table is purely additive, never a fallback
 * of its own.
 */
function handoffFor(def: EventCardDefJson): { target: HandoffTarget; hint: string } | undefined {
  for (const effect of def.effects ?? []) {
    if (effect.kind === 'GrantsTechnology') {
      return { target: 'overlayTechnology', hint: HINT_PURCHASE }
    }
    if (effect.kind === 'GrantsBuildingOrModule') {
      return { target: 'overlayUpgrades', hint: HINT_PURCHASE }
    }
    if (effect.kind === 'GainUnits' || effect.kind === 'GainUnitsOrTransports') {
      return { target: 'grantedUnitStaging', hint: HINT_GRANTED_UNIT_STAGING }
    }
  }
  return undefined
}

/**
 * The plan for one selected event card. Total: always returns one of the four shapes, never
 * throws, never returns an empty `pick` — the tray offers the card, so the row always has either
 * a button or a stated reason.
 */
export function eventCardPlayPlan(input: EventCardPlayInput): EventCardPlayPlan {
  const { legal, card, type, def, labelCtx } = input
  const offers = offeredCommandsFor(legal, card, type)
  // `legal` first, deliberately: "the server isn't offering this" is both the more informative
  // answer and the one that keeps the projection from ever answering a legality question.
  if (offers.length === 0) return { kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] }
  // Fail-safe polarity, inherited from `needsResolutionEditor(undefined) === true` (`:543`). Note
  // `needsResolution(undefined)` answers FALSE, so an unguarded bucket-A path would have turned an
  // unknown design into a `confirm` button — the exact inversion this guard exists to prevent.
  if (!def) return unsupportedWithOffers(REASON_UNKNOWN_DESIGN, offers, labelCtx)

  // ── bucket A (R4a): no resolution-bearing effect at all — the command IS the whole answer.
  if (!needsResolution(def)) {
    const only = offers[0]!
    if (offers.length === 1)
      return { kind: 'confirm', command: only, label: labelCommand(only, labelCtx) }
    // >1 only via the batch case above: each offered batch is a complete, distinct answer, so
    // they are listed rather than one of them being picked on the player's behalf.
    return {
      kind: 'pick',
      options: offers.map((c) => ({ label: labelCommand(c, labelCtx), command: c })),
    }
  }

  // ── bucket C (R4c/R4d): a form. Hand off, branch, compose, or say so plainly. ──
  if (needsResolutionEditor(def)) {
    const handoff = handoffFor(def)
    if (handoff) return { kind: 'handoff', ...handoff }
    // …and if the form is actually TWO different kinds of action bundled under one card
    // (Emergency Rerouting), the button area asks which kind first (R-D) and the board takes
    // over from there. `null` ⇒ not a branch; fall through to the existing honest reason — see
    // `branchPlanFor`'s own header for the full four-case story.
    const branch = branchPlanFor(legal, offers, card, type, def, labelCtx)
    if (branch) return branch
    // …and if the form names a SINGLE thing on an already-wired board surface — Refinery
    // Sabotage / Materials Shortage's `DepleteAreas(maxAreas>1 or optional)` — the board takes
    // the picks and a Confirm row submits one composed command. `null` ⇒ not composable (yet).
    const composed = composePlanFor(legal, offers, card, type, def, labelCtx)
    if (composed) return composed
    // …and Navigation Error's `SwapsZAxisRouteEndpoints` is the same story one model kind over —
    // the board takes TWO z-axis route-end picks and a Confirm row submits one composed command.
    // Its own headed section at the bottom of this file says why it is a sibling of
    // `composePlanFor` rather than a widening of it.
    const swapped = composeSwapZAxisPlanFor(legal, offers, card, type, def, labelCtx)
    if (swapped) return swapped
    // …and Surprise Assault / Inspiring Leadership compose in the button area itself — see the
    // "button-area forms" section at the bottom of this file. `null` ⇒ not one of those designs.
    const form = formPlanFor(legal, offers, card, type, def, labelCtx)
    if (form) return form
    return unsupportedWithOffers(formReason(def), offers, labelCtx)
  }

  // ── bucket B (R4b): every enumerated candidate is already a complete, labelable answer.
  const candidates = candidatesOrTheOtherCards(legal, offers, card, type)
  // `null` ⇒ the pre-iteration-12 behaviour below, byte for byte.
  const board = targetPlan(candidates, labelCtx)
  if (board) return board
  const options = pickOptions(candidates, labelCtx)
  if (options.length === 0)
    return { kind: 'unsupported', reason: REASON_NO_CANDIDATES, options: [] }
  return { kind: 'pick', options }
}

/**
 * Whether this plan gives the player something to press OR to point at. `false` ⇒ the row shows
 * an honest line instead — never nothing.
 *
 * A `branch` plan is actionable because its rows ARE buttons (they just submit nothing — they
 * enter a targeting mode).
 */
export function eventCardPlanIsActionable(plan: EventCardPlayPlan): boolean {
  return (
    plan.kind === 'confirm' ||
    (plan.kind === 'pick' && plan.options.length > 0) ||
    plan.kind === 'handoff' ||
    plan.kind === 'target' ||
    (plan.kind === 'branch' && plan.options.length > 0) ||
    plan.kind === 'form' ||
    (plan.kind === 'unsupported' && plan.options.length > 0)
  )
}

/**
 * Whether this plan puts the BOARD in play — the one bit `EventCardTray` needs in order to get
 * the cards out of the way. Deliberately a predicate over the plan rather than a field on it:
 * the plan stays a description of the offer, and the hide stays a policy the tray applies.
 */
export function eventCardPlanWantsTheBoard(plan: EventCardPlayPlan): boolean {
  return plan.kind === 'target' || plan.kind === 'branch'
}

/**
 * Whether acting on this plan happens on SOME OTHER SURFACE than the tray — the board
 * (`target`/`branch`) or a panel that opens itself (`handoff`: the Build overlay's
 * Technology/Upgrades pages, or the granted-unit staging area).
 */
export function eventCardPlanUsesAnotherSurface(plan: EventCardPlayPlan): boolean {
  return (
    eventCardPlanWantsTheBoard(plan) ||
    plan.kind === 'handoff' ||
    // Surprise Assault's units are dragged on the map, so the enlarged card must not cover it.
    (plan.kind === 'form' && plan.form.kind === 'relocateUnits')
  )
}

/**
 * Every `legal` element a plan would submit — the executable form of the legality rule, used by
 * `eventCardPlay.test.ts`'s whole-taxonomy `toBe`-identity loop.
 *
 * A `branch` plan contributes NONE — pressing a branch row submits nothing at all, which is a
 * property worth stating here rather than only in a test.
 */
export function commandsInPlan(plan: EventCardPlayPlan): Command[] {
  if (plan.kind === 'confirm') return [plan.command]
  if (plan.kind === 'pick' || plan.kind === 'unsupported') return plan.options.map((o) => o.command)
  if (plan.kind === 'form') return [...plan.form.offered]
  if (plan.kind === 'target') {
    return [...plan.targets.map((t) => t.command), ...plan.abstentions.map((o) => o.command)]
  }
  return []
}

/**
 * The board target kind one `ResolutionModel` kind names — the middle→right columns of
 * `07-implementation-seams.md` §1's table, restated as code because a branch ROW needs exactly
 * this mapping and nothing upstream already exposes it.
 */
function branchModelKind(kind: ResolutionModel['kind']): EventCardBoardTargetKind | null {
  switch (kind) {
    case 'gainUnits':
    case 'depleteAreas':
    case 'undepleteArea':
      return 'area'
    case 'gainTransports':
    case 'chooseRoute':
      return 'route'
    case 'relocateTransports':
      return 'transportMoves'
    case 'relocateUnits':
      return 'unitsToArea'
    case 'swapZAxis':
      return 'routeEnd'
    case 'chooseOpponentsEventCard':
    case 'endDrawsNear':
      return 'inPlayCard'
    case 'purchaseBuildingOrModule':
    case 'purchaseTechnology':
    case 'none':
      return null
    // The three BW11 kinds (ui-console 8b26927). None is ever one branch of a split-effect
    // design (each is its card's ONLY model, so `models.length > 1` never holds for it), and
    // none has a live-HUD board target yet: `projectResolutionTarget` maps none of their wire
    // `@kind`s, so their cards are handled elsewhere (a pick, or a button-area form).
    case 'tokensAndTechnology':
    case 'defendOrder':
    case 'executeLeadershipCard':
      return null
  }
}

/**
 * The branch plan for one bucket-C ("form") design, or `null` meaning *"not a branch; fall
 * through to the caller's existing handoff/unsupported behaviour, byte for byte."*
 *
 * Three reasons this answers `null` rather than a `branch`, each a deliberate fail-safe.
 */
function branchPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => SPLIT_EFFECT_KINDS.has(e.kind))) return null
  const candidates = offeredCandidates(legal, offers, card, type).map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  const models = resolutionModelsFor(card, def, candidates, ctx)
  if (models.length <= 1) return null // (1) not a split effect — the overwhelming common case
  const options: EventCardBranchOption[] = []
  for (const model of models) {
    const kind = branchModelKind(model.kind)
    if (kind === null) return null // (2) a model names something with no board referent
    options.push({ kind, label: branchLabel(model, labelCtx), model })
  }
  return { kind: 'branch', options }
}

/**
 * The `EventCardEffect` kinds `resolutionModelsFor` is documented to return MORE THAN ONE model
 * for (`resolutionEditor.ts`'s own comment on the function: *"two designs print an OR between
 * two DIFFERENTLY-SHAPED branches"*) — today exactly `GainUnitsOrTransports` (Invasion
 * Preparation) and `RelocatesOrGrantsTransports` (Emergency Rerouting).
 */
const SPLIT_EFFECT_KINDS: ReadonlySet<string> = new Set([
  'GainUnitsOrTransports',
  'RelocatesOrGrantsTransports',
])

/**
 * The `EventCardEffect` kinds this milestone composes. Checked BEFORE calling
 * `resolutionModelsFor` at all, the same guard `branchPlanFor`'s own `SPLIT_EFFECT_KINDS` uses
 * and for the same reason: this classifier has no need to build another effect kind's
 * `OptionList`s just to find out its model isn't `depleteAreas`.
 */
const COMPOSABLE_EFFECT_KINDS: ReadonlySet<string> = new Set(['DepleteAreas'])

/**
 * Matches every picked `area` target against the REAL `AreaResourceCardId`s the offered
 * candidates carry, and returns the `ResolutionSelection` `toResolution({kind:'depleteAreas'},
 * …)` wants — or `null` when a pick names no such candidate.
 */
function matchDepleteAreasSelection(
  candidates: readonly EventCardResolution[],
  picked: readonly EventCardTarget[],
): ResolutionSelection | null {
  const pool: AreaResourceCardId[] = []
  for (const c of candidates) {
    if (c['@kind'] !== 'DepleteAreasChoice') continue
    pool.push(...c.areas)
  }
  const areas: AreaResourceCardId[] = []
  for (const target of picked) {
    if (target.kind !== 'area') return null
    const found = pool.find((a) => a.planet === target.planet && a.areaIndex === target.areaIndex)
    if (!found) return null // a pick that names no real candidate — refuse rather than invent one
    areas.push(found)
  }
  return { kind: 'depleteAreas', areas }
}

/**
 * The compose plan for one bucket-C ("form") design whose model is a SINGLE `depleteAreas` — or
 * `null` meaning *"not composable (here, yet); fall through to the caller's existing unsupported
 * behaviour, byte for byte."*
 */
function composePlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => COMPOSABLE_EFFECT_KINDS.has(e.kind))) return null
  const offeredCands = offeredCandidates(legal, offers, card, type)
  const candidates = offeredCands.map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  let models: ResolutionModel[]
  try {
    // `resolutionModelsFor`'s `DepleteAreas` case labels each area through `resourceAreaLabel`,
    // which reads `ctx.view.state.planets` once `ctx.view` itself is non-`undefined` (unlike a
    // bare `undefined` `labelCtx.view`, that inner read is NOT optional-chained past `.state`).
    models = resolutionModelsFor(card, def, candidates, ctx)
  } catch {
    return null
  }
  if (models.length !== 1) return null // (2) not a single depleteAreas model
  const model = models[0]!
  if (model.kind !== 'depleteAreas') return null // (2), defensive: this effect kind names nothing else
  const targetKind = branchModelKind(model.kind) // 'area', always, for this model kind
  if (targetKind === null || !WIRED_TARGET_KINDS.has(targetKind)) return null // (3)
  const board = targetPlan(offeredCands, labelCtx)
  if (board === null || board.kind !== 'target') return null

  // The carrier for `withResolution` — any offered element for THIS card is equally valid (every
  // field but `resolutions` is identical across them for an unbatched form), so the first
  // target's (or, if every candidate was an abstention, the first abstention's) is used without
  // further choice-making.
  const carrier = board.targets[0]?.command ?? board.abstentions[0]?.command
  if (!carrier) return null

  const min = model.optional ? 0 : 1
  const max = model.max
  const confirm = (picked: readonly EventCardTarget[]): Command | null => {
    if (picked.length < min || picked.length > max) return null
    const selection = matchDepleteAreasSelection(candidates, picked)
    if (!selection) return null
    const resolution = toResolution(model, selection)
    return withResolution(
      carrier as unknown as PlayEventCard | ResolveDrawnEventCard,
      card,
      resolution,
    ) as unknown as Command
  }
  return { ...board, compose: { min, max, model, confirm } }
}

// ── Why Navigation Error needs its own derivation rather than M4's ──
// `composePlanFor` above is gated on `COMPOSABLE_EFFECT_KINDS` (`DepleteAreas`) and on the model
// being `depleteAreas`, and it reads its bounds off `model.max`/`model.optional`.

/**
 * A `SwapZAxisRouteEndpointsChoice` names exactly TWO route ends — not "up to two", and not a
 * number any design prints.
 */
const SWAP_Z_AXIS_END_COUNT = 2

/**
 * The `EventCardEffect` kinds this milestone composes — today exactly `SwapsZAxisRouteEndpoints`
 * (Navigation Error, 2 copies). Checked BEFORE calling `resolutionModelsFor` at all, the same
 * guard `branchPlanFor`'s `SPLIT_EFFECT_KINDS` and `composePlanFor`'s `COMPOSABLE_EFFECT_KINDS`
 * both use, and for the same reason.
 */
const SWAP_Z_AXIS_EFFECT_KINDS: ReadonlySet<string> = new Set(['SwapsZAxisRouteEndpoints'])

/**
 * Matches the player's two picked `routeEnd` targets against the REAL offered
 * `SwapZAxisRouteEndpointsChoice` candidates and returns the `ResolutionSelection`
 * `toResolution({kind:'swapZAxis'}, …)` wants — or `null` when the picks name no offered
 * candidate.
 */
function matchSwapZAxisSelection(
  candidates: readonly EventCardResolution[],
  picked: readonly EventCardTarget[],
): ResolutionSelection | null {
  if (picked.length !== SWAP_Z_AXIS_END_COUNT) return null
  const [p, q] = picked
  if (p === undefined || q === undefined) return null
  if (p.kind !== 'routeEnd' || q.kind !== 'routeEnd') return null
  for (const c of candidates) {
    if (c['@kind'] !== 'SwapZAxisRouteEndpointsChoice') continue
    const aIsP = c.routeA === p.route && c.routeAMajorEnd === p.majorEnd
    const bIsQ = c.routeB === q.route && c.routeBMajorEnd === q.majorEnd
    const aIsQ = c.routeA === q.route && c.routeAMajorEnd === q.majorEnd
    const bIsP = c.routeB === p.route && c.routeBMajorEnd === p.majorEnd
    if (!((aIsP && bIsQ) || (aIsQ && bIsP))) continue
    return {
      kind: 'swapZAxis',
      routeA: c.routeA,
      routeAMajorEnd: c.routeAMajorEnd,
      routeB: c.routeB,
      routeBMajorEnd: c.routeBMajorEnd,
    }
  }
  return null
}

/**
 * The compose plan for Navigation Error — or `null` meaning *"not this design; fall through to
 * the caller's existing `unsupported` behaviour, byte for byte."*
 */
function composeSwapZAxisPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => SWAP_Z_AXIS_EFFECT_KINDS.has(e.kind))) return null // (1)
  const offeredCands = offeredCandidates(legal, offers, card, type)
  const candidates = offeredCands.map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  let models: ResolutionModel[]
  try {
    models = resolutionModelsFor(card, def, candidates, ctx)
  } catch {
    return null // (2), defensively — see `composePlanFor`'s own identical guard for the full reason
  }
  if (models.length !== 1) return null // (2)
  const model = models[0]!
  if (model.kind !== 'swapZAxis') return null // (2), defensive: this effect kind names nothing else
  const targetKind = branchModelKind(model.kind) // 'routeEnd', always, for this model kind
  if (targetKind === null || !WIRED_TARGET_KINDS.has(targetKind)) return null // (3)
  const board = targetPlan(offeredCands, labelCtx)
  if (board === null || board.kind !== 'target') return null
  // A `legal` that offers this card a candidate of some OTHER wire `@kind` (which the classifier
  // must tolerate — it never pre-empts the server) would otherwise produce a plan whose
  // `targetKind` is, say, `'area'` while its `compose.model` is `swapZAxis`: a board that
  // collects area clicks for a Confirm that can only ever refuse them.
  if (board.targetKind !== targetKind) return null

  // The carrier for `withResolution` — any offered element for THIS card is equally valid (every
  // field but `resolutions` is identical across them for an unbatched form), so the first
  // target's is used without further choice-making.
  const carrier = board.targets[0]?.command ?? board.abstentions[0]?.command
  if (!carrier) return null

  const confirm = (picked: readonly EventCardTarget[]): Command | null => {
    const selection = matchSwapZAxisSelection(candidates, picked)
    if (!selection) return null // covers the out-of-bounds case too — see `matchSwapZAxisSelection`
    const resolution = toResolution(model, selection)
    return withResolution(
      carrier as unknown as PlayEventCard | ResolveDrawnEventCard,
      card,
      resolution,
    ) as unknown as Command
  }
  return {
    ...board,
    compose: { min: SWAP_Z_AXIS_END_COUNT, max: SWAP_Z_AXIS_END_COUNT, model, confirm },
  }
}

// Button-area forms — Surprise Assault (`RelocatesUpToNUnitsToAnyPlanet`) and Inspiring
// Leadership (`ExecutesUnusedStageIILeadershipCard`). Both answers name several independent
// things (units + destination; card + placement areas + destroy target), and neither has a board
// composer, so the Commands bar composes them.

/** An area a form row names. */
export interface EventCardFormArea {
  planet: PlanetId
  areaIndex: number
  label: string
}

/** A unit a form row names. */
export interface EventCardFormUnit {
  id: UnitId
  label: string
}

/** Surprise Assault: up to `max` units from ONE area, then a destination. */
export interface RelocateUnitsForm {
  kind: 'relocateUnits'
  /** The printed `maxUnits` (display only — what is pickable is decided by {@link canAdd}). */
  max: number
  /** Every unit any offered candidate moves, in offer order. */
  units: readonly EventCardFormUnit[]
  /** The offered "move none" answer, when the server lists one. */
  none: EventCardPlayOption | null
  /** Whether `unit` can join `picked` — some offered candidate moves all of them together. */
  canAdd: (picked: readonly UnitId[], unit: UnitId) => boolean
  /** The destinations offered for exactly the `picked` set (empty when it is not offered). */
  destinationsFor: (picked: readonly UnitId[]) => readonly EventCardFormArea[]
  /** The offered command moving exactly `picked` to `destination`, or `null`. */
  confirm: (
    picked: readonly UnitId[],
    destination: { planet: PlanetId; areaIndex: number },
  ) => Command | null
  /** Every `legal` element this form can submit. */
  offered: readonly Command[]
}

/** One unused Stage II Leadership card Inspiring Leadership may execute. */
export interface LeadershipFormCard {
  card: LeadershipCardId
  label: string
  /** How many areas its effect places into (0 ⇒ the card alone is the answer). */
  placementCount: number
  /** What the placements are ("hero", "installation", "conquest point token", …). */
  placementNoun: string
  areas: readonly EventCardFormArea[]
  /** Own figures a hero placement may destroy (`HERO-BW-050`); non-empty ⇒ one must be chosen. */
  figures: readonly EventCardFormUnit[]
}

export interface LeadershipFormSelection {
  card: LeadershipCardId
  areas: readonly { planet: PlanetId; areaIndex: number }[]
  figure: UnitId | null
}

/** Inspiring Leadership: which card, then its placement areas (and a destroy target, for a hero). */
export interface ExecuteLeadershipCardForm {
  kind: 'executeLeadershipCard'
  cards: readonly LeadershipFormCard[]
  /** The offered command for exactly this selection (areas as a SET), or `null`. */
  confirm: (selection: LeadershipFormSelection) => Command | null
  offered: readonly Command[]
}

export type EventCardForm = RelocateUnitsForm | ExecuteLeadershipCardForm

/** Hint line for Surprise Assault's form — UI chrome, exported so the row and its tests agree. */
export function hintRelocateUnits(max: number): string {
  return `Drag up to ${max} of your units from one area onto any area on the map, or choose them below.`
}

/** Hint line for Inspiring Leadership's form. */
export const HINT_EXECUTE_LEADERSHIP_CARD = 'Choose an unused Stage II Leadership card to execute.'

const FORM_EFFECT_KINDS: ReadonlySet<string> = new Set([
  'RelocatesUpToNUnitsToAnyPlanet',
  'ExecutesUnusedStageIILeadershipCard',
])

const areaKey = (planet: PlanetId, areaIndex: number): string => `${planet}#${areaIndex}`
const unitSetKey = (units: readonly UnitId[]): string =>
  units
    .map((u) => idKey(u))
    .sort()
    .join('|')

/** A label that never throws — `labelUnit` would call a catalog the caller may only half-seed. */
function fallbackUnitLabel(id: UnitId): string {
  return `${id.type} #${id.index}`
}

/**
 * Prefers candidates carried by a single-card offer: a Versatile Strategy batch also lists this
 * card's candidates, and the plain form must never submit a two-card batch on the player's behalf.
 */
function singleCardCandidates(candidates: readonly OfferedCandidate[]): OfferedCandidate[] {
  const single = candidates.filter((c) => cardGroupOf(c.command).length === 1)
  return single.length > 0 ? single : [...candidates]
}

/** The design's `ResolutionModel`, for labels only — `undefined` when it can't be built. */
function labelModel(
  card: EventCardId,
  def: EventCardDefJson,
  candidates: readonly EventCardResolution[],
  labelCtx: LabelCtx,
): ResolutionModel | undefined {
  try {
    return resolutionModelsFor(card, def, candidates, {
      view: labelCtx.view,
      catalog: labelCtx.catalog,
    })[0]
  } catch {
    return undefined
  }
}

/** The form plan for Surprise Assault / Inspiring Leadership, or `null` for every other design
 *  (or when no candidate of the right wire `@kind` was offered). */
function formPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  const effect = (def.effects ?? []).find((e) => FORM_EFFECT_KINDS.has(e.kind))
  if (!effect) return null
  const offered = singleCardCandidates(offeredCandidates(legal, offers, card, type))
  const model = labelModel(
    card,
    def,
    offered.map((c) => c.candidate),
    labelCtx,
  )
  const form =
    effect.kind === 'RelocatesUpToNUnitsToAnyPlanet'
      ? relocateUnitsForm(offered, effect, model, labelCtx)
      : executeLeadershipCardForm(offered, model)
  return form ? { kind: 'form', form } : null
}

function relocateUnitsForm(
  offered: readonly OfferedCandidate[],
  effect: NonNullable<EventCardDefJson['effects']>[number],
  model: ResolutionModel | undefined,
  labelCtx: LabelCtx,
): RelocateUnitsForm | null {
  const unitLabels = new Map<string, string>()
  const areaLabels = new Map<string, string>()
  let max = Number((effect as { maxUnits?: unknown }).maxUnits)
  if (model?.kind === 'relocateUnits') {
    for (const u of model.units.items) unitLabels.set(idKey(u.id), u.label)
    for (const d of model.destinations.items)
      areaLabels.set(areaKey(d.planet, d.areaIndex), d.label)
    max = model.max
  }

  let none: EventCardPlayOption | null = null
  const units: EventCardFormUnit[] = []
  const seenUnits = new Set<string>()
  const bySet = new Map<string, { area: EventCardFormArea; command: Command }[]>()
  const sets: Set<string>[] = []
  const commands: Command[] = []
  for (const { candidate, command } of offered) {
    if (candidate['@kind'] !== 'RelocateUnitsChoice') continue
    commands.push(command)
    if (candidate.units.length === 0) {
      none ??= { label: describeResolution(candidate, labelCtx), command }
      continue
    }
    for (const id of candidate.units) {
      const k = idKey(id)
      if (seenUnits.has(k)) continue
      seenUnits.add(k)
      units.push({ id, label: unitLabels.get(k) ?? fallbackUnitLabel(id) })
    }
    const setKey = unitSetKey(candidate.units)
    let entries = bySet.get(setKey)
    if (!entries) {
      entries = []
      bySet.set(setKey, entries)
      sets.push(new Set(candidate.units.map((u) => idKey(u))))
    }
    const aKey = areaKey(candidate.planet, candidate.areaIndex)
    entries.push({
      area: {
        planet: candidate.planet,
        areaIndex: candidate.areaIndex,
        label: areaLabels.get(aKey) ?? `${candidate.planet} area ${candidate.areaIndex}`,
      },
      command,
    })
  }
  if (commands.length === 0) return null
  if (!Number.isFinite(max) || max < 1) max = Math.max(1, ...sets.map((s) => s.size))

  const entriesFor = (picked: readonly UnitId[]) =>
    picked.length === 0 ? [] : (bySet.get(unitSetKey(picked)) ?? [])
  return {
    kind: 'relocateUnits',
    max,
    units,
    none,
    canAdd: (picked, unit) => {
      const want = [...picked, unit].map((u) => idKey(u))
      return sets.some((s) => want.every((k) => s.has(k)))
    },
    destinationsFor: (picked) => {
      const seen = new Set<string>()
      const out: EventCardFormArea[] = []
      for (const { area } of entriesFor(picked)) {
        const k = areaKey(area.planet, area.areaIndex)
        if (seen.has(k)) continue
        seen.add(k)
        out.push(area)
      }
      return out
    },
    confirm: (picked, destination) =>
      entriesFor(picked).find(
        (e) => e.area.planet === destination.planet && e.area.areaIndex === destination.areaIndex,
      )?.command ?? null,
    offered: commands,
  }
}

function executeLeadershipCardForm(
  offered: readonly OfferedCandidate[],
  model: ResolutionModel | undefined,
): ExecuteLeadershipCardForm | null {
  const modelCards = new Map<
    string,
    {
      label: string
      noun: string | undefined
      areas: Map<string, string>
      figures: Map<string, string>
    }
  >()
  if (model?.kind === 'executeLeadershipCard') {
    for (const c of model.cards.items) {
      modelCards.set(idKey(c.card), {
        label: c.label,
        noun: c.placementNoun,
        areas: new Map(c.areas.items.map((a) => [areaKey(a.planet, a.areaIndex), a.label])),
        figures: new Map(c.figures.items.map((f) => [idKey(f.id), f.label])),
      })
    }
  }

  interface Row {
    card: LeadershipFormCard & { areas: EventCardFormArea[]; figures: EventCardFormUnit[] }
    seenAreas: Set<string>
    seenFigures: Set<string>
    entries: { areas: string; figure: string; command: Command }[]
  }
  const rows = new Map<string, Row>()
  const commands: Command[] = []
  for (const { candidate, command } of offered) {
    if (candidate['@kind'] !== 'ExecuteLeadershipCardChoice') continue
    commands.push(command)
    const cardKey = idKey(candidate.card)
    const labels = modelCards.get(cardKey)
    let row = rows.get(cardKey)
    if (!row) {
      const { faction, stage, index } = candidate.card
      row = {
        card: {
          card: candidate.card,
          label: labels?.label ?? `Leadership card ${faction} ${stage}/${index}`,
          placementCount: 0,
          placementNoun: labels?.noun ?? 'placement',
          areas: [],
          figures: [],
        },
        seenAreas: new Set(),
        seenFigures: new Set(),
        entries: [],
      }
      rows.set(cardKey, row)
    }
    row.card.placementCount = Math.max(row.card.placementCount, candidate.placements.length)
    let figure = ''
    for (const p of candidate.placements) {
      const aKey = areaKey(p.planet, p.areaIndex)
      if (!row.seenAreas.has(aKey)) {
        row.seenAreas.add(aKey)
        row.card.areas.push({
          planet: p.planet,
          areaIndex: p.areaIndex,
          label: labels?.areas.get(aKey) ?? `${p.planet} area ${p.areaIndex}`,
        })
      }
      if (p.destroyedForFigure) {
        const fKey = idKey(p.destroyedForFigure)
        figure = fKey
        if (!row.seenFigures.has(fKey)) {
          row.seenFigures.add(fKey)
          row.card.figures.push({
            id: p.destroyedForFigure,
            label: labels?.figures.get(fKey) ?? fallbackUnitLabel(p.destroyedForFigure),
          })
        }
      }
    }
    const areas = candidate.placements
      .map((p) => areaKey(p.planet, p.areaIndex))
      .sort()
      .join('|')
    row.entries.push({ areas, figure, command })
  }
  if (commands.length === 0) return null

  return {
    kind: 'executeLeadershipCard',
    cards: [...rows.values()].map((r) => r.card),
    confirm: ({ card, areas, figure }) => {
      const row = rows.get(idKey(card))
      if (!row) return null
      const wantAreas = areas
        .map((a) => areaKey(a.planet, a.areaIndex))
        .sort()
        .join('|')
      const wantFigure = figure ? idKey(figure) : ''
      return (
        row.entries.find((e) => e.areas === wantAreas && e.figure === wantFigure)?.command ?? null
      )
    },
    offered: commands,
  }
}

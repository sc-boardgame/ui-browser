/**
 * The action bar, bottom centre: what the game is waiting for you to do, and the button that does
 * it. It shows nothing when it is not your move.
 *
 * What is on offer is decided in the pure `../commandsArea.ts`; the wording is in `./actionPrompt.ts`.
 * Commands that need more than a press (a card set, a token split, starting forces, an event
 * card's targets) render their own small form in the same bar and submit through
 * `../liveGestures.ts`, never through the console.
 */
import { Fragment, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { labelCommand, recoverableCardChoices, topFrame, withCards } from 'sc-console/core'
import type { CardId, Command, ScenarioItem, UseSpecializedStrategy } from 'sc-console/core'
import { useGameStore } from '../../state/gameStore'
import { useCombatStore } from '../../state/combatStore'
import { useUiStore } from '../../state/uiStore'
import { useConsoleStore } from '../../console/consoleStore'
import type { DecisionPanelGroup } from '../commandsArea'
import { commandsAreaVisibility } from '../commandsArea'
import {
  confirmSpecialResearchCard,
  declineSpecialResearchCard,
  liveLabelCtx,
  submitAndReport,
  submitHandDiscard,
  submitRegroupingResourceTokens,
  submitRetreat,
  submitStartingForces,
  submitStrategyChoice,
  undoRetreatDrop,
} from '../liveGestures'
import {
  useBoardGestureHints,
  useCommandsAreaEntries,
  useDecisionPanelGroups,
  useEndingDrawsEventCard,
  useEventCardHand,
  useEventCardPlayOptions,
  useEventCardStagingOpen,
  useHandDiscardRow,
  useItemPickUps,
  useRegroupingTokens,
  useRetreatPrompt,
  useSacrificeStep,
  useSpecialResearchRow,
  useStartingForcesConfirm,
} from '../liveReact'
import { useLiveStore } from '../liveStore'
import { useTurnLine } from '../useTurnLine'
import { clearSacrificePick } from '../ultimateSacrifice'
import type { RegroupingTokenChoice } from '../leadershipResolution'
import {
  commandButtonText,
  inventoryPromptFor,
  promptFor,
  terranBaseOnActivePlanet,
  type ActionPrompt,
} from './actionPrompt'
import { eventCardTrayToggleVisible } from './eventCardTrayVisibility'
import { useActionSlotStore } from './actionSlotStore'
import { useForfeitOffer } from './ForfeitOffer'
import { EventCardMapToggle } from './EventCardMapToggle'
import {
  BackButton,
  EventCardMapPickButtons,
  EventCardOptionsRow,
  usePurchaseAutoOpen,
} from './EventCardOptionsRow'
import { HINT_TARGET_BY_KIND, isMapPick, isPurchase } from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { EVENT_CARD_SURFACE_ATTR } from './eventCardSurfaces'
import { tidyConsoleLine } from './eventLogText'
import { ResourceTokenSplit } from './ResourceTokenSplit'
import { namePlayers } from '../../state/playerNames'
import './CommandsArea.css'

/** One request for an answer: a title, a line of help, and the buttons. `stacked` puts the buttons
 *  under the text, for forms and long lists. */
function Section({
  title,
  sub,
  stacked = false,
  className = '',
  children,
}: Partial<ActionPrompt> & { stacked?: boolean; className?: string; children?: ReactNode }) {
  return (
    <div
      className={`live-commands__tier${stacked ? ' live-commands__tier--stacked' : ''} ${className}`}
    >
      {title && (
        <div className="live-commands__text">
          <div className="live-commands__title">{title}</div>
          {sub && <div className="live-commands__sub">{sub}</div>}
        </div>
      )}
      {children && <div className="live-commands__buttons">{children}</div>}
    </div>
  )
}

export function Button({
  primary = false,
  className = '',
  ...rest
}: { primary?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`live-commands__row${primary ? ' live-commands__row--primary' : ''} ${className}`}
      {...rest}
    />
  )
}

function CommandRow({ cmd }: { cmd: Command }) {
  const { label, primary } = commandButtonText(cmd, labelCommand(cmd, liveLabelCtx()))
  return (
    <Button primary={primary} onClick={() => void submitAndReport(cmd)}>
      {namePlayers(label)}
    </Button>
  )
}

/** Specialized Strategy: pick which of your spent combat cards come back, then confirm. */
function StrategyCardSetRow({ cmd }: { cmd: UseSpecializedStrategy }) {
  const labelCtx = liveLabelCtx()
  const [open, setOpen] = useState(false)
  const choices = labelCtx.view
    ? recoverableCardChoices(labelCtx.view, cmd.cards, labelCtx.catalog)
    : []
  const [selected, setSelected] = useState<Set<CardId>>(
    () => new Set(choices.filter((c) => c.checked).map((c) => c.value)),
  )

  function toggle(value: CardId) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })
  }

  function confirm() {
    void submitStrategyChoice(withCards(cmd, [...selected]))
    setOpen(false)
  }

  if (!open) {
    return (
      <Button primary onClick={() => setOpen(true)}>
        {namePlayers(commandButtonText(cmd, labelCommand(cmd, labelCtx)).label)}
      </Button>
    )
  }

  return (
    <div className="live-commands__strategy-menu">
      {choices.length === 0 ? (
        <div className="live-commands__sub">No combat cards to take back.</div>
      ) : (
        choices.map((c) => (
          <label className="live-commands__strategy-menu-check" key={c.value}>
            <input
              type="checkbox"
              checked={selected.has(c.value)}
              onChange={() => toggle(c.value)}
            />
            <span>{c.label}</span>
          </label>
        ))
      )}
      <div className="live-commands__strategy-menu-actions">
        <Button onClick={() => setOpen(false)}>Cancel</Button>
        <Button primary onClick={confirm}>
          Confirm
        </Button>
      </div>
    </div>
  )
}

function CommandsAreaRow({ cmd }: { cmd: Command }) {
  if (cmd['@type'] === 'UseSpecializedStrategy')
    return <StrategyCardSetRow cmd={cmd as UseSpecializedStrategy} />
  return <CommandRow cmd={cmd} />
}

const TOKEN_SOURCE_TITLE: Record<RegroupingTokenChoice['source'], string> = {
  storageFacilities: 'Storage Facilities',
  conquestAreas: 'Your conquest areas pay',
}

/** How many of the round's resource tokens to take as minerals, the rest gas. */
function RegroupingTokens({ cap, source }: Pick<RegroupingTokenChoice, 'cap' | 'source'>) {
  const [mineral, setMineral] = useState(cap)
  useEffect(() => setMineral(cap), [cap])
  const m = Math.min(mineral, cap)
  return (
    <Section
      stacked
      className="live-commands__token-split"
      title={TOKEN_SOURCE_TITLE[source]}
      sub={`Split ${cap} resource token${cap === 1 ? '' : 's'}.`}
    >
      <ResourceTokenSplit total={cap} mineral={m} onChange={setMineral} />
      <Button primary onClick={() => submitRegroupingResourceTokens(m)}>
        Take {m} mineral · {cap - m} gas
      </Button>
    </Section>
  )
}

const ITEM_NAME: Readonly<Record<ScenarioItem, string>> = {
  URAJ_CRYSTAL: 'Uraj crystal',
  KHALIS_CRYSTAL: 'Khalis crystal',
  PSI_EMITTER: 'Psi Emitter',
}

/** Combined Brood War decisions, one titled list each. */
function DecisionPanel({ groups }: { groups: DecisionPanelGroup[] }) {
  const labelCtx = liveLabelCtx()
  return (
    <div className="live-commands__tier live-commands__tier--stacked live-commands__tier--decisions">
      {groups.map((g) => (
        <div key={g.title} className="live-commands__decision" role="group" aria-label={g.title}>
          <div className="live-commands__title live-commands__decision-title">{g.title}</div>
          {g.candidates.map((cmd, i) => (
            <Button key={`${g.title}-${i}`} onClick={() => void submitAndReport(cmd)}>
              {namePlayers(tidyConsoleLine(labelCommand(cmd, labelCtx) || cmd['@type']))}
            </Button>
          ))}
        </div>
      ))}
    </div>
  )
}

/** A request that fits on one line: what it is about and at most two buttons. */
export interface Ask extends ActionPrompt {
  buttons?: ReactNode
}

/** A request inside the phase strip, where it covers no part of the board. */
export function StripAsk({ ask, more }: { ask: Ask; more?: ReactNode }) {
  const turn = useTurnLine()
  const title = ask.inTurnLine && turn?.mine ? turn.text : ask.title
  return (
    <div className="live-strip" role="status" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
      <div className="live-strip__text">
        <b>{title}</b>
        {ask.sub && <span>{ask.sub}</span>}
      </div>
      {(ask.buttons || more) && (
        <div className="live-strip__buttons">
          {more}
          {ask.buttons}
        </div>
      )}
    </div>
  )
}

export function CommandsArea() {
  const entries = useCommandsAreaEntries()
  const { common } = entries
  const inventoryOpen = useUiStore((s) => s.resourceModalOpen)
  // The Inventory has this button itself, beside what it skips.
  const prompted = inventoryOpen
    ? entries.prompted.filter((c) => c['@type'] !== 'PassResearchStep')
    : entries.prompted
  const { tier2Available } = commandsAreaVisibility({ prompted, common })
  const [expanded, setExpanded] = useState(false)

  const startingForces = useStartingForcesConfirm()
  const eventCardOptions = useEventCardPlayOptions()
  const { cards: eventCards, pending: drawnCard, phaseOpen: eventCardsOpen } = useEventCardHand()
  const selectedEventCard = useEventCardPlayStore((s) => s.selectedCardId)
  const eventCardName = useGameStore((s) =>
    selectedEventCard === null ? undefined : s.catalog.cards[selectedEventCard]?.name,
  )
  const mapToggle =
    !inventoryOpen && eventCardTrayToggleVisible(eventCardsOpen, selectedEventCard) ? (
      <EventCardMapToggle />
    ) : null
  // A granted-unit drag has its own surface and its own finish button (hud/event/EventCardStaging).
  const grantedStagingOpen = useEventCardStagingOpen()
  const eventCardPlan =
    eventCardOptions.visible && !grantedStagingOpen ? eventCardOptions.plan : null
  usePurchaseAutoOpen(eventCardPlan)
  const purchase = eventCardPlan && isPurchase(eventCardPlan) ? eventCardPlan : null
  const handDiscard = useHandDiscardRow()
  const specialResearch = useSpecialResearchRow()
  const tokens = useRegroupingTokens()
  const decisionGroups = useDecisionPanelGroups()
  const itemPickUps = useItemPickUps()
  const gestureHints = useBoardGestureHints()
  const retreat = useRetreatPrompt()
  const sacrificeStep = useSacrificeStep()
  const forfeitOffer = useForfeitOffer()
  const turn = useTurnLine()
  const battleOpen = useCombatStore((s) => s.open)

  const wireView = useLiveStore((s) => s.wireView)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const stripSlot = useActionSlotStore((s) => s.slot)

  const frame = wireView ? topFrame(wireView) : undefined
  // The Inventory opens by itself for these steps; this brings it back after it was closed.
  const inventoryPrompt = inventoryOpen ? null : inventoryPromptFor(frame, activeSeat)

  // Leaves no stale "expanded" behind for the next time the extra commands come up.
  useEffect(() => {
    if (!tier2Available) setExpanded(false)
  }, [tier2Available])

  const prompt = promptFor(
    prompted,
    useEndingDrawsEventCard(),
    wireView !== null && terranBaseOnActivePlanet(wireView, activeSeat),
  )
  const canSkipEventCards = prompted.some((c) => c['@type'] === 'DeclineEventCards')
  const promptedRows = prompted.map((cmd, i) => <CommandsAreaRow key={`prompted-${i}`} cmd={cmd} />)
  const showPrompted =
    prompted.length > 0 &&
    !(eventCardPlan && prompted.every((c) => c['@type'] === 'DeclineEventCards'))
  // A longer list, and the card set of Specialized Strategy, need a panel of their own.
  const promptedNeedsPanel =
    prompted.length > 2 || prompted.some((c) => c['@type'] === 'UseSpecializedStrategy')

  // The battle covers the phase strip.
  const slot = frame?.['@kind'] === 'BattleFrame' && battleOpen ? null : stripSlot
  const mapPick = slot && eventCardPlan && isMapPick(eventCardPlan) ? eventCardPlan : null

  const asks: Ask[] = [...gestureHints]
  if (retreat)
    asks.push({
      title: retreat.title,
      sub: retreat.sub,
      buttons: (
        <>
          {retreat.canUndo ? (
            <Button onClick={undoRetreatDrop}>Undo</Button>
          ) : (
            <Button onClick={() => useCombatStore.setState({ open: true })}>Battle</Button>
          )}
          {retreat.mustConfirm && (
            <Button primary onClick={() => void submitRetreat()}>
              Retreat
            </Button>
          )}
        </>
      ),
    })
  if (sacrificeStep)
    asks.push({
      title: 'Ultimate Sacrifice',
      sub: sacrificeStep === 'unit' ? 'Pick your unit to sacrifice.' : 'Pick an area to wipe.',
      buttons: sacrificeStep === 'area' && <Button onClick={clearSacrificePick}>Back</Button>,
    })
  if (mapPick)
    asks.push({
      title: eventCardName ?? 'Event card',
      sub: HINT_TARGET_BY_KIND[mapPick.targetKind],
      buttons: <EventCardMapPickButtons plan={mapPick} />,
    })
  // The open Inventory has the card's name and the way back itself.
  if (purchase)
    asks.push({
      title: eventCardName ?? 'Event card',
      sub: purchase.hint,
      buttons: (
        <>
          <BackButton />
          <Button primary onClick={() => useUiStore.getState().requestBuildOverlayOpen()}>
            Inventory
          </Button>
        </>
      ),
    })
  if (inventoryPrompt)
    asks.push({
      ...inventoryPrompt,
      buttons: (
        <>
          {promptedRows}
          <Button primary onClick={() => useUiStore.getState().requestBuildOverlayOpen()}>
            Inventory
          </Button>
        </>
      ),
    })
  else if (showPrompted && !promptedNeedsPanel)
    asks.push({
      title: '',
      ...prompt,
      ...(canSkipEventCards &&
        eventCards.length === 0 &&
        drawnCard === null && { sub: 'You have none.' }),
      buttons: (
        <>
          {canSkipEventCards && mapToggle}
          {promptedRows}
        </>
      ),
    })
  if (startingForces.visible)
    asks.push({
      title: 'Starting forces',
      sub: `${startingForces.placedCount}/${startingForces.totalCount} placed`,
      buttons: (
        <Button
          primary
          disabled={startingForces.candidate === null}
          onClick={() => submitStartingForces()}
        >
          Confirm
        </Button>
      ),
    })
  if (handDiscard.visible)
    asks.push({
      title: 'Over hand limit',
      sub: 'Pick from your hand.',
      buttons: (
        <Button primary disabled={!handDiscard.canSubmit} onClick={() => submitHandDiscard()}>
          {handDiscard.label}
        </Button>
      ),
    })

  if (specialResearch.visible)
    asks.push({
      title: 'Take one card',
      sub: 'Or an event card.',
      buttons: (
        <>
          <Button
            disabled={!specialResearch.canDecline}
            onClick={() => declineSpecialResearchCard()}
          >
            Event
          </Button>
          <Button
            primary
            disabled={!specialResearch.canConfirm}
            onClick={() => confirmSpecialResearchCard()}
          >
            Take
          </Button>
        </>
      ),
    })

  for (const { item, commands } of itemPickUps)
    asks.push({
      title: `Pick up the ${ITEM_NAME[item]}`,
      buttons: commands.map((cmd) => (
        <Button key={cmd.unit.type + cmd.unit.index} onClick={() => void submitAndReport(cmd)}>
          {liveLabelCtx().catalog?.unitName(cmd.unit.type) ?? cmd.unit.type}
        </Button>
      )),
    })

  // Has time until the round ends, so it never takes the place of something the game waits for.
  if (slot && forfeitOffer && !sacrificeStep && !asks.some((ask) => ask.buttons))
    asks.splice(0, 1, forfeitOffer)

  // Whoever left the battle window for the map needs a way back that is always in view.
  if (slot && asks.length === 0 && turn && frame?.['@kind'] === 'BattleFrame' && !battleOpen)
    asks.push({
      title: turn.who,
      sub: turn.text,
      buttons: <Button onClick={() => useCombatStore.setState({ open: true })}>Open</Button>,
    })

  const stripAsk = slot ? asks[0] : undefined
  // The open Inventory has its own button for its own step, and covers the board anyway.
  const floatingAsks = inventoryOpen ? [] : slot ? asks.slice(1) : asks
  const moreToggle = (inStrip: boolean) =>
    tier2Available ? (
      <button
        type="button"
        className="live-commands__toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((e) => !e)}
      >
        {inStrip ? (expanded ? 'Less' : 'More') : expanded ? 'Fewer options' : 'More options'}
      </button>
    ) : null
  const toggleInStrip = Boolean(stripAsk?.buttons)

  const panels = [
    !(canSkipEventCards && showPrompted) && mapToggle && <Fragment key="map">{mapToggle}</Fragment>,
    ...floatingAsks.map(({ title, sub, buttons }) => (
      <Section key={title} title={title} sub={sub}>
        {buttons}
      </Section>
    )),
    eventCardPlan && !mapPick && !purchase && (
      <EventCardOptionsRow key="event-card" plan={eventCardPlan} />
    ),
    !inventoryPrompt && showPrompted && promptedNeedsPanel && (
      <Section key="prompted" title={prompt?.title} sub={prompt?.sub} stacked={prompted.length > 2}>
        {canSkipEventCards && mapToggle}
        {promptedRows}
      </Section>
    ),
    decisionGroups.length > 0 && <DecisionPanel key="decisions" groups={decisionGroups} />,
    tokens && <RegroupingTokens key={tokens.source} cap={tokens.cap} source={tokens.source} />,
    expanded && common.length > 0 && (
      <Section key="common" title={promptFor(common)?.title} stacked>
        {common.map((cmd, i) => (
          <CommandsAreaRow key={`common-${i}`} cmd={cmd} />
        ))}
      </Section>
    ),
    !toggleInStrip && tier2Available && <Fragment key="more">{moreToggle(false)}</Fragment>,
  ].filter(Boolean)

  return (
    <>
      {slot &&
        stripAsk &&
        createPortal(<StripAsk ask={stripAsk} more={toggleInStrip && moreToggle(true)} />, slot)}
      {panels.length > 0 && (
        // Marked as an event-card surface: a press in here must not count as a press outside the
        // selected card, which would drop the selection its buttons are about.
        <div className="live-commands" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
          {panels}
        </div>
      )}
    </>
  )
}

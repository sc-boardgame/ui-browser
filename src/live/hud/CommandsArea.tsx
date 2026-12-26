/**
 * The action bar, bottom centre: what the game is waiting for you to do, and the button that does
 * it. It shows nothing when it is not your move.
 *
 * What is on offer is decided in the pure `../commandsArea.ts`; the wording is in `./actionPrompt.ts`.
 * Commands that need more than a press (a card set, a token split, starting forces, an event
 * card's targets) render their own small form in the same bar and submit through
 * `../liveGestures.ts`, never through the console.
 */
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { labelCommand, recoverableCardChoices, topFrame, withCards } from 'sc-console/core'
import type { CardId, Command, UseSpecializedStrategy } from 'sc-console/core'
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
  submitStartingForces,
  submitStrategyChoice,
} from '../liveGestures'
import {
  useBoardGestureHints,
  useCommandsAreaEntries,
  useDecisionPanelGroups,
  useEventCardHand,
  useEventCardPlayOptions,
  useEventCardStagingOpen,
  useHandDiscardRow,
  useRegroupingTokenCap,
  useSpecialResearchRow,
  useStartingForcesConfirm,
} from '../liveReact'
import { useLiveStore } from '../liveStore'
import {
  commandButtonText,
  inventoryPromptFor,
  mapPrompt,
  promptFor,
  type ActionPrompt,
} from './actionPrompt'
import { eventCardTrayToggleVisible } from './eventCardTrayVisibility'
import { useChooserStore } from './chooserStore'
import { EventCardMapToggle } from './EventCardMapToggle'
import { EventCardOptionsRow } from './EventCardOptionsRow'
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

function Button({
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
        <div className="live-commands__sub">You have no combat cards to take back.</div>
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

/** Storage Facilities: how many of the round's resource tokens to take as minerals, the rest gas. */
function RegroupingTokens({ cap }: { cap: number }) {
  const [mineral, setMineral] = useState(cap)
  useEffect(() => setMineral(cap), [cap])
  const m = Math.min(mineral, cap)
  return (
    <Section
      stacked
      className="live-commands__token-split"
      title="Storage Facilities"
      sub={`You take ${cap} resource token${cap === 1 ? '' : 's'}. Choose the split.`}
    >
      <ResourceTokenSplit total={cap} mineral={m} onChange={setMineral} />
      <Button primary onClick={() => submitRegroupingResourceTokens(m)}>
        Take {m} mineral · {cap - m} gas
      </Button>
    </Section>
  )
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

const isTouch = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches

export function CommandsArea() {
  const entries = useCommandsAreaEntries()
  const { common } = entries
  const inventoryOpen = useUiStore((s) => s.resourceModalOpen)
  // The Inventory has this button itself, beside what it skips.
  const prompted = inventoryOpen
    ? entries.prompted.filter((c) => c['@type'] !== 'PassResearchStep')
    : entries.prompted
  const { visible: tiersVisible, tier2Available } = commandsAreaVisibility({ prompted, common })
  const [expanded, setExpanded] = useState(false)

  const startingForces = useStartingForcesConfirm()
  const eventCardOptions = useEventCardPlayOptions()
  const { phaseOpen: eventCardsOpen } = useEventCardHand()
  const selectedEventCard = useEventCardPlayStore((s) => s.selectedCardId)
  const mapToggle = eventCardTrayToggleVisible(eventCardsOpen, selectedEventCard) ? (
    <EventCardMapToggle />
  ) : null
  // A granted-unit drag has its own surface and its own finish button (hud/event/EventCardStaging).
  const grantedStagingOpen = useEventCardStagingOpen()
  const eventCardPlan =
    eventCardOptions.visible && !grantedStagingOpen ? eventCardOptions.plan : null
  const handDiscard = useHandDiscardRow()
  const specialResearch = useSpecialResearchRow()
  const tokenCap = useRegroupingTokenCap()
  const decisionGroups = useDecisionPanelGroups()
  const gestureHints = useBoardGestureHints()

  const wireView = useLiveStore((s) => s.wireView)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const choosing = useChooserStore((s) => s.request !== null)

  const frame = wireView ? topFrame(wireView) : undefined
  // The Inventory opens by itself for these steps; this brings it back after it was closed.
  const inventoryPrompt = inventoryOpen ? null : inventoryPromptFor(frame, activeSeat)

  const visible =
    tiersVisible ||
    inventoryPrompt !== null ||
    startingForces.visible ||
    Boolean(eventCardPlan) ||
    handDiscard.visible ||
    specialResearch.visible ||
    tokenCap !== null ||
    decisionGroups.length > 0 ||
    gestureHints.length > 0 ||
    mapToggle !== null

  // Leaves no stale "expanded" behind for the next time the extra commands come up.
  useEffect(() => {
    if (!tier2Available) setExpanded(false)
  }, [tier2Available])

  if (!visible) {
    const hint = choosing || inventoryOpen ? null : mapPrompt(frame, activeSeat, isTouch())
    return hint ? (
      <div className="live-commands live-commands--hint" role="status">
        {hint}
      </div>
    ) : null
  }

  const prompt = promptFor(prompted)
  const canSkipEventCards = prompted.some((c) => c['@type'] === 'DeclineEventCards')
  return (
    // Marked as an event-card surface: a press in here must not count as a press outside the
    // selected card, which would drop the selection its buttons are about.
    <div className="live-commands" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
      {!canSkipEventCards && mapToggle}
      {gestureHints.map((hint) => (
        <Section key={hint} className="live-commands__gesture-hint" title={hint} />
      ))}

      {eventCardPlan && <EventCardOptionsRow plan={eventCardPlan} />}

      {inventoryPrompt && (
        <Section title={inventoryPrompt.title} sub={inventoryPrompt.sub}>
          {prompted.map((cmd, i) => (
            <CommandsAreaRow key={`prompted-${i}`} cmd={cmd} />
          ))}
          <Button primary onClick={() => useUiStore.getState().requestBuildOverlayOpen()}>
            Open the Inventory
          </Button>
        </Section>
      )}

      {!inventoryPrompt &&
        prompted.length > 0 &&
        !(eventCardPlan && prompted.every((c) => c['@type'] === 'DeclineEventCards')) && (
          <Section title={prompt?.title} sub={prompt?.sub} stacked={prompted.length > 2}>
            {canSkipEventCards && mapToggle}
            {prompted.map((cmd, i) => (
              <CommandsAreaRow key={`prompted-${i}`} cmd={cmd} />
            ))}
          </Section>
        )}

      {decisionGroups.length > 0 && <DecisionPanel groups={decisionGroups} />}

      {startingForces.visible && (
        <Section
          title="Place your starting forces"
          sub={`${startingForces.placedCount} of ${startingForces.totalCount} units placed`}
        >
          <Button
            primary
            disabled={startingForces.candidate === null}
            onClick={() => submitStartingForces()}
          >
            Confirm
          </Button>
        </Section>
      )}

      {handDiscard.visible && (
        <Section title="Discard down to the hand limit" sub="Pick the cards in your hand.">
          <Button primary disabled={!handDiscard.canSubmit} onClick={() => submitHandDiscard()}>
            {handDiscard.label}
          </Button>
        </Section>
      )}

      {specialResearch.visible && (
        <Section title="Take one card to your hand" sub="Or draw an event card instead.">
          <Button
            disabled={!specialResearch.canDecline}
            onClick={() => declineSpecialResearchCard()}
          >
            Draw an event card
          </Button>
          <Button
            primary
            disabled={!specialResearch.canConfirm}
            onClick={() => confirmSpecialResearchCard()}
          >
            {tidyConsoleLine(specialResearch.confirmLabel)}
          </Button>
        </Section>
      )}

      {tokenCap !== null && <RegroupingTokens cap={tokenCap} />}

      {expanded && common.length > 0 && (
        <Section title={promptFor(common)?.title} stacked>
          {common.map((cmd, i) => (
            <CommandsAreaRow key={`common-${i}`} cmd={cmd} />
          ))}
        </Section>
      )}

      {tier2Available && (
        <button
          type="button"
          className="live-commands__toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? 'Fewer options' : 'More options'}
        </button>
      )}
    </div>
  )
}

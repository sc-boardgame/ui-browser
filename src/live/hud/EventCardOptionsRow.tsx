/** EventCardOptionsRow — R4's "the selected event card's options, in the button area". */
import { useEffect } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import {
  confirmEventCardTransportRelocate,
  eventCardTransportRelocateInfo,
  submitEventCardOption,
} from '../liveGestures'
import type { EventCardTransportRelocateInfo } from '../liveGestures'
import { useLiveStore } from '../liveStore'
import type {
  EventCardComposeSession,
  EventCardMapPick,
  EventCardPlayOption,
  EventCardPlayPlan,
} from '../eventCardPlay'
import {
  HINT_TARGET_BY_KIND,
  LABEL_CANCEL_TARGETING,
  LABEL_CONFIRM_COMPOSE,
} from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { tidyConsoleLine } from './eventLogText'
import { ExecuteLeadershipCardFormRows, RelocateUnitsFormRows } from './EventCardFormRows'
import { namePlayers } from '../../state/playerNames'
import './EventCardOptionsRow.css'

/**
 * The way back. Clearing the tray selection is the WHOLE action: `EventCardTray.tsx`'s existing
 * effects turn that one store write into "the tray reappears and the composition is dropped", so
 * there is no second lifetime here that could fall out of step with the tray's.
 */
function cancelTargeting(): void {
  useEventCardPlayStore.getState().clearSelection()
  useEventCardComposeStore.getState().clear()
}

function BackButton() {
  return (
    <button
      type="button"
      className="live-commands__row event-card-options__cancel"
      onClick={cancelTargeting}
    >
      {LABEL_CANCEL_TARGETING}
    </button>
  )
}

/**
 * The multi-area composer's Confirm row — only rendered when the current `target` plan's
 * `compose` is non-null.
 *
 * Reads `picked` through the HOOK (not `.getState`) so the button's enabled state and its count
 * re-render as the player clicks areas on the map — the map writes `picked` via
 * `eventCardComposeStore.toggle`, this row only reads it.
 */
function ConfirmComposeRow({ compose }: { compose: EventCardComposeSession }) {
  const picked = useEventCardComposeStore((s) => s.picked)
  const inBounds = picked.length >= compose.min && picked.length <= compose.max
  return (
    <button
      type="button"
      className="live-commands__row live-commands__row--primary event-card-options__confirm"
      disabled={!inBounds}
      onClick={() => {
        const command = compose.confirm(picked)
        if (command) void submitEventCardOption(command)
      }}
    >
      {LABEL_CONFIRM_COMPOSE} {picked.length} of {compose.max}
    </button>
  )
}

function useEventCardTransportRelocateInfoLive(): EventCardTransportRelocateInfo | null {
  useLiveStore((s) => s.legal)
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return eventCardTransportRelocateInfo()
}

function ConfirmTransportRelocateRow() {
  const info = useEventCardTransportRelocateInfoLive()
  if (!info) return null
  return (
    <button
      type="button"
      className="live-commands__row live-commands__row--primary event-card-options__confirm"
      disabled={!info.canConfirm}
      onClick={confirmEventCardTransportRelocate}
    >
      {LABEL_CONFIRM_COMPOSE} {info.pickedCount} of {info.max}
    </button>
  )
}

/** The action bar while an event card is picked: its name, whatever that card asks for, and always a
 *  way back to the other cards. */
/** The buttons of an `isMapPick` plan, for the phase strip. */
export function EventCardMapPickButtons({ plan }: { plan: EventCardMapPick }) {
  return (
    <>
      <BackButton />
      {plan.compose && <ConfirmComposeRow compose={plan.compose} />}
    </>
  )
}

export function EventCardOptionsRow({ plan }: { plan: EventCardPlayPlan }) {
  usePurchaseHandoffAutoOpen(plan)
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const name = useGameStore((s) =>
    selectedCardId === null ? undefined : s.catalog.cards[selectedCardId]?.name,
  )

  if (plan.kind === 'confirm') {
    return (
      <div className="live-commands__tier live-commands__tier--event-cards">
        <div className="live-commands__title">{name}</div>
        <div className="live-commands__buttons">
          <BackButton />
          <button
            type="button"
            className="live-commands__row live-commands__row--primary"
            onClick={() => void submitEventCardOption(plan.command)}
          >
            Play card
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="live-commands__tier live-commands__tier--stacked live-commands__tier--event-cards">
      <div className="live-commands__title">{name}</div>
      <PlanRows plan={plan} name={name} />
      <BackButton />
    </div>
  )
}

function OptionButton({ option, name }: { option: EventCardPlayOption; name: string | undefined }) {
  return (
    <button
      type="button"
      className="live-commands__row"
      onClick={() => void submitEventCardOption(option.command)}
    >
      {namePlayers(optionText(option.label, name))}
    </button>
  )
}

/** The console's label repeats the card ("execute #7 Rich Vein: gain 2 workers"); the bar's title
 *  already names it. */
function optionText(label: string, name: string | undefined): string {
  const line = tidyConsoleLine(label)
  const prefix = `Execute ${name ?? ''}`
  if (!name || !line.toLowerCase().startsWith(prefix.toLowerCase())) return line
  const rest = line.slice(prefix.length).replace(/^[\s:,–—-]+/, '')
  return rest === '' ? 'Play card' : rest.charAt(0).toUpperCase() + rest.slice(1)
}

function PlanRows({
  plan,
  name,
}: {
  plan: Exclude<EventCardPlayPlan, { kind: 'confirm' }>
  name: string | undefined
}) {
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  switch (plan.kind) {
    // Keyed by the selection so switching to another card starts the form over.
    case 'form':
      return plan.form.kind === 'relocateUnits' ? (
        <RelocateUnitsFormRows key={selectedCardId ?? ''} form={plan.form} />
      ) : (
        <ExecuteLeadershipCardFormRows key={selectedCardId ?? ''} form={plan.form} />
      )
    case 'pick':
      return plan.options.map((option, i) => <OptionButton key={i} option={option} name={name} />)
    case 'branch':
      return (
        <>
          {plan.options.map((option, i) => (
            <button
              key={i}
              type="button"
              className="live-commands__row"
              onClick={() =>
                useEventCardComposeStore.getState().setBranch(option.kind, option.model)
              }
            >
              {namePlayers(optionText(option.label, name))}
            </button>
          ))}
          <ConfirmTransportRelocateRow />
        </>
      )
    case 'target':
      return (
        <>
          <div className="event-card-options__hint">{HINT_TARGET_BY_KIND[plan.targetKind]}</div>
          {plan.abstentions.map((option, i) => (
            <OptionButton key={i} option={option} name={name} />
          ))}
          {plan.compose && <ConfirmComposeRow compose={plan.compose} />}
        </>
      )
    case 'handoff':
      return <div className="event-card-options__hint">{plan.hint}</div>
    case 'unsupported':
      return (
        <>
          <div className="event-card-options__hint">{plan.reason}</div>
          {plan.options.map((option, i) => (
            <OptionButton key={i} option={option} name={name} />
          ))}
        </>
      )
  }
}

/**
 * Opens the Build overlay itself the instant the selected card's plan becomes a purchase handoff
 * (`overlayTechnology`/`overlayUpgrades`) — the granted-unit staging area's own idiom, applied
 * to the ONE other handoff family that used to need a press.
 */
function usePurchaseHandoffAutoOpen(plan: EventCardPlayPlan): void {
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const isPurchaseHandoff =
    plan.kind === 'handoff' &&
    (plan.target === 'overlayTechnology' || plan.target === 'overlayUpgrades')
  useEffect(() => {
    if (isPurchaseHandoff) useUiStore.getState().requestBuildOverlayOpen()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `selectedCardId` is the edge signal
    // on purpose; `requestBuildOverlayOpen` is a stable action read via `.getState`, never
    // through the reactive selector, so it is deliberately not a dep.
  }, [isPurchaseHandoff, selectedCardId])
}

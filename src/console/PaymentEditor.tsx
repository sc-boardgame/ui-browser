/**
 * PaymentEditor — React driver over the pure `paymentEditor` core module (04 §4.3). One row per
 * spendable resource card with −/+ (clamp-at-0, no upper clamp — the server validates), plus
 * reset-to-suggested / clear-all, an advisory `tallyLine` hint, and `optionLine` per row. Confirm
 * writes the edited payment back onto the command via `withPayment`.
 */
import { useState } from 'react'
import {
  buildCostOf,
  buildPaymentOptions,
  clearAll,
  createPaymentState,
  dec,
  inc,
  optionLine,
  reset,
  tallyLine,
  toWire,
  withPayment,
  workerAvailabilityLine,
} from 'sc-console/core'
import type { BuildCommand, Command, PaymentState, PaymentWire } from 'sc-console/core'
import type { EditorProps } from './editorTypes'
import { discountHintLine } from './paymentEditorHint'
import { useNamePlayers } from '../state/playerNames'

type Payable = Command & { payment: PaymentWire }

export function PaymentEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as Payable
  const namePlayers = useNamePlayers()
  const [state, setState] = useState<PaymentState>(() => {
    const options = view ? buildPaymentOptions(view, cmd.player, catalog) : []
    return createPaymentState(cmd.payment ?? [], options)
  })

  // The needed cost (for the tally's "(need N)" hints) and worker-availability header — both
  // derived, never invented: cost falls back to undefined (no hint) when it can't be resolved
  // cleanly from the catalog/view, and the availability line is omitted the same way.
  const cost = view && catalog ? buildCostOf(cmd as BuildCommand, catalog, view) : undefined
  const availability = view ? workerAvailabilityLine(view, cmd.player) : undefined
  // SPO-BG-060 (sc-boardgame/ui-browser#9): the special Build order's one-resource discount, when
  // `cmd.useSpecialDiscount` claims it — mirrors the terminal client's own hint placement (ABOVE
  // the tally, `ui-console/src/tui/editors.ts`'s `runPaymentEditor`), reusing `costHintLine`
  // verbatim via `discountHintLine` rather than reimplementing the wording here.
  const hint = discountHintLine(cmd, cost)

  // The pure helpers mutate `state` in place; clone the amounts map to a fresh state identity so
  // React re-renders.
  function mutate(fn: (s: PaymentState) => void) {
    fn(state)
    setState({ ...state, amounts: new Map(state.amounts) })
  }

  if (!view) {
    return (
      <div className="dm-editor">
        <div className="dm-hint">(no view available — cannot build payment options)</div>
        <div className="dm-extras">
          <button className="dm-btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="dm-editor">
      {availability && <div className="dm-workers">{availability}</div>}
      {hint && <div className="dm-hint">{hint}</div>}
      <div className="dm-tally">{tallyLine(state, cost)}</div>
      {state.options.map((o) => {
        const paying = state.amounts.get(o.key) ?? 0
        return (
          <div className="dm-editor-row" key={o.key}>
            <button className="dm-step" title="−1" onClick={() => mutate((s) => dec(s, o.key))}>
              −
            </button>
            <button className="dm-step" title="+1" onClick={() => mutate((s) => inc(s, o.key))}>
              +
            </button>
            <span className="dm-optline">{namePlayers(optionLine(o, paying))}</span>
          </div>
        )
      })}
      <div className="dm-extras">
        <button className="dm-btn" onClick={() => mutate((s) => reset(s))}>
          reset to suggested
        </button>
        <button className="dm-btn" onClick={() => mutate((s) => clearAll(s))}>
          clear all
        </button>
      </div>
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onConfirm(withPayment(cmd, toWire(state)))}
        >
          Confirm
        </button>
        <button className="dm-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/**
 * ConfirmSend — the leaf confirmation + submit screen (hookup Phase 2, Stream D — 04 §4.2), the
 * React re-expression of the terminal's `confirmAndSend`. Shows `labelCommand` + the exact
 * `toWireJson` (via `wireForDisplay`, a masking hook currently a no-op identity function — engine
 * commit bf6039b removed the one wire value it used to mask, `RevealOrder`'s face-down `order` id;
 * see `sc-console`'s `serialize.ts` for the full history), offers
 * Send / Edit (only when the spec declares editable aspects) / Back, and drives the pure submit
 * classification (`runSubmit`):
 *  - accepted   → ✓ and return to the menu (events narrate via the EventFeed — never re-printed here)
 *  - rejected + editable → the 3-line rejection sticks above the confirm screen; the user edits & retries
 *  - rejected + non-editable → return to the menu with the rejection as a one-shot sticky notice
 *  - ApiVersionError → a blocking fatal banner; any other transport throw → a one-shot notice
 *
 * A collapsed-leaf (`autoEdit`) opens its editor FIRST as the selection step; backing out of that
 * initial editor backs out of the whole leaf.
 */
import { useState } from 'react'
import { labelCommand, toWireJson, wireForDisplay } from 'sc-console/core'
import type { Command, EditableAspect, FmtCtx, LabelCtx, PlayerView } from 'sc-console/core'
import { useConsole } from './useConsole'
import { editableAspects } from './menuNav'
import { runSubmit } from './submit'
import { PaymentEditor } from './PaymentEditor'
import { CardSetEditor } from './CardSetEditor'
import { RetreatEditor } from './RetreatEditor'
import { StartingForcesEditor } from './StartingForcesEditor'
import { UndepleteEditor } from './UndepleteEditor'
import { ResolutionEditor } from './ResolutionEditor'
import type { EditorProps } from './editorTypes'

interface ConfirmSendProps {
  command: Command
  /** True for a collapsed-count leaf: open the editor before any confirm screen. */
  autoEdit: boolean
  view: PlayerView | undefined
  /** The full legal-commands list `DoMenu` already fetched to build the menu tree — threaded down
   *  for `ResolutionEditor`'s exclusive use (see `editorTypes.ts`'s `EditorProps.candidates`
   *  header comment for why). `undefined` on the mailbox-sourced confirm path, which never carries
   *  a `PlayEventCard` this iteration (doc 05 §5: no map affordance plays an Event card). */
  candidates?: Command[]
  /** Return to the menu after a successful send. */
  onSent: () => void
  /** Return to the menu; `sticky` (a rejection / transport-error block) is shown above its next render. */
  onBack: (sticky?: string[]) => void
}

type Mode = { kind: 'confirm' } | { kind: 'editor'; aspect: EditableAspect; forced: boolean }

function editorFor(aspect: EditableAspect, props: EditorProps) {
  switch (aspect) {
    case 'payment':
      return <PaymentEditor {...props} />
    case 'cardSet':
      return <CardSetEditor {...props} />
    case 'unitList':
      return <RetreatEditor {...props} />
    case 'areaList':
      return <StartingForcesEditor {...props} />
    case 'resourceCardSet':
      return <UndepleteEditor {...props} />
    case 'eventCardResolution':
      return <ResolutionEditor {...props} />
  }
}

export function ConfirmSend({ command, autoEdit, view, candidates, onSent, onBack }: ConfirmSendProps) {
  const { session } = useConsole()
  const catalog = session.catalog
  const editable = editableAspects(command)

  const [current, setCurrent] = useState<Command>(command)
  const [mode, setMode] = useState<Mode>(() =>
    autoEdit && editable.length > 0
      ? { kind: 'editor', aspect: editable[0]!, forced: true }
      : { kind: 'confirm' },
  )
  const [sticky, setSticky] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [fatal, setFatal] = useState<string | null>(null)

  const labelCtx: LabelCtx = {
    catalog,
    routes: view?.state.routes.map((r) => r.value),
    // Without this, a unit's label on the confirm screen loses its `a<N>` area suffix — see
    // `DoMenu.tsx`'s `fetchAndBuild` for the sibling fix and
    // docs/agents/tasks/iteration5/label-verification.md.
    view,
  }
  const fmtCtx: FmtCtx = { viewer: session.activeSeat, catalog }

  if (fatal) {
    return (
      <div className="dm-root">
        <div className="dm-fatal">
          API version mismatch — this client is out of date and cannot talk to the server.
          {'\n'}
          {fatal}
        </div>
        <div className="dm-extras">
          <button className="dm-btn" onClick={() => onBack()}>
            Back
          </button>
        </div>
      </div>
    )
  }

  if (mode.kind === 'editor') {
    const forced = mode.forced
    const props: EditorProps = {
      command: current,
      view,
      catalog,
      candidates,
      onConfirm: (edited) => {
        setCurrent(edited)
        setMode({ kind: 'confirm' })
      },
      onCancel: () => (forced ? onBack() : setMode({ kind: 'confirm' })),
    }
    return <div className="dm-root">{editorFor(mode.aspect, props)}</div>
  }

  let wireText = ''
  let masked = false
  let wireError: string | null = null
  try {
    const shown = wireForDisplay(toWireJson(current))
    wireText = JSON.stringify(shown.display, null, 2)
    masked = shown.masked
  } catch (err) {
    wireError = (err as Error).message
  }

  async function send() {
    setSending(true)
    const out = await runSubmit(session, current, editable.length > 0, fmtCtx)
    setSending(false)
    switch (out.kind) {
      case 'sent':
        onSent()
        break
      case 'reject-editable':
        setSticky(out.lines)
        break
      case 'reject-sticky':
      case 'error':
        onBack(out.lines)
        break
      case 'fatal':
        setFatal(out.message)
        break
    }
  }

  return (
    <div className="dm-root">
      {sticky.length > 0 && <div className="dm-rejection">{sticky.join('\n')}</div>}
      <div className="dm-label">{labelCommand(current, labelCtx)}</div>
      {wireError ? (
        <div className="dm-notice">✗ cannot serialize command: {wireError}</div>
      ) : (
        <>
          <pre className="dm-wire">{wireText}</pre>
          {masked && (
            <div className="dm-hint">
              (face-down order details are masked in this preview — the wire id carries them)
            </div>
          )}
        </>
      )}
      <div className="dm-extras">
        <button className="dm-btn dm-primary" onClick={send} disabled={sending || !!wireError}>
          {sending ? 'Sending…' : 'Send'}
        </button>
        {editable.length > 0 && (
          <button
            className="dm-btn"
            disabled={sending}
            onClick={() => setMode({ kind: 'editor', aspect: editable[0]!, forced: false })}
          >
            Edit
          </button>
        )}
        <button className="dm-btn" disabled={sending} onClick={() => onBack()}>
          Back
        </button>
      </div>
    </div>
  )
}

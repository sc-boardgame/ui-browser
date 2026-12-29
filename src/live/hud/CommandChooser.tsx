/**
 * The menu that opens where you pressed: the order tokens for a planet, or a short list when a press
 * could mean more than one thing. Closes on Escape or a press outside.
 *
 * Every row activates through `<ChooserRow/>`, never a bare `<button onClick>`: the menu opens under
 * a finger that has not finished lifting, and on Android that same tap would pick its first row. See
 * `tapActivation.ts`.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { labelCommand } from 'sc-console/core'
import type {
  Command,
  ExecuteOrder,
  PlaceOrder,
  PlayerView as WirePlayerView,
} from 'sc-console/core'
import { useGameStore } from '../../state/gameStore'
import { orderTokenFaceStyle, type OrderTokenKind } from '../../state/orderTokenArt'
import { useChooserStore, type ChooserRequest } from './chooserStore'
import { liveLabelCtx, submitChosen } from '../liveGestures'
import { useLiveStore } from '../liveStore'
import { tidyConsoleLine } from './eventLogText'
import { useTapSafeActivation } from './tapActivation'
import { namePlayers } from '../../state/playerNames'
import './LiveHud.css'

/** Gap kept between the menu and the screen edge. */
const EDGE = 8

/**
 * One activatable row. A component rather than an inline `<button>` because `useTapSafeActivation`
 * is a hook and each row needs its OWN arming state — arming is per element, which is the whole
 * content of the rule (see `tapActivation.ts`). Everything else about the row is unchanged: same
 * markup, same classes, same `role="menuitem"`.
 */
function ChooserRow({
  className,
  onActivate,
  children,
  ...rest
}: {
  className: string
  onActivate: () => void
  children: ReactNode
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'aria-label'>) {
  const activation = useTapSafeActivation(onActivate)
  return (
    <button
      type="button"
      className={className}
      role="menuitem"
      onPointerDown={activation.onPointerDown}
      onClick={activation.onClick}
      {...rest}
    >
      {children}
    </button>
  )
}

const ROW_LABEL: Readonly<Record<string, string>> = {
  ExecuteOrderRemovingToken: 'Execute, lose the token for good',
  TakeEventCardOption: 'Take an event card',
}

const isExecuteOrder = (cmd: Command): cmd is ExecuteOrder => cmd['@type'] === 'ExecuteOrder'
const isStarExecution = (cmd: Command) => isExecuteOrder(cmd) && cmd.order.type === 'STAR'
const isPlaceOrder = (cmd: Command): cmd is PlaceOrder => cmd['@type'] === 'PlaceOrder'

const ORDERS: { type: PlaceOrder['type']; name: string; token?: OrderTokenKind }[] = [
  { type: 'BUILD', name: 'Build', token: 'build' },
  { type: 'MOBILIZE', name: 'Mobilize', token: 'mobilize' },
  { type: 'RESEARCH', name: 'Research', token: 'research' },
  { type: 'STAR', name: 'Star' },
]

/** What a revealed order would be carried out as. A Star order, or any order under Deathblow, offers
 *  several of these at once, so each row has to name its own. */
function ExecuteRow({ cmd }: { cmd: ExecuteOrder }) {
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === s.localPlayerId)?.heroArt)
  const type = cmd.starEffectiveType ?? cmd.order.type
  const special = cmd.order.special || cmd.starTreatAsSpecial
  const { name, token } = ORDERS.find((o) => o.type === type)!
  return (
    <>
      {token && (
        <span
          className="order-menu__special-token"
          style={orderTokenFaceStyle(heroArt, token, special)}
        />
      )}
      {`Execute ${cmd.starEffectiveType ? 'as ' : ''}${special ? 'special ' : ''}${name}`}
    </>
  )
}

function OrderToken({
  name,
  token,
  heroArt,
}: {
  name: string
  token?: OrderTokenKind
  heroArt?: string
}) {
  return (
    <>
      {token ? (
        <span
          className={`order-menu__token${token === 'defend' ? ' order-menu__token--round' : ''}`}
          style={orderTokenFaceStyle(heroArt, token)}
        />
      ) : (
        <svg className="order-menu__token" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z"
            fill="currentColor"
          />
        </svg>
      )}
      <span className="order-menu__name">{name}</span>
    </>
  )
}

type UnusedOrders = WirePlayerView['unusedOrders']

/** How many tokens of `type` are left. A server older than the counts sends none: then only a type
 *  that isn't offered is known, to be used up. */
function ordersLeft(unused: UnusedOrders, type: PlaceOrder['type'], offered: boolean) {
  return unused?.find((e) => e.key === type)?.value ?? (offered ? undefined : 0)
}

const leftText = (count: number) => (count > 0 ? `${count} left` : 'None left')

/** `name`, with the count a screen reader should say after it. */
const withCount = (name: string, count: number | undefined) =>
  count === undefined ? name : `${name}, ${leftText(count).toLowerCase()}`

/** The order tokens you can put on one planet, with how many of each you have left. A type you have
 *  used up stays, greyed out, so the others never move. */
function OrderMenu({ orders, request }: { orders: PlaceOrder[]; request: ChooserRequest }) {
  const close = useChooserStore((s) => s.close)
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === s.localPlayerId)?.heroArt)
  const unused = useLiveStore((s) => s.wireView?.unusedOrders)
  const unusedSpecial = useLiveStore((s) => s.wireView?.unusedSpecialOrders)
  const offered = (type: string, special: boolean) =>
    orders.find((o) => o.type === type && o.special === special)
  const defend = request.extraRows?.find((r) => r.order === 'defend')
  return (
    <div className="order-menu">
      {ORDERS.map(({ type, name, token }) => {
        const normal = offered(type, false)
        const special = offered(type, true)
        if (type === 'STAR' && !normal && !special) return null
        const left = ordersLeft(unused, type, Boolean(normal))
        const specialLeft = unusedSpecial?.find((e) => e.key === type)?.value
        return (
          <div className="order-menu__order" key={type}>
            <ChooserRow
              className="live-chooser__row order-menu__pick"
              disabled={!normal}
              aria-label={withCount(`${name} order`, left)}
              onActivate={() => normal && submitChosen(normal)}
            >
              <OrderToken name={name} token={token} heroArt={heroArt} />
              {left !== undefined && <span className="order-menu__left">{leftText(left)}</span>}
            </ChooserRow>
            {(special || specialLeft === 0) && (
              <ChooserRow
                className="live-chooser__row order-menu__special"
                disabled={!special}
                aria-label={withCount(`Special ${name} order`, specialLeft)}
                onActivate={() => special && submitChosen(special)}
              >
                {token && (
                  <span
                    className="order-menu__special-token"
                    style={orderTokenFaceStyle(heroArt, token, true)}
                  />
                )}
                <span className="order-menu__special-text">
                  Special
                  {specialLeft !== undefined && (
                    <span className="order-menu__left">{leftText(specialLeft)}</span>
                  )}
                </span>
              </ChooserRow>
            )}
          </div>
        )
      })}
      {defend && (
        <div className="order-menu__order">
          <ChooserRow
            className="live-chooser__row order-menu__pick"
            aria-label={withCount(namePlayers(tidyConsoleLine(defend.label)), 1)}
            onActivate={() => {
              close()
              defend.onPick()
            }}
          >
            <OrderToken name="Defend" token="defend" heroArt={heroArt} />
            <span className="order-menu__left">{leftText(1)}</span>
          </ChooserRow>
          <span className="order-menu__note">Resolves right away</span>
        </div>
      )}
    </div>
  )
}

export function CommandChooser() {
  const request = useChooserStore((s) => s.request)
  const close = useChooserStore((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  useEffect(() => {
    if (!request) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    // Deferred a tick so the click that opened the menu doesn't immediately close it.
    const id = window.setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(id)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [request, close])

  // Beside the press, moved in from any edge it would run over.
  useLayoutEffect(() => {
    const el = ref.current
    if (!request || !el) return
    const place = () => {
      const { width, height } = el.getBoundingClientRect()
      const fit = (want: number, size: number, room: number) =>
        Math.max(EDGE, Math.min(want, room - size - EDGE))
      setAt({
        left: fit(request.screenX + 12, width, window.innerWidth),
        top: fit(request.screenY + 12, height, window.innerHeight),
      })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [request])

  if (!request) return null

  const labelCtx = liveLabelCtx()
  const orders = request.candidates.filter(isPlaceOrder)
  const isOrderMenu =
    orders.length === request.candidates.length &&
    (orders.length > 0 || Boolean(request.extraRows?.some((r) => r.order === 'defend')))
  const planet = orders[0] && (labelCtx.catalog?.planetName(orders[0].planet) ?? orders[0].planet)

  return (
    <div
      className="live-chooser"
      ref={ref}
      style={at ?? { left: request.screenX, top: request.screenY }}
      role="menu"
      aria-label={isOrderMenu ? 'Place an order' : 'Choose'}
    >
      <div className="live-chooser__head">
        <span className="live-chooser__title">
          {isOrderMenu ? (planet ? `Order on ${planet}` : 'Place an order') : 'Choose'}
        </span>
        <button type="button" className="live-chooser__close" aria-label="Cancel" onClick={close}>
          ×
        </button>
      </div>
      {request.note && <div className="live-chooser__note">{request.note}</div>}
      {isOrderMenu ? (
        <OrderMenu orders={orders} request={request} />
      ) : (
        <div
          className={`live-chooser__list${request.candidates.some(isStarExecution) ? ' live-chooser__list--star' : ''}`}
        >
          {request.candidates.map((cmd, i) => (
            <ChooserRow
              key={`cmd-${i}`}
              className={`live-chooser__row${isExecuteOrder(cmd) ? ' live-chooser__row--order' : ''}`}
              onActivate={() => submitChosen(cmd)}
            >
              {isExecuteOrder(cmd) ? (
                <ExecuteRow cmd={cmd} />
              ) : (
                (ROW_LABEL[cmd['@type']] ??
                namePlayers(tidyConsoleLine(labelCommand(cmd, labelCtx))))
              )}
            </ChooserRow>
          ))}
          {request.extraRows?.map((row, i) => (
            <ChooserRow
              key={`extra-${i}`}
              className="live-chooser__row"
              onActivate={() => {
                close()
                row.onPick()
              }}
            >
              {namePlayers(tidyConsoleLine(row.label))}
            </ChooserRow>
          ))}
        </div>
      )}
    </div>
  )
}

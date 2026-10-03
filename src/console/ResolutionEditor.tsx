/**
 * ResolutionEditor — the fifth command editor (iteration 5, doc 05 §3), driven entirely by
 * `sc-console/core`'s pure `resolutionModelsFor` / `toResolution` (wrapped here by the colocated
 * `resolutionSteps.ts`, kept out of this file so this stays a components-only module — the
 * react-refresh/only-export-components convention every editor here follows). It renders whichever
 * of the ~12 `ResolutionModel` kinds a card needs; it decides nothing — every option list comes from
 * the server's offered candidates via `core`, and every sub-form lets the user submit a value that
 * was never offered (doc 03 §7.1's "deviation allowed", the same contract `PaymentEditor` already
 * has). Registered in `ConfirmSend.tsx`'s `editorFor` switch under the `'eventCardResolution'` aspect.
 *
 * A `PlayEventCard` can name more than one card (Versatile Strategy raises the per-turn execution
 * limit above one); this is a small wizard, one step per card that actually needs a resolution
 * (`buildResolutionSteps` already filters out any card whose effect needs none — mirrors
 * `ui-console/src/tui/editors.ts`'s `runResolutionEditor` loop). Two designs (Invasion Preparation,
 * Emergency Rerouting) print an OR between two differently-shaped branches, so a step can offer more
 * than one `ResolutionModel` — the user picks the branch first.
 *
 * Grouping stays lazy: this component receives a pre-built, already-capped `ResolutionModel` (via
 * `resolutionModelsFor`, which applies `RESOLUTION_LIST_CAP`/`capNoticeLine` itself) and never maps
 * over a raw candidate list on its own — the cap notice this file renders is exactly the string
 * `core` computed, never re-derived.
 *
 * The two purchase kinds (`purchaseBuildingOrModule`, `purchaseTechnology`) nest a payment. This
 * file does NOT wrap the existing `PaymentEditor.tsx` component: that component is keyed to a
 * top-level `Command` (it reads `cmd.player`/`cmd['@type']` and hands `cmd as BuildCommand` to
 * `buildCostOf`, which for those two cases also expects fields — `order`, `useSpecialDiscount` —
 * that an `EventCardResolution`'s embedded purchase doesn't carry). Fabricating a fake `Command`
 * with placeholder values for fields nobody reads would be worse than the alternative: `Inline*`
 * below drives the exact same pure functions `PaymentEditor.tsx` wraps
 * (`buildPaymentOptions`/`createPaymentState`/`inc`/`dec`/`reset`/`clearAll`/`toWire`/`tallyLine`),
 * seeded from the resolution's own canonical payment, as a second step within the same sub-form —
 * no payment LOGIC is duplicated, only the (short) rendering.
 */
import { useMemo, useState } from 'react'
import {
  buildCostOf,
  buildPaymentOptions,
  capNoticeLine,
  clearAll,
  createPaymentState,
  dec,
  freeNoticeLine,
  idKey,
  inc,
  labelEventCardForViewer,
  optionLine,
  reset,
  seedSelection,
  tallyLine,
  toWire,
  workerAvailabilityLine,
} from 'sc-console/core'
import type {
  AreaResourceCardId,
  BuildCommand,
  CatalogIndex,
  OptionList,
  PaymentState,
  PaymentWire,
  PlayerView,
  ResolutionModel,
  ResolutionSelection,
  EventCardId,
  ResourceType,
  TransportId,
} from 'sc-console/core'
import { applyResolutionStep, finishResolutions, nextEditorStep } from './resolutionSteps'
import type { ResolvableEventCommand } from './resolutionSteps'
import type { EditorProps } from './editorTypes'

/** A single-select `<select>` over a capped option list, always with a "— enter manually —"
 *  fallback — the one reusable shape every sub-form's "pick or deviate" control below is built
 *  from (doc 03 §7.1's deviation contract). `selected: null` means the manual fields are active. */
function PickList<T>({
  ariaLabel,
  items,
  selected,
  onSelect,
}: {
  ariaLabel: string
  items: { value: T; label: string }[]
  selected: number | null
  onSelect: (index: number | null) => void
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={selected === null ? 'custom' : String(selected)}
      onChange={(e) => onSelect(e.target.value === 'custom' ? null : Number(e.target.value))}
    >
      {items.map((it, i) => (
        <option key={i} value={i}>
          {it.label}
        </option>
      ))}
      <option value="custom">— enter manually —</option>
    </select>
  )
}

/** `capNoticeLine`, rendered verbatim — never re-derived, never a second truncation. */
function CapNotice({ list }: { list: OptionList<unknown> }) {
  const notice = capNoticeLine(list)
  return notice ? <div className="dm-notice">{notice}</div> : null
}

// ── gainUnits ─────────────────────────────────────────────────────────────────

function GainUnitsForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'gainUnits' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const seeded = seed?.kind === 'gainUnits' ? seed : undefined
  const optionItems = model.options.items.map((o) => ({ value: o.index, label: o.label }))
  const optionSeedIdx = optionItems.findIndex((o) => o.value === seeded?.optionIndex)
  const [optionSel, setOptionSel] = useState<number | null>(
    optionSeedIdx >= 0 ? optionSeedIdx : optionItems.length > 0 ? 0 : null,
  )
  const [manualOption, setManualOption] = useState(seeded?.optionIndex ?? 0)

  const destItems = model.destinations.items.map((d) => ({ value: d, label: d.label }))
  const destSeedIdx = destItems.findIndex(
    (d) => d.value.planet === seeded?.planet && d.value.areaIndex === seeded?.areaIndex,
  )
  const [destSel, setDestSel] = useState<number | null>(destSeedIdx >= 0 ? destSeedIdx : null)
  const [manualPlanet, setManualPlanet] = useState(seeded?.planet ?? '')
  const [manualArea, setManualArea] = useState(seeded?.areaIndex ?? 0)

  const optionIndex = optionSel !== null ? optionItems[optionSel]!.value : manualOption
  const dest =
    destSel !== null ? destItems[destSel]!.value : { planet: manualPlanet, areaIndex: manualArea }

  return (
    <div className="dm-editor">
      <CapNotice list={model.options} />
      <label className="dm-editor-row">
        which printed option?
        <PickList
          ariaLabel="option"
          items={optionItems}
          selected={optionSel}
          onSelect={setOptionSel}
        />
      </label>
      {optionSel === null && (
        <label className="dm-editor-row">
          option index
          <input
            className="dm-num"
            type="number"
            value={manualOption}
            onChange={(e) => setManualOption(Number(e.target.value))}
          />
        </label>
      )}
      <CapNotice list={model.destinations} />
      <label className="dm-editor-row">
        gain the units where?
        <PickList
          ariaLabel="destination"
          items={destItems}
          selected={destSel}
          onSelect={setDestSel}
        />
      </label>
      {destSel === null && (
        <>
          <label className="dm-editor-row">
            planet
            <input value={manualPlanet} onChange={(e) => setManualPlanet(e.target.value)} />
          </label>
          <label className="dm-editor-row">
            area index
            <input
              className="dm-num"
              type="number"
              value={manualArea}
              onChange={(e) => setManualArea(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({
              kind: 'gainUnits',
              optionIndex,
              planet: dest.planet,
              areaIndex: dest.areaIndex,
            })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── gainTransports ────────────────────────────────────────────────────────────

function GainTransportsForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'gainTransports' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(seed?.kind === 'gainTransports' ? seed.routes : []),
  )
  const [manualRoute, setManualRoute] = useState(0)

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="dm-editor">
      <div className="dm-hint">
        choose {model.count} different route(s) — a counter, not a hard block; the server validates
      </div>
      <CapNotice list={model.routes} />
      {model.routes.items.map((r) => (
        <label className="dm-check" key={r.id}>
          <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
          <span>{r.label}</span>
        </label>
      ))}
      <div className="dm-editor-row">
        <input
          className="dm-num"
          type="number"
          value={manualRoute}
          onChange={(e) => setManualRoute(Number(e.target.value))}
        />
        <button
          className="dm-btn"
          onClick={() => setSelected((prev) => new Set(prev).add(manualRoute))}
        >
          add route id
        </button>
      </div>
      <div className="dm-tally">
        selected {selected.size} of {model.count}
      </div>
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'gainTransports', routes: [...selected] })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── depleteAreas ──────────────────────────────────────────────────────────────

function areaKey(planet: string, areaIndex: number): string {
  return `${planet}|${areaIndex}`
}

function DepleteAreasForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'depleteAreas' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () =>
      new Set(
        (seed?.kind === 'depleteAreas' ? seed.areas : []).map((a) =>
          areaKey(a.planet, a.areaIndex),
        ),
      ),
  )
  const [manualEntries, setManualEntries] = useState<Map<string, AreaResourceCardId>>(new Map())
  const [manualPlanet, setManualPlanet] = useState('')
  const [manualArea, setManualArea] = useState(0)

  const allByKey = new Map<string, AreaResourceCardId>()
  for (const a of model.areas.items) allByKey.set(areaKey(a.id.planet, a.id.areaIndex), a.id)
  for (const [k, v] of manualEntries) allByKey.set(k, v)
  const manualOnlyKeys = [...manualEntries.keys()].filter(
    (k) => !model.areas.items.some((a) => areaKey(a.id.planet, a.id.areaIndex) === k),
  )

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function addManual() {
    const key = areaKey(manualPlanet, manualArea)
    setManualEntries((prev) =>
      new Map(prev).set(key, {
        '@kind': 'AreaResourceCardId',
        planet: manualPlanet,
        areaIndex: manualArea,
      }),
    )
    setSelected((prev) => new Set(prev).add(key))
  }

  return (
    <div className="dm-editor">
      <div className="dm-hint">
        choose {model.optional ? `up to ${model.max}` : `exactly ${model.max}`} resource area(s)
      </div>
      <CapNotice list={model.areas} />
      {model.areas.items.map((a) => {
        const key = areaKey(a.id.planet, a.id.areaIndex)
        return (
          <label className="dm-check" key={key}>
            <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
            <span>{a.label}</span>
          </label>
        )
      })}
      {manualOnlyKeys.map((key) => (
        <label className="dm-check" key={key}>
          <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
          <span>{key} (manual)</span>
        </label>
      ))}
      <div className="dm-editor-row">
        <input
          placeholder="planet id"
          value={manualPlanet}
          onChange={(e) => setManualPlanet(e.target.value)}
        />
        <input
          className="dm-num"
          type="number"
          value={manualArea}
          onChange={(e) => setManualArea(Number(e.target.value))}
        />
        <button className="dm-btn" onClick={addManual}>
          add area
        </button>
      </div>
      <div className="dm-tally">selected {selected.size}</div>
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({ kind: 'depleteAreas', areas: [...selected].map((k) => allByKey.get(k)!) })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── undepleteArea ─────────────────────────────────────────────────────────────

function UndepleteAreaForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'undepleteArea' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const items = model.areas.items.map((a) => ({ value: a.id, label: a.label }))
  const seededArea = seed?.kind === 'undepleteArea' ? seed.area : undefined
  const seedIdx = seededArea
    ? items.findIndex(
        (it) =>
          it.value.planet === seededArea.planet && it.value.areaIndex === seededArea.areaIndex,
      )
    : -1
  const [choice, setChoice] = useState<'none' | number | 'custom'>(
    seededArea == null ? 'none' : seedIdx >= 0 ? seedIdx : 'custom',
  )
  const [manualPlanet, setManualPlanet] = useState(seededArea?.planet ?? '')
  const [manualArea, setManualArea] = useState(seededArea?.areaIndex ?? 0)

  let area: AreaResourceCardId | null
  if (choice === 'none') area = null
  else if (choice === 'custom')
    area = { '@kind': 'AreaResourceCardId', planet: manualPlanet, areaIndex: manualArea }
  else area = items[choice]!.value

  return (
    <div className="dm-editor">
      <CapNotice list={model.areas} />
      <label className="dm-check">
        <input
          type="radio"
          name="undeplete"
          checked={choice === 'none'}
          onChange={() => setChoice('none')}
        />
        <span>[none — decline the undeplete]</span>
      </label>
      {items.map((it, i) => (
        <label className="dm-check" key={i}>
          <input
            type="radio"
            name="undeplete"
            checked={choice === i}
            onChange={() => setChoice(i)}
          />
          <span>{it.label}</span>
        </label>
      ))}
      <label className="dm-check">
        <input
          type="radio"
          name="undeplete"
          checked={choice === 'custom'}
          onChange={() => setChoice('custom')}
        />
        <span>— enter manually —</span>
      </label>
      {choice === 'custom' && (
        <div className="dm-editor-row">
          <input
            placeholder="planet id"
            value={manualPlanet}
            onChange={(e) => setManualPlanet(e.target.value)}
          />
          <input
            className="dm-num"
            type="number"
            value={manualArea}
            onChange={(e) => setManualArea(Number(e.target.value))}
          />
        </div>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'undepleteArea', area })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── relocateTransports ────────────────────────────────────────────────────────

function RelocateTransportsForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'relocateTransports' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const transportKey = (id: TransportId) => `${id.owner}#${id.index}`
  const seededMoves = new Map(
    (seed?.kind === 'relocateTransports' ? seed.moves : []).map(
      (m) => [transportKey(m.transport), m.route] as const,
    ),
  )
  const [choice, setChoice] = useState<Map<string, number | 'stay'>>(() => {
    const init = new Map<string, number | 'stay'>()
    for (const t of model.transports.items)
      init.set(transportKey(t.id), seededMoves.get(transportKey(t.id)) ?? 'stay')
    return init
  })

  const moves = model.transports.items
    .map((t) => {
      const v = choice.get(transportKey(t.id))
      return v !== undefined && v !== 'stay' ? { transport: t.id, route: v } : null
    })
    .filter((m): m is { transport: TransportId; route: number } => m !== null)

  return (
    <div className="dm-editor">
      <div className="dm-hint">move up to {model.max} of your transports</div>
      <CapNotice list={model.transports} />
      <CapNotice list={model.routes} />
      {model.transports.items.length === 0 && (
        <div className="dm-hint">(no eligible transports offered)</div>
      )}
      {model.transports.items.map((t) => {
        const key = transportKey(t.id)
        return (
          <div className="dm-editor-row" key={key}>
            <span className="dm-optline">{t.label}</span>
            <select
              value={String(choice.get(key) ?? 'stay')}
              onChange={(e) =>
                setChoice((prev) =>
                  new Map(prev).set(
                    key,
                    e.target.value === 'stay' ? 'stay' : Number(e.target.value),
                  ),
                )
              }
            >
              <option value="stay">[leave in place]</option>
              {model.routes.items.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )
      })}
      <div className="dm-tally">moving {moves.length} transport(s)</div>
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'relocateTransports', moves })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── chooseRoute ───────────────────────────────────────────────────────────────

function ChooseRouteForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'chooseRoute' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const items = model.routes.items.map((r) => ({ value: r.id, label: r.label }))
  const seededRoute = seed?.kind === 'chooseRoute' ? seed.route : undefined
  const seedIdx = items.findIndex((it) => it.value === seededRoute)
  const [sel, setSel] = useState<number | null>(
    seedIdx >= 0 ? seedIdx : items.length > 0 ? 0 : null,
  )
  const [manual, setManual] = useState(seededRoute ?? 0)
  const route = sel !== null ? items[sel]!.value : manual

  return (
    <div className="dm-editor">
      <CapNotice list={model.routes} />
      <label className="dm-editor-row">
        destroy transports on which route?
        <PickList ariaLabel="route" items={items} selected={sel} onSelect={setSel} />
      </label>
      {sel === null && (
        <label className="dm-editor-row">
          route id
          <input
            className="dm-num"
            type="number"
            value={manual}
            onChange={(e) => setManual(Number(e.target.value))}
          />
        </label>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'chooseRoute', route })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── swapZAxis ─────────────────────────────────────────────────────────────────

function SwapZAxisForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'swapZAxis' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const items = model.ends.items.map((e) => ({ value: e, label: e.label }))
  const seeded = seed?.kind === 'swapZAxis' ? seed : undefined
  const idxA = items.findIndex(
    (it) => it.value.route === seeded?.routeA && it.value.majorEnd === seeded?.routeAMajorEnd,
  )
  const idxB = items.findIndex(
    (it) => it.value.route === seeded?.routeB && it.value.majorEnd === seeded?.routeBMajorEnd,
  )
  const [selA, setSelA] = useState<number | null>(idxA >= 0 ? idxA : items.length > 0 ? 0 : null)
  const [selB, setSelB] = useState<number | null>(idxB >= 0 ? idxB : items.length > 1 ? 1 : null)
  const [manualA, setManualA] = useState({
    route: seeded?.routeA ?? 0,
    majorEnd: seeded?.routeAMajorEnd ?? true,
  })
  const [manualB, setManualB] = useState({
    route: seeded?.routeB ?? 0,
    majorEnd: seeded?.routeBMajorEnd ?? true,
  })
  const a = selA !== null ? items[selA]!.value : manualA
  const b = selB !== null ? items[selB]!.value : manualB

  return (
    <div className="dm-editor">
      <CapNotice list={model.ends} />
      <label className="dm-editor-row">
        swap which endpoint…
        <PickList ariaLabel="endpoint A" items={items} selected={selA} onSelect={setSelA} />
      </label>
      {selA === null && (
        <div className="dm-editor-row">
          <input
            className="dm-num"
            type="number"
            value={manualA.route}
            onChange={(e) => setManualA((m) => ({ ...m, route: Number(e.target.value) }))}
          />
          <label className="dm-check">
            <input
              type="checkbox"
              checked={manualA.majorEnd}
              onChange={(e) => setManualA((m) => ({ ...m, majorEnd: e.target.checked }))}
            />
            <span>major end</span>
          </label>
        </div>
      )}
      <label className="dm-editor-row">
        …with which other endpoint?
        <PickList ariaLabel="endpoint B" items={items} selected={selB} onSelect={setSelB} />
      </label>
      {selB === null && (
        <div className="dm-editor-row">
          <input
            className="dm-num"
            type="number"
            value={manualB.route}
            onChange={(e) => setManualB((m) => ({ ...m, route: Number(e.target.value) }))}
          />
          <label className="dm-check">
            <input
              type="checkbox"
              checked={manualB.majorEnd}
              onChange={(e) => setManualB((m) => ({ ...m, majorEnd: e.target.checked }))}
            />
            <span>major end</span>
          </label>
        </div>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({
              kind: 'swapZAxis',
              routeA: a.route,
              routeAMajorEnd: a.majorEnd,
              routeB: b.route,
              routeBMajorEnd: b.majorEnd,
            })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── relocateUnits ─────────────────────────────────────────────────────────────

function unitKey(id: { type: string; index: number }): string {
  return `${id.type}#${id.index}`
}

function RelocateUnitsForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'relocateUnits' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set((seed?.kind === 'relocateUnits' ? seed.units : []).map(unitKey)),
  )
  const byKey = new Map(model.units.items.map((u) => [unitKey(u.id), u.id] as const))

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const destItems = model.destinations.items.map((d) => ({ value: d, label: d.label }))
  const seededDest =
    seed?.kind === 'relocateUnits' ? { planet: seed.planet, areaIndex: seed.areaIndex } : undefined
  const destSeedIdx = destItems.findIndex(
    (d) => d.value.planet === seededDest?.planet && d.value.areaIndex === seededDest?.areaIndex,
  )
  const [destSel, setDestSel] = useState<number | null>(destSeedIdx >= 0 ? destSeedIdx : null)
  const [manualPlanet, setManualPlanet] = useState(seededDest?.planet ?? '')
  const [manualArea, setManualArea] = useState(seededDest?.areaIndex ?? 0)
  const dest =
    destSel !== null ? destItems[destSel]!.value : { planet: manualPlanet, areaIndex: manualArea }

  return (
    <div className="dm-editor">
      <div className="dm-hint">
        move up to {model.max} unit(s) from one area — selecting none is "move none", a valid choice
      </div>
      <CapNotice list={model.units} />
      {model.units.items.map((u) => {
        const key = unitKey(u.id)
        return (
          <label className="dm-check" key={key}>
            <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
            <span>{u.label}</span>
          </label>
        )
      })}
      <CapNotice list={model.destinations} />
      <label className="dm-editor-row">
        move them where?
        <PickList
          ariaLabel="destination"
          items={destItems}
          selected={destSel}
          onSelect={setDestSel}
        />
      </label>
      {destSel === null && (
        <>
          <label className="dm-editor-row">
            planet
            <input value={manualPlanet} onChange={(e) => setManualPlanet(e.target.value)} />
          </label>
          <label className="dm-editor-row">
            area index
            <input
              className="dm-num"
              type="number"
              value={manualArea}
              onChange={(e) => setManualArea(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <div className="dm-tally">moving {selected.size} unit(s)</div>
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({
              kind: 'relocateUnits',
              units: [...selected].map((k) => byKey.get(k)!),
              planet: dest.planet,
              areaIndex: dest.areaIndex,
            })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── purchaseBuildingOrModule / purchaseTechnology (nest a payment) ───────────

/**
 * The payment step both purchase kinds share, driven by the exact pure functions
 * `PaymentEditor.tsx` wraps (see this file's header comment for why it isn't a `<PaymentEditor>`
 * instance). `costCommand` is a minimal, type-cast stand-in for `buildCostOf`'s `BuildCommand`
 * parameter — it carries only the field that command-kind's `buildCostOf` case actually reads
 * (`upgrade` or `techName`), never constructed as if it were a real, sendable `Command`.
 */
function InlinePaymentStep({
  view,
  catalog,
  player,
  canonical,
  costCommand,
  free,
  onDone,
}: {
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  player: string
  canonical: PaymentWire
  costCommand: BuildCommand
  free: boolean
  onDone: (payment: PaymentWire) => void
}) {
  const [state, setState] = useState<PaymentState>(() => {
    const options = view ? buildPaymentOptions(view, player, catalog) : []
    return createPaymentState(canonical, options)
  })
  const cost = view && catalog ? buildCostOf(costCommand, catalog, view) : undefined
  const availability = view ? workerAvailabilityLine(view, player) : undefined

  function mutate(fn: (s: PaymentState) => void) {
    fn(state)
    setState({ ...state, amounts: new Map(state.amounts) })
  }

  if (!view) {
    return <div className="dm-hint">(no view available — cannot build payment options)</div>
  }

  return (
    <div className="dm-editor">
      {free && <div className="dm-hint">free — payment must be empty</div>}
      {availability && <div className="dm-workers">{availability}</div>}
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
            <span className="dm-optline">{optionLine(o, paying)}</span>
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
        <button className="dm-btn dm-primary" onClick={() => onDone(toWire(state))}>
          Confirm payment
        </button>
      </div>
    </div>
  )
}

function PurchaseBuildingOrModuleForm({
  model,
  view,
  catalog,
  player,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'purchaseBuildingOrModule' }>
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  player: string
  onDone: (s: ResolutionSelection) => void
}) {
  const [pickIdx, setPickIdx] = useState<number | null>(null)

  if (pickIdx === null) {
    return (
      <div className="dm-editor">
        <CapNotice list={model.upgrades} />
        {model.upgrades.items.length === 0 && (
          <div className="dm-hint">(nothing offered to purchase)</div>
        )}
        {model.upgrades.items.map((u, i) => (
          <label className="dm-check" key={i}>
            <input type="radio" name="upgrade" onChange={() => setPickIdx(i)} />
            <span>{u.label}</span>
          </label>
        ))}
      </div>
    )
  }

  const chosen = model.upgrades.items[pickIdx]!
  const costCommand = {
    '@type': 'PurchaseBuildingOrModule',
    upgrade: chosen.upgrade,
  } as unknown as BuildCommand
  return (
    <InlinePaymentStep
      view={view}
      catalog={catalog}
      player={player}
      canonical={chosen.payment}
      costCommand={costCommand}
      free={model.free}
      onDone={(payment) =>
        onDone({ kind: 'purchaseBuildingOrModule', upgrade: chosen.upgrade, payment })
      }
    />
  )
}

function PurchaseTechnologyForm({
  model,
  view,
  catalog,
  player,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'purchaseTechnology' }>
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  player: string
  onDone: (s: ResolutionSelection) => void
}) {
  const [pickIdx, setPickIdx] = useState<number | null>(null)
  const [addOneToHand, setAddOneToHand] = useState(false)

  if (pickIdx === null) {
    return (
      <div className="dm-editor">
        <CapNotice list={model.techs} />
        {model.techs.items.length === 0 && (
          <div className="dm-hint">(nothing offered to purchase)</div>
        )}
        {model.techs.items.map((t, i) => (
          <label className="dm-check" key={i}>
            <input type="radio" name="tech" onChange={() => setPickIdx(i)} />
            <span>{t.label}</span>
          </label>
        ))}
      </div>
    )
  }

  const chosen = model.techs.items[pickIdx]!
  const costCommand = {
    '@type': 'PurchaseTechnology',
    techName: chosen.techName,
  } as unknown as BuildCommand
  return (
    <>
      {model.addOneToHandAllowed && (
        <label className="dm-check">
          <input
            type="checkbox"
            checked={addOneToHand}
            onChange={(e) => setAddOneToHand(e.target.checked)}
          />
          <span>add one of the gained cards directly to hand?</span>
        </label>
      )}
      <InlinePaymentStep
        view={view}
        catalog={catalog}
        player={player}
        canonical={chosen.payment}
        costCommand={costCommand}
        free={model.free}
        onDone={(payment) =>
          onDone({ kind: 'purchaseTechnology', techName: chosen.techName, payment, addOneToHand })
        }
      />
    </>
  )
}

// ── chooseOpponentsEventCard / endDrawsNear (event-card targets — redaction below) ─────────────

/**
 * Both sub-forms below render only `.label` strings `core`'s `resolutionModelsFor` already computed
 * via `labelEventCardForViewer`/`ownedCardLabel` — this file never looks up an event card's name
 * independently. `labelEventCardForViewer` hides a `DrawnUnread` card (even from its own owner) and
 * `opponentsCards`/`endDrawsNearModel` only ever offer `InPlayArea` (public) or the viewer's own
 * `Revealed` cards as targets — see `resolutionSteps.test.ts`'s redaction test, which exercises this
 * exact function against a `DrawnUnread` fixture.
 */
function ChooseOpponentsEventCardForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'chooseOpponentsEventCard' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const items = model.cards.items.map((c) => ({ value: c.id, label: c.label }))
  const seededCard = seed?.kind === 'chooseOpponentsEventCard' ? seed.card : undefined
  const seedIdx = items.findIndex((it) => it.value === seededCard)
  const [sel, setSel] = useState<number | null>(
    seedIdx >= 0 ? seedIdx : items.length > 0 ? 0 : null,
  )
  const [manual, setManual] = useState(seededCard ?? 0)
  const card = sel !== null ? items[sel]!.value : manual

  return (
    <div className="dm-editor">
      <CapNotice list={model.cards} />
      {items.length === 0 && <div className="dm-hint">(no target cards offered)</div>}
      <label className="dm-editor-row">
        target which event card?
        <PickList ariaLabel="target card" items={items} selected={sel} onSelect={setSel} />
      </label>
      {sel === null && (
        <label className="dm-editor-row">
          card id
          <input
            className="dm-num"
            type="number"
            value={manual}
            onChange={(e) => setManual(Number(e.target.value))}
          />
        </label>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'chooseOpponentsEventCard', card })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

function EndDrawsNearForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'endDrawsNear' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const seededCard = seed?.kind === 'endDrawsNear' ? seed.executeCard : undefined
  const [choice, setChoice] = useState<'conquest' | number>(
    seededCard == null ? 'conquest' : seededCard,
  )

  return (
    <div className="dm-editor">
      {model.needingResolution.length > 0 && (
        <div className="dm-hint">
          (not offered here — {model.needingResolution.map((c) => c.label).join(', ')} would each
          need a resolution of their own; pick a prepared candidate from the menu instead)
        </div>
      )}
      <CapNotice list={model.executable} />
      <label className="dm-check">
        <input
          type="radio"
          name="endDrawsNear"
          checked={choice === 'conquest'}
          onChange={() => setChoice('conquest')}
        />
        <span>take {model.conquestPoints} conquest point(s)</span>
      </label>
      {model.executable.items.map((c) => (
        <label className="dm-check" key={c.id}>
          <input
            type="radio"
            name="endDrawsNear"
            checked={choice === c.id}
            onChange={() => setChoice(c.id)}
          />
          <span>execute {c.label} instead</span>
        </label>
      ))}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({ kind: 'endDrawsNear', executeCard: choice === 'conquest' ? null : choice })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── tokensAndTechnology / defendOrder / executeLeadershipCard (BW11) ─────────

/** Encrypted Data Chip / Xel'Naga Artifact: at most four complete answers (token type × take or
 *  decline the free technology), so a pick over the engine's own options — or a hand-built pair. */
function TokensAndTechnologyForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'tokensAndTechnology' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const seeded = seed?.kind === 'tokensAndTechnology' ? seed : undefined
  const items = model.options.items.map((o) => ({ value: o, label: o.label }))
  const seedIdx = items.findIndex(
    (it) =>
      it.value.chosenTokenType === seeded?.chosenTokenType &&
      it.value.takeTechnology === seeded?.takeTechnology,
  )
  const [sel, setSel] = useState<number | null>(
    seedIdx >= 0 ? seedIdx : items.length > 0 ? 0 : null,
  )
  const [manualToken, setManualToken] = useState<ResourceType | null>(
    seeded?.chosenTokenType ?? null,
  )
  const [manualTech, setManualTech] = useState(seeded?.takeTechnology ?? true)
  const chosen =
    sel !== null
      ? {
          chosenTokenType: items[sel]!.value.chosenTokenType,
          takeTechnology: items[sel]!.value.takeTechnology,
        }
      : { chosenTokenType: manualToken, takeTechnology: manualTech }

  return (
    <div className="dm-editor">
      <CapNotice list={model.options} />
      <label className="dm-editor-row">
        {model.technology
          ? `tokens, then the free technology "${model.technology}"?`
          : 'tokens, then the free technology?'}
        <PickList
          ariaLabel="tokens and technology"
          items={items}
          selected={sel}
          onSelect={setSel}
        />
      </label>
      {sel === null && (
        <>
          <label className="dm-editor-row">
            token type
            <select
              aria-label="token type"
              value={manualToken ?? 'none'}
              onChange={(e) =>
                setManualToken(e.target.value === 'none' ? null : (e.target.value as ResourceType))
              }
            >
              <option value="none">— none (the card names it) —</option>
              <option value="MINERAL">MINERAL</option>
              <option value="GAS">GAS</option>
            </select>
          </label>
          <label className="dm-check">
            <input
              type="checkbox"
              checked={manualTech}
              onChange={(e) => setManualTech(e.target.checked)}
            />
            <span>take the free technology</span>
          </label>
        </>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() => onDone({ kind: 'tokensAndTechnology', ...chosen })}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

/** Fortified Position: the friendly area the Defend order goes in. Units move in afterwards,
 *  through the ordinary Defend-order commands the menu then offers. */
function DefendOrderForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'defendOrder' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const seeded = seed?.kind === 'defendOrder' ? seed : undefined
  const items = model.areas.items.map((a) => ({ value: a, label: a.label }))
  const seedIdx = items.findIndex(
    (it) => it.value.planet === seeded?.planet && it.value.areaIndex === seeded?.areaIndex,
  )
  const [sel, setSel] = useState<number | null>(
    seedIdx >= 0 ? seedIdx : items.length > 0 ? 0 : null,
  )
  const [manualPlanet, setManualPlanet] = useState(seeded?.planet ?? '')
  const [manualArea, setManualArea] = useState(seeded?.areaIndex ?? 0)
  const area = sel !== null ? items[sel]!.value : { planet: manualPlanet, areaIndex: manualArea }

  return (
    <div className="dm-editor">
      <CapNotice list={model.areas} />
      <label className="dm-editor-row">
        place the Defend order in which friendly area?
        <PickList ariaLabel="defended area" items={items} selected={sel} onSelect={setSel} />
      </label>
      {sel === null && (
        <>
          <label className="dm-editor-row">
            planet
            <input value={manualPlanet} onChange={(e) => setManualPlanet(e.target.value)} />
          </label>
          <label className="dm-editor-row">
            area index
            <input
              className="dm-num"
              type="number"
              value={manualArea}
              onChange={(e) => setManualArea(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          onClick={() =>
            onDone({ kind: 'defendOrder', planet: area.planet, areaIndex: area.areaIndex })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

/** Inspiring Leadership: which unused Stage II card to execute, then one area per placement its
 *  effect makes (plus, for a hero with no unbuilt figure left, which own figure makes way —
 *  `HERO-BW-050`). Mirrors `ui-console/src/tui/editors.ts`'s own `executeLeadershipCard` arm. */
function ExecuteLeadershipCardForm({
  model,
  seed,
  onDone,
}: {
  model: Extract<ResolutionModel, { kind: 'executeLeadershipCard' }>
  seed: ResolutionSelection | undefined
  onDone: (s: ResolutionSelection) => void
}) {
  const seeded = seed?.kind === 'executeLeadershipCard' ? seed : undefined
  const cards = model.cards.items
  const seedCardIdx = seeded ? cards.findIndex((c) => idKey(c.card) === idKey(seeded.card)) : -1
  const [cardIdx, setCardIdx] = useState(seedCardIdx >= 0 ? seedCardIdx : 0)
  const chosen = cards[cardIdx]
  // Seeded placements only ever apply to the card they were seeded FOR — switching cards starts
  // that card's placements from its first offered area/figure.
  const initialPlacements = (c: typeof chosen): { area: number; figure: number }[] => {
    const seededPlacements =
      seeded && c && idKey(seeded.card) === idKey(c.card) ? seeded.placements : []
    return c
      ? Array.from({ length: c.placementCount }, (_, i) => {
          const p = seededPlacements[i]
          const area = p
            ? c.areas.items.findIndex((a) => a.planet === p.planet && a.areaIndex === p.areaIndex)
            : -1
          const figure =
            p?.destroyedForFigure != null
              ? c.figures.items.findIndex((f) => idKey(f.id) === idKey(p.destroyedForFigure))
              : -1
          return { area: Math.max(area, 0), figure: Math.max(figure, 0) }
        })
      : []
  }
  const [placements, setPlacements] = useState(() => initialPlacements(chosen))

  if (!chosen) {
    return (
      <div className="dm-editor">
        <div className="dm-hint">(no unused Stage II Leadership card was offered)</div>
      </div>
    )
  }

  const noun = chosen.placementNoun ?? 'placement'
  const canPlace = chosen.placementCount === 0 || chosen.areas.items.length > 0
  const setPlacement = (i: number, patch: Partial<{ area: number; figure: number }>) =>
    setPlacements((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  return (
    <div className="dm-editor">
      <CapNotice list={model.cards} />
      <label className="dm-editor-row">
        execute which of your unused Stage II Leadership cards?
        <select
          aria-label="leadership card"
          value={cardIdx}
          onChange={(e) => {
            const next = Number(e.target.value)
            setCardIdx(next)
            setPlacements(initialPlacements(cards[next]))
          }}
        >
          {cards.map((c, i) => (
            <option key={i} value={i}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {chosen.placementCount > 0 && <CapNotice list={chosen.areas} />}
      {placements.map((p, i) => (
        <div key={i}>
          <label className="dm-editor-row">
            {chosen.placementCount > 1
              ? `${noun} ${i + 1} of ${chosen.placementCount} — which area?`
              : `place the ${noun} in which area?`}
            <select
              aria-label={`${noun} ${i + 1} area`}
              value={p.area}
              onChange={(e) => setPlacement(i, { area: Number(e.target.value) })}
            >
              {chosen.areas.items.map((a, j) => (
                <option key={j} value={j}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {chosen.figures.items.length > 0 && (
            <label className="dm-editor-row">
              no unbuilt figure left — destroy which of yours for it?
              <select
                aria-label={`${noun} ${i + 1} figure`}
                value={p.figure}
                onChange={(e) => setPlacement(i, { figure: Number(e.target.value) })}
              >
                {chosen.figures.items.map((f, j) => (
                  <option key={j} value={j}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      ))}
      {!canPlace && (
        <div className="dm-hint">(no legal area was offered for this card's {noun})</div>
      )}
      <div className="dm-extras">
        <button
          className="dm-btn dm-primary"
          disabled={!canPlace}
          onClick={() =>
            onDone({
              kind: 'executeLeadershipCard',
              card: chosen.card,
              placements: placements.map((p) => {
                const area = chosen.areas.items[p.area]!
                return {
                  planet: area.planet,
                  areaIndex: area.areaIndex,
                  destroyedForFigure:
                    chosen.figures.items.length > 0 ? chosen.figures.items[p.figure]!.id : null,
                }
              }),
            })
          }
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

// ── dispatch ──────────────────────────────────────────────────────────────────

function ResolutionSubForm({
  model,
  seed,
  view,
  catalog,
  player,
  onDone,
}: {
  model: ResolutionModel
  seed: ResolutionSelection | undefined
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  player: string
  onDone: (s: ResolutionSelection) => void
}) {
  const free = freeNoticeLine(model)
  switch (model.kind) {
    case 'none':
      // Doc 03 §3.2's own instruction: say so, don't silently succeed. `buildResolutionSteps`
      // never produces a step whose ONLY model is 'none', so reaching this is a grouping bug.
      return (
        <div className="dm-notice">
          (this branch needs no resolution — that's a grouping bug, not something to paper over)
        </div>
      )
    case 'gainUnits':
      return <GainUnitsForm model={model} seed={seed} onDone={onDone} />
    case 'gainTransports':
      return <GainTransportsForm model={model} seed={seed} onDone={onDone} />
    case 'depleteAreas':
      return <DepleteAreasForm model={model} seed={seed} onDone={onDone} />
    case 'undepleteArea':
      return <UndepleteAreaForm model={model} seed={seed} onDone={onDone} />
    case 'relocateTransports':
      return <RelocateTransportsForm model={model} seed={seed} onDone={onDone} />
    case 'chooseRoute':
      return <ChooseRouteForm model={model} seed={seed} onDone={onDone} />
    case 'swapZAxis':
      return <SwapZAxisForm model={model} seed={seed} onDone={onDone} />
    case 'relocateUnits':
      return <RelocateUnitsForm model={model} seed={seed} onDone={onDone} />
    case 'purchaseBuildingOrModule':
      return (
        <>
          {free && <div className="dm-hint">{free}</div>}
          <PurchaseBuildingOrModuleForm
            model={model}
            view={view}
            catalog={catalog}
            player={player}
            onDone={onDone}
          />
        </>
      )
    case 'purchaseTechnology':
      return (
        <>
          {free && <div className="dm-hint">{free}</div>}
          <PurchaseTechnologyForm
            model={model}
            view={view}
            catalog={catalog}
            player={player}
            onDone={onDone}
          />
        </>
      )
    case 'chooseOpponentsEventCard':
      return <ChooseOpponentsEventCardForm model={model} seed={seed} onDone={onDone} />
    case 'endDrawsNear':
      return <EndDrawsNearForm model={model} seed={seed} onDone={onDone} />
    case 'tokensAndTechnology':
      return <TokensAndTechnologyForm model={model} seed={seed} onDone={onDone} />
    case 'defendOrder':
      return <DefendOrderForm model={model} seed={seed} onDone={onDone} />
    case 'executeLeadershipCard':
      return <ExecuteLeadershipCardForm model={model} seed={seed} onDone={onDone} />
  }
}

/** Mirrors `ui-console/src/tui/editors.ts`'s own `branchLabel` for the two printed-OR designs. */
function branchLabel(model: ResolutionModel): string {
  switch (model.kind) {
    case 'gainUnits':
      return 'gain units'
    case 'gainTransports':
      return `gain ${model.count} transport(s)`
    case 'relocateTransports':
      return `move up to ${model.max} of your transports`
    default:
      return model.kind
  }
}

export function ResolutionEditor({
  command,
  view,
  catalog,
  candidates,
  onConfirm,
  onCancel,
}: EditorProps) {
  // Either resolution-bearing command opens this editor: `PlayEventCard` (a batch of `cards`) or
  // `ResolveDrawnEventCard` (rulesEngine cf028d6 — the single card Accelerated Progress drew and
  // parked, which only this command can finish). `resolutionSteps.ts` reads whichever shape it is
  // through the core's `resolvedCardsOf`, so nothing below branches on the type.
  const cmd = command as ResolvableEventCommand
  const [done, setDone] = useState<EventCardId[]>([])
  const [branchIdx, setBranchIdx] = useState(0)
  const [resolved, setResolved] = useState<ResolvableEventCommand>(cmd)
  // One step at a time: an answer can add a step (The End Draws Near / Informant executing a card
  // that needs its own resolution), so the walk is recomputed from what has been answered so far.
  const step = useMemo(
    () => nextEditorStep(resolved, done, candidates ?? [], view, catalog),
    [resolved, done, candidates, view, catalog],
  )

  if (!step) {
    return (
      <div className="dm-editor">
        <div className="dm-notice">
          (this leaf opened a resolution editor, but no card here needs one — that's a grouping bug,
          not something to silently paper over)
        </div>
        <div className="dm-extras">
          <button className="dm-btn" onClick={onCancel}>
            Back
          </button>
        </div>
      </div>
    )
  }

  const model = step.models[Math.min(branchIdx, step.models.length - 1)]!
  const seed = seedSelection(model, step.candidates)
  const stepIdx = done.length

  function advance(selection: ResolutionSelection) {
    const next = applyResolutionStep(resolved, step!.card, model, selection)
    const nextDone = [...done, step!.card]
    if (nextEditorStep(next, nextDone, candidates ?? [], view, catalog)) {
      setResolved(next)
      setDone(nextDone)
      setBranchIdx(0)
    } else {
      onConfirm(finishResolutions(next, nextDone, catalog))
    }
  }

  return (
    <div className="dm-editor">
      <div className="dm-hint">
        resolving {labelEventCardForViewer(step.card, view, catalog)}
        {step.executedBy !== undefined &&
          ` (executed by ${labelEventCardForViewer(step.executedBy, view, catalog)})`}{' '}
        (step {stepIdx + 1})
      </div>
      {step.models.length > 1 && (
        <label className="dm-editor-row">
          which printed branch?
          <select value={branchIdx} onChange={(e) => setBranchIdx(Number(e.target.value))}>
            {step.models.map((m, i) => (
              <option key={i} value={i}>
                {branchLabel(m)}
              </option>
            ))}
          </select>
        </label>
      )}
      <ResolutionSubForm
        key={`${stepIdx}-${branchIdx}`}
        model={model}
        seed={seed}
        view={view}
        catalog={catalog}
        player={cmd.player}
        onDone={advance}
      />
      <div className="dm-extras">
        <button className="dm-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

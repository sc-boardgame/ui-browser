/**
 * verify-geometry.mjs — Iteration 14.
 *
 * Prints every layout number this plan asserts. No install, no DOM: `node
 * docs/agents/tasks/iteration14/verify-geometry.mjs`.
 *
 * This is the seed for `bottomCardSizes.test.ts`, `bottomHudScaling.test.ts` and
 * `ResourceSummaryPanel.height.test.ts` (see 07-testing.md §4). **Port its assertions; do not
 * re-derive them by hand** — iteration 13 shipped the same script for the same reason (a
 * hand-computed draft of its tables contained four errors).
 *
 * The two functions at the top are copies of `state/uiScale.ts`'s `computeUiScale` and
 * `hud/build/buildLayout.ts`'s `bottomBarHeightPx`. The real tests must IMPORT those, not copy
 * them — the copies exist here only so this file runs with no build step.
 */
const CARD_ASPECT = 2089 / 1354
const clamp = (lo, v, hi) => Math.min(Math.max(v, lo), hi)

/** mirrors state/uiScale.ts */
const uiScale = (w, h) => Math.min(1, Math.max(0.5, Math.min(w / 1280, h / 720)))
/** mirrors index.css's --bottom-h / buildLayout.ts's bottomBarHeightPx */
const bottomH = (h, s) => clamp(120 * s, h * 0.165, 200 * s)

/** 04-cards-piles-hand.md §2.1
 *  [Live feedback re-tune: "make the individual cards a bit smaller"] the hand's two proportional
 *  terms and its cap come down 10% (0.088 -> 0.080, 0.155 -> 0.140, 175 -> 158); its FLOOR and both
 *  other cards' formulas are untouched — see bottomCardSizes.ts's own header for why. */
const handCardWidthPx = (w, h, s) => clamp(80 * s, Math.min(0.080 * w, 0.140 * h), 158 * s)
const pileCardWidthPx = (w, h, s) => clamp(84 * s, Math.min(0.082 * w, 0.145 * h), 160 * s)
const inPlayCardWidthPx = (w, h, s) => clamp(76 * s, Math.min(0.072 * w, 0.128 * h), 140 * s)

/** 02-architecture.md §3.2
 *  [Live feedback re-tune: "make the overflow of the hand outside of the screen a bit more"]
 *  HAND_OVERFLOW.rest 0.55 -> 0.48. clusterHover/cardHover are quoted from the ask and unchanged.
 *  [Live feedback: "when hovering over a specific combat card, the card needs to move up HIGHER
 *  (1/2 of a card higher!)"] `cardHoverLift` — an EXTRA lift above the bottom edge, on top of
 *  `cardHover: 1.0`'s flush-with-the-edge, desktop only (the tier itself is). Shipped at 0.5 (half
 *  a card height); [live feedback, "the individual card that's hovered over goes up a bit too
 *  much. Half that distance it goes up!"] halved again to 0.25 (a quarter card height). */
const HAND_OVERFLOW = { rest: 0.48, clusterHover: 0.8, cardHover: 1.0, cardHoverLift: 0.25 }
const PILE_OVERFLOW = { rest: 1 / 3, clusterHover: 1 / 3, cardHover: 1 / 3 }
const IN_PLAY_OVERFLOW = { rest: 0.7, clusterHover: 0.9, cardHover: 0.9 }

/** 03-resource-overview.md §5 — measured asset aspects, from resourceLayout.ts */
const CRYSTAL_ASPECT = 208 / 592
const GAS_ASPECT = 223 / 592
const RESOURCE_FIELD_WIDTH_PX = 100
const WORKER_ICON_SUMMARY_PX = 22

/** 04 §4.1
 *  [Live feedback re-tune: "bring them closer together"] REST_OVERLAP 0.55 -> 0.60. HOVER_OVERLAP
 *  stays 0.38 (hover is the reading state); it narrows in px anyway via the smaller card. */
const REST_OVERLAP = 0.6
const HOVER_OVERLAP = 0.38
const HAND_MAX_WIDTH_VW_FRACTION = 0.26
const HAND_COUNT = 7 // fixtures/playerView.ts:373

const VIEWPORTS = [
  [1280, 720],
  [1920, 1080],
  [393, 852],
  [852, 393],
]
const isPhone = (w, h) => w <= 767.98 || h <= 479.98
const r = (x) => Math.round(x * 10) / 10
const ok = (v, limit) => (v <= limit ? 'OK  ' : `FAIL(+${r(v - limit)})`)

function resourcePanelHeight(s) {
  const fw = RESOURCE_FIELD_WIDTH_PX * s
  const border = 2 // 1px x 2, unscaled (iter. 13 doc 03 §4)
  const padding = 2 * (4 * s) // --space-1
  const gaps = 2 * (4 * s)
  return border + padding + WORKER_ICON_SUMMARY_PX * s + gaps + fw * CRYSTAL_ASPECT + fw * GAS_ASPECT
}

console.log('=== 07-testing.md §3.1 — resting visible height <= --bottom-h ===\n')
for (const [w, h] of VIEWPORTS) {
  const s = uiScale(w, h)
  const bh = bottomH(h, s)
  const hw = handCardWidthPx(w, h, s)
  const pw = pileCardWidthPx(w, h, s)
  const iw = inPlayCardWidthPx(w, h, s)
  const hh = hw * CARD_ASPECT
  const ph = pw * CARD_ASPECT
  const ih = iw * CARD_ASPECT
  const pileLabel = 13 * s + 2 * s // label + gap
  const res = resourcePanelHeight(s)

  console.log(`${w}x${h}  --ui-scale ${s.toFixed(3)}  --bottom-h ${r(bh)}`)
  console.log(`  hand      w ${r(hw)}  h ${r(hh)}   rest ${r(hh * HAND_OVERFLOW.rest)}  ${ok(hh * HAND_OVERFLOW.rest, bh)}   [clusterHover ${r(hh * HAND_OVERFLOW.clusterHover)} — allowed to exceed]`)
  console.log(`  piles     w ${r(pw)}  h ${r(ph)}   rest+label ${r(ph * PILE_OVERFLOW.rest + pileLabel)}  ${ok(ph * PILE_OVERFLOW.rest + pileLabel, bh)}`)
  console.log(`  in-play   w ${r(iw)}  h ${r(ih)}   rest ${r(ih * IN_PLAY_OVERFLOW.rest)}  ${ok(ih * IN_PLAY_OVERFLOW.rest, bh)}`)
  console.log(`  resources             h ${r(res)}   ${ok(res, bh)}`)
  console.log('')
}

console.log('=== 04-cards-piles-hand.md §2.3 — horizontal fit, 7-card hand ===\n')
// [Live feedback, iteration 14 follow-up — see docs/agents/tasks/iteration14/README.md's sibling
// task notes] Four related changes to the bottom-left cluster invalidate this block's OLD left-
// cluster formula (the one 04 §2.3's markdown table still shows, unamended):
//   1. FactionPanel moved OUT of the left cluster entirely (its own fixed position, out of the map
//      viewport) — its badge/gap/name terms (56 + 8 + 70 design-px) are gone, not shrunk.
//   2. The Inventory button got bigger (padding 6/10 -> 8/13, font 11 -> 12) — its ported footprint
//      moves from 92 to 104 (labeled, desktop) / 36 to 42 (label-less, phone).
//   3. The left cluster now has only two children (resource panel + Inventory button, swapped to
//      Inventory-first by DOM order — order does not affect this SUM), so only ONE gap remains
//      (was two).
//   4. FactionPanel's own phone-compaction rule (hiding the leader's name) is REMOVED — it no
//      longer shares this cluster's width budget, so nothing here models it any more. Only the
//      Inventory button's label still compacts on phone.
//
// [Live feedback, iteration 14 follow-up #2 — mobile, "the inventory button is very small, does
// not have text and is barely visible"] The PHONE-sized left-cluster button term below is no
// longer a small, scale-proportional, label-less padding box (`42 * scale`) — the label still does
// not fit (checked below: the phone budget is ~79px at 393x852, less than a rendered label needs),
// but InventoryButton.css's phone branch now replaces it with a literal, UNSCALED ~44px touch
// target (`min-width`/`min-height: 44px`) plus a small icon glyph, rather than leaving the box
// small and empty. `INVENTORY_BUTTON_FOOTPRINT_PHONE_PX` is a literal now, not a `* scale` term.
const INVENTORY_BUTTON_FOOTPRINT_PX = 104 // labeled, desktop — was 92 (InventoryButton.css's own header)
const INVENTORY_BUTTON_FOOTPRINT_PHONE_PX = 44 // touch-target floor, phone, UNSCALED — was 42 * scale (label-less)
for (const [w, h] of VIEWPORTS) {
  const s = uiScale(w, h)
  const hw = handCardWidthPx(w, h, s)
  const restStep = Math.min(hw * (1 - REST_OVERLAP), (HAND_MAX_WIDTH_VW_FRACTION * w) / (HAND_COUNT - 1))
  const hoverStep = hw * (1 - HOVER_OVERLAP)
  const restSpan = (HAND_COUNT - 1) * restStep + hw
  const hoverSpan = (HAND_COUNT - 1) * hoverStep + hw
  const overshoot = Math.max(0, (hoverSpan - restSpan) / 2)
  const piles = 2 * pileCardWidthPx(w, h, s) + 8 * s
  // [Live feedback: "the hand ... should be closer to the draw pile on the right (when hovering the
  // card hand should expand to the left)"] The right cluster no longer reserves `overshoot` next to
  // the piles. The hovered fan is shifted LEFT by exactly `overshoot` (handLayout.ts's
  // `handHoverShiftPx`), so its right edge lands back on the resting footprint's right edge and all
  // that is owed on the right is rounding slack — `handHoverRightReservePx`, 0 or 1px, which this
  // unrounded script models as 0. The extra spread goes leftward instead: `2 * overshoot`, over the
  // centre cluster, which is display-only and behind the hand in DOM order (04 §4.3).
  const right = restSpan + 8 * s + piles

  // Left cluster: resource panel + Inventory button + one gap. Phone-sized viewports use the
  // button's ~44px touch-target floor (InventoryButton.css's own PHONE_MEDIA_QUERY block) — a
  // literal, not `* s`, unlike every other term here.
  const left = isPhone(w, h)
    ? RESOURCE_FIELD_WIDTH_PX * s + 8 * s + 2 + INVENTORY_BUTTON_FOOTPRINT_PHONE_PX + 8 * s
    : RESOURCE_FIELD_WIDTH_PX * s + 8 * s + 2 + INVENTORY_BUTTON_FOOTPRINT_PX * s + 8 * s

  // 02-architecture.md §5: on a phone the centre cluster is RAISED to its own full-width row
  // above the other two, so it does not compete with them for horizontal space.
  const centre = isPhone(w, h) ? w : w - right - left - 16 * s
  const cards = Math.floor((centre + 8 * s) / (inPlayCardWidthPx(w, h, s) + 8 * s))
  console.log(
    `${w}x${h}  right ${r(right)} (${r((right / w) * 100)}%)  left ${r(left)}  sum ${r(right + left)}  ` +
      `${right + left <= w ? 'OK  ' : `OVER(+${r(right + left - w)})`}  centre ${r(centre)} -> ${Math.max(0, cards)} in-play card(s)` +
      (isPhone(w, h) ? '   [phone: compaction + raised full-width row]' : ''),
  )
  console.log(`          hand: restStep ${r(restStep)}  restSpan ${r(restSpan)}  hoverStep ${r(hoverStep)}  hoverSpan ${r(hoverSpan)}  overshoot/side ${r(overshoot)}`)
  console.log(`          hover expands LEFT: shiftX -${r(overshoot)}  left reach ${r(2 * overshoot)}  right reach 0 (+rounding)  gap hand->piles ${r(8 * s)} (was ${r(8 * s + overshoot)})`)
}

console.log('\n=== 05-prominent-display-and-touch.md §2.2 — promptEnlargedRect ===\n')
for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
  [1280, 600],
  [393, 852],
]) {
  const s = uiScale(w, h)
  if (isPhone(w, h)) {
    console.log(`${w}x${h}  -> phoneTopEnlargedRect (unchanged from main)`)
    continue
  }
  const byWidth = clamp(280 * s, 0.24 * w, 460 * s)
  const byHeight = (h * 0.68) / CARD_ASPECT
  const width = Math.max(200, Math.min(byWidth, byHeight))
  // [maintainer, live feedback] "Make the prominent view of cards appear on the right side of the
  // screen, not in the center." Right-anchored, `--hud-gap`-equivalent (8px * scale) clear of the
  // right edge — the same inset BottomHud.css's `.hud-bottom-hud__cluster--right` uses.
  const left = w - width - 8 * s
  console.log(
    `${w}x${h}  s ${r(s)}  -> ${r(width)} x ${r(width * CARD_ASPECT)}  left ${r(left)}` +
      (byHeight < byWidth ? '   [height cap binds]' : ''),
  )
}

console.log('\n=== component-rounded hand heights (the numbers bottomHudScaling.test.ts pins) ===\n')
// CardHand.tsx rounds TWICE, and the tests must too: `Math.round(handCardHeight(cfg))` (to match
// <Card>'s own `Math.round(width * CARD_ASPECT)`), then `visiblePx`/`hiddenPx`'s own `Math.round`.
// The §3.1 block above prints the unrounded fractions; these are what the DOM actually gets.
for (const [w, h] of VIEWPORTS) {
  const s = uiScale(w, h)
  const bh = bottomH(h, s)
  const cardH = Math.round(handCardWidthPx(w, h, s) * CARD_ASPECT)
  const rest = Math.round(cardH * HAND_OVERFLOW.rest)
  const cluster = Math.round(cardH * HAND_OVERFLOW.clusterHover)
  // [Live feedback: "1/2 of a card higher"] `cardLiftPx` at the per-card tier, and the translateY
  // it produces: `hiddenPx(cardHover) - lift` = `0 - lift`, i.e. the card floats above the line.
  const lift = Math.round(cardH * HAND_OVERFLOW.cardHoverLift)
  console.log(
    `${w}x${h}  cardH ${cardH}  rest ${rest}  margin ${r(bh - rest)}  clusterHover ${cluster}` +
      `  ${rest <= bh ? 'OK  ' : 'FAIL'}  [clusterHover ${cluster > bh ? 'exceeds' : 'fits'} --bottom-h]`,
  )
  console.log(
    `          cardHover: lift ${lift}px  translateY ${-lift}  hit-area band below the card ${lift}px` +
      `  (card top ${cardH + lift}px above the safe line)`,
  )
}

console.log('\n=== hovered hand card vs. the prompt card (05 §2.2 clearance re-check) ===\n')
// The acceptance check the live-feedback re-tune inherited: `promptEnlargedRect` is right-anchored,
// so its BOTTOM edge shares a band with the hand cluster. A card at the `cardHover` tier used to be
// flush with the safe-area line (translateY 0), so its TOP edge was `vh - cardHeight` (--safe-bottom
// is 0 on a desktop window). The prompt card's top inset is `--hud-safe-top` =
// `--topbar-h + --safe-top + 8px`, with `--topbar-h: clamp(40px*s, 6vh, 56px*s)` (index.css).
//
// ⚠ [Live feedback: "1/2 of a card higher"] The hovered card's top edge is now
// `vh - cardHeight - lift`, and at the ORIGINAL 0.5 lift that consumed the whole clearance this
// block used to report and then some — the two OVERLAP at every desktop viewport (~39-47px). This
// was a consequence of the ask, not a defect to design around: the prominent display is portaled
// into the pop layer (`PopLayer.css`, `z-index: var(--z-hud-pop)`, above `--z-hud`), so it paints
// OVER the hovered hand card rather than being obscured by it, and it is only on screen while a
// card is selected. Reported here rather than silently dropped, because the pre-lift rows are what
// a reader of 05 §2.2 will expect to find.
//
// [Live feedback, *"the individual card that's hovered over goes up a bit too much. Half that
// distance it goes up!"*] `cardHoverLift` 0.5 -> 0.25 roughly halves this overlap rather than
// removing it outright: 1920x1080 clears (+15.3px), but 1280x720 and 1280x600 still overlap by a
// couple/dozen-odd px (-0.2px / -15px) — the prompt card's own footprint at those two viewports
// simply reaches lower than one quarter card height leaves clear. Still a pop-layer paint-over,
// same as before, just smaller.
const topbarH = (h, s) => clamp(40 * s, h * 0.06, 56 * s)
for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
  [1280, 600],
]) {
  const s = uiScale(w, h)
  const byWidth = clamp(280 * s, 0.24 * w, 460 * s)
  const byHeight = (h * 0.68) / CARD_ASPECT
  const promptW = Math.max(200, Math.min(byWidth, byHeight))
  const promptBottom = topbarH(h, s) + 8 + promptW * CARD_ASPECT
  const cardH = Math.round(handCardWidthPx(w, h, s) * CARD_ASPECT)
  const lift = Math.round(cardH * HAND_OVERFLOW.cardHoverLift)
  const handTopFlush = h - cardH
  const handTop = handTopFlush - lift
  console.log(
    `${w}x${h}  prompt bottom ${r(promptBottom)}  hand top @cardHover ${r(handTop)} (was ${r(handTopFlush)}, lift ${lift})  ` +
      `clearance ${r(handTop - promptBottom)}px  ${handTop - promptBottom > 0 ? 'OK' : 'OVERLAP (pop layer paints over it)'}`,
  )
}

console.log('\n=== growth vs. main, at 1280x720 ===\n')
{
  const s = 1
  const hw = handCardWidthPx(1280, 720, s)
  const pw = pileCardWidthPx(1280, 720, s)
  const iw = inPlayCardWidthPx(1280, 720, s)
  console.log(`  hand    84 -> ${r(hw)}  (${r(hw / 84)}x)`)
  console.log(`  piles   68 -> ${r(pw)}  (${r(pw / 68)}x)`)
  console.log(`  in-play 72 -> ${r(iw)}  (${r(iw / 72)}x)`)
  const oldVisible = 84 * CARD_ASPECT * (1 - 0.85) // the 15% sliver at rest
  const newVisible = hw * CARD_ASPECT * HAND_OVERFLOW.rest
  console.log(`  hand card face visible at rest: ${r(oldVisible)}px -> ${r(newVisible)}px  (${r(newVisible / oldVisible)}x)`)
}

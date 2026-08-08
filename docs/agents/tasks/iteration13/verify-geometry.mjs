/**
 * verify-geometry.mjs — the arithmetic behind iteration 13's layout tables.
 *
 *   node docs/agents/tasks/iteration13/verify-geometry.mjs
 *
 * No dependencies, no build, no `npm install` — plain node against plain arithmetic. It exists
 * because a hand-computed draft of `03-scaling-and-fit.md` §2.4 and §5.1 contained four errors
 * (a band claimed negative that is merely optimistic, a breakage threshold off by more than 2x,
 * and two token cells that assumed a clamp's MIN bound where its MAX actually does). Every number
 * in those two tables now comes out of this file.
 *
 * It is also the SEED for two test files the plan asks for — port the assertions, do not
 * re-derive them by hand:
 *   - M6's  `tokenBudget.test.ts`      ← section 1 below
 *   - M8's extended `buildLayout.test.ts` ← section 2 below
 *
 * ── What is mirrored here, and from where ───────────────────────────────────────────────────
 * Section 1 mirrors `src/index.css`'s three sizing tokens and `03-scaling-and-fit.md` §2.1's
 * `computeUiScale`. Section 2 mirrors `src/hud/build/buildLayout.ts`'s constants and its four
 * pure exported functions, VERBATIM as they stood on `main` before iteration 13 — this file
 * describes the PRE-ITERATION-13 behaviour, i.e. the thing iteration 13 changes.
 *
 * ⚠️ CORRECTION, made after M8 landed. An earlier version of this header said "re-run it after
 * M1/M6/M8 land and the numbers SHOULD move; that is the point." **They will not, and cannot.**
 * Every constant and every formula below is a hand-copied SNAPSHOT, not an import of the shipped
 * modules — so this script prints the same pre-iteration-13 numbers forever, no matter what the
 * source does. Reading a stale print here as a regression would be a mistake.
 *
 * Treat this file as a FROZEN BASELINE: the "before" column, and the seed the two test files were
 * ported from. The post-change numbers live in the tests, which DO import the real modules and are
 * therefore the only things that can catch a drift:
 *   - `src/state/tokenBudget.test.ts`   (M6)  ← ported from section 1
 *   - `src/hud/build/buildLayout.test.ts` (M8) ← ported from section 2; it additionally pins that
 *     the OLD mirrors were wrong, e.g. `--bottom-h` at 393x852 is 100 (the scaled max) where the
 *     pre-M8 TypeScript mirror said 140.58 — a 40.58px error in the drop band's bottom edge that
 *     every test passed straight through. That is hazard H1, and it is why section 2's numbers are
 *     worth keeping as a baseline rather than deleting.
 */

const clamp = (min, v, max) => Math.min(Math.max(v, min), max)
const r1 = (n) => Math.round(n * 10) / 10

/** The four reference viewports the plan is written against. */
const VIEWPORTS = [
  [393, 852, 'phone portrait'],
  [852, 393, 'phone landscape'],
  [820, 1180, 'tablet portrait'],
  [1280, 720, 'desktop minimum'],
  [1920, 1080, 'desktop typical'],
]

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 1. Layout tokens — src/index.css + 03-scaling-and-fit.md §2
// ─────────────────────────────────────────────────────────────────────────────────────────────

const UI_SCALE_REF_W = 1280
const UI_SCALE_REF_H = 720
const UI_SCALE_MIN = 0.5

/** 03-scaling-and-fit.md §2.1. Keep in sync with `src/state/uiScale.ts` once it exists. */
function computeUiScale(w, h) {
  return Math.min(1, Math.max(UI_SCALE_MIN, Math.min(w / UI_SCALE_REF_W, h / UI_SCALE_REF_H)))
}

/** Today's tokens (src/index.css) — the desktop floors. */
const tokensBefore = (w, h) => ({
  topbar: clamp(40, h * 0.06, 56),
  bottom: clamp(120, h * 0.165, 200),
  rail: clamp(140, w * 0.125, 220),
})

/** After M1 — every FIXED px term multiplied by the scale, proportional terms untouched. */
const tokensAfter = (w, h) => {
  const s = computeUiScale(w, h)
  return {
    topbar: clamp(40 * s, h * 0.06, 56 * s),
    bottom: clamp(120 * s, h * 0.165, 200 * s),
    rail: clamp(140 * s, w * 0.125, 220 * s),
  }
}

console.log('═══ 1. Main-screen budget (03 §1 before-table, §2.4 after-table) ═══')
for (const [w, h, label] of VIEWPORTS) {
  const b = tokensBefore(w, h)
  const a = tokensAfter(w, h)
  const cost = (t) => `${r1((100 * t.rail) / w)}% w, ${r1((100 * (t.topbar + t.bottom)) / h)}% h`
  console.log(`\n  ${w}×${h}  (${label})   --ui-scale ${computeUiScale(w, h).toFixed(3)}`)
  console.log(`    before  topbar ${r1(b.topbar)}  bottom ${r1(b.bottom)}  rail ${r1(b.rail)}   chrome ${cost(b)}`)
  console.log(`    after   topbar ${r1(a.topbar)}  bottom ${r1(a.bottom)}  rail ${r1(a.rail)}   chrome ${cost(a)}`)
  console.log(`    map     ${r1(w - a.rail)} × ${r1(h - a.topbar - a.bottom)}`)
}

// The non-obvious result 03 §2.4 calls out: on a TALL portrait phone `--bottom-h` lands on the
// scaled MAX, not the scaled min, because 16.5vh of 852px exceeds 200px × 0.5.
{
  const s = computeUiScale(393, 852)
  console.log(
    `\n  ↳ 393×852 bottom-h: clamp(${r1(120 * s)}, ${r1(852 * 0.165)}, ${r1(200 * s)}) → ` +
      `${r1(tokensAfter(393, 852).bottom)}  — the scaled MAX binds, not the min.`,
  )
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 2. Build overlay — src/hud/build/buildLayout.ts, verbatim as it stands on `main`
// ─────────────────────────────────────────────────────────────────────────────────────────────

const MODAL_BORDER_PX = 1
const SPACE_2_PX = 8
const DETAIL_CARD_WIDTH_PX = 116 // src/hud/bottom/resourceLayout.ts
const RESOURCES_FIXED_PX = 2 * DETAIL_CARD_WIDTH_PX + 2 * MODAL_BORDER_PX // 234
const RESOURCES_SPACE2_COUNT = 3
const PANEL_GAP_SPACE2_COUNT = 1
const STAGING_WIDTH_VW = 38
const STAGING_LEFT_BASE_VW = 1
const STAGING_SPACE2_COUNT = RESOURCES_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 4
const INVENTORY_SPACE2_COUNT = STAGING_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 5
const INVENTORY_LEFT_BASE_VW = STAGING_LEFT_BASE_VW + STAGING_WIDTH_VW // 39
const INVENTORY_RIGHT_VW = 1.5

const bottomBarHeightPx = (h) => clamp(120, h * 0.165, 200)

const resourcesRightEdgePx = (w) =>
  (STAGING_LEFT_BASE_VW / 100) * w + RESOURCES_FIXED_PX + RESOURCES_SPACE2_COUNT * SPACE_2_PX

const stagingRectPx = (w, h) => {
  const left = resourcesRightEdgePx(w) + PANEL_GAP_SPACE2_COUNT * SPACE_2_PX
  const top = 0.025 * h // 2.5vh
  return { left, top, right: left + (STAGING_WIDTH_VW / 100) * w, bottom: top + 0.3 * h } // 30vh
}

const inventoryLeftEdgePx = (w) =>
  (INVENTORY_LEFT_BASE_VW / 100) * w + RESOURCES_FIXED_PX + INVENTORY_SPACE2_COUNT * SPACE_2_PX

const mapDropBandPx = (w, h) => {
  const s = stagingRectPx(w, h)
  return { left: s.left, top: s.bottom, right: s.right, bottom: h - bottomBarHeightPx(h) }
}

console.log('\n\n═══ 2. Build overlay, TODAY (03 §5.1) ═══')
for (const [w, h, label] of VIEWPORTS) {
  const resLeft = (STAGING_LEFT_BASE_VW / 100) * w
  const resRight = resourcesRightEdgePx(w)
  const s = stagingRectPx(w, h)
  const invLeft = inventoryLeftEdgePx(w)
  const invRight = w - (INVENTORY_RIGHT_VW / 100) * w
  const band = mapDropBandPx(w, h)
  const bandOnScreen = Math.max(0, Math.min(band.right, w) - Math.max(band.left, 0))
  console.log(`\n  ${w}×${h}  (${label})`)
  console.log(
    `    Resources  ${r1(resLeft)} → ${r1(resRight)}   (${r1((100 * (resRight - resLeft)) / w)}% of width)`,
  )
  console.log(
    `    Staging    ${r1(s.left)} → ${r1(s.right)}   ` +
      (s.right > w ? `*** ${r1(s.right - w)}px OFF-SCREEN ***` : 'on screen'),
  )
  console.log(
    `    Inventory  ${r1(invLeft)} → ${r1(invRight)}   width ${r1(invRight - invLeft)}` +
      (invRight - invLeft <= 0 ? '   *** CSS CLAMPS TO 0 ***' : ''),
  )
  console.log(
    `    band       ${r1(band.right - band.left)} × ${r1(band.bottom - band.top)}` +
      `   area ${Math.round((band.right - band.left) * (band.bottom - band.top))}` +
      `   on-screen width ${r1(bandOnScreen)} (${r1((100 * bandOnScreen) / (band.right - band.left))}%)`,
  )
}

/** Smallest viewport width at which `pred` holds, by bisection over [200, 2000]. */
const threshold = (pred) => {
  let lo = 200
  let hi = 2000
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (pred(mid)) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

console.log('\n  Measured breakage thresholds (03 §5.1 — NOT "below ~1000px"):')
console.log(
  `    Inventory has positive width above  ${r1(threshold((w) => w - (INVENTORY_RIGHT_VW / 100) * w - inventoryLeftEdgePx(w) > 0))}px`,
)
console.log(
  `    Staging fully on screen above       ${r1(threshold((w) => stagingRectPx(w, 800).right <= w))}px`,
)
console.log(
  '\n  ↳ The overlay is INTACT at 852×393 and above. This is a portrait-phone milestone.\n',
)

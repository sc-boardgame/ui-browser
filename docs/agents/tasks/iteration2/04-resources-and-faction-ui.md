# 04 — Resources & Faction UI

**Stream D. Depends on Stream A (`01`).** Suggested agent: **Sonnet 5** (or **Haiku 4.5** for the
faction-logo swap in isolation). Mostly DOM/CSS; one grouping/stacking helper is unit-tested.

Two independent pieces: the resource-card play-area panel (§1–2) and the real faction/hero logos (§3).

---

## 1. Resource cards — where and what

Replace the placeholder `ResourceCards` (`src/hud/bottom/ResourceCards.tsx`, currently number chips via
`TokenChip`) with real resource-card art. Per the mockup these sit at the **top-left of the play area**
— i.e. **where the current UI placeholder is** — not in the bottom bar's flex flow.

> Confirm the intended mount point against the mockup and current layout: the prompt says "the same
> location where we currently have the ui placeholder." If `ResourceCards` currently renders inside the
> bottom bar's left cluster (`BottomBar.tsx`), move it to a top-of-play-area overlay panel (a new
> fixed/absolute container, `pointer-events:auto`) matching the mockup, and remove it from the bottom
> bar. Coordinate the exact anchor with the orchestrator if ambiguous.

Cards are **relatively small** (smaller than the in-play event cards — exempt from the `03` §1 bump).
Each resource card corresponds to an **area on a planet** (`ResourceCardState.planetId` + `areaIndex`,
`01` §2.3). Art = the full resource card image; the **type** (crystal/gas) and printed value come from
the fixture (determined by the card's top colored strip — blue = crystal, green/orange = gas).

Prototype data: resources for **bhekarro, vyctorv, tarsonis** (`01` §5.2).

---

## 2. Layout & stacking rules

Build a **pure grouping/layout helper** (`resourceLayout.ts` + test) that the component renders from.

### 2.1 The two default headers (top row)

Always render, side by side at the top of the panel:
`catalog.resourceHeaders.crystal` (`/assets/resources/header-crystal.png`) and `...gas`
(`/assets/resources/header-gas.png`). These are the standalone "resource field" strip images (the same
strip that tops each full card). Left = crystal, right = gas (match the mockup).

### 2.2 Per-planet rows below the headers

Below the headers, one **row per planet** (planets that have any resource card). Within a planet's row:

- **Crystal and gas of the same planet are side by side** — crystal in the left (crystal) column, gas
  in the right (gas) column, so each aligns under its header.
- **Same planet + same type → overlap-stack.** If a planet has multiple cards of the same type (e.g.
  2× crystal), overlap them vertically so **only a small strip of the top of the first card shows** —
  specifically only its **resource field** (the top strip). The next card lies **on top**, offset
  **down** by that strip height, and so on. So a stack of _k_ same-type cards shows _k-1_ thin strips
  then one full card at the bottom of the stack.
- **Different planets don't overlap:** each planet's row is placed below the previous with enough gap
  that its cards never overlap another planet's cards.

### 2.3 Helper shape + tests

```ts
// src/hud/bottom/resourceLayout.ts  (or hud/common/)
export interface ResourceColumn { type: ResourceType; cards: ResourceCardState[] } // stacked order
export interface ResourcePlanetRow { planetId: string; columns: ResourceColumn[] } // [crystal, gas]
export function groupResources(cards: ResourceCardState[]): ResourcePlanetRow[]

// Vertical offset (px) of the i-th card within a same-type stack: i * stripHeight.
export function stackOffset(index: number, stripHeightPx: number): number
```

**Tests (`resourceLayout.test.ts`, mandatory):**
- Grouping: cards partition correctly by `planetId` then `type`; a planet with 2 crystals + 1 gas →
  one row, crystal column length 2, gas column length 1.
- Ordering: rows are stable/ordered (define the order — e.g. by first appearance or a fixed planet
  order) and deterministic.
- `stackOffset(0)=0`, `stackOffset(k)=k*stripHeight` (monotonic; only the top strip of covered cards
  shows).

### 2.4 Rendering

- Small `<img>` per card (art from `ResourceCardState.art`); the shared aspect ratio applies. Within a
  stack, absolutely position each card with `top = stackOffset(i, stripHeight)` inside a
  relatively-positioned column; z-index increasing so later cards sit on top.
- `stripHeightPx` = the on-screen height of the resource-field strip at the chosen card width. **Derive
  it from the measured header aspect** (`01` §4.6): the standalone headers are ≈592×208 (crystal) and
  592×223 (gas), so the field-strip aspect ≈ 2.7–2.85 → `stripHeightPx ≈ renderedCardWidth ÷ headerAspect`.
  The two types differ slightly in height — do not hard-code one value; centralize as a constant per
  type and tune so a covered card shows only its resource field. Never eyeball a pixel literal.
- Keep it a read-only display (no interaction this iteration).

---

## 3. Faction / hero logos (replace the placeholder badge)

Swap the `[PLACEHOLDER]` `FactionBadge` (color fill + initials) for the real hero art
(`PlayerSummary.heroArt`, `01` §2.4) wherever a faction badge shows a **player/leader**:

- `src/hud/bottom/FactionPanel.tsx` — local player's large badge.
- `src/hud/left/PlayerOverviewCard.tsx` — each opponent's badge.

### 3.1 Approach

- Give `FactionBadge` an optional `imageSrc?: string` prop. When present, render the hero PNG (round
  masked, `object-fit: contain/cover`, keep the colored ring/border tinted by `playerColor` for player
  identity); when absent, fall back to the initials placeholder (keeps any other callers working).
- Pass `local.heroArt` / `opponent.heroArt` from the two call sites. Keep `leaderInitials` as the
  `alt`/fallback text.
- Verify the six provided assets map correctly (`01` §4.4): the fixture uses Arcturus, Aldaris, Queen
  of Blades, Jim Raynor. The PNGs are `hero-processed.png` — **RGBA/transparent, roughly square, but at
  very different resolutions (382²→1126²; see `01` §4.6).** So render into a **fixed square** with
  `object-fit: contain` (never stretch — the near-square aspect makes `contain` safe), keep badges
  small (the ≈382² ones blur if enlarged), and confirm they read on the dark chrome + player-color
  ring. The dimension test (`01` §4.6) asserts each is near-square.

### 3.2 Not in scope

Only the **hero/leader** emblems use these assets. Other placeholder icons (unit portraits, module
slots, buildable-unit tiles, dice) remain placeholders this iteration.

---

## 4. Deliverables & tests for Stream D

- `src/hud/bottom/ResourceCards.tsx` (+ CSS) — real resource cards, moved to the top-of-play-area
  panel, grouped + stacked per §2.
- `src/hud/bottom/resourceLayout.ts` (+ `resourceLayout.test.ts`) — grouping + stack-offset helpers.
- `src/hud/common/FactionBadge.tsx` — optional `imageSrc`; `FactionPanel.tsx` +
  `PlayerOverviewCard.tsx` pass hero art.
- `BottomBar.tsx` — remove `ResourceCards` from the bottom bar if it's relocated to a top panel
  (adjust the left-cluster layout/dividers accordingly).
- `docs/design/ui-design.md` — update resource + faction sections (orchestrator).

**Acceptance:** the top-of-play-area shows the crystal + gas headers side by side; below them, per
planet, crystal/gas columns with same-type multiples overlapped to just their resource-field strip,
different planets not overlapping; resources shown for bhekarro, vyctorv, tarsonis; the four players'
real hero logos appear in the bottom faction panel and the left opponent cards. Build/lint/test green.

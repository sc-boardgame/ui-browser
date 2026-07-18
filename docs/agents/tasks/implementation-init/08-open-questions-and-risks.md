# 08 — Open Questions, Decisions & Risks

## 1. Decisions already made in this plan (with rationale)

These are committed so the dev team isn't blocked; the maintainer can override any of them.

| #   | Decision                                                                                             | Rationale                                                                                                             | Reversibility                                         |
| --- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| D1  | **One full-screen `<Canvas>` for the map + DOM overlay panels**                                      | Map needs 3D; panels are text/image 2D — DOM is the right tool. Matches brief's suggestion.                           | Easy — panels are independent of the Canvas           |
| D2  | **Perspective camera, fixed shallow tilt (no OrbitControls)**                                        | Gives block depth; "static but slightly angled" ruled out orbit/rotate                                                | Isolated in `CameraRig`; ortho swap is local          |
| D3  | **`zustand` for state**                                                                              | R3F-idiomatic, avoids context re-render storms, tiny                                                                  | Local to `state/`                                     |
| D4  | **Pointer-driven drag + snap, NO physics engine**                                                    | Brief's "physics" means grab/drop, not rigid bodies; rapier is premature                                              | Additive — rapier can be layered later                |
| D5  | **Permitted-asset copies committed under `public/assets/`** (cards, planets, World OBJs)             | Keeps the allowed subset explicit; no cross-boundary imports                                                          | Local to asset step                                   |
| D6  | **Planet = 2D marker textured onto the `World*.obj` model, variant chosen by `directions`**          | The intended TTS-style 3D-marker approach; routes come baked into the model                                           | Isolated in `Planet`/`useWorldModel`                  |
| D6a | **Black background handled by geometry/UV crop first, luminance-key or corner-flood only if needed** | Cheapest correct option; avoids punching holes in dark planet art                                                     | Threshold/approach in `constants.ts`                  |
| D7  | **Cards kept at full quality, loaded on demand**                                                     | Maintainer wants crisp cards; cost absorbed by loading only visible cards (superseded by D10's preview+enlarge model) | Loading policy centralized in `<Card>`/`useCardImage` |
| D7a | **Sprite-sheet cards (event/resource) cut via a build-time slice (or runtime `eventCardRect`)**      | Standard digital-tabletop technique; keeps downstream code uniform                                                    | Slicing isolated in `prep-assets`/helper              |
| D8  | **`engineClient` seam with a `MockEngineClient`**                                                    | Lets the real HTTP/SSE client drop in later without touching components                                               | The whole point — high value                          |
| D9  | **Local player = Arcturus Mengsk (Terran)**                                                          | Matches the mockup and the available combat-card art + card back                                                      | Data-only                                             |
| D10 | **Card display model: small preview → hover-enlarge to full quality; full-res loaded on demand**     | Maintainer's general card-handling rule; keeps cards readable without eager loading                                   | Centralized in `<Card>`/`useCardImage`                |
| D11 | **Hand: collapsed by default, opens on hover/click (MTG-Arena style), per-card hover-enlarge**       | Maintainer spec (Q5); matches the mockup's collapsed hand                                                             | Local to `<CardHand>`                                 |
| D12 | **Per-player counter is "conquest points" (not "siege")**                                            | Maintainer (Q1)                                                                                                       | Rename only                                           |
| D13 | **Planet click focuses the camera; opponent-card click does nothing**                                | Maintainer (Q6)                                                                                                       | Local to camera rig / `<PlayerOverviewCard>`          |
| D14 | **Green play-boundary frame is in scope; 1–2 example event cards in play**                           | Maintainer (Q4, Q7)                                                                                                   | Additive, isolated                                    |

## 2. Questions to confirm with the maintainer — ANSWERED

> **All eight are answered (maintainer replies inline below) and folded into the plan** — see decisions
> D10–D14 above and the updated sections in [`04`](./04-main-viewport.md)/[`05`](./05-component-specs.md)/[`06`](./06-assets-and-data.md)/[`07`](./07-milestones-and-acceptance.md).
> Quick summary: (1) use **Conquest**; (2) **build** the top bar; (3) **perspective** camera; (4) **include**
> the green frame; (5) hand is **collapsed → opens on hover/click** (MTG-Arena style); (6) **planet** click
> focuses the camera, **opponent-card** click is out of scope; (7) show **1–2** sliced example event cards;
> (8) **defer** the exact `directions→axis` mapping — verify against 1–2 models, then test.

1. **"Siege points" terminology** — the brief and mockup use "siege points" as the per-player counter
   (5/6/7). In the base game the victory metric is _conquest points_. We render it as an opaque integer
   labeled per the brief; confirm the label/semantics for later. _(Default: show as-is, treat as opaque.)_ - Maintainer: Use Conquest
2. **Top bar (Area 4) scope** — the brief lists areas 1, 2, "4/main"; the mockup clearly has a top phase
   strip + menu. We included it as a light overlay. Confirm it's wanted this iteration. _(Default: build
   the presentational strip.)_ - Maintainer: yes
3. **Camera projection** — perspective (depth on blocks) vs orthographic (flatter, cleaner board). We chose
   perspective; confirm the intended "boardgame view" feel against the mockup. _(Default: perspective, swap
   is trivial.)_ - Maintainer: yes
4. **Green play-boundary frame** — decorative map bound in the mockup. Include as optional polish?
   _(Default: include a simple frame if time permits.)_ - Maintainer: yes
5. **Which combat cards / how many** in the sample hand. _(Default: a handful of full-quality combat-card
   faces + `genericcardbg` back for the draw pile / collapsed cards.)_ - Maintainer: there needs to be a collapsed hand view (as can be seen on the design) and when clicking - maybe 3 cards or so / hovering it should be opening the hand showing all cards (similar to magic the gathering arena)
6. **Planet selection → camera focus** — nicety of clicking an opponent card / planet to center the camera.
   Build now or defer? _(Default: wire the hook, low effort; fine to defer.)_ - Maintainer: Clicking opponent card is not in scope. Clicking the planet is.
7. **Event cards in play** — use the sliced event sprite sheet now, or placeholder/combat-card stand-ins?
   _(Default: slice only if the core is done; otherwise stand-ins.)_ - Maintainer: the sliced event sprite may be used - however we only need one or 2 example event cards shown in the playarea
8. **`directions → axis` convention** — confirm the mapping (suggested `U→-Z, D→+Z, L→-X, R→+X`) matches
   how the World OBJ stubs are authored; may need a per-model `rotationY`. _(Default: verify against one
   model in Phase 3 and codify.)_ - Maintainer: we'll postbone that clear & exact mapping, verify with one or 2 models and then test

## 3. Risks & mitigations

| Risk                                                         | Impact                                       | Mitigation                                                                                                                                                                                |
| ------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Card asset weight** (21 × ~4 MB combat cards + ~4 MB back) | Slow loads if eagerly fetched                | Cards must stay full quality — instead **load only visible cards** on demand (D7); optional visually-lossless WebP/AVIF re-encode; copy only referenced files                             |
| **Planet marker → OBJ mapping is unauthored**                | Wrong model/rotation; routes don't line up   | Author `directions`+`connections` in fixtures; fixed `directions→axis` convention verified against one model early ([`02`](./02-tech-architecture.md) §4); per-model `rotationY` override |
| **Black planet background bleeds past the disc**             | Ugly black halo                              | Geometry/UV crop first; luminance-key with a **radial mask** or corner-flood only if needed — avoid global keying that holes dark art (D6a)                                               |
| **World OBJ has no `.mtl` / unknown top-face UVs**           | Texture maps wrong / not at all              | Supply our own material; inspect UVs before texturing; one-off UV fix in preprocessing if required ([`04`](./04-main-viewport.md) §6.1)                                                   |
| **Sprite-sheet slice metrics guessed wrong**                 | Cropped/overlapping event cards              | Measure the sheet; centralize in `eventCardRect()`; only 1–2 example cards needed, so a mis-slice is low-blast-radius                                                                     |
| **`setState` in `useFrame`** for drag/camera                 | Frame drops, jank                            | Refs for continuous values; commit to store only on discrete events ([`02`](./02-tech-architecture.md) §2)                                                                                |
| **Overlay steals map input**                                 | Map won't pan/zoom                           | Strict pointer-events routing ([`03`](./03-layout-system.md) §2); test the click-through in Phase 2                                                                                       |
| **Pan/zoom math via manual screen deltas**                   | Drift, wrong-direction pan                   | Always raycast to the ground plane for screen→world ([`04`](./04-main-viewport.md) §4–5)                                                                                                  |
| **Building a shadow rulebook client-side**                   | Diverges from engine authority; rework later | No client rules logic; affordances are placeholders/`legalCommands`-shaped; commands are TODO stubs ([`01`](./01-integration-context.md) §4)                                              |
| **StrictMode double-invoke** leaks listeners/textures        | Warnings, minor leaks                        | Idempotent setup/teardown, dispose textures/listeners on cleanup                                                                                                                          |
| **Wire-schema drift** (our TS types vs future server JSON)   | Integration friction later                   | Types are a clearly-marked _subset_; the server owns/generates the real schema; keep the seam thin ([`01`](./01-integration-context.md) §3)                                               |
| **Scope creep into real gameplay**                           | Never ships                                  | Hard "prototype only" boundary; anything beyond the 4 areas + pan/zoom/drag is a `// TODO`/future note                                                                                    |

## 4. Explicitly out of scope for this iteration (future work, do not build)

- The command/event loop (`send → events → re-query legalCommands`), optimistic reconciliation, animations
  driven by real events.
- Cross-boundary drag-and-drop (DOM/popup → Canvas) — **seams only** ([`04`](./04-main-viewport.md) §5.4).
- Building units from the bottom bar onto the map; playing cards from hand onto the map.
- Real backend transport (HTTP/SSE), auth/seats, spectator mode, catalog fetching from a server.
- Setup/game-creation flow, multiple games, lobby, other screens/popups.
- Mobile/portrait/responsive breakpoints; accessibility beyond basic labels; theming.
- Physics (rapier), shadows, post-processing, star-field polish, sound.
- Using any assets beyond the permitted sets (combat cards, card back, planet markers + World OBJs, and
  optionally the event sprite sheet / generic token OBJs). Real faction logos and other UI art come later.
- Pre-cutting planet markers to transparent PNGs offline (only if runtime handling proves insufficient).

## 5. Definition of success (one sentence)

A maintainer can run `npm run dev`, see a screen that reads as the target design (within the green
play-boundary frame), pan/zoom around a small planet map, click a planet to focus the camera, drag a token
between planets, open the collapsed hand and hover a card to enlarge it to full quality — all driven by
mock data behind a server-shaped `engineClient` seam, with a clear path to swap in the real server later.

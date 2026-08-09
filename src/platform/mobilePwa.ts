/**
 * mobilePwa.ts — pure, DOM-free decision logic for the mobile-only PWA affordances the maintainer
 * requested: "browsers (especially on phone / Safari iOS) go into full screen / hide toolbar
 * automatically", refined by two follow-up rulings once the platform constraints were put to the
 * maintainer:
 *
 *   - **Fullscreen:** "manifest + first tap fullscreen but only on mobile devices - not on
 *     desktop!"
 *   - **Install:** "add dismissable hint on IOS and use android install prompt for android"
 *
 * Lives in `src/platform/`, not `src/state/` — same "shared, DOM-free logic goes somewhere
 * importable from everywhere, with its own render-nothing effect owning the DOM/store wiring"
 * reasoning `src/state/uiScale.ts`'s header lays out (`docs/agents/tasks/iteration13/
 * 03-scaling-and-fit.md` §2.2), but this module has no store of its own to own (unlike
 * `uiScale.ts`, which pairs with `useUiScaleStore`) and isn't part of the scaling/gameplay-state
 * graph `state/**` is for — a new top-level DOM-free area fits its own subject better than
 * crowding it into `state/`. `src/hud/FullscreenGesture.tsx` and `src/hud/common/InstallHint.tsx`
 * are the DOM/React halves that call into this file; keep them out of here for the same reason
 * `UiScale.tsx` is kept out of `uiScale.ts` — a React effect here would make this module
 * untestable without jsdom, and jsdom cannot evaluate media queries at all (see below), which is
 * the whole reason these decisions are pulled out as plain functions in the first place.
 *
 * ## The platform reality this module is built against, not against the request's literal wording
 *
 *   - **iPhone Safari has no Fullscreen API.** `document.documentElement.requestFullscreen` does
 *     not exist there (iPad has it, iPhone does not) — `shouldRequestFullscreen` below checks
 *     `hasFullscreenApi` as a real capability probe, so iPhone Safari's call site never even
 *     attempts the call, let alone pretends to succeed.
 *   - **Where the API does exist (Android Chrome), the spec requires a user gesture** — it cannot
 *     fire on load. `shouldRequestFullscreen` never returns `true` outside a caller-reported
 *     gesture, and specifically refuses `'pointerdown'` (see that function's own comment).
 *   - **The only true fullscreen on iOS is Add to Home Screen** — a manifest (`public/
 *     manifest.webmanifest`) plus `apple-mobile-web-app-capable` (`index.html`), after which
 *     launches have no browser chrome at all. `shouldShowIosInstallHint` is this module's half of
 *     that path; there is no fullscreen-request path for iOS at all, by design.
 *
 * ## Why every gate here reads plain booleans, not `window`/`navigator`/`matchMedia` directly
 *
 * jsdom does no real layout and cannot evaluate media queries (`matchMedia(...).matches` is
 * effectively unusable in a test environment) — the same justification
 * `src/hud/common/hoverMediaQuery.test.ts`'s header gives for testing CSS media-query gating via a
 * text-content assertion instead of a live `matchMedia` call. The equivalent discipline for GATING
 * LOGIC (as opposed to CSS) is `src/state/uiScale.ts`'s `computeUiScale`: take plain values in,
 * return a plain value out, no DOM read inside the function at all. Every exported decision below
 * follows that shape — the DOM/`navigator` reads happen once, in the React effects that call these
 * functions, and every branch of every decision is covered by `mobilePwa.test.ts` without a jsdom
 * `window` in sight.
 */

// ── Platform signals — how each raw browser read maps to the semantic booleans the decisions below
//    take as input. Committed as named constants (not re-derived ad hoc at each call site) so the
//    query strings the effects pass to `matchMedia` and the ones this comment documents can never
//    drift apart. ──────────────────────────────────────────────────────────────────────────────

/**
 * The maintainer's own definition of "mobile" for this feature, as a capability query rather than
 * user-agent sniffing (ruled out explicitly — see this file's header): touch-PRIMARY, no hover.
 * `(pointer: coarse)` alone is not enough — a touchscreen laptop also reports `coarse` — but a
 * touchscreen laptop also has a trackpad/mouse and therefore reports `hover: hover`, so the AND of
 * both correctly excludes it, matching CSS Media Queries Level 4's own use of the pair together.
 */
export const TOUCH_PRIMARY_MEDIA_QUERY = '(pointer: coarse) and (hover: none)'

/** Android/desktop Chrome's own "running with no browser chrome, already installed" signal —
 *  Safari never implemented this media feature (see `isStandaloneDisplay` below for its own). */
export const STANDALONE_DISPLAY_MODE_QUERY = '(display-mode: standalone)'

/**
 * PURE. "Already running standalone/installed" combines two independent, platform-specific
 * signals: Android/desktop Chrome's `(display-mode: standalone)` media feature, and iOS Safari's
 * own `navigator.standalone` boolean (`navigator.standalone === false` is the mobile-Safari
 * "installed once, but this tab isn't the installed copy" signal — see this module's header on the
 * install ruling). Safari never matches the media feature; Chrome never defines the property —
 * either one being true means "no browser chrome, nothing left for this module to do".
 */
export function isStandaloneDisplay(displayModeStandalone: boolean, iosNavigatorStandalone: boolean): boolean {
  return displayModeStandalone || iosNavigatorStandalone
}

/**
 * PURE. iOS Safari is the only engine that defines `navigator.standalone` AT ALL — it is always
 * `true` or `false` there, and always `undefined` everywhere else (desktop Safari included, and
 * every Chromium browser on any platform). Reading whether the property exists is therefore a
 * genuine feature-detection signal for "this is iOS Safari", not user-agent sniffing — there is no
 * capability media query that answers "which OS/browser is this", so this is the narrowest true
 * signal available for the one decision that specifically needs it (iOS gets a dismissible hint;
 * Android gets `beforeinstallprompt`, which iOS never fires at all — see `AndroidInstallGateInput`
 * below).
 */
export function isIosSafari(navigatorStandalone: boolean | undefined): boolean {
  return navigatorStandalone !== undefined
}

// ── Decision 1: auto-fullscreen on the first qualifying mobile gesture ────────────────────────

/**
 * The kind of DOM event a fullscreen-request attempt is being considered for. Deliberately a
 * closed union rather than a raw event-type string, so a call site can't accidentally pass through
 * an event kind this module hasn't reasoned about.
 */
export type FullscreenGesture = 'click' | 'pointerup' | 'pointerdown' | 'keydown'

export interface FullscreenGateInput {
  /** `matchMedia(TOUCH_PRIMARY_MEDIA_QUERY).matches` at the time of the gesture. */
  isTouchPrimary: boolean
  /** `isStandaloneDisplay(...)` — already installed/fullscreen-launched, nothing to request. */
  isStandalone: boolean
  /** `typeof document.documentElement.requestFullscreen === 'function'` — false on iPhone Safari
   *  (see this module's header), true on Android Chrome and (irrelevant here, gated out by
   *  `isTouchPrimary` first) most desktop browsers. */
  hasFullscreenApi: boolean
  /** Whether `requestFullscreen()` has already been called once this session — see `shouldRequestFullscreen`'s own "fire at most once" contract. */
  alreadyRequested: boolean
  /** `uiStore.drag !== null || placementStore.drag !== null`, read at the moment of the gesture —
   *  the caller's own drag-safety check (see this function's closing comment). */
  dragActive: boolean
  /** Which DOM event this candidate gesture is. */
  gesture: FullscreenGesture
}

/**
 * PURE. Whether THIS gesture should trigger `element.requestFullscreen()`.
 *
 * Every branch below is independently pinned by `mobilePwa.test.ts` — together they are the full
 * gate: mobile-only (`isTouchPrimary`), not already standalone, only where the API exists at all
 * (excludes iPhone Safari architecturally, not by luck), at most once ever, and never mid-drag.
 *
 * ⚠️ The hazard this function exists to close (docs `.../iteration13/04-milestones.md` §5's H6/H7,
 * the same failure class the combat viewport's own header warns about for band resizes mid-drag):
 * entering fullscreen fires a `resize`, which re-runs `<UiScale/>` and re-derives `--ui-scale` /
 * `--ui-font-scale` — geometry several components' hit-testing depends on. If that resize lands
 * WHILE a drag is in flight, the drag's already-captured coordinates are reprojected under a
 * gesture that is still running, the exact H6/H7 shape. Two independent guards close it, not one:
 *   1. `gesture === 'pointerdown'` is refused outright — a `pointerdown` is exactly the event that
 *      MAY be the start of a drag; by the time it fires, nothing yet distinguishes "a tap" from
 *      "the first frame of a drag", so this function never trusts it. The call site (`src/hud/
 *      FullscreenGesture.tsx`) listens for `click` instead — a `click` only fires after a full
 *      press-and-release with no intervening drag-cancelling pointer movement, i.e. it is only
 *      ever synthesized for a COMPLETED, non-drag gesture.
 *   2. `dragActive` is checked anyway, belt-and-suspenders: even a `click` handler could in theory
 *      race a drag that is ending on the very same frame (or a future call site could listen on a
 *      different event), so the gate independently refuses to fire while either `uiStore.drag` or
 *      `placementStore.drag` is non-null, regardless of which event kind asked.
 */
export function shouldRequestFullscreen(input: FullscreenGateInput): boolean {
  if (input.alreadyRequested) return false
  if (!input.isTouchPrimary) return false // desktop — the maintainer's ruling, stated twice
  if (input.isStandalone) return false // already fullscreen/standalone — nothing to request
  if (!input.hasFullscreenApi) return false // iPhone Safari: no Fullscreen API at all
  if (input.gesture === 'pointerdown') return false // guard 1 — see this function's own comment
  if (input.dragActive) return false // guard 2 — see this function's own comment
  return true
}

// ── Decision 2: the iOS "Add to Home Screen" dismissible hint ─────────────────────────────────

/**
 * ⚠ THE INSTALL / ADD-TO-HOME-SCREEN HALF OF THIS MODULE IS GONE — maintainer: *"remove again the
 * option to save the website as app locally (both ios and android) / for ios remove the info
 * message to save it to the homescreen."*
 *
 * Deleted with it: `shouldShowIosInstallHint`, `shouldShowAndroidInstallButton`,
 * `shouldCaptureInstallPrompt`, `isIosSafari`, the dismissed-flag storage helpers and their
 * `KeyValueStore` seam, `hud/common/MobileInstallPrompt.tsx` + its stylesheet,
 * `public/manifest.webmanifest`, the PWA icon set and `scripts/prep-pwa-icons.mjs`, and the
 * `<link rel="manifest">` / `apple-mobile-web-app-*` / `apple-touch-icon` tags in `index.html`.
 *
 * **The manifest is the load-bearing removal, not the banner.** Chrome's own install affordance —
 * the browser-menu entry, and the `beforeinstallprompt` event the button was built on — exists only
 * for a page that serves an installable manifest. Deleting the component alone would have removed
 * our button and left the browser still offering the install.
 *
 * ⚠ **What could NOT be removed, stated so nobody looks for the bug:** iOS Safari's share sheet
 * always carries *Add to Home Screen*, and no page can suppress it. What the `apple-mobile-web-app-*`
 * tags did was make a manually-added icon launch WITHOUT browser chrome; without them it opens as an
 * ordinary Safari tab. So the app-like install is gone on both platforms, and on iOS a determined
 * user can still make a bookmark that behaves like a bookmark.
 *
 * The FULLSCREEN half above is deliberately kept: it was a separate ruling ("first tap fullscreen
 * but only on mobile devices"), it is a different feature, and it was not what the removal named.
 */

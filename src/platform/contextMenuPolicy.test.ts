// @vitest-environment jsdom
/**
 * contextMenuPolicy.test.ts — the long-press/right-click menu policy, exercised against a real DOM
 * tree rather than by inspection.
 *
 * jsdom cannot long-press and has no Blink, so what these tests prove is the POLICY: for a given
 * target, does the app cancel the menu? That is the whole of the module — the component that owns
 * the listener (`hud/ContextMenuSuppressor.tsx`) is a three-line `addEventListener`, pinned
 * separately in `ContextMenuSuppressor.test.tsx`, and the reason a CSS property cannot do this job
 * on Android is stated in the module header rather than asserted (it is a fact about Blink, not
 * about this code).
 *
 * The rows below are exactly the two carve-outs the module documents, asserted positively — the
 * same discipline `hud/common/dnd/touchAction.test.ts` applies to the `user-select` carve-out it
 * guards, and for the same reason: "nothing is set" is not evidence that an exception is safe.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { suppressesContextMenu } from './contextMenuPolicy'

/** Build a document body from HTML and return the element matching `selector`. */
function mount(html: string, selector: string): Element {
  document.body.innerHTML = html
  const el = document.querySelector(selector)
  if (!el) throw new Error(`fixture has no ${selector}`)
  return el
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the app-wide long-press/right-click menu is suppressed inside #app-root', () => {
  it('a plain HUD element is suppressed', () => {
    const el = mount('<div id="app-root"><div class="hud-card" id="t">card</div></div>', '#t')
    expect(suppressesContextMenu(el)).toBe(true)
  })

  it('the map canvas is suppressed too — one policy, not a per-surface list', () => {
    // The canvas has carried its own `contextmenu` listener since right-drag-rotate landed
    // (`scene/controls/usePanZoom.ts`). This row records that the app-wide policy would cover it
    // anyway, which is what makes that listener belt-and-braces rather than the only guard.
    const el = mount('<div id="app-root"><canvas id="t"></canvas></div>', '#t')
    expect(suppressesContextMenu(el)).toBe(true)
  })

  it('a deeply nested descendant is suppressed — the rule is ancestry, not depth', () => {
    const el = mount(
      '<div id="app-root"><div><section><span id="t">deep</span></section></div></div>',
      '#t',
    )
    expect(suppressesContextMenu(el)).toBe(true)
  })

  it('#app-root itself is suppressed', () => {
    const el = mount('<div id="app-root"></div>', '#app-root')
    expect(suppressesContextMenu(el)).toBe(true)
  })
})

describe('carve-out 1 — anything outside #app-root behaves like an ordinary web page', () => {
  it('a sibling of the app is left alone', () => {
    // `main.tsx` renders `<JoinFailed/>` INSTEAD of `<App/>` for a spent join link, so this is a
    // real page of this app and not a hypothetical: it has no `#app-root` around it at all.
    const el = mount('<div id="app-root"></div><div class="join-failed" id="t">gone</div>', '#t')
    expect(suppressesContextMenu(el)).toBe(false)
  })

  it('a document with no #app-root at all suppresses nothing', () => {
    const el = mount('<div id="t">bare page</div>', '#t')
    expect(suppressesContextMenu(el)).toBe(false)
  })
})

describe('carve-out 2 — the console panel and every editable field keep their menu', () => {
  it("the console panel is not suppressed — it is the app's one copy/paste workflow", () => {
    const el = mount(
      '<div id="app-root"><div class="console-panel"><pre id="t">log line</pre></div></div>',
      '#t',
    )
    expect(suppressesContextMenu(el)).toBe(false)
  })

  it.each([
    ['a text input', '<input id="t" />'],
    ['a textarea', '<textarea id="t"></textarea>'],
    ['a select', '<select id="t"></select>'],
    ['a contenteditable host', '<div id="t" contenteditable="true"></div>'],
    ['a bare contenteditable host', '<div id="t" contenteditable=""></div>'],
  ])('%s keeps its menu (it carries Paste, which nothing here replaces)', (_label, html) => {
    const el = mount(`<div id="app-root">${html}</div>`, '#t')
    expect(suppressesContextMenu(el)).toBe(false)
  })

  it('an editable field is carved out by ELEMENT, not by living in the console', () => {
    // The point of the element-shaped rule: a future input mounted on the board keeps its paste
    // menu without anyone having to remember this module exists.
    const el = mount(
      '<div id="app-root"><div class="hud-overlay"><input id="t" /></div></div>',
      '#t',
    )
    expect(suppressesContextMenu(el)).toBe(false)
  })

  it('a child of an editable host is carved out too — closest(), not a tag check', () => {
    const el = mount(
      '<div id="app-root"><div contenteditable="true"><span id="t">word</span></div></div>',
      '#t',
    )
    expect(suppressesContextMenu(el)).toBe(false)
  })

  it('a checkbox is NOT carved out by being outside the console — it is an input, so it is', () => {
    // Recorded deliberately: `RetreatPicker`/`CommandsArea` render checkboxes on the board, and the
    // selector treats every `input` alike. A checkbox has nothing to paste, so keeping its menu is
    // a harmless consequence of the simpler rule rather than a decision worth a second selector.
    const el = mount('<div id="app-root"><input type="checkbox" id="t" /></div>', '#t')
    expect(suppressesContextMenu(el)).toBe(false)
  })
})

describe('a target the browser gives us no element for is never guessed at', () => {
  it.each([
    ['null', null],
    ['the document', globalThis.document as unknown as EventTarget],
    ['a window', globalThis.window as unknown as EventTarget],
  ])('%s is left alone', (_label, target) => {
    expect(suppressesContextMenu(target)).toBe(false)
  })
})

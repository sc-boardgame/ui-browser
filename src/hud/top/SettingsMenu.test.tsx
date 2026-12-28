// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useMusicStatus } from '../../music/player'
import { useMotionPref } from '../../state/motionPref'
import { DEFAULT_SETTINGS, useSettings } from '../../state/settings'
import { TopBar } from './TopBar'

let host: HTMLDivElement
let root: Root

const press = (selector: string) => act(() => host.querySelector<HTMLElement>(selector)!.click())
const settings = () => host.querySelector('.hud-settings')
const labelled = <T extends HTMLElement>(label: string) =>
  [...host.querySelectorAll('label')].find((l) => l.textContent === label)!.control as T | null
const toggle = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((b) =>
    b.textContent!.startsWith(label),
  )!

function slide(label: string, value: number): void {
  const input = labelled<HTMLInputElement>(label)!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      String(value),
    )
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  useSettings.setState(DEFAULT_SETTINGS)
  useMotionPref.setState({ on: true })
  useMusicStatus.setState({ failed: false })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<TopBar />))
  press('.hud-topbar__menu-button')
  const entry = [...host.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
    i.textContent!.startsWith('Settings'),
  )!
  act(() => entry.click())
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useSettings.setState(DEFAULT_SETTINGS)
})

it('takes the place of the menu, and leads back to it', () => {
  expect(settings()).not.toBeNull()
  expect(host.querySelector('[role="menu"]')).toBeNull()
  expect(document.activeElement).toBe(host.querySelector('.hud-settings__back'))
  press('.hud-settings__back')
  expect(settings()).toBeNull()
  expect(host.querySelector('[role="menu"]')).not.toBeNull()
})

it('opens on the menu again after it was closed', () => {
  press('.hud-topbar__menu-button')
  expect(settings()).toBeNull()
  press('.hud-topbar__menu-button')
  expect(settings()).toBeNull()
  expect(host.querySelector('[role="menu"]')).not.toBeNull()
})

it('opens on the menu again after a press outside closed it', () => {
  act(() => void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
  expect(settings()).toBeNull()
  press('.hud-topbar__menu-button')
  expect(host.querySelector('[role="menu"]')).not.toBeNull()
})

it('sets the map speeds', () => {
  slide('Zoom speed', 50)
  slide('Rotation speed', 250)
  expect(useSettings.getState()).toMatchObject({ zoomSpeed: 50, rotationSpeed: 250 })
  expect(settings()!.textContent).toContain('250%')
})

it('turns animations off and on again', () => {
  expect(toggle('Animations').getAttribute('aria-checked')).toBe('true')
  act(() => toggle('Animations').click())
  expect(useMotionPref.getState().on).toBe(false)
  expect(toggle('Animations').textContent).toContain('Off')
  act(() => toggle('Animations').click())
  expect(useMotionPref.getState().on).toBe(true)
})

it('controls the music, whose volume counts only while it is on', () => {
  slide('Volume', 20)
  expect(useSettings.getState().musicVolume).toBe(20)
  act(() => toggle('Music').click())
  expect(useSettings.getState().music).toBe(false)
  expect(labelled<HTMLInputElement>('Volume')!.disabled).toBe(true)
})

it('says when the music does not load', () => {
  act(() => useMusicStatus.setState({ failed: true }))
  expect(toggle('Music').textContent).toContain('Can’t load')
})

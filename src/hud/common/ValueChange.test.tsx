// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ValueDelta, ValuePop } from './ValueChange'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(() => act(() => root.unmount()))

function show(value: number | undefined): void {
  act(() =>
    root.render(
      <>
        <ValuePop className="value" value={value} />
        <ValueDelta value={value} />
      </>,
    ),
  )
}
const delta = () => container.querySelector('.fx-value-delta')

it('shows the number alone at first', () => {
  show(4)
  expect(container.textContent).toBe('4')
  expect(container.querySelector('.fx-value-pop')).toBeNull()
})

it('floats what was gained and what was spent', () => {
  show(4)
  show(6)
  expect(delta()!.textContent).toBe('+2')
  show(1)
  expect(delta()!.textContent).toBe('−5')
  expect(delta()!.classList).toContain('fx-value-delta--less')
  expect(container.querySelector('.value')!.textContent).toBe('1')
})

it('says nothing when a hidden number becomes known', () => {
  show(undefined)
  show(3)
  expect(container.textContent).toBe('3')
})

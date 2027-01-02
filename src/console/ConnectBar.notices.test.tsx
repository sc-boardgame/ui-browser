// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

vi.mock('./useConsole', () => ({ useConsole: () => ({ actions: {} }) }))

import { ConnectBar } from './ConnectBar'
import { useConsoleStore } from './consoleStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('shows every different message once, newest first, with how often it came up', async () => {
  const { pushNotice } = useConsoleStore.getState()
  for (const line of ['first', 'second', 'third', 'unreachable', 'unreachable']) pushNotice(line)
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<ConnectBar />))
  const rows = [...container.querySelectorAll('.console-connect__notice')]
  expect(rows.map((row) => row.textContent)).toEqual(['×2 unreachable', 'third', 'second', 'first'])
  act(() => root.unmount())
  useConsoleStore.setState({ notices: [] })
})

import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { ShellNotice } from './ShellNotice'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Rendered instead of the failed subtree. */
  fallback: ReactNode
}

/** Keeps a render error, such as a model file that failed to load, from blanking the whole page. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Render failed', error, info.componentStack)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const RELOAD = [{ label: 'Reload', onClick: () => window.location.reload() }]

export function AppCrashed() {
  return (
    <ShellNotice title="Something went wrong" actions={RELOAD}>
      The game could not be displayed. Your game is safe on the server. Reload to continue.
    </ShellNotice>
  )
}

/** Stands in for a 3D scene; the HUD on top stays usable. */
export function SceneCrashed({ what }: { what: string }) {
  return (
    <ShellNotice title={`The ${what} could not be loaded`} actions={RELOAD} area="map">
      Part of it failed to load. Your game is safe on the server. Reload to try again.
    </ShellNotice>
  )
}

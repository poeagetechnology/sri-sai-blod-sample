import React from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from './Button'

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    }
  }

  override componentDidCatch(error: Error): void {
    console.error('Clinical portal runtime boundary caught error:', error)
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold text-white">Portal View Interrupted</h1>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              An unexpected display issue occurred ({this.state.errorMessage}). Your laboratory database and saved records remain intact.
            </p>
            <Button
              type="button"
              variant="teal"
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={() => window.location.reload()}
            >
              Reload Laboratory Portal
            </Button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Application rendering error', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="mx-auto max-w-3xl p-6" role="alert">
          <h1 className="text-xl font-bold text-red-900">TalkReady encountered a problem</h1>
          <p className="mt-2 text-slate-800">Refresh the page to try again. If the problem continues, contact support.</p>
        </main>
      )
    }
    return this.props.children
  }
}

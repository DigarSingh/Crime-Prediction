import React from 'react';
import { AlertTriangle } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error, info) {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-xl mx-auto my-16 p-6 bg-surface border border-risk-high/40 rounded-lg shadow-plane text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-risk-high mx-auto" />
          <h1 className="text-lg font-bold text-ink">Something went wrong</h1>
          <p className="text-sm text-ink-secondary">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 px-4 py-2 text-sm font-semibold rounded-md bg-accent text-white hover:bg-accent-hover transition-colors"
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error ?? 'Unexpected error');
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: unknown): void {
    console.error('[SCARRED ErrorBoundary]', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetSettings = () => {
    try {
      localStorage.removeItem('scarred_settings_v2');
      localStorage.removeItem('highline_settings_v2');
      localStorage.removeItem('highline_settings_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#12100f] p-6 text-[#ebe2d3]">
        <div className="scarred-panel w-full max-w-md p-6 text-center">
          <h1 className="font-display text-2xl font-bold uppercase tracking-[0.2em] text-[#e08253]">
            Display Interrupted
          </h1>
          <p className="mt-2 font-mono text-xs leading-relaxed text-[#b8ada0]">
            {this.state.message || 'The 3D view encountered an unexpected graphics error.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="scarred-primary-btn px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={this.handleResetSettings}
              className="scarred-bevel-btn px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#d6cbbd] cursor-pointer"
            >
              Reset Settings
            </button>
          </div>
        </div>
      </div>
    );
  }
}

import React from 'react';
import { signOut } from 'firebase/auth';
import { AlertTriangle, LogOut, RotateCcw } from 'lucide-react';
import { auth } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        path?: string;
        operationType?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        const prefix = parsed.operationType ? `${parsed.operationType.toUpperCase()} ` : '';
        readable = `${prefix}${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      // Non-JSON error message
    }
    return { hasError: true, message: readable };
  }

  override componentDidCatch(error: Error) {
    console.error('Quorum Workspace ErrorBoundary caught:', error);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  private handleSignOutAndReset = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore signOut errors during crash recovery
    }
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#DCE4F0] rounded-2xl p-6 space-y-5 shadow-[0_14px_40px_-24px_rgba(15,23,42,0.14)]">
            <div className="flex items-center gap-3 text-red-700">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-semibold text-[#131619]">
                  Workspace interrupted
                </h1>
                <p className="text-xs text-[#5B6472]">Quorum Workspace caught an unexpected error.</p>
              </div>
            </div>
            <p className="text-xs text-[#5B6472] bg-[#F6F8FB] border border-[#E4E8F0] rounded-xl p-3 leading-relaxed break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => void this.handleSignOutAndReset()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out & Reset</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

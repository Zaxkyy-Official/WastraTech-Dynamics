import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { describeError } from '../lib/errors';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  referenceCode: string;
}

function makeReferenceCode(): string {
  return `E-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, referenceCode: '' };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true, referenceCode: makeReferenceCode() };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Detail teknis hanya ke console developer; pengguna melihat pesan ramah.
    if (import.meta.env.DEV) {
      console.error('UI_CRASH', this.state.referenceCode, error.message, info.componentStack);
    }
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const descriptor = describeError('UI_CRASH');
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas-50 px-4 py-16 dark:bg-forest-900">
        <Card
          role="alert"
          className="w-full max-w-xl border-danger-300 bg-danger-50/70 dark:border-danger-700/50 dark:bg-forest-800"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 rounded-xl bg-danger-100 p-2 text-danger-700 dark:bg-danger-950 dark:text-danger-300">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-2">
              <h1 className="font-display text-lg font-semibold text-forest-900 dark:text-canvas-50">
                {descriptor.title}
              </h1>
              <p className="text-sm leading-relaxed text-forest-800 dark:text-sage-200">
                {descriptor.message}
              </p>
              <p className="rounded-xl border border-canvas-200 bg-canvas-50 px-3 py-2 text-xs text-forest-800/85 dark:border-sage-400/30 dark:bg-forest-900/40 dark:text-sage-200">
                {descriptor.recovery}
              </p>
              <div className="pt-1">
                <Button variant="primary" size="sm" onClick={this.handleReload}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Muat Ulang
                </Button>
              </div>
              <p className="font-mono text-[11px] text-forest-800/60 dark:text-sage-200/70">
                Kode referensi: {this.state.referenceCode}
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }
}

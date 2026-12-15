import { AlertTriangle, ArrowLeft, Lock, RefreshCw, ServerCrash, WifiOff } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';
import { describeError, type ErrorDescriptionOptions, type ExtendedErrorCode } from '../../lib/errors';
import { cn } from '../../utils/cn';

interface ErrorStateProps {
  code?: ExtendedErrorCode;
  title?: string;
  message?: string;
  recovery?: string;
  referenceCode?: string | null;
  descriptionOptions?: ErrorDescriptionOptions;
  onRetry?: () => void;
  onBack?: () => void;
  retryLabel?: string;
  backLabel?: string;
  compact?: boolean;
  className?: string;
}

function StateIcon({ code }: { code: ExtendedErrorCode }) {
  if (code === 'NETWORK_ERROR') return <WifiOff className="h-6 w-6" aria-hidden="true" />;
  if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED') return <Lock className="h-6 w-6" aria-hidden="true" />;
  if (code === 'UI_CRASH' || code === 'INTERNAL_ERROR') return <ServerCrash className="h-6 w-6" aria-hidden="true" />;
  return <AlertTriangle className="h-6 w-6" aria-hidden="true" />;
}

export function ErrorState({
  code = 'INTERNAL_ERROR',
  title,
  message,
  recovery,
  referenceCode = null,
  descriptionOptions,
  onRetry,
  onBack,
  retryLabel = 'Coba Lagi',
  backLabel = 'Kembali',
  compact = false,
  className = '',
}: ErrorStateProps) {
  const descriptor = describeError(code, descriptionOptions);

  return (
    <Card
      role="alert"
      className={cn(
        'border-danger-300 bg-danger-50/60 dark:border-danger-700/50 dark:bg-forest-800',
        compact ? 'mx-auto max-w-xl' : 'mx-auto max-w-2xl',
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 rounded-xl bg-danger-100 p-2 text-danger-700 dark:bg-danger-950 dark:text-danger-300">
          <StateIcon code={code} />
        </span>
        <div className="min-w-0 space-y-2">
          <h2 className="font-display text-lg font-semibold text-forest-900 dark:text-canvas-50">
            {title || descriptor.title}
          </h2>
          <p className="text-sm leading-relaxed text-forest-800 dark:text-sage-200">
            {message || descriptor.message}
          </p>
          <p className="rounded-xl border border-canvas-200 bg-canvas-50 px-3 py-2 text-xs text-forest-800/85 dark:border-sage-400/30 dark:bg-forest-900/40 dark:text-sage-200">
            {recovery || descriptor.recovery}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {retryLabel}
              </Button>
            ) : null}
            {onBack ? (
              <Button variant="ghost" size="sm" onClick={onBack}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {backLabel}
              </Button>
            ) : null}
          </div>
          {referenceCode ? (
            <p className="font-mono text-[11px] text-forest-800/60 dark:text-sage-200/70">
              Kode referensi: {referenceCode}
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

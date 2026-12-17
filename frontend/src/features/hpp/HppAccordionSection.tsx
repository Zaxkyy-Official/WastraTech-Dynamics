import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { cn } from '../../utils/cn';

interface HppAccordionSectionProps {
  id: string;
  step: string;
  title: string;
  description?: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  isComplete: boolean;
  completeLabel?: string;
  incompleteLabel?: string;
  action?: ReactNode;
  children: ReactNode;
}

/** Accordion UX-R09: header tombol dengan aria-expanded/aria-controls + badge kelengkapan. */
export function HppAccordionSection({
  id,
  step,
  title,
  description,
  isOpen,
  onToggle,
  isComplete,
  completeLabel = 'Terisi',
  incompleteLabel = 'Belum lengkap',
  action,
  children,
}: HppAccordionSectionProps) {
  return (
    <Card padding="none" className="overflow-hidden">
      <h2 className="m-0">
        <button
          type="button"
          id={`${id}-trigger`}
          aria-expanded={isOpen}
          aria-controls={`${id}-panel`}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-soga-700 sm:px-5"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-soga-900/10 font-sans text-sm font-bold tabular-nums text-soga-900"
          >
            {step}
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-display block text-base font-semibold text-forest-900">
              {title}
            </span>
            {description ? (
              <span className="mt-0.5 block text-xs text-forest-800/75">{description}</span>
            ) : null}
          </span>
          <Badge variant={isComplete ? 'sage' : 'warning'}>
            {isComplete ? completeLabel : incompleteLabel}
          </Badge>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'h-4 w-4 shrink-0 text-forest-800/70 transition-transform duration-200',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      </h2>

      {isOpen ? (
        <div
          id={`${id}-panel`}
          role="region"
          aria-labelledby={`${id}-trigger`}
          className="space-y-4 border-t border-canvas-200 px-4 py-4 sm:px-5"
        >
          {action ? <div className="flex justify-end">{action}</div> : null}
          {children}
        </div>
      ) : null}
    </Card>
  );
}

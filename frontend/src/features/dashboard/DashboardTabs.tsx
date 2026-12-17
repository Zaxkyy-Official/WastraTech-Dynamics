import { cn } from '../../utils/cn';
import type { DashboardTab } from './dashboardTypes';

interface DashboardTabsProps {
  tabs: ReadonlyArray<{ id: DashboardTab; label: string }>;
  activeTab: DashboardTab;
  onChange: (tab: DashboardTab) => void;
}

/** Navigasi tab horizontal (underline tabs) halaman Laporan. */
export function DashboardTabs({ tabs, activeTab, onChange }: DashboardTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Bagian laporan keuangan"
      className="flex items-center gap-1 overflow-x-auto border-b border-canvas-200 sm:gap-2"
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`dashboard-tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`dashboard-panel-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={cn(
              '-mb-px inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-4 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-soga-700',
              isActive
                ? 'border-soga-900 font-semibold text-forest-900'
                : 'border-transparent font-medium text-forest-800/70 hover:border-soga-400/60 hover:text-forest-900'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

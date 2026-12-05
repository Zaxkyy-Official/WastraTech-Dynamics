import { useToast } from '../context/ToastContext';

export default function ToastContainer() {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const cls =
          t.type === 'error'
            ? 'bg-light-error-container text-light-on-error-container border-light-error/40 dark:bg-dark-error-container dark:text-dark-on-error-container'
            : t.type === 'warning'
              ? 'bg-warning-container text-on-warning-container border-sogan-gold dark:bg-amber-900 dark:text-amber-100'
              : 'bg-deep-forest text-on-deep-forest border-deep-emerald';

        const iconName =
          t.type === 'error' ? 'error' : t.type === 'warning' ? 'warning' : 'check_circle';

        return (
          <div
            key={t.id}
            className={`animate-toast-enter rounded-md border px-4 py-3 shadow-md flex items-start justify-between gap-3 ${cls}`}
            role="status"
          >
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                {iconName}
              </span>
              <span className="font-body text-[13px] font-medium">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Tutup notifikasi"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded hover:bg-black/10 transition-colors duration-state-change ease-azrya"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

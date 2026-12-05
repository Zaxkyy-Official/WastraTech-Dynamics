export function LoadingState({ label = 'Memuat data dari database' }) {
  return (
    <div
      className="ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-6 flex flex-col gap-4 animate-tab-panel"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 text-light-primary dark:text-dark-primary">
        <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden="true" />
        <span className="font-label text-[13.5px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {label}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-2.5 bg-light-surface dark:bg-dark-surface"
          >
            <div className="h-3 w-24 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-low skeleton-shimmer" />
            <div className="h-6 w-36 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-low skeleton-shimmer" />
            <div className="h-3 w-28 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-low skeleton-shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title = 'Belum ada data untuk filter ini',
  description = 'Ubah filter periode atau tambahkan catatan baru agar data tampil di sini.',
  actionLabel,
  onAction,
}) {
  return (
    <div className="ledger-card bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-6 flex flex-col items-start gap-2.5 animate-tab-panel">
      <div className="flex items-center gap-2.5 text-light-on-surface dark:text-dark-on-surface">
        <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
          inbox
        </span>
        <h3 className="font-headline text-[16px] font-semibold">{title}</h3>
      </div>
      <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-xl">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 min-h-[44px] inline-flex items-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 font-label text-[13.5px] font-medium hover:bg-deep-emerald active:scale-[0.985] transition-[background-color,transform] duration-state-change ease-azrya"
        >
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

export function ErrorState({
  code = 'INTERNAL_ERROR',
  message = 'Gagal memuat data.',
  step = 'Periksa koneksi server lalu muat ulang.',
  onRetry,
}) {
  return (
    <div
      className="rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border border-light-error/30 dark:border-dark-error/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-tab-panel"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <span className="material-symbols-outlined text-[20px] mt-0.5 shrink-0" aria-hidden="true">
          error
        </span>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-[14px] font-semibold">{message}</span>
            <code className="font-mono text-[11.5px] px-2 py-0.5 rounded bg-white/70 dark:bg-black/30 border border-current/15">
              {code}
            </code>
          </div>
          <p className="font-body text-[13px] opacity-95">Langkah perbaikan: {step}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded bg-light-error text-light-on-error px-4 py-2 font-label text-[13px] font-medium hover:opacity-90 active:scale-[0.985] transition-[opacity,transform] duration-state-change ease-azrya"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
          <span>Coba Lagi</span>
        </button>
      )}
    </div>
  );
}

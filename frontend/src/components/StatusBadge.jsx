export function OriginBadge({ origin = 'ASLI' }) {
  const isReal = origin === 'ASLI';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-mono text-[11px] font-medium leading-4 ${
        isReal
          ? 'bg-light-primary-container/80 text-light-on-primary-container border-light-primary/25 dark:bg-dark-primary-container/60 dark:text-dark-on-primary-container dark:border-dark-primary/30'
          : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline dark:bg-dark-surface-container-low dark:text-dark-on-surface-variant dark:border-dark-outline'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          isReal ? 'bg-light-primary dark:bg-dark-primary' : 'bg-sogan-gold dark:bg-amber-400'
        }`}
        aria-hidden="true"
      />
      <span>{isReal ? 'ASLI' : 'SINTETIS'}</span>
    </span>
  );
}

export function PaymentStatusBadge({ status }) {
  const map = {
    lunas: {
      label: 'Lunas',
      cls: 'bg-success-container text-on-success-container border-success/25 dark:bg-green-950/70 dark:text-green-200 dark:border-green-700/50',
    },
    dp: {
      label: 'DP',
      cls: 'bg-warning-container text-on-warning-container border-sogan-gold/30 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700/50',
    },
    belum_bayar: {
      label: 'Belum Bayar',
      cls: 'bg-light-error-container text-light-on-error-container border-light-error/25 dark:bg-dark-error-container/70 dark:text-dark-on-error-container dark:border-dark-error/40',
    },
  };
  const cfg = map[status] || map.lunas;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border font-label text-[11.5px] font-medium leading-4 ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function StockStatusBadge({ status }) {
  const isOut = status === 'Habis';
  const isLow =
    status === 'Stok Menipis' ||
    status === 'Pesan Segera' ||
    status === 'STOK_MENIPIS' ||
    status === 'Perlu Produksi';
  const cls = isOut
    ? 'bg-light-error-container text-light-on-error-container border-light-error/25 dark:bg-dark-error-container/70 dark:text-dark-on-error-container dark:border-dark-error/40'
    : isLow
      ? 'bg-warning-container text-on-warning-container border-sogan-gold/30 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700/50'
      : 'bg-success-container text-on-success-container border-success/25 dark:bg-green-950/70 dark:text-green-200 dark:border-green-700/50';

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border font-label text-[11.5px] font-medium leading-4 ${cls}`}>
      {status === 'STOK_MENIPIS' ? 'Stok Menipis' : status}
    </span>
  );
}

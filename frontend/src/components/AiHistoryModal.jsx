import { useEffect } from 'react';
import { formatDateId } from '../lib/format';

export default function AiHistoryModal({ open, onClose, insights = [] }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="ai-history-title" className="font-headline text-[20px] font-bold">
              Riwayat AI Business Advisor
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Catatan ringkasan mingguan beserta status Gemini API dan mode fallback deterministik.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup riwayat AI"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {insights.length === 0 ? (
            <p className="font-body text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Belum ada riwayat ringkasan AI yang tersimpan.
            </p>
          ) : (
            insights.map((ins) => (
              <article
                key={ins.id}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-[14px] font-semibold">
                    {ins.periode} ({formatDateId(ins.created_at)})
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-label text-[12px] font-semibold ${
                      ins.is_fallback
                        ? 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                        : 'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container'
                    }`}
                  >
                    {ins.is_fallback ? 'Ringkasan otomatis tanpa AI' : 'Gemini AI Aktif'}
                  </span>
                </div>
                <p className="font-body text-[13px]">
                  <strong>Ringkasan:</strong> {ins.isi_json?.ringkasan}
                </p>
                <p className="font-body text-[13px]">
                  <strong>Rekomendasi:</strong> {ins.isi_json?.rekomendasi}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

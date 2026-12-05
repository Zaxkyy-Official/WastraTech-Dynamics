import { formatNumber, formatRupiah } from '../lib/format';

const DATE_PRESETS = [
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'all', label: 'Semua' },
];

export default function ExpenseHistoryFilters({
  searchInput,
  onSearchChange,
  sumber,
  onSumberChange,
  status,
  onStatusChange,
  kategori,
  onKategoriChange,
  categoryOptions = [],
  datePreset,
  onSelectDatePreset,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  maxDate,
  hasActiveFilters,
  onReset,
  filtering = false,
  summary = { filteredCount: 0, totalNominal: 0, perluVerifikasiCount: 0 },
}) {
  return (
    <div
      className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container p-4 flex flex-col gap-3.5"
      aria-label="Filter dan Pencarian Riwayat Pengeluaran Terakhir"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-2 lg:col-span-4 flex flex-col gap-1">
          <label
            htmlFor="expense-history-search"
            className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Pencarian Cepat (Kode, Toko, atau Item)
          </label>
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              id="expense-history-search"
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari kode EXP, toko, atau item bahan..."
              className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-9 pr-11 py-2 text-[13.5px]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Kosongkan kata kunci pencarian"
                className="min-h-[38px] min-w-[38px] absolute right-1 flex items-center justify-center rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        </div>

        <label className="lg:col-span-2 flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sumber Pencatatan
          </span>
          <select
            aria-label="Filter sumber pencatatan pengeluaran"
            value={sumber}
            onChange={(e) => onSumberChange(e.target.value)}
            className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13.5px]"
          >
            <option value="all">Semua Sumber</option>
            <option value="ocr">OCR Nota (OCR)</option>
            <option value="manual">Input Manual (MANUAL)</option>
          </select>
        </label>

        <label className="lg:col-span-3 flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Status Verifikasi
          </span>
          <select
            aria-label="Filter status verifikasi pengeluaran"
            value={status}
            onChange={(e) => onStatusChange(e.target.value)}
            className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13.5px]"
          >
            <option value="all">Semua Status</option>
            <option value="terverifikasi">Terverifikasi</option>
            <option value="perlu_verifikasi">Perlu Verifikasi</option>
          </select>
        </label>

        <label className="lg:col-span-3 flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Kategori Pengeluaran
          </span>
          <select
            aria-label="Filter kategori pengeluaran"
            value={kategori}
            onChange={(e) => onKategoriChange(e.target.value)}
            className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13.5px]"
          >
            <option value="all">Semua Kategori</option>
            {categoryOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-6 flex flex-col gap-1.5">
          <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Rentang Waktu Cepat
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Preset rentang tanggal pengeluaran">
            {DATE_PRESETS.map((preset) => {
              const active = datePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectDatePreset(preset.id)}
                  className={`min-h-[44px] px-3 py-1.5 rounded border font-label text-[12.5px] font-semibold transition-colors ${
                    active
                      ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tanggal Mulai
            </span>
            <input
              type="date"
              aria-label="Tanggal Mulai Filter Pengeluaran"
              max={maxDate}
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-[11.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tanggal Selesai
            </span>
            <input
              type="date"
              aria-label="Tanggal Selesai Filter Pengeluaran"
              max={maxDate}
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="min-h-[44px] w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-[13px] tabular-nums"
            />
          </label>

          <div className="flex items-end">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={onReset}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 font-label text-[12.5px] font-semibold hover:border-light-primary dark:hover:border-dark-primary"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  restart_alt
                </span>
                <span>Reset Filter</span>
              </button>
            ) : (
              <div className="min-h-[44px] w-full rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 flex items-center justify-center font-label text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Menampilkan semua
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ringkasan Hasil Terfilter Real-Time */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
        <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Nota Pengeluaran Cocok
            </span>
            <span className="font-headline text-[16px] font-bold">
              {formatNumber(summary.filteredCount)} nota
            </span>
          </div>
          {filtering && (
            <span
              role="status"
              aria-live="polite"
              className="font-label text-[11px] font-semibold text-light-primary dark:text-dark-primary"
            >
              Menyaring...
            </span>
          )}
        </div>

        <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 px-3 py-2 flex flex-col">
          <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Total Nominal Hasil Filter
          </span>
          <span className="font-headline text-[16px] font-bold text-light-primary dark:text-dark-primary">
            {formatRupiah(summary.totalNominal)}
          </span>
        </div>

        <div className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="font-label text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Antrean Verifikasi
            </span>
            <span className="font-headline text-[16px] font-bold">
              {formatNumber(summary.perluVerifikasiCount)} perlu verifikasi
            </span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full font-label text-[11px] font-semibold ${
              summary.perluVerifikasiCount > 0
                ? 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
                : 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
            }`}
          >
            {summary.perluVerifikasiCount > 0 ? 'Perlu Cek' : 'Aman'}
          </span>
        </div>
      </div>
    </div>
  );
}

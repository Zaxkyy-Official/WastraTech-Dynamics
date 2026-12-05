import { useEffect, useState } from 'react';
import api, { extractErrorInfo } from '../lib/api';
import { emitDataUpdated } from '../lib/dataSync';
import { useToast } from '../context/ToastContext';

export default function UploadDataModal({ open, onClose, onUploaded }) {
  const { showToast } = useToast();
  const [file, setFile] = useState(null);
  const [dataOrigin, setDataOrigin] = useState('ASLI');
  const [submitting, setSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const downloadTemplate = () => {
    const csv = [
      'kode_transaksi,tanggal,pelanggan_tipe,nama_pelanggan_anonim,total,total_hpp,metode_bayar,status_bayar,data_origin',
      'IMP-2026-001,2026-11-21,B2G,Dinas Pariwisata Probolinggo,8000000,5283680,transfer,lunas,ASLI',
      'IMP-2026-002,2026-11-21,B2C,Pelanggan Galeri #18,1850000,960177,tunai,lunas,ASLI',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template_transaksi_azrya_batik.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setErrorInfo({
        code: 'VALIDATION_ERROR',
        message: 'Pilih berkas CSV atau Excel (.xlsx) terlebih dahulu.',
        step: 'Klik tombol pilih berkas atau unduh template CSV.',
      });
      return;
    }

    setSubmitting(true);
    setErrorInfo(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('data_origin', dataOrigin);
      const res = await api.post('/dashboard/upload-data', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showToast(res.data?.message || 'Data berhasil diimpor.');
      setFile(null);
      emitDataUpdated('transactions', { action: 'csv_upload' });
      if (onUploaded) onUploaded();
      onClose();
    } catch (err) {
      setErrorInfo(extractErrorInfo(err, 'Gagal mengimpor data CSV/Excel.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="upload-modal-title" className="font-headline text-[20px] font-bold text-light-on-surface dark:text-dark-on-surface">
              Unggah Data (CSV/Excel)
            </h2>
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Kolom sensitif (NIK, no HP, rekening) disaring otomatis sesuai kebijakan Zero Sensitive Data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal unggah data"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[13px] font-semibold">Berkas CSV atau Excel (.xlsx)</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2.5 text-[13px]"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[13px] font-semibold">Label Asal Data (data_origin)</span>
            <select
              value={dataOrigin}
              onChange={(e) => setDataOrigin(e.target.value)}
              className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
            >
              <option value="ASLI">ASLI (Transaksi Operasional Toko)</option>
              <option value="SINTETIS">SINTETIS (Data Simulasi / Latih Model)</option>
            </select>
          </label>

          {errorInfo && (
            <div className="rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-3 text-[13px]" role="alert">
              <p className="font-semibold">{errorInfo.message} ({errorInfo.code})</p>
              <p>{errorInfo.step}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={downloadTemplate}
              className="min-h-[44px] inline-flex items-center gap-1.5 text-[13px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              <span>Unduh Template CSV</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-[13px] font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-4 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[13px] font-semibold hover:bg-deep-emerald disabled:opacity-60"
              >
                {submitting ? 'Mengimpor...' : 'Unggah & Proses'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

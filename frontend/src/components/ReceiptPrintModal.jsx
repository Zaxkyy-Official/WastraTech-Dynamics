import { useEffect, useState } from 'react';
import { formatDateId, formatDateTimeId, formatNumber, formatRupiah } from '../lib/format';
import {
  computeTransactionPaymentSummary,
  connectBluetoothPrinter,
  downloadReceiptText,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  formatSegmentLabel,
  isWebBluetoothSupported,
  printViaBluetooth,
} from '../lib/receiptPrinter';

export default function ReceiptPrintModal({ open, onClose, transaction }) {
  const [paperSize, setPaperSize] = useState('80mm');
  const [btConnection, setBtConnection] = useState(null);
  const [btBusy, setBtBusy] = useState(false);
  const [btStatusMsg, setBtStatusMsg] = useState('');
  const [btErrorMsg, setBtErrorMsg] = useState('');
  const btSupported = isWebBluetoothSupported();

  useEffect(() => {
    if (!open) return undefined;
    setBtErrorMsg('');
    setBtStatusMsg('');
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !transaction) return null;

  const { total, status, paid, remaining } = computeTransactionPaymentSummary(transaction);

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleBluetoothPrint = async () => {
    setBtBusy(true);
    setBtErrorMsg('');
    setBtStatusMsg('');
    try {
      let activeConn = btConnection;
      if (!activeConn || !activeConn.device?.gatt?.connected) {
        activeConn = await connectBluetoothPrinter(() => {
          setBtConnection(null);
          setBtStatusMsg('Koneksi printer Bluetooth terputus.');
        });
        setBtConnection(activeConn);
      }
      await printViaBluetooth(activeConn, transaction, paperSize === '80mm' ? '80mm' : '58mm');
      setBtStatusMsg(`Struk berhasil dikirim ke ${activeConn.deviceName}.`);
    } catch (err) {
      setBtErrorMsg(err?.message || 'Gagal mencetak melalui printer Bluetooth.');
    } finally {
      setBtBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] modal-backdrop flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-print-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-4">
        {/* Header Modal */}
        <div className="no-print flex items-start justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="min-w-0">
            <h2 id="receipt-print-title" className="font-headline text-[20px] font-semibold">
              Pratinjau &amp; Cetak Struk Penjualan
            </h2>
            <p className="font-body text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Mendukung printer standar/Wi-Fi/USB melalui browser serta printer thermal ESC/POS Bluetooth.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela cetak struk"
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface hover:border-light-primary dark:hover:border-dark-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Bilah Kontrol Cetak */}
        <div className="no-print rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3.5 sm:p-4 flex flex-col gap-3">
          {/* Baris 1: Ukuran Kertas & Status Web Bluetooth */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Ukuran Kertas:
              </span>
              <div
                className="inline-flex items-center rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-0.5"
                role="group"
                aria-label="Pilih ukuran kertas cetak"
              >
                <button
                  type="button"
                  onClick={() => setPaperSize('80mm')}
                  className={`min-h-[36px] px-3 py-1 rounded font-label text-[12px] font-semibold whitespace-nowrap transition-colors ${
                    paperSize === '80mm'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  Thermal 80mm
                </button>
                <button
                  type="button"
                  onClick={() => setPaperSize('a4')}
                  className={`min-h-[36px] px-3 py-1 rounded font-label text-[12px] font-semibold whitespace-nowrap transition-colors ${
                    paperSize === 'a4'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  Standar A4
                </button>
              </div>
            </div>

            <span
              className={`inline-flex w-fit items-center gap-1.5 px-3 py-1 rounded-full font-label text-[11.5px] font-semibold whitespace-nowrap ${
                btConnection?.device?.gatt?.connected
                  ? 'bg-success-container text-on-success-container dark:bg-green-900 dark:text-green-100'
                  : btSupported
                    ? 'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container'
                    : 'bg-warning-container text-on-warning-container dark:bg-amber-900 dark:text-amber-100'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">bluetooth</span>
              <span>
                {btConnection?.device?.gatt?.connected
                  ? `Tersambung: ${btConnection.deviceName}`
                  : btSupported
                    ? 'Web Bluetooth Siap'
                    : 'Bluetooth Browser Tidak Tersedia'}
              </span>
            </span>
          </div>

          {/* Baris 2: Aksi Cetak Seimbang */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3.5 py-2 font-label text-[13px] font-semibold hover:bg-deep-emerald transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
              <span>Cetak Struk</span>
            </button>

            <button
              type="button"
              onClick={handleBluetoothPrint}
              disabled={btBusy}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface px-3.5 py-2 font-label text-[13px] font-semibold hover:border-light-primary dark:hover:border-dark-primary transition-colors disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">bluetooth_connected</span>
              <span>
                {btBusy
                  ? 'Mengirim...'
                  : btConnection?.device?.gatt?.connected
                    ? 'Cetak Ulang Bluetooth'
                    : 'Hubungkan & Cetak Bluetooth'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => downloadReceiptText(transaction)}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface px-3.5 py-2 font-label text-[13px] font-semibold hover:border-light-primary dark:hover:border-dark-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              <span>Unduh (.txt)</span>
            </button>
          </div>

          {btStatusMsg && (
            <p className="font-body text-[12px] text-light-primary dark:text-dark-primary font-semibold" role="status">
              {btStatusMsg}
            </p>
          )}
          {btErrorMsg && (
            <p className="font-body text-[12px] text-light-error dark:text-dark-error" role="alert">
              {btErrorMsg}
            </p>
          )}
        </div>

        {/* Baki Pratinjau Struk */}
        <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low/70 border border-light-outline-variant dark:border-dark-outline-variant p-3 sm:p-5">
          <div
            id="azrya-printable-receipt"
            className={`${paperSize === '80mm' ? 'receipt-paper-80mm' : 'receipt-paper-a4'} w-full rounded border border-slate-200 bg-white text-slate-900 p-4 sm:p-5 flex flex-col gap-3.5 shadow-sm`}
          >
            {/* Header Berlogo Resmi */}
            <header
              id="azrya-receipt-brand-header"
              className="rounded bg-[#042F2E] text-white px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/logo.png"
                  alt="Logo Azrya Batik"
                  className="w-10 h-10 rounded object-contain shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-headline text-[17px] font-bold tracking-tight leading-tight">
                    AZRYA BATIK
                  </h3>
                  <p className="text-[11px] text-emerald-100 leading-snug">
                    Workshop &amp; Galeri Batik Tulis, Probolinggo
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-white/15 font-mono text-[10.5px] font-medium shrink-0">
                Struk
              </span>
            </header>

            {/* Metadata Transaksi */}
            <div className="grid grid-cols-1 gap-1 border-b border-dashed border-slate-300 pb-3 text-[12.5px] tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">No. Transaksi</span>
                <strong className="font-mono text-slate-900">{transaction.kode_transaksi}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Tanggal Transaksi</span>
                <span>{formatDateTimeId(transaction.tanggal)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Pelanggan</span>
                <span className="text-right font-medium text-slate-900">{transaction.nama_pelanggan_anonim}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Segmen</span>
                <span>{formatSegmentLabel(transaction.pelanggan_tipe)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Metode Bayar</span>
                <span>{formatPaymentMethodLabel(transaction.metode_bayar)}</span>
              </div>
            </div>

            {/* Tabel Rincian Item */}
            <div className="border-b border-dashed border-slate-300 pb-3">
              <table className="w-full text-left border-collapse text-[12px] tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-[11.5px] text-slate-600">
                    <th scope="col" className="pb-1.5 font-semibold">Produk</th>
                    <th scope="col" className="pb-1.5 font-semibold text-right">Qty x Harga</th>
                    <th scope="col" className="pb-1.5 font-semibold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(transaction.items || []).map((item) => (
                    <tr key={item.id || `${item.product_id}-${item.qty}`}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-900">
                        {item.product_nama || 'Produk Batik'}
                      </td>
                      <td className="py-1.5 px-1 text-right text-slate-700 whitespace-nowrap">
                        {formatNumber(item.qty)} x {formatRupiah(item.harga_satuan)}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Ringkasan Pembayaran & Piutang */}
            <div className="flex flex-col gap-1.5 text-[12.5px] tabular-nums border-b border-dashed border-slate-300 pb-3">
              <div className="flex justify-between text-[14px] font-bold text-slate-900">
                <span>Total Penjualan</span>
                <span>{formatRupiah(total)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Status Pembayaran</span>
                <strong className="text-slate-900">{formatPaymentStatusLabel(status)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  {status === 'dp' ? 'Nominal Uang Muka (DP)' : 'Nominal Terbayar'}
                </span>
                <span className="font-semibold text-emerald-800">{formatRupiah(paid)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Sisa Kekurangan</span>
                <span className={`font-bold ${remaining > 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                  {formatRupiah(remaining)}
                </span>
              </div>
              {transaction.tanggal_bayar && (
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    {status === 'dp' ? 'Tanggal Pembayaran DP' : 'Tanggal Pelunasan'}
                  </span>
                  <span>{formatDateId(transaction.tanggal_bayar)}</span>
                </div>
              )}
              {transaction.tanggal_jatuh_tempo && status !== 'lunas' && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Target Jatuh Tempo</span>
                  <span>{formatDateId(transaction.tanggal_jatuh_tempo)}</span>
                </div>
              )}
            </div>

            <footer className="text-center text-[11.5px] text-slate-600 leading-relaxed pt-0.5">
              <p className="font-semibold text-slate-800">Terima kasih atas kepercayaan Anda pada Azrya Batik.</p>
              <p>Bukti pembayaran sah dari Workshop &amp; Galeri Azrya Batik.</p>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

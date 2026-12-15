import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../hooks/useToast';
import type { PosTransaction } from '../../services/posService';
import { formatNumber, formatRupiah, formatTanggalId } from '../../utils/formatters';

interface PosReceiptModalProps {
  transaction: PosTransaction | null;
  onClose: () => void;
}

const STORE = {
  name: 'AZRYA BATIK',
  city: 'Probolinggo',
  wa: '0897-7488-528',
};

export function PosReceiptModal({ transaction, onClose }: PosReceiptModalProps) {
  const { showToast } = useToast();
  const [printHint, setPrintHint] = useState('');

  const handlePrint = () => {
    setPrintHint('');
    const printable = window.open('', '_blank', 'width=420,height=640');
    if (!printable) {
      setPrintHint('Popup diblokir browser. Izinkan popup untuk situs ini, lalu tekan Cetak lagi.');
      showToast('Popup cetak diblokir browser.', 'warning', 6000);
      return;
    }
    const items = (transaction?.items || [])
      .map(
        (item) =>
          `<tr><td style="text-align:center">${item.qty}</td><td>${item.product_nama}</td><td style="text-align:right">${formatRupiah(item.subtotal)}</td></tr>`,
      )
      .join('');
    printable.document.write(
      `<html><head><title>Struk ${transaction?.kode_transaksi}</title>` +
        '<style>body{font-family:system-ui,sans-serif;margin:16px;}table{width:100%;border-collapse:collapse;}td{padding:2px 0;font-size:12px;}</style>' +
        '</head><body>' +
        `<h3 style="margin:0">${STORE.name}</h3><p style="margin:2px 0;font-size:11px">${STORE.city}</p>` +
        `<p style="font-size:12px">${transaction?.kode_transaksi}<br>${formatTanggalId(transaction?.tanggal)}</p>` +
        `<table><tbody>${items}</tbody></table>` +
        `<p style="text-align:right;font-weight:bold">TOTAL ${formatRupiah(transaction?.total)}</p>` +
        `<p style="font-size:11px">Dibayar: ${formatRupiah(transaction?.nominal_dibayar)}<br>Sisa: ${formatRupiah(transaction?.sisa_tagihan)}</p>` +
        `<p style="font-size:10px;text-align:center">Terima kasih</p></body></html>`,
    );
    printable.document.close();
    printable.focus();
    printable.print();
  };

  return (
    <Modal
      isOpen={Boolean(transaction)}
      onClose={onClose}
      title={transaction ? `Struk ${transaction.kode_transaksi}` : 'Struk'}
      maxWidth="max-w-sm"
    >
      {transaction ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-soga-400/50 bg-white p-4 text-sm font-sans">
            <p className="font-display text-base font-bold tracking-wider text-forest-900">
              {STORE.name}
            </p>
            <p className="text-[11px] text-forest-800/70">{STORE.city}</p>
            <p className="mt-2 text-xs tabular-nums text-forest-800">
              {transaction.kode_transaksi} · {formatTanggalId(transaction.tanggal)}
            </p>
            <p className="text-xs text-forest-800">{transaction.nama_pelanggan_anonim}</p>

            <table className="mt-3 w-full text-xs">
              <tbody className="divide-y divide-canvas-200">
                {transaction.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-1.5 pr-2 text-center tabular-nums">
                      {formatNumber(item.qty, 2)}
                    </td>
                    <td className="py-1.5">{item.product_nama}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatRupiah(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="mt-3 space-y-1 border-t border-dashed border-soga-400/60 pt-2 text-xs">
              <div className="flex justify-between">
                <dt>Total</dt>
                <dd className="font-bold tabular-nums">{formatRupiah(transaction.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Dibayar</dt>
                <dd className="tabular-nums">{formatRupiah(transaction.nominal_dibayar)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Sisa tagihan</dt>
                <dd className="tabular-nums">{formatRupiah(transaction.sisa_tagihan)}</dd>
              </div>
            </dl>
          </div>

          {printHint ? (
            <p role="alert" className="rounded-lg border border-warning-400 bg-warning-50 p-2 text-xs text-warning-900">
              {printHint}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>
              <X className="h-4 w-4" aria-hidden="true" />
              Tutup
            </Button>
            <Button variant="primary" onClick={handlePrint}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Cetak
            </Button>
          </div>
          <p className="text-[11px] text-forest-800/70">
            Struk tercetak tanpa data pelanggan sensitif (Zero Sensitive Data).
          </p>
        </div>
      ) : null}
    </Modal>
  );
}
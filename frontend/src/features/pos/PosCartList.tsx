import { useEffect, useState } from 'react';
import { AlertTriangle, Minus, Plus, ShoppingCart, Trash2, Undo2, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { NumberInput } from '../../components/ui/Input';
import type { PosCartLine, PosFieldErrors, PosRemovedLine } from './usePosFeature';
import { productHpp } from './usePosFeature';
import { formatNumber, formatRupiah } from '../../utils/formatters';

interface CartQtyStepperProps {
  productId: string;
  productName: string;
  qty: number;
  onQty: (productId: string, value: number | string) => void;
  onStepQty: (productId: string, delta: 1 | -1) => void;
}

function CartQtyStepper({
  productId,
  productName,
  qty,
  onQty,
  onStepQty,
}: CartQtyStepperProps) {
  const [draft, setDraft] = useState(String(qty));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) setDraft(String(qty));
  }, [qty, isFocused]);

  const commitDraft = () => {
    setIsFocused(false);
    const parsed = Math.round(Number(draft));
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraft('1');
      onQty(productId, 1);
      return;
    }
    setDraft(String(parsed));
    onQty(productId, parsed);
  };

  return (
    <div className="mt-0.5 flex items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={() => onStepQty(productId, -1)}
        disabled={qty <= 1}
        aria-label={`Kurangi qty ${productName}`}
        className="h-11 w-11 shrink-0 px-0"
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </Button>
      <input
        id={`pos-cart-qty-${productId}`}
        type="number"
        min={1}
        step={1}
        value={isFocused ? draft : String(qty)}
        onFocus={() => {
          setIsFocused(true);
          setDraft(String(qty));
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commitDraft();
          }
        }}
        aria-label={`Qty ${productName}`}
        className="min-h-11 w-full rounded-lg border border-soga-400/70 bg-white px-2 text-center text-sm tabular-nums text-forest-900 focus:outline-none focus:ring-2 focus:ring-soga-700"
      />
      <Button
        variant="outline"
        size="sm"
        onClick={() => onStepQty(productId, 1)}
        aria-label={`Tambah qty ${productName}`}
        className="h-11 w-11 shrink-0 px-0"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

interface PosCartListProps {
  cart: PosCartLine[];
  totals: { subtotal: number; belowHppLines: Array<{ index: number; nama: string }> };
  fieldErrors: PosFieldErrors;
  removed: PosRemovedLine | null;
  onQty: (productId: string, value: number | string) => void;
  onStepQty: (productId: string, delta: 1 | -1) => void;
  onPrice: (productId: string, value: number | string) => void;
  onRemove: (productId: string) => void;
  onUndoRemove: () => void;
  onDismissRemoved: () => void;
  onPickCatalog: () => void;
}

export function PosCartList({
  cart,
  totals,
  fieldErrors,
  removed,
  onQty,
  onStepQty,
  onPrice,
  onRemove,
  onUndoRemove,
  onDismissRemoved,
  onPickCatalog,
}: PosCartListProps) {
  const belowHppIds = new Set(totals.belowHppLines.map((row) => cart[row.index]?.product.id));

  return (
    <Card padding="sm" className="space-y-3">
      <CardHeader
        title={`Keranjang (${cart.length})`}
        description="Qty memakai stepper atau ketik lalu keluar kolom; harga bisa disesuaikan per baris."
        action={
          cart.length > 0 ? (
            <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
              {formatRupiah(totals.subtotal)}
            </span>
          ) : null
        }
      />

      {removed ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-400 bg-warning-50 px-3 py-2 text-xs text-warning-950"
        >
          <span>
            Item dihapus (<strong>{removed.line.product.nama}</strong>).
          </span>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={onUndoRemove}>
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              Urungkan
            </Button>
            <button
              type="button"
              onClick={onDismissRemoved}
              aria-label="Tutup pemberitahuan item dihapus"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-warning-900/75 transition-colors hover:bg-warning-100 hover:text-warning-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {cart.length === 0 ? (
        <div className="rounded-xl border border-dashed border-soga-600/40 bg-canvas-50 p-5 text-center">
          <ShoppingCart className="mx-auto h-7 w-7 text-soga-700" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-forest-900">Keranjang masih kosong</p>
          <p className="mt-1 text-xs text-forest-800/75">
            Pilih produk dari katalog untuk mulai mencatat transaksi.
          </p>
          <Button variant="primary" size="sm" className="mt-3" onClick={onPickCatalog}>
            Pilih dari katalog
          </Button>
        </div>
      ) : null}

      {cart.length > 0 ? (
        <ul className="space-y-2" aria-label="Item di keranjang">
          {cart.map((line, index) => {
            const qtyError = fieldErrors[`items.${index}.qty`];
            const priceError = fieldErrors[`items.${index}.harga`];
            const belowHpp = belowHppIds.has(line.product.id) || line.harga < productHpp(line.product);
            return (
              <li key={line.product.id} className="rounded-xl border border-canvas-200 bg-canvas-50/70 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-forest-900">
                      {line.product.nama}
                    </p>
                    <p className="text-[11px] tabular-nums text-forest-800/70">
                      {line.product.kode_produk} · stok {formatNumber(line.product.stok_tersedia, 2)}{' '}
                      {line.product.satuan}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {belowHpp ? (
                      <Badge variant="danger">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Di bawah HPP
                      </Badge>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemove(line.product.id)}
                      aria-label={`Hapus ${line.product.nama} dari keranjang`}
                      className="h-11 w-11 px-0 text-danger-700 hover:bg-danger-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`pos-cart-price-${line.product.id}`}
                      className="block text-[11px] font-medium text-forest-800/75"
                    >
                      Harga satuan (Rp)
                    </label>
                    <div className="mt-0.5 flex min-h-11 items-center rounded-lg border border-soga-400/70 bg-white px-2 focus-within:ring-2 focus-within:ring-soga-700">
                      <NumberInput
                        id={`pos-cart-price-${line.product.id}`}
                        min={0}
                        step={1000}
                        value={line.harga}
                        onChange={(event) => onPrice(line.product.id, event.target.value)}
                        className="w-full bg-transparent py-2 text-sm tabular-nums text-forest-900 focus:outline-none"
                        aria-label={`Harga satuan ${line.product.nama}`}
                      />
                    </div>
                    {priceError ? (
                      <p role="alert" className="mt-1 text-xs font-medium text-danger-700">
                        {priceError}
                      </p>
                    ) : null}
                  </div>

                  <div className="sm:col-span-5">
                    <p className="text-[11px] font-medium text-forest-800/75">Qty</p>
                    <CartQtyStepper
                      productId={line.product.id}
                      productName={line.product.nama}
                      qty={line.qty}
                      onQty={onQty}
                      onStepQty={onStepQty}
                    />
                    {qtyError ? (
                      <p role="alert" className="mt-1 text-xs font-medium text-danger-700">
                        {qtyError}
                      </p>
                    ) : null}
                  </div>

                  <div className="sm:col-span-3 sm:text-right">
                    <p className="text-[11px] font-medium text-forest-800/75">Subtotal</p>
                    <p className="font-sans text-sm font-bold tabular-nums text-forest-900">
                      {formatRupiah(line.qty * line.harga)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

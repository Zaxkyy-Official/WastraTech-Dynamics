import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
  apiFieldErrors,
  apiErrorMessage,
  createMaterialPrice,
  updateMaterialPrice,
  type Material,
  type MaterialPrice,
  type PriceMutationResult,
} from '../../services/masterDataService';
import { InventoryDialog } from './InventoryDialog';

interface PriceFormDialogProps {
  isOpen: boolean;
  material: Material | null;
  price: MaterialPrice | null;
  onClose: () => void;
  onSaved: (result: PriceMutationResult, mode: 'create' | 'edit') => void;
}

interface FormValues {
  tanggal: string;
  harga_per_satuan: string;
  qty_beli: string;
}

type FieldKey = keyof FormValues;

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const EMPTY_FORM: FormValues = { tanggal: todayIso(), harga_per_satuan: '', qty_beli: '1' };

function valuesFrom(price: MaterialPrice | null): FormValues {
  if (!price) return { ...EMPTY_FORM };
  return {
    tanggal: String(price.tanggal).slice(0, 10),
    harga_per_satuan: String(price.harga_per_satuan),
    qty_beli: String(price.qty_beli),
  };
}

function validateField(key: FieldKey, raw: string): string | undefined {
  const value = raw.trim();
  if (key === 'tanggal') return value ? undefined : 'Tanggal nota wajib diisi.';
  if (!value) return 'Kolom ini wajib diisi.';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 'Masukkan angka yang valid.';
  if (key === 'qty_beli') return parsed > 0 ? undefined : 'Qty beli harus lebih dari 0.';
  return parsed >= 0 ? undefined : 'Harga tidak boleh negatif.';
}

export function PriceFormDialog({ isOpen, material, price, onClose, onSaved }: PriceFormDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setValues(valuesFrom(price));
    setErrors({});
    setFormError('');
  }, [isOpen, price]);

  const focusFirstError = (fieldErrors: Partial<Record<FieldKey, string>>) => {
    const first = Object.keys(fieldErrors)[0];
    if (first) document.getElementById(`price-${first}`)?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    for (const key of ['tanggal', 'harga_per_satuan', 'qty_beli'] as FieldKey[]) {
      const message = validateField(key, values[key]);
      if (message) nextErrors[key] = message;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        tanggal: values.tanggal,
        harga_per_satuan: Number(values.harga_per_satuan),
        qty_beli: Number(values.qty_beli),
      };
      if (!material) throw new Error('Bahan baku belum dipilih.');
      const result = price
        ? await updateMaterialPrice(price.id, payload)
        : await createMaterialPrice(material.id, payload);
      onSaved(result, price ? 'edit' : 'create');
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      if (fieldErrors.length > 0) {
        const mapped: Partial<Record<FieldKey, string>> = {};
        for (const item of fieldErrors) {
          if (item.field in values) mapped[item.field as FieldKey] = item.message;
        }
        setErrors(mapped);
        focusFirstError(mapped);
      }
      setFormError(apiErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <InventoryDialog
      isOpen={isOpen}
      onClose={onClose}
      title={price ? 'Ubah Riwayat Harga' : `Catat Harga Beli${material ? ` — ${material.nama}` : ''}`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger-300 bg-danger-50 p-3 text-sm text-danger-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-700" aria-hidden="true" />
            <p>{formError}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            id="price-tanggal"
            type="date"
            label="Tanggal Nota"
            value={values.tanggal}
            onChange={(event) => setValues((prev) => ({ ...prev, tanggal: event.target.value }))}
            onBlur={() => setErrors((prev) => ({ ...prev, tanggal: validateField('tanggal', values.tanggal) }))}
            error={errors.tanggal}
            autoFocus
          />
          <Input
            id="price-harga_per_satuan"
            label="Harga / Satuan (Rp)"
            inputMode="decimal"
            value={values.harga_per_satuan}
            onChange={(event) => setValues((prev) => ({ ...prev, harga_per_satuan: event.target.value }))}
            onBlur={() =>
              setErrors((prev) => ({ ...prev, harga_per_satuan: validateField('harga_per_satuan', values.harga_per_satuan) }))
            }
            error={errors.harga_per_satuan}
          />
          <Input
            id="price-qty_beli"
            label="Qty Beli"
            inputMode="decimal"
            value={values.qty_beli}
            onChange={(event) => setValues((prev) => ({ ...prev, qty_beli: event.target.value }))}
            onBlur={() => setErrors((prev) => ({ ...prev, qty_beli: validateField('qty_beli', values.qty_beli) }))}
            error={errors.qty_beli}
          />
        </div>

        <p className="rounded-xl border border-canvas-200 bg-canvas-100 px-3 py-2 text-xs text-forest-800/85">
          WMA dihitung ulang dari seluruh riwayat beli setelah disimpan. Stok bahan bertambah sesuai qty beli.
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} disabled={isSubmitting}>
            {price ? 'Simpan Perubahan' : 'Simpan Harga Beli'}
          </Button>
        </div>
      </form>
    </InventoryDialog>
  );
}


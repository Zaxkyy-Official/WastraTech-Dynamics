import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import type { Product } from '../../types/api';
import {
  apiFieldErrors,
  apiErrorMessage,
  createProduct,
  updateProduct,
  type ProductInput,
} from '../../services/masterDataService';
import { InventoryDialog } from './InventoryDialog';
import { ProductPhotoField } from './ProductPhotoField';

export const PRODUCT_CATEGORIES = [
  'Kain Batik Tulis',
  'Seragam Instansi / ASN',
  'Selendang',
  'Tas Etnik',
] as const;

interface ProductFormDialogProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onSaved: (product: Product, mode: 'create' | 'edit') => void;
}

interface FormValues {
  kode_produk: string;
  nama: string;
  kategori: string;
  harga_katalog: string;
  satuan: string;
  stok_tersedia: string;
  imageUrl: string | null;
}

type FieldKey = keyof FormValues;

const NUMERIC_FIELDS: FieldKey[] = ['harga_katalog', 'stok_tersedia'];

const EMPTY_FORM: FormValues = {
  kode_produk: '',
  nama: '',
  kategori: PRODUCT_CATEGORIES[0],
  harga_katalog: '0',
  satuan: 'pcs',
  stok_tersedia: '0',
  imageUrl: null,
};

function valuesFrom(product: Product | null): FormValues {
  if (!product) return { ...EMPTY_FORM };
  return {
    kode_produk: product.kode_produk,
    nama: product.nama,
    kategori: product.kategori,
    harga_katalog: String(product.harga_katalog),
    satuan: product.satuan,
    stok_tersedia: String(product.stok_tersedia),
    imageUrl: product.image_url,
  };
}

export function validateProductField(key: FieldKey, raw: string): string | undefined {
  const value = raw.trim();
  if (NUMERIC_FIELDS.includes(key)) {
    if (!value) return 'Kolom ini wajib diisi.';
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return 'Nilai tidak boleh negatif.';
    return undefined;
  }
  if (key === 'kategori') {
    return (PRODUCT_CATEGORIES as readonly string[]).includes(value)
      ? undefined
      : 'Pilih salah satu dari 4 kategori tetap.';
  }
  if (!value) return 'Kolom ini wajib diisi.';
  if (key === 'kode_produk' && (value.length < 2 || value.length > 40)) {
    return 'Kode produk harus 2–40 karakter.';
  }
  if (key === 'nama' && (value.length < 2 || value.length > 160)) {
    return 'Nama produk harus 2–160 karakter.';
  }
  return undefined;
}

export function ProductFormDialog({ isOpen, product, onClose, onSaved }: ProductFormDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setValues(valuesFrom(product));
    setErrors({});
    setFormError('');
  }, [isOpen, product]);

  const focusFirstError = (fieldErrors: Partial<Record<FieldKey, string>>) => {
    const first = Object.keys(fieldErrors)[0];
    if (first) document.getElementById(`product-${first}`)?.focus();
  };

  const handleChange = (key: FieldKey, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const blurField = (key: FieldKey) => {
    setErrors((prev) => ({ ...prev, [key]: validateProductField(key, String(values[key] ?? '')) }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    const requiredKeys: FieldKey[] = ['kode_produk', 'nama', 'kategori', 'harga_katalog', 'satuan', 'stok_tersedia'];
    for (const key of requiredKeys) {
      const message = validateProductField(key, String(values[key] ?? ''));
      if (message) nextErrors[key] = message;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    const payload: ProductInput = {
      kode_produk: values.kode_produk.trim(),
      nama: values.nama.trim(),
      kategori: values.kategori,
      harga_katalog: Number(values.harga_katalog),
      satuan: values.satuan.trim(),
      stok_tersedia: Number(values.stok_tersedia),
      image_url: values.imageUrl,
    };

    setIsSubmitting(true);
    try {
      const saved = product ? await updateProduct(product.id, payload) : await createProduct(payload);
      onSaved(saved, product ? 'edit' : 'create');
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
      title={product ? `Ubah Produk "${product.nama}"` : 'Tambah Produk Katalog'}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger-300 bg-danger-50 p-3 text-sm text-danger-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-700" aria-hidden="true" />
            <p>{formError}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            id="product-kode_produk"
            label="Kode Produk"
            placeholder="PRD-BTK-01"
            value={values.kode_produk}
            onChange={(event) => handleChange('kode_produk', event.target.value)}
            onBlur={() => blurField('kode_produk')}
            error={errors.kode_produk}
            autoFocus
          />
          <Input
            id="product-nama"
            label="Nama Produk"
            placeholder="Kain Batik Tulis Motif Kustom"
            value={values.nama}
            onChange={(event) => handleChange('nama', event.target.value)}
            onBlur={() => blurField('nama')}
            error={errors.nama}
          />
          <Select
            id="product-kategori"
            label="Kategori"
            value={values.kategori}
            onChange={(event) => handleChange('kategori', event.target.value)}
            error={errors.kategori}
          >
            {PRODUCT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </Select>
          <Input
            id="product-satuan"
            label="Satuan"
            placeholder="pcs"
            value={values.satuan}
            onChange={(event) => handleChange('satuan', event.target.value)}
            onBlur={() => blurField('satuan')}
            error={errors.satuan}
          />
          <Input
            id="product-harga_katalog"
            label="Harga Katalog (Rp)"
            inputMode="decimal"
            value={values.harga_katalog}
            onChange={(event) => handleChange('harga_katalog', event.target.value)}
            onBlur={() => blurField('harga_katalog')}
            error={errors.harga_katalog}
          />
          <Input
            id="product-stok_tersedia"
            label="Stok Tersedia"
            inputMode="decimal"
            value={values.stok_tersedia}
            onChange={(event) => handleChange('stok_tersedia', event.target.value)}
            onBlur={() => blurField('stok_tersedia')}
            error={errors.stok_tersedia}
          />
        </div>

        <ProductPhotoField
          imageUrl={values.imageUrl}
          productName={values.nama || 'produk baru'}
          isDisabled={isSubmitting}
          onChange={(nextUrl) => setValues((prev) => ({ ...prev, imageUrl: nextUrl }))}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} disabled={isSubmitting}>
            {product ? 'Simpan Perubahan' : 'Simpan Produk'}
          </Button>
        </div>
      </form>
    </InventoryDialog>
  );
}


import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { InventoryDialog } from './InventoryDialog';
import {
  apiFieldErrors,
  apiErrorMessage,
  createMaterial,
  updateMaterial,
  type Material,
  type MaterialInput,
} from '../../services/masterDataService';

interface MaterialFormDialogProps {
  isOpen: boolean;
  material: Material | null;
  onClose: () => void;
  onSaved: (material: Material, mode: 'create' | 'edit') => void;
}

interface FormValues {
  kode_bahan: string;
  nama: string;
  kategori_bahan: string;
  satuan: string;
  stok_saat_ini: string;
  stok_minimum: string;
  harga_rata_rata_tertimbang: string;
}

type FieldKey = keyof FormValues;

const EMPTY_FORM: FormValues = {
  kode_bahan: '',
  nama: '',
  kategori_bahan: '',
  satuan: '',
  stok_saat_ini: '0',
  stok_minimum: '0',
  harga_rata_rata_tertimbang: '0',
};

const NUMERIC_FIELDS: FieldKey[] = ['stok_saat_ini', 'stok_minimum', 'harga_rata_rata_tertimbang'];

function valuesFrom(material: Material | null): FormValues {
  if (!material) return { ...EMPTY_FORM };
  return {
    kode_bahan: material.kode_bahan,
    nama: material.nama,
    kategori_bahan: material.kategori_bahan,
    satuan: material.satuan,
    stok_saat_ini: String(material.stok_saat_ini),
    stok_minimum: String(material.stok_minimum),
    harga_rata_rata_tertimbang: String(material.harga_rata_rata_tertimbang),
  };
}

function validateField(key: FieldKey, raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return `Kolom ${key.replace(/_/g, ' ')} wajib diisi.`;
  if (key === 'kode_bahan' && (value.length < 2 || value.length > 40)) {
    return 'Kode bahan harus 2–40 karakter.';
  }
  if (key === 'nama' && (value.length < 2 || value.length > 160)) {
    return 'Nama bahan harus 2–160 karakter.';
  }
  if (NUMERIC_FIELDS.includes(key)) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return 'Nilai tidak boleh negatif.';
  }
  return undefined;
}

export function MaterialFormDialog({ isOpen, material, onClose, onSaved }: MaterialFormDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setValues(valuesFrom(material));
    setErrors({});
    setFormError('');
  }, [isOpen, material]);

  const focusFirstError = (fieldErrors: Partial<Record<FieldKey, string>>) => {
    const first = Object.keys(fieldErrors)[0];
    if (first) document.getElementById(`material-${first}`)?.focus();
  };

  const handleChange = (key: FieldKey, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleBlur = (key: FieldKey) => {
    setErrors((prev) => ({ ...prev, [key]: validateField(key, values[key]) }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    for (const key of Object.keys(values) as FieldKey[]) {
      const message = validateField(key, values[key]);
      if (message) nextErrors[key] = message;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    const payload: MaterialInput = {
      kode_bahan: values.kode_bahan.trim(),
      nama: values.nama.trim(),
      kategori_bahan: values.kategori_bahan.trim(),
      satuan: values.satuan.trim(),
      stok_saat_ini: Number(values.stok_saat_ini),
      stok_minimum: Number(values.stok_minimum),
      harga_rata_rata_tertimbang: Number(values.harga_rata_rata_tertimbang),
    };

    setIsSubmitting(true);
    try {
      const saved = material
        ? await updateMaterial(material.id, payload)
        : await createMaterial(payload);
      onSaved(saved, material ? 'edit' : 'create');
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

  const fields: Array<{ key: FieldKey; label: string; placeholder?: string }> = [
    { key: 'kode_bahan', label: 'Kode Bahan', placeholder: 'BHN-MORI-001' },
    { key: 'nama', label: 'Nama Bahan', placeholder: 'Kain Mori Primissima' },
    { key: 'kategori_bahan', label: 'Kategori Bahan', placeholder: 'kain_mori' },
    { key: 'satuan', label: 'Satuan', placeholder: 'meter' },
    { key: 'stok_saat_ini', label: 'Stok Saat Ini' },
    { key: 'stok_minimum', label: 'Stok Minimum' },
    { key: 'harga_rata_rata_tertimbang', label: 'WMA Awal (Rp)' },
  ];

  return (
    <InventoryDialog
      isOpen={isOpen}
      onClose={onClose}
      title={material ? `Ubah Bahan "${material.nama}"` : 'Tambah Bahan Baku'}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger-300 bg-danger-50 p-3 text-sm text-danger-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-700" aria-hidden="true" />
            <p>{formError}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <Input
              key={field.key}
              id={`material-${field.key}`}
              label={field.label}
              placeholder={field.placeholder}
              value={values[field.key]}
              inputMode={NUMERIC_FIELDS.includes(field.key) ? 'decimal' : undefined}
              onChange={(event) => handleChange(field.key, event.target.value)}
              onBlur={() => handleBlur(field.key)}
              error={errors[field.key]}
              autoFocus={field.key === 'kode_bahan'}
            />
          ))}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} disabled={isSubmitting}>
            {material ? 'Simpan Perubahan' : 'Simpan Bahan'}
          </Button>
        </div>
      </form>
    </InventoryDialog>
  );
}


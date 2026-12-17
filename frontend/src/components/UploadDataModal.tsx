import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useToast } from '../hooks/useToast';
import { describeError } from '../lib/errors';
import { isApiError } from '../services/apiClient';
import type { DataOrigin, ImportPreview, ImportResult } from '../features/dashboard/dashboardTypes';
import { IMPORT_LIMITS, fileExtension } from '../features/dashboard/dashboardTypes';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Select } from './ui/Input';

interface UploadDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultOrigin: DataOrigin;
  onImport: (file: File, origin: DataOrigin) => Promise<ImportResult>;
}

interface InlineError {
  title: string;
  message: string;
  recovery: string;
}

function parseCsvMatrix(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').filter((line) => line.trim() !== '');
  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current);
    return cells.map((cell) => cell.trim());
  });
}

async function buildImportPreview(file: File): Promise<ImportPreview> {
  const ext = fileExtension(file.name);
  let matrix: string[][];
  if (ext === '.csv') {
    matrix = parseCsvMatrix(await file.text());
  } else {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheetName = workbook.SheetNames[0];
    const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
    const raw = sheet
      ? (XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' }) as unknown[][])
      : [];
    matrix = raw.map((row) => row.map((cell) => String(cell ?? '').trim()));
  }

  const headers = (matrix[0] || []).map((cell) => String(cell));
  const dataRows = matrix
    .slice(1)
    .filter((row) => row.some((cell) => String(cell).trim() !== ''));
  const rows = dataRows
    .slice(0, 3)
    .map((row) => headers.map((_, idx) => String(row[idx] ?? '')));
  const lowerHeaders = headers.map((header) => header.toLowerCase().trim());
  const missingRequired = IMPORT_LIMITS.requiredColumns.filter(
    (column) => !lowerHeaders.includes(column)
  );
  return { headers, rows, totalRows: dataRows.length, missingRequired };
}

function describeImportError(error: unknown): InlineError {
  const apiErr = isApiError(error) ? error : null;
  const status = apiErr?.status;
  const code =
    status === 413
      ? 'FILE_TOO_LARGE'
      : status === 415
        ? 'UNSUPPORTED_MEDIA_TYPE'
        : status === 422 || status === 400
          ? 'VALIDATION_ERROR'
          : apiErr?.code || 'INTERNAL_ERROR';
  const base = describeError(code);
  return {
    title: base.title,
    message: apiErr?.message || base.message,
    recovery: base.recovery,
  };
}

export function UploadDataModal({
  isOpen,
  onClose,
  defaultOrigin,
  onImport,
}: UploadDataModalProps) {
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [origin, setOrigin] = useState<DataOrigin>(defaultOrigin);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<InlineError | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setOrigin(defaultOrigin);
    setFile(null);
    setPreview(null);
    setError(null);
    setIsPreviewing(false);
    setIsImporting(false);
  }, [isOpen, defaultOrigin]);

  const handleFileChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] || null;
    setFile(selected);
    setPreview(null);
    setError(null);
    if (!selected) return;

    const ext = fileExtension(selected.name);
    const allowed = IMPORT_LIMITS.allowedExtensions as readonly string[];
    if (!allowed.includes(ext)) {
      const base = describeError('UNSUPPORTED_MEDIA_TYPE');
      setError({ title: base.title, message: base.message, recovery: base.recovery });
      return;
    }
    if (selected.size > IMPORT_LIMITS.maxBytes) {
      const base = describeError('FILE_TOO_LARGE');
      setError({ title: base.title, message: base.message, recovery: base.recovery });
      return;
    }

    setIsPreviewing(true);
    try {
      const result = await buildImportPreview(selected);
      if (result.totalRows > IMPORT_LIMITS.maxRows) {
        setError({
          title: 'Baris melebihi batas',
          message: `Berkas berisi ${result.totalRows.toLocaleString('id-ID')} baris, melebihi batas ${IMPORT_LIMITS.maxRows.toLocaleString('id-ID')} baris.`,
          recovery: 'Pecah berkas menjadi beberapa bagian, lalu impor satu per satu.',
        });
      } else if (result.headers.length > IMPORT_LIMITS.maxColumns) {
        setError({
          title: 'Kolom melebihi batas',
          message: `Berkas memiliki ${result.headers.length} kolom, melebihi batas ${IMPORT_LIMITS.maxColumns} kolom.`,
          recovery: 'Hapus kolom yang tidak diperlukan, lalu unggah ulang.',
        });
      }
      setPreview(result);
    } catch {
      setError({
        title: 'Berkas tidak dapat dibaca',
        message: 'Isi berkas tidak dapat dibaca sebagai tabel Excel/CSV.',
        recovery: 'Pastikan berkas .xlsx/.xls/.csv tidak rusak, lalu unggah ulang.',
      });
    } finally {
      setIsPreviewing(false);
    }
  }, []);

  const canImport = useMemo(
    () =>
      Boolean(file) &&
      Boolean(preview) &&
      (preview?.missingRequired.length || 0) === 0 &&
      !isImporting,
    [file, preview, isImporting]
  );

  const handleImport = useCallback(async () => {
    if (!file) return;
    setIsImporting(true);
    setError(null);
    try {
      const result = await onImport(file, origin);
      showToast(
        `Impor selesai: ${result.inserted_rows} masuk, ${result.skipped_rows} dilewati, ${result.dropped_sensitive_fields} kolom sensitif dibuang.`,
        'success',
        6000
      );
      onClose();
    } catch (err) {
      setError(describeImportError(err));
    } finally {
      setIsImporting(false);
    }
  }, [file, origin, onImport, onClose, showToast]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Impor Data Transaksi" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-forest-800">
          Unggah berkas pembukuan untuk menambah transaksi secara massal. Berkas diperiksa
          sebelum diimpor agar salah format kolom terdeteksi lebih awal.
        </p>

        <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-3.5">
          <p className="text-xs font-semibold text-forest-900">Ketentuan berkas</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-forest-800/85">
            <li>Format .xlsx, .xls, atau .csv; ukuran maksimal 5 MB; 1 sheet.</li>
            <li>Maksimal 10.000 baris dan 30 kolom per berkas.</li>
            <li>
              Kolom wajib: <code className="font-mono">tanggal</code> dan{' '}
              <code className="font-mono">total</code>.
            </li>
            <li>
              Kolom identitas (NIK, no HP, alamat) dibuang otomatis dan tidak masuk audit.
            </li>
          </ul>
          <a
            href="/template-impor-transaksi.xlsx"
            download
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-soga-600/60 bg-white px-3 py-2 text-xs font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh Template
          </a>
        </div>

        <Select
          id="impor-origin"
          label="Asal data"
          value={origin}
          onChange={(event) => setOrigin(event.target.value as DataOrigin)}
        >
          <option value="ASLI">ASLI (data nyata)</option>
          <option value="SINTETIS">SINTETIS (data uji)</option>
        </Select>

        <div className="space-y-2">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Pilih berkas impor"
          />
          <Button
            variant="outline"
            onClick={() => inputRef.current?.click()}
            isLoading={isPreviewing}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Pilih Berkas Excel/CSV</span>
          </Button>
          {file ? (
            <p className="flex items-center gap-2 rounded-lg bg-sage-200/40 px-3 py-2 text-xs font-medium text-forest-900">
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{file.name}</span>
              <span className="tabular-nums text-forest-800/70">
                ({(file.size / (1024 * 1024)).toFixed(2)} MB)
              </span>
            </p>
          ) : null}
        </div>
        {preview && preview.headers.length > 0 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-forest-900">Pratinjau 3 baris pertama</p>
              <span className="text-xs tabular-nums text-forest-800/80">
                {preview.totalRows.toLocaleString('id-ID')} baris terbaca
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-canvas-200">
              <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                <thead className="bg-canvas-100">
                  <tr>
                    {preview.headers.slice(0, 6).map((header, idx) => (
                      <th
                        key={`${header}-${idx}`}
                        className="px-2.5 py-2 font-semibold text-forest-900"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="border-t border-canvas-200">
                      {preview.headers.slice(0, 6).map((_, cellIndex) => (
                        <td
                          key={cellIndex}
                          className="px-2.5 py-1.5 tabular-nums text-forest-800"
                        >
                          {row[cellIndex] || '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.missingRequired.length > 0 ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-warning-400 bg-warning-50 px-3 py-2 text-xs font-medium text-warning-900"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Kolom wajib belum terdeteksi: {preview.missingRequired.join(', ')}.
                  Tombol Impor dinonaktifkan sampai kolom tersebut ada.
                </span>
              </p>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="rounded-xl border border-danger-300 bg-danger-50 p-3.5">
            <p className="text-sm font-semibold text-danger-800">{error.title}</p>
            <p className="mt-1 text-xs text-forest-800">{error.message}</p>
            <p className="mt-1.5 text-xs text-forest-800/85">{error.recovery}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-canvas-200 pt-3">
          <Button variant="ghost" onClick={onClose} disabled={isImporting}>
            Batal
          </Button>
          <Button
            variant="primary"
            onClick={handleImport}
            isLoading={isImporting}
            disabled={!canImport}
          >
            Impor
          </Button>
        </div>

      </div>

    </Modal>
  );
}


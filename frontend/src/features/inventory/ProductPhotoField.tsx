import { useEffect, useRef, useState } from 'react';
import { ImageOff, ImagePlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { describeError } from '../../lib/errors';
import { apiErrorMessage, uploadProductImage } from '../../services/masterDataService';
import { resolveProductImageUrl } from '../../services/posService';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';

const MAX_BYTES = 3 * 1024 * 1024;
const ACCEPTED_TYPES = 'image/jpeg,image/png,image/webp';

interface ProductPhotoFieldProps {
  imageUrl: string | null;
  productName: string;
  isDisabled?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  onChange: (imageUrl: string | null) => void;
}

/** Upload/ganti/hapus foto produk (UC-M07/M11, AC-09) dengan batas & pesan §7.5. */
export function ProductPhotoField({
  imageUrl,
  productName,
  isDisabled = false,
  onUploadingChange,
  onChange,
}: ProductPhotoFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [useFallback, setUseFallback] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const resolvedSrc = resolveProductImageUrl(imageUrl);
  const showImage = Boolean(resolvedSrc) && !useFallback;
  const isBusy = isDisabled || isUploading;

  useEffect(() => {
    setUseFallback(false);
    setUploadError('');
  }, [imageUrl]);

  const handleFile = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    setUploadError('');
    if (file.size > MAX_BYTES) {
      setUploadError(describeError('FILE_TOO_LARGE').message);
      return;
    }
    setIsUploading(true);
    onUploadingChange?.(true);
    try {
      const uploaded = await uploadProductImage(file);
      setUseFallback(false);
      onChange(uploaded.image_url);
    } catch (error) {
      // 413/415/503 tampil ramah; foto lama tetap dipakai & produk tetap bisa disimpan.
      setUploadError(apiErrorMessage(error));
    } finally {
      setIsUploading(false);
      onUploadingChange?.(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-soga-400/60 bg-canvas-50 p-3">
      <p className="text-sm font-medium text-forest-900">Foto Produk</p>
      <div className="flex items-start gap-3">
        <div className="flex aspect-[4/3] w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-soga-400/60 bg-canvas-100">
          {showImage && resolvedSrc ? (
            <img
              src={resolvedSrc}
              alt={`Pratinjau foto ${productName}`}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setUseFallback(true)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 px-2 text-center">
              <ImageOff className="h-5 w-5 text-soga-600/80" aria-hidden="true" />
              <span className="text-[11px] font-medium text-forest-800/75">Belum ada foto</span>
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-forest-800/80">
            Format JPG, PNG, atau WEBP · maksimal 3 MB. Pratinjau tampil sebelum produk disimpan.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              id="product-image-input"
              type="file"
              accept={ACCEPTED_TYPES}
              className="sr-only"
              onChange={(event) => void handleFile(event.target.files?.[0])}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
              )}
              {imageUrl ? 'Ganti Foto' : 'Pilih Foto'}
            </Button>
            {imageUrl ? (
              <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => setConfirmRemove(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Hapus Foto
              </Button>
            ) : null}
          </div>
          {uploadError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-medium text-danger-700">
              <p>{uploadError}</p>
              <Button
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba Lagi
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDeleteDialog
        isOpen={confirmRemove}
        title="Hapus Foto Produk"
        objectLabel="foto produk"
        objectName={productName || 'ini'}
        consequence="Kartu katalog akan menampilkan placeholder Belum ada foto. File foto di penyimpanan dihapus setelah produk disimpan."
        confirmLabel="Ya, Hapus Foto"
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          setUseFallback(true);
          onChange(null);
        }}
      />
    </div>
  );
}

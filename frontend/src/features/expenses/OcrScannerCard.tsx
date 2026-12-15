import { useRef, type ChangeEvent } from 'react';
import { Camera, FileImage, Image as ImageIcon, Info, Loader2, Upload } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import type { AiStatus } from './useExpensesFeature';

interface OcrScannerCardProps {
  previewImageUrl: string;
  selectedFileName?: string;
  aiStatus: AiStatus;
  isScanning: boolean;
  onCameraChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onUploadChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRequestWebcam: () => void;
  onSample: () => void;
  onManual: () => void;
}

const AI_STATUS_META: Record<
  AiStatus,
  { label: string; variant: 'sage' | 'warning' | 'neutral' }
> = {
  online: { label: 'Layanan AI aktif', variant: 'sage' },
  offline: { label: 'Layanan AI tidak tersedia', variant: 'warning' },
  checking: { label: 'Memeriksa layanan AI…', variant: 'neutral' },
};

const FILE_INPUT_CLASS = 'sr-only h-0 w-0 overflow-hidden focus-visible:outline-none';

export function OcrScannerCard({
  previewImageUrl,
  selectedFileName = '',
  aiStatus,
  isScanning,
  onCameraChange,
  onUploadChange,
  onRequestWebcam,
  onSample,
  onManual,
}: OcrScannerCardProps) {
  const statusMeta = AI_STATUS_META[aiStatus];
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const openCamera = () => {
    if (isScanning) return;
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const canUseWebcam =
      window.isSecureContext &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      !isMobile;
    if (canUseWebcam) {
      onRequestWebcam();
      return;
    }
    cameraInputRef.current?.click();
  };
  const openUpload = () => {
    if (!isScanning) uploadInputRef.current?.click();
  };

  return (
    <Card className="lg:col-span-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-forest-900">Foto nota</h2>
        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
      </div>

      <div className="relative mt-4 flex w-full flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-soga-600/50 bg-canvas-50 px-4 py-8 text-center transition-colors hover:border-soga-900 hover:bg-canvas-100/80">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-soga-900/10 text-soga-900">
          <Camera className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm font-bold text-forest-900">
          {isScanning ? 'Memproses OCR...' : 'Ambil foto nota atau unggah berkas'}
        </p>
        <p className="mt-1 max-w-xs text-xs text-forest-800/75">
          Format JPG, PNG, atau WEBP • maks. 5 MB. Di desktop (localhost/HTTPS) tombol Ambil Foto
          membuka webcam; di ponsel membuka kamera belakang.
        </p>
        {isScanning ? (
          <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-soga-900">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Memproses OCR...</span>
          </span>
        ) : null}
      </div>

      <input
        ref={cameraInputRef}
        id="ocr-camera-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={onCameraChange}
        aria-label="Ambil foto nota dengan kamera belakang"
        className={FILE_INPUT_CLASS}
      />
      <input
        ref={uploadInputRef}
        id="ocr-upload-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onUploadChange}
        aria-label="Unggah berkas foto nota"
        className={FILE_INPUT_CLASS}
      />

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={openCamera}
          disabled={isScanning}
          aria-controls="ocr-camera-input"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-soga-600/60 bg-canvas-50 px-3.5 py-2 text-sm font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          <span>Ambil Foto</span>
        </button>
        <button
          type="button"
          onClick={openUpload}
          disabled={isScanning}
          aria-controls="ocr-upload-input"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-forest-900 bg-forest-900 px-3.5 py-2 text-sm font-semibold text-canvas-50 transition-colors hover:bg-forest-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Unggah Berkas</span>
        </button>
        <button
          type="button"
          onClick={onSample}
          disabled={isScanning}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-soga-600/60 bg-canvas-50 px-3.5 py-2 text-sm font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <FileImage className="h-4 w-4" aria-hidden="true" />
          <span>Nota Contoh</span>
        </button>
        <button
          type="button"
          onClick={onManual}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-soga-600/60 bg-canvas-50 px-3.5 py-2 text-sm font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
          <span>Input Manual</span>
        </button>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-soga-400/50 bg-canvas-100 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-forest-900">Pratinjau nota</p>
          {selectedFileName ? (
            <span className="max-w-44 truncate rounded bg-white px-2 py-0.5 text-[11px] font-medium text-forest-800">
              {selectedFileName}
            </span>
          ) : null}
        </div>
        {previewImageUrl ? (
          <img
            src={previewImageUrl}
            alt="Pratinjau nota belanja bahan batik"
            className="max-h-48 w-full rounded-lg bg-white object-contain"
          />
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-soga-400/60 bg-white/70 px-4 py-6 text-center text-xs text-forest-800/70">
            <ImageIcon className="mb-1.5 h-5 w-5 text-soga-700/70" aria-hidden="true" />
            <span>Belum ada gambar nota terpilih.</span>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-soga-400/50 bg-canvas-100/70 p-4 text-xs leading-relaxed text-forest-800">
        <p className="flex items-center gap-1.5 font-semibold text-soga-900">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Tips foto nota:</span>
        </p>
        <p className="mt-1">
          Letakkan nota di tempat datar dan terang, pastikan angka harga tidak terlipat. Jika
          layanan AI nonaktif, Anda tetap dapat mengisi manual atau memakai draf yang disiapkan.
        </p>
      </div>
    </Card>
  );
}

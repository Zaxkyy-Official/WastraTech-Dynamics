import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';

interface WebcamCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallback: () => void;
}

type CameraStatus = 'idle' | 'starting' | 'ready' | 'error';

const ERROR_MESSAGE =
  'Kamera tidak dapat diakses. Izinkan akses kamera pada browser (ikon kamera di address bar), lalu coba lagi. Kamera hanya tersedia via localhost atau HTTPS.';

export function WebcamCaptureModal({
  isOpen,
  onClose,
  onCapture,
  onFallback,
}: WebcamCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [message, setMessage] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setStatus('idle');
      setMessage('');
      return undefined;
    }

    let cancelled = false;
    setStatus('starting');
    setMessage('');

    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setMessage(ERROR_MESSAGE);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // autoplay dapat ditolak; pengguna tetap bisa menekan tombol ambil gambar
          }
        }
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setStatus('error');
          setMessage(ERROR_MESSAGE);
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, stopStream]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight || isCapturing) return;
    setIsCapturing(true);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setIsCapturing(false);
      setStatus('error');
      setMessage(ERROR_MESSAGE);
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        setIsCapturing(false);
        if (!blob) {
          setStatus('error');
          setMessage('Gagal mengambil gambar dari kamera. Coba lagi.');
          return;
        }
        const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
        const file = new File([blob], `webcam-nota-${stamp}.jpg`, { type: 'image/jpeg' });
        stopStream();
        onCapture(file);
        onClose();
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Ambil Foto Nota (Webcam)"
      maxWidth="max-w-2xl"
    >
      <div className="space-y-3">
        <div className="relative overflow-hidden rounded-xl border border-soga-400/60 bg-forest-900">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            aria-label="Pratinjau kamera untuk memfoto nota"
            className="aspect-video w-full object-contain"
          />
          {status === 'starting' ? (
            <div className="absolute inset-0 flex items-center justify-center bg-forest-900/70 text-canvas-50">
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Menyalakan kamera...</span>
              </span>
            </div>
          ) : null}
          {status === 'error' ? (
            <div className="absolute inset-0 flex items-center justify-center bg-forest-900/80 p-4 text-center text-sm text-canvas-50">
              <p>{message}</p>
            </div>
          ) : null}
        </div>

        <p className="text-xs leading-relaxed text-forest-800/80">
          Arahkan kamera ke seluruh bagian nota sampai angka harga terlihat jelas, lalu tekan
          “Ambil Gambar”. Gambar akan diproses OCR seperti foto biasa.
        </p>

        {status === 'error' ? (
          <p role="alert" className="text-xs font-medium text-danger-700">
            {message}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={handleClose}>
            Batal
          </Button>
          {status === 'error' ? (
            <Button variant="secondary" onClick={onFallback}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Pilih Berkas</span>
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={handleCapture}
              disabled={status !== 'ready' || isCapturing}
              isLoading={isCapturing}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Ambil Gambar</span>
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

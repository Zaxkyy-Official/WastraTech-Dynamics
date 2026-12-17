import { BatikDarkBackdrop } from '../../components/ui/BatikOrnaments';

/** Panel identitas pada kartu login. */
export function LoginBrandPanel() {
  return (
    <div className="relative overflow-hidden bg-forest-900 p-6 text-canvas-50 sm:p-8 md:col-span-5">
      <BatikDarkBackdrop />
      <div className="relative z-10 flex h-full flex-col justify-between gap-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-soga-600/50 bg-forest-800 p-1.5">
              <img
                src="/assets/logo_azrya_batik.png"
                alt="Logo Azrya Batik"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <p className="font-display text-lg font-bold tracking-wider">AZRYA BATIK</p>
              <p className="text-xs text-soga-400">Probolinggo</p>
            </div>
          </div>

          <h1 className="font-display mt-6 text-2xl font-bold leading-snug text-canvas-50 md:mt-8">
            Masuk ke ruang kerja
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-sage-200/90">
            Menu yang tampil menyesuaikan peran Anda, Pemilik atau Kasir.
          </p>
        </div>
      </div>
    </div>
  );
}

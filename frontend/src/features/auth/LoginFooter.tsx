import { Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes/routeConfig';

const WHATSAPP_NUMBER = '0897-7488-528';
const COPYRIGHT_TEXT = '© 2026 Azrya Batik Probolinggo';

/** Footer mini halaman login mandiri (bukan footer gelap milik `AppShell`). */
export function LoginFooter() {
  return (
    <footer className="px-6 py-4 text-xs text-forest-800/75">
      <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-1.5 sm:flex-row">
        <p>{COPYRIGHT_TEXT}</p>
        <p className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <Link
            to={`/${ROUTES.GUIDE}`}
            className="font-semibold text-soga-900 underline underline-offset-2 hover:text-soga-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
          >
            Panduan Pengguna
          </Link>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-soga-700" aria-hidden="true" />
            WhatsApp {WHATSAPP_NUMBER}
          </span>
        </p>
      </div>
    </footer>
  );
}

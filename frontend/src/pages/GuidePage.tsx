import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  Camera,
  CheckCircle2,
  LayoutDashboard,
  LogIn,
  Receipt,
  ShieldCheck,
  Sun,
  UsersRound,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../hooks/useAuth';
import { describeError, type ExtendedErrorCode } from '../lib/errors';
import { ROUTES } from '../routes/routeConfig';

const FLOWS = [
  {
    icon: LogIn,
    title: '1. Masuk & sesi',
    badge: 'Semua peran',
    points: [
      'Buka /login, isi email terdaftar dan kata sandi (6–128 karakter).',
      'Sistem mengarahkan otomatis: Pemilik ke Laporan, Kasir ke Kasir.',
      'Sesi disimpan pada cookie HttpOnly; tidak ada token di browser storage.',
      'Sesi berakhir otomatis setelah 12 jam. Setelah itu masuk kembali.',
    ],
  },
  {
    icon: Receipt,
    title: '2. Kasir & Nota Belanja',
    badge: 'Kasir, Pemilik',
    points: [
      'Kasir: pilih tipe pelanggan, tambah produk, simpan transaksi.',
      'Nota Belanja: foto nota di tempat terang, periksa baris kuning, lalu simpan.',
      'Angka total, HPP, dan margin dihitung server setelah transaksi tersimpan.',
      'Struk dapat dicetak ulang dari riwayat transaksi.',
    ],
  },
  {
    icon: Calculator,
    title: '3. Kalkulator HPP',
    badge: 'Khusus Pemilik',
    points: [
      'Pilih resep, lalu isi bahan, tenaga kerja, dan overhead.',
      'HPP per lembar dan harga saran muncul otomatis beserta margin.',
      'Harga di bawah HPP diberi tanda merah sebelum disimpan.',
    ],
  },
  {
    icon: LayoutDashboard,
    title: '4. Laporan & AI',
    badge: 'Khusus Pemilik',
    points: [
      'Ringkasan omzet, HPP, laba kotor, dan laba bersih per periode.',
      'Tren dan produk terlaris membantu menentukan stok berikutnya.',
      'Ringkasan AI tetap tersedia sebagai cadangan saat kuota habis.',
    ],
  },
] as const;

const ERROR_CODES: ReadonlyArray<{ code: ExtendedErrorCode; label: string }> = [
  { code: 'UNAUTHORIZED', label: 'E-SESSION' },
  { code: 'FORBIDDEN', label: 'E-FORBIDDEN' },
  { code: 'RATE_LIMITED', label: 'E-LIMIT' },
  { code: 'NETWORK_ERROR', label: 'E-OFFLINE' },
  { code: 'INTERNAL_ERROR', label: 'E-SERVER' },
  { code: 'VALIDATION_ERROR', label: 'E-VALID' },
];

const SENSITIVE_POLICY = [
  'Tidak ada PII pelanggan: nama pembeli disimpan anonim, tanpa nomor telepon atau alamat.',
  'Tidak ada PIN, nomor rekening, atau data pembayaran sensitif di sistem.',
  'Kolom sensitif pada impor XLSX dibuang otomatis sebelum data masuk.',
  'Kredensial sesi tidak pernah ditulis ke localStorage atau sessionStorage.',
  'Semua angka seperti total, HPP, dan margin dihitung di server, bukan di browser.',
];


export function GuidePage() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const homePath = user?.role === 'cashier' ? `/${ROUTES.POS}` : `/${ROUTES.DASHBOARD}`;
  const homeLabel = user?.role === 'cashier' ? 'Kembali ke Kasir' : 'Kembali ke Laporan';

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Panduan Pengguna"
        description="Alur kerja, arti kode error, dan kebijakan data Azrya Batik. Halaman ini terbuka tanpa login, jadi aman dibagikan ke staf baru."
        action={
          <Button
            variant="primary"
            onClick={() => navigate(isAuthenticated ? homePath : `/${ROUTES.LOGIN}`)}
          >
            {isAuthenticated ? homeLabel : 'Masuk ke Workspace'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      />

      <section aria-labelledby="panduan-cepat" className="space-y-4">
        <h2 id="panduan-cepat" className="font-display text-xl font-semibold text-forest-900">
          Panduan cepat harian
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="border-soga-600/30 bg-canvas-100/70">
            <CardHeader
              icon={<Camera className="h-5 w-5" aria-hidden="true" />}
              title="Cara memotret nota"
              description="Tips agar pembacaan OCR nota belanja lebih akurat."
            />
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-forest-800">
              <li className="flex items-start gap-2.5">
                <Sun className="mt-0.5 h-4 w-4 shrink-0 text-soga-700" aria-hidden="true" />
                <span>
                  Letakkan nota di permukaan datar dengan cahaya terang tanpa bayangan tangan.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" aria-hidden="true" />
                <span>Pastikan tepi kertas lurus dan kolom harga tidak terlipat.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" aria-hidden="true" />
                <span>
                  Jika muncul tanda kuning <strong>Perlu dicek</strong>, periksa ulang angkanya
                  sebelum menyimpan.
                </span>
              </li>
            </ul>
          </Card>

          <Card>
            <CardHeader
              icon={<UsersRound className="h-5 w-5" aria-hidden="true" />}
              title="Siapa memakai menu apa"
              description="Pembagian akses menu berdasarkan peran akun."
            />
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-forest-800">
              <p>
                <strong>Kasir:</strong> menu <em>Kasir</em> untuk mencatat penjualan B2G/B2B/B2C,
                dan menu <em>Nota Belanja</em> untuk memotret nota mori atau malam.
              </p>
              <p>
                <strong>Pemilik:</strong> menu <em>Kalkulator HPP</em> untuk mengecek harga
                terendah saat negosiasi, dan menu <em>Laporan</em> untuk laba rugi dan stok.
              </p>
            </div>
          </Card>
        </div>
      </section>

      <section aria-labelledby="panduan-alur" className="space-y-4">
        <h2 id="panduan-alur" className="font-display text-xl font-semibold text-forest-900">
          Empat alur utama
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {FLOWS.map((flow) => {
            const Icon = flow.icon;
            return (
              <Card key={flow.title}>
                <CardHeader
                  icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                  title={flow.title}
                  action={
                    <Badge variant={flow.badge === 'Khusus Pemilik' ? 'soga' : 'neutral'}>
                      {flow.badge}
                    </Badge>
                  }
                />
                <ol className="mt-3 space-y-2 text-sm leading-relaxed text-forest-800">
                  {flow.points.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-soga-700"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ol>
              </Card>
            );
          })}
        </div>
      </section>


      <section aria-labelledby="panduan-error" className="space-y-4">
        <h2 id="panduan-error" className="font-display text-xl font-semibold text-forest-900">
          Arti kode error
        </h2>
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Ringkasan kode error, artinya, dan langkah pemulihan
              </caption>
              <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Kode
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Artinya
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Langkah Anda
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-200">
                {ERROR_CODES.map(({ code, label }) => {
                  const descriptor = describeError(code);
                  return (
                    <tr key={code}>
                      <th scope="row" className="px-4 py-3 align-top">
                        <Badge variant="neutral">{label}</Badge>
                        <p className="mt-1 text-[11px] text-forest-800/70">{code}</p>
                      </th>
                      <td className="px-4 py-3 align-top text-forest-800">
                        {descriptor.message}
                      </td>
                      <td className="px-4 py-3 align-top text-forest-800/80">
                        {descriptor.recovery}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section aria-labelledby="panduan-privasi">
        <Card className="border-sage-400/60 bg-canvas-100/60">
          <CardHeader
            icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
            title="Zero Sensitive Data"
            description="Kebijakan privasi yang berlaku di semua modul."
            action={<Badge variant="sage">Wajib</Badge>}
          />
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-forest-800">
            {SENSITIVE_POLICY.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sage-600"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-soga-600/30 bg-white p-4 shadow-soft">
        <p className="text-sm text-forest-800">
          Belum punya akses? Akun dibuat oleh Pemilik Azrya Batik, bukan pendaftaran mandiri.
        </p>
        <Button
          variant="primary"
          onClick={() => navigate(isAuthenticated ? homePath : `/${ROUTES.LOGIN}`)}
        >
          {isAuthenticated ? homeLabel : 'Masuk ke Workspace'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export default GuidePage;

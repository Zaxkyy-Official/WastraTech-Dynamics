import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Calculator,
  ChevronDown,
  CircleHelp,
  CreditCard,
  History,
  LayoutDashboard,
  Lightbulb,
  LogIn,
  ReceiptText,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { GUIDE_SECTIONS, QUICK_START, ROLE_LABEL, type GuideSection } from '../features/guide/guideContent';
import { BADGE_MEANINGS, FAQ_ITEMS, SAFETY_TIPS } from '../features/guide/guideReference';
import { useAuth } from '../hooks/useAuth';
import { ROUTES } from '../routes/routeConfig';
import type { UserRole } from '../types';

const SECTION_ICONS: Record<string, LucideIcon> = {
  masuk: LogIn,
  kasir: CreditCard,
  'riwayat-transaksi': History,
  'nota-belanja': ReceiptText,
  'master-data': Boxes,
  'kalkulator-hpp': Calculator,
  laporan: LayoutDashboard,
  'kelola-pengguna': UsersRound,
};

/** Tebalkan nama menu/tombol yang ditulis di antara **dua bintang**. */
function renderRich(text: string): ReactNode[] {
  return text
    .split('**')
    .map((part, index) => (index % 2 === 1 ? <strong key={index}>{part}</strong> : part));
}

function rolesLabel(roles: readonly UserRole[]): string {
  return roles.length === 1
    ? `Khusus ${ROLE_LABEL[roles[0]]}`
    : roles.map((role) => ROLE_LABEL[role]).join(' & ');
}

function sectionText(section: GuideSection): string {
  return [
    section.title,
    section.summary,
    ...section.steps.flatMap((step) => [step.text, step.result ?? '']),
    ...(section.glossary ?? []).flatMap((entry) => [entry.term, entry.meaning]),
    ...(section.tips ?? []),
    section.warning ?? '',
  ]
    .join(' ')
    .toLowerCase();
}

export function GuidePage() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const homePath = user?.role === 'cashier' ? `/${ROUTES.POS}` : `/${ROUTES.DASHBOARD}`;
  const homeLabel = user?.role === 'cashier' ? 'Kembali ke Kasir' : 'Kembali ke Laporan';

  const sections = useMemo(
    () => GUIDE_SECTIONS.filter((section) => !query || sectionText(section).includes(query)),
    [query]
  );
  const faqItems = useMemo(
    () =>
      FAQ_ITEMS.filter(
        (item) =>
          !query ||
          `${item.problem} ${item.cause} ${item.fix}`.toLowerCase().includes(query)
      ),
    [query]
  );

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Panduan Pengguna"
        description="Langkah praktis memakai Azrya Batik, mulai dari mencatat penjualan sampai membaca laporan. Halaman ini bisa dibuka tanpa masuk, jadi aman dibagikan ke staf baru."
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

      <Card className="border-soga-600/30 bg-canvas-100/70">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              id="guide-search"
              label="Cari topik panduan"
              placeholder="Contoh: nota, HPP, riwayat, reset sandi"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <p className="text-xs text-forest-800/75" role="status">
            {sections.length} dari {GUIDE_SECTIONS.length} topik ditampilkan.
          </p>
        </div>
        {sections.length > 0 ? (
          <nav aria-label="Daftar isi panduan" className="mt-4 flex flex-wrap gap-2">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="inline-flex min-h-9 items-center rounded-full border border-soga-600/40 bg-white px-3 py-1.5 text-xs font-semibold text-soga-900 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700"
              >
                {section.title}
              </a>
            ))}
          </nav>
        ) : null}
      </Card>

      <section aria-labelledby="panduan-cepat" className="space-y-4">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-soga-800" aria-hidden="true" />
          <h2 id="panduan-cepat" className="font-display text-xl font-semibold text-forest-900">
            Mulai cepat
          </h2>
        </div>
        <Card>
          <ol className="space-y-3">
            {QUICK_START.map((step, index) => (
              <li key={index} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-soga-900/10 font-sans text-xs font-bold tabular-nums text-soga-900"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm leading-relaxed text-forest-800">
                    {renderRich(step.text)}
                  </p>
                  {step.result ? (
                    <p className="text-xs leading-relaxed text-forest-800/75">
                      <span className="font-semibold text-sage-700">Hasil:</span>{' '}
                      {renderRich(step.result)}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </section>

      <section aria-labelledby="panduan-topik" className="space-y-3">
        <div className="flex items-center gap-2">
          <CircleHelp className="h-5 w-5 text-soga-800" aria-hidden="true" />
          <h2 id="panduan-topik" className="font-display text-xl font-semibold text-forest-900">
            Panduan fitur utama
          </h2>
        </div>

        {sections.length === 0 ? (
          <Card>
            <p className="text-sm text-forest-800">
              Tidak ada topik yang cocok dengan <strong>{search}</strong>. Coba kata lain seperti
              "nota", "HPP", atau "transaksi".
            </p>
          </Card>
        ) : null}

        {sections.map((section) => {
          const Icon = SECTION_ICONS[section.id] ?? CircleHelp;
          return (
            <Card
              key={section.id}
              id={section.id}
              padding="none"
              className="scroll-mt-24 overflow-hidden"
            >
              <details open>
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-soga-700 sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-soga-900/10 text-soga-900">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-display block text-base font-semibold text-forest-900">
                      {section.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-forest-800/75">
                      {section.summary}
                    </span>
                  </span>
                  <Badge variant={section.roles.length === 1 ? 'soga' : 'neutral'}>
                    {rolesLabel(section.roles)}
                  </Badge>
                  <ChevronDown className="h-4 w-4 shrink-0 text-soga-800" aria-hidden="true" />
                </summary>

                <div className="space-y-3 border-t border-canvas-200 px-4 py-4 sm:px-5">
                  <ol className="space-y-2.5">
                    {section.steps.map((step, index) => (
                      <li key={index} className="flex gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-soga-900/10 font-sans text-[11px] font-bold tabular-nums text-soga-900"
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm leading-relaxed text-forest-800">
                            {renderRich(step.text)}
                          </p>
                          {step.result ? (
                            <p className="text-xs leading-relaxed text-forest-800/75">
                              <span className="font-semibold text-sage-700">Hasil:</span>{' '}
                              {renderRich(step.result)}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>

                  {section.glossary ? (
                    <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-3 text-xs leading-relaxed text-forest-800">
                      <p className="font-semibold text-forest-900">Istilah di layar</p>
                      <ul className="mt-1.5 space-y-1">
                        {section.glossary.map((entry) => (
                          <li key={entry.term}>
                            <strong className="font-semibold text-forest-900">
                              {entry.term}:
                            </strong>{' '}
                            {entry.meaning}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {section.tips ? (
                    <div className="rounded-xl border border-sage-300 bg-sage-200/30 p-3 text-xs leading-relaxed text-forest-900">
                      <p className="font-semibold">Tips</p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4">
                        {section.tips.map((tip) => (
                          <li key={tip}>{renderRich(tip)}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {section.warning ? (
                    <div className="rounded-xl border border-warning-400 bg-warning-50 p-3 text-xs leading-relaxed text-warning-950">
                      <p className="font-semibold">Perhatikan</p>
                      <p className="mt-1">{renderRich(section.warning)}</p>
                    </div>
                  ) : null}
                </div>
              </details>
            </Card>
          );
        })}
      </section>

      <section aria-labelledby="panduan-status" className="space-y-4">
        <h2 id="panduan-status" className="font-display text-xl font-semibold text-forest-900">
          Arti label dan warna
        </h2>
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Arti label di layar dan tindakan yang perlu dilakukan pengguna
              </caption>
              <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
                <tr>
                  <th scope="col" className="px-4 py-3">Label</th>
                  <th scope="col" className="px-4 py-3">Artinya</th>
                  <th scope="col" className="px-4 py-3">Yang perlu Anda lakukan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-200">
                {BADGE_MEANINGS.map((item) => (
                  <tr key={item.label}>
                    <th scope="row" className="px-4 py-3 align-top">
                      <Badge variant={item.variant}>{item.label}</Badge>
                    </th>
                    <td className="px-4 py-3 align-top text-forest-800">{item.meaning}</td>
                    <td className="px-4 py-3 align-top text-forest-800/80">
                      {renderRich(item.action)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section aria-labelledby="panduan-tips" className="space-y-4">
        <h2 id="panduan-tips" className="font-display text-xl font-semibold text-forest-900">
          Tips & peringatan penting
        </h2>
        <Card className="border-warning-300 bg-warning-50/50">
          <ul className="space-y-2 text-sm leading-relaxed text-forest-900">
            {SAFETY_TIPS.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-600"
                />
                <span>{renderRich(tip)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section aria-labelledby="panduan-faq" className="space-y-4">
        <h2 id="panduan-faq" className="font-display text-xl font-semibold text-forest-900">
          Kendala umum
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {faqItems.map((item) => (
            <Card key={item.problem} padding="sm" className="space-y-2 text-sm">
              <p className="font-semibold text-forest-900">{renderRich(item.problem)}</p>
              <p className="text-xs leading-relaxed text-forest-800/80">
                <strong className="font-semibold text-forest-900">Penyebab:</strong>{' '}
                {renderRich(item.cause)}
              </p>
              <p className="rounded-lg bg-sage-200/30 px-3 py-2 text-xs leading-relaxed text-forest-900">
                <strong className="font-semibold">Cara mengatasi:</strong> {renderRich(item.fix)}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <Card className="border-soga-600/30 bg-canvas-100/70">
        <CardHeader
          icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
          title="Data pelanggan dijaga"
          description="Berlaku di semua menu."
        />
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-forest-800">
          <li>Nama pelanggan disimpan sebagai sebutan anonim: tanpa nomor HP, NIK, atau alamat.</li>
          <li>Tidak ada PIN, nomor rekening, atau data pembayaran yang disimpan di aplikasi.</li>
          <li>Seluruh angka penting (total, HPP, laba) dihitung di server agar konsisten di semua perangkat.</li>
        </ul>
      </Card>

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

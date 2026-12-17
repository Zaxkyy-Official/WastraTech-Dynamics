import { BookMarked, Database } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { TableSkeleton } from '../../components/ui/Skeleton';
import type { ExtendedErrorCode } from '../../lib/errors';
import { apiErrorCode } from '../../services/masterDataService';
import { useDictionary } from './useDictionary';

export function DictionaryTab() {
  const { data, isLoading, error, reload } = useDictionary();

  if (isLoading) return <TableSkeleton rows={6} />;
  if (error) return <ErrorState code={apiErrorCode(error) as ExtendedErrorCode} onRetry={reload} compact />;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <Card padding="md">
        <CardHeader
          icon={<Database className="h-5 w-5" aria-hidden="true" />}
          title="Kamus Data"
          description={`${data.db_engine} · ${data.db_client}`}
          action={<Badge variant="neutral">{data.tables.length} tabel</Badge>}
        />
        <div className="mt-3 space-y-1 text-xs leading-relaxed text-forest-800/85">
          <p>
            <strong className="font-semibold text-forest-900">Privasi:</strong> {data.kebijakan_privasi}
          </p>
          <p>
            <strong className="font-semibold text-forest-900">Formula HPP:</strong> {data.formula_hpp}
          </p>
          <p>
            <strong className="font-semibold text-forest-900">Provenance:</strong>{' '}
            {data.daftar_label_provenance.join(' · ')}
          </p>
        </div>
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Kamus tabel basis data</caption>
            <thead className="bg-canvas-100 text-[11px] uppercase tracking-wider text-forest-800">
              <tr>
                <th scope="col" className="px-4 py-3">Nama Tabel</th>
                <th scope="col" className="px-4 py-3">Deskripsi</th>
                <th scope="col" className="px-4 py-3">Provenance</th>
                <th scope="col" className="px-4 py-3 text-right">Jumlah Baris</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-canvas-200">
              {data.tables.map((table) => (
                <tr key={table.nama_tabel}>
                  <th scope="row" className="px-4 py-3 text-left align-top">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-forest-900">
                      <BookMarked className="h-3.5 w-3.5 text-soga-700" aria-hidden="true" />
                      {table.nama_tabel}
                    </span>
                  </th>
                  <td className="px-4 py-3 align-top text-forest-800/85">{table.deskripsi}</td>
                  <td className="px-4 py-3 align-top">
                    <Badge variant="neutral">{table.provenance}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right align-top tabular-nums">{table.jumlah_baris}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

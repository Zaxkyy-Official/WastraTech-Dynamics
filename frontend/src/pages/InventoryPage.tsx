import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../hooks/useAuth';
import { cn } from '../utils/cn';
import { DictionaryTab } from '../features/inventory/DictionaryTab';
import { MaterialsTab } from '../features/inventory/MaterialsTab';
import { PricesTab } from '../features/inventory/PricesTab';
import { ProductsTab } from '../features/inventory/ProductsTab';

type InventoryTabId = 'bahan' | 'produk' | 'harga' | 'kamus';

const TABS: ReadonlyArray<{ id: InventoryTabId; label: string }> = [
  { id: 'bahan', label: 'Bahan' },
  { id: 'produk', label: 'Produk' },
  { id: 'harga', label: 'Riwayat Harga' },
  { id: 'kamus', label: 'Kamus Data' },
];

function resolveInventoryTab(raw: string | null, hasMaterialId: boolean): InventoryTabId {
  const normalized = String(raw || '').trim().toLowerCase();
  if (normalized === 'prices' || normalized === 'harga') return 'harga';
  if (normalized === 'products' || normalized === 'produk') return 'produk';
  if (normalized === 'dictionary' || normalized === 'kamus') return 'kamus';
  if (normalized === 'materials' || normalized === 'bahan') return 'bahan';
  return hasMaterialId ? 'harga' : 'bahan';
}

export function InventoryPage() {
  const { role } = useAuth();
  const canWrite = role === 'owner';
  const [searchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const queryMaterialId = searchParams.get('material_id') || undefined;
  const [activeTab, setActiveTab] = useState<InventoryTabId>(() =>
    resolveInventoryTab(queryTab, Boolean(queryMaterialId))
  );

  useEffect(() => {
    if (queryTab || queryMaterialId) {
      setActiveTab(resolveInventoryTab(queryTab, Boolean(queryMaterialId)));
    }
  }, [queryTab, queryMaterialId]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Master & Kamus Data"
        description="Kelola bahan baku, produk katalog, riwayat harga WMA, dan kamus data dalam satu tempat."
        action={canWrite ? null : <Badge variant="neutral">Mode baca-saja</Badge>}
      />

      {canWrite ? null : (
        <Card padding="sm" className="flex items-start gap-2 border-soga-400/60 bg-canvas-100">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-soga-800" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-forest-800">
            Anda masuk sebagai <strong>Kasir</strong>. Data master hanya dapat dibaca; tombol tambah,
            ubah, hapus, catat harga, dan unggah foto hanya tersedia untuk Pemilik.
          </p>
        </Card>
      )}

      <div
        role="tablist"
        aria-label="Tab master dan kamus data"
        className="flex flex-wrap gap-2 border-b border-canvas-200 pb-2"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`inventory-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`inventory-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'min-h-11 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700',
                isActive
                  ? 'border-soga-600/50 bg-forest-900 text-canvas-50'
                  : 'border-soga-400/60 bg-white text-forest-800 hover:bg-canvas-100'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`inventory-panel-${activeTab}`}
        aria-labelledby={`inventory-tab-${activeTab}`}
        tabIndex={-1}
      >
        {activeTab === 'bahan' ? <MaterialsTab canWrite={canWrite} /> : null}
        {activeTab === 'produk' ? <ProductsTab canWrite={canWrite} /> : null}
        {activeTab === 'harga' ? (
          <PricesTab canWrite={canWrite} initialMaterialId={queryMaterialId} />
        ) : null}
        {activeTab === 'kamus' ? <DictionaryTab /> : null}
      </div>
    </div>
  );
}

export default InventoryPage;

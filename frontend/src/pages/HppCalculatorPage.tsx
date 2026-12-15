import { AlertTriangle, Calculator, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Input, NumberInput, Select } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { TableSkeleton } from '../components/ui/Skeleton';
import { HppAccordionSection } from '../features/hpp/HppAccordionSection';
import { HppConfirmDialog } from '../features/hpp/HppConfirmDialog';
import { HppSummaryCard } from '../features/hpp/HppSummaryCard';
import { useHppFeature } from '../features/hpp/useHppFeature';
import type { ExtendedErrorCode } from '../lib/errors';
import { hppErrorCode } from '../services/hppService';
import { cn } from '../utils/cn';
import { formatRupiah } from '../utils/formatters';

interface HppCalculatorPageProps {
  embedded?: boolean;
}

export function HppCalculatorPage({ embedded = false }: HppCalculatorPageProps) {
  const {
    recipes,
    products,
    materials,
    materialById,
    form,
    activeRecipe,
    editingRecipeId,
    result,
    calcError,
    calcAt,
    isCalculating,
    isLoading,
    loadError,
    isSaving,
    isDeleting,
    fieldErrors,
    saveError,
    conflictRecipeId,
    deleteTarget,
    unsavedPrompt,
    openSections,
    completeness,
    isDirty,
    zeroWmaItems,
    toggleSection,
    switchRecipe,
    startNewRecipe,
    updateField,
    updateItem,
    addItem,
    removeItem,
    handleManualRecalculate,
    handleSave,
    requestDelete,
    handleDelete,
    openConflictRecipe,
    stayHere,
    leaveWithoutSaving,
    setDeleteTarget,
    retryLoad,
  } = useHppFeature();

  const HeadingTag = embedded ? 'h2' : 'h1';
  const noRecipes = !isLoading && !loadError && recipes.length === 0 && !activeRecipe;

  return (
    <section className={cn(!embedded && 'mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8')}>
      <PageHeader
        as={HeadingTag}
        title="Kalkulator HPP"
        description="Hitung modal per lembar dan harga jual minimum. Angka HPP dihitung server agar konsisten dengan POS dan laporan."
        action={isDirty ? <Badge variant="warning">Belum disimpan</Badge> : null}
      />

      {isLoading ? (
        <TableSkeleton rows={6} />
      ) : loadError ? (
        <ErrorState
          code={hppErrorCode(loadError) as ExtendedErrorCode}
          onRetry={retryLoad}
          compact
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Card padding="sm" className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <Select
                id="hpp-recipe-select"
                label="Resep produk"
                value={editingRecipeId || ''}
                onChange={(event) => switchRecipe(event.target.value)}
                className="min-w-0 flex-1"
                disabled={isSaving}
              >
                {editingRecipeId === null ? <option value="">— Resep baru —</option> : null}
                {recipes.map((recipe) => (
                  <option key={recipe.id} value={recipe.id}>
                    {recipe.nama_resep} · {recipe.product_nama}
                  </option>
                ))}
              </Select>
              <Button
                variant="outline"
                size="sm"
                isLoading={isCalculating}
                onClick={() => void handleManualRecalculate()}
                className="shrink-0"
              >
                <Calculator className="h-4 w-4" aria-hidden="true" />
                <span>Hitung Ulang Manual</span>
              </Button>
            </Card>

            {saveError ? (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-danger-300 bg-danger-50 p-3 text-sm text-danger-900"
              >
                <span>{saveError}</span>
                {conflictRecipeId ? (
                  <Button variant="outline" size="sm" onClick={openConflictRecipe}>
                    Buka resep yang ada
                  </Button>
                ) : null}
              </div>
            ) : null}

            {noRecipes ? (
              <p className="rounded-xl border border-canvas-200 bg-canvas-100 p-3 text-xs text-forest-800">
                Belum ada resep HPP tersimpan. Isi form di bawah lalu simpan agar produk punya HPP riil.
              </p>
            ) : null}

            <HppAccordionSection
              id="hpp-section-bahan"
              step="1"
              title="Bahan & Produksi"
              description="Produk tujuan, nama resep, jumlah hasil per batch, dan komposisi bahan baku."
              isOpen={openSections.section1}
              onToggle={() => toggleSection('section1')}
              isComplete={completeness.section1}
              action={
                <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
                  Subtotal BB: {result ? formatRupiah(result.breakdown.bb) : '—'}
                </span>
              }
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Select
                  id="hpp-product_id"
                  label="Produk tujuan"
                  value={form.productId}
                  onChange={(event) => updateField('productId', event.target.value)}
                  error={fieldErrors.product_id}
                >
                  <option value="">Pilih produk</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.nama} ({product.kode_produk})
                    </option>
                  ))}
                </Select>
                <Input
                  id="hpp-nama_resep"
                  label="Nama Resep"
                  placeholder="Resep Batik Tulis 2,5 m"
                  value={form.namaResep}
                  onChange={(event) => updateField('namaResep', event.target.value)}
                  error={fieldErrors.nama_resep}
                />
                <Input
                  id="hpp-yield_qty"
                  type="number"
                  min="1"
                  step="1"
                  label="Jumlah Hasil (lembar/batch)"
                  value={form.yieldQty}
                  onChange={(event) => updateField('yieldQty', event.target.value)}
                  error={fieldErrors.yield_qty}
                />
              </div>


              <div className="space-y-3">
                {form.items.map((item, index) => {
                  const material = materialById.get(item.materialId);
                  const zeroWma = Boolean(material) && Number(material?.harga_rata_rata_tertimbang) === 0;
                  return (
                    <div
                      key={item.key}
                      className={cn(
                        'rounded-xl border p-3',
                        zeroWma ? 'border-warning-400 bg-warning-50/60' : 'border-canvas-200 bg-canvas-50/70'
                      )}
                    >
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                        <div className="col-span-2 sm:col-span-5">
                          <Select
                            id={`hpp-item-${index}-material_id`}
                            label={`Bahan ${index + 1}`}
                            value={item.materialId}
                            onChange={(event) => updateItem(index, 'materialId', event.target.value)}
                            error={fieldErrors[`items.${index}.material_id`]}
                          >
                            <option value="">Pilih bahan</option>
                            {materials.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.nama} · {formatRupiah(option.harga_rata_rata_tertimbang)}/{option.satuan}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor={`hpp-item-${index}-pemakaian_qty`} className="block text-sm font-medium text-forest-900">
                            Pakai {material ? `(${material.satuan})` : ''}
                          </label>
                          <NumberInput
                            id={`hpp-item-${index}-pemakaian_qty`}
                            allowDecimal
                            min="0"
                            step="0.1"
                            value={item.pemakaian}
                            onChange={(event) => updateItem(index, 'pemakaian', event.target.value)}
                            className="mt-1 min-h-11 w-full rounded-lg border border-soga-400/70 bg-white px-2 text-sm tabular-nums"
                          />
                          {fieldErrors[`items.${index}.pemakaian_qty`] ? (
                            <p role="alert" className="mt-1 text-xs font-medium text-danger-700">
                              {fieldErrors[`items.${index}.pemakaian_qty`]}
                            </p>
                          ) : null}
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor={`hpp-item-${index}-susut_persen`} className="block text-sm font-medium text-forest-900">
                            Susut (%)
                          </label>
                          <NumberInput
                            id={`hpp-item-${index}-susut_persen`}
                            allowDecimal
                            min="0"
                            max="99.99"
                            step="0.5"
                            value={item.susutPct}
                            onChange={(event) => updateItem(index, 'susutPct', event.target.value)}
                            className="mt-1 min-h-11 w-full rounded-lg border border-soga-400/70 bg-white px-2 text-sm tabular-nums"
                          />
                          {fieldErrors[`items.${index}.susut_persen`] ? (
                            <p role="alert" className="mt-1 text-xs font-medium text-danger-700">
                              {fieldErrors[`items.${index}.susut_persen`]}
                            </p>
                          ) : null}
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor={`hpp-item-${index}-jumlah_celup`} className="block text-sm font-medium text-forest-900">
                            Celup
                          </label>
                          <NumberInput
                            id={`hpp-item-${index}-jumlah_celup`}
                            min="1"
                            step="1"
                            value={item.celup}
                            onChange={(event) => updateItem(index, 'celup', event.target.value)}
                            className="mt-1 min-h-11 w-full rounded-lg border border-soga-400/70 bg-white px-2 text-sm tabular-nums"
                          />
                        </div>
                        <div className="flex items-end sm:col-span-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Hapus bahan ${index + 1}`}
                            onClick={() => removeItem(index)}
                            disabled={form.items.length <= 1}
                            className="text-danger-700 hover:bg-danger-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {zeroWma ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-warning-900">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Harga WMA bahan ini masih 0. Catat harga beli di Master &amp; Kamus Data agar HPP akurat.
                        </p>
                      ) : null}
                    </div>
                  );
                })}


                {fieldErrors.items ? (
                  <p role="alert" className="text-xs font-medium text-danger-700">
                    {fieldErrors.items}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button variant="outline" size="sm" onClick={addItem}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah Bahan
                  </Button>
                  {zeroWmaItems.length > 0 ? (
                    <Badge variant="warning">{zeroWmaItems.length} bahan WMA 0</Badge>
                  ) : null}
                </div>
              </div>
            </HppAccordionSection>

            <HppAccordionSection
              id="hpp-section-tkl"
              step="2"
              title="Biaya Tenaga Kerja & Overhead"
              description="Upah canting per meter, pewarnaan, melorod, gas/energi, dan kemasan."
              isOpen={openSections.section2}
              onToggle={() => toggleSection('section2')}
              isComplete={completeness.section2}
              action={
                <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
                  Subtotal TKL: {result ? formatRupiah(result.breakdown.tkl) : '—'}
                </span>
              }
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Input
                  id="hpp-m_canting"
                  type="number"
                  min="0"
                  step="0.1"
                  label="Panjang Canting (m)"
                  value={form.mCanting}
                  onChange={(event) => updateField('mCanting', event.target.value)}
                />
                <Input
                  id="hpp-u_canting"
                  type="number"
                  min="0"
                  step="1000"
                  label="Upah Canting / m"
                  value={form.uCanting}
                  onChange={(event) => updateField('uCanting', event.target.value)}
                />
                <Input
                  id="hpp-u_warna"
                  type="number"
                  min="0"
                  step="1000"
                  label="Upah Mewarnai"
                  value={form.uWarna}
                  onChange={(event) => updateField('uWarna', event.target.value)}
                />
                <Input
                  id="hpp-u_lorod"
                  type="number"
                  min="0"
                  step="1000"
                  label="Upah Melorod"
                  value={form.uLorod}
                  onChange={(event) => updateField('uLorod', event.target.value)}
                />
                <Input
                  id="hpp-biaya_energi"
                  type="number"
                  min="0"
                  step="1000"
                  label="Gas & Energi"
                  value={form.biayaEnergi}
                  onChange={(event) => updateField('biayaEnergi', event.target.value)}
                />
                <Input
                  id="hpp-biaya_kemasan"
                  type="number"
                  min="0"
                  step="1000"
                  label="Box & Kemasan"
                  value={form.biayaKemasan}
                  onChange={(event) => updateField('biayaKemasan', event.target.value)}
                />
              </div>
            </HppAccordionSection>


            <HppAccordionSection
              id="hpp-section-alat"
              step="3"
              title="Alat & Margin"
              description="Penyusutan alat produksi dan target margin harga jual."
              isOpen={openSections.section3}
              onToggle={() => toggleSection('section3')}
              isComplete={completeness.section3}
              action={
                <span className="font-sans text-sm font-bold tabular-nums text-forest-900">
                  Subtotal BOP: {result ? formatRupiah(result.breakdown.bop) : '—'}
                </span>
              }
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Input
                  id="hpp-nilai_perolehan"
                  type="number"
                  min="0"
                  step="10000"
                  label="Nilai Perolehan Alat (NP)"
                  value={form.nilaiPerolehan}
                  onChange={(event) => updateField('nilaiPerolehan', event.target.value)}
                  error={fieldErrors.nilai_perolehan}
                />
                <Input
                  id="hpp-nilai_sisa"
                  type="number"
                  min="0"
                  step="5000"
                  label="Nilai Sisa Alat (NS)"
                  value={form.nilaiSisa}
                  onChange={(event) => updateField('nilaiSisa', event.target.value)}
                  error={fieldErrors.nilai_sisa}
                />
                <Input
                  id="hpp-umur_pakai"
                  type="number"
                  min="1"
                  step="1"
                  label="Umur Pakai (Batch)"
                  value={form.umurPakai}
                  onChange={(event) => updateField('umurPakai', event.target.value)}
                  error={fieldErrors.umur_pakai}
                />
                <Input
                  id="hpp-alokasi_alat"
                  type="number"
                  min="0"
                  step="0.1"
                  label="Alokasi Alat"
                  value={form.alokasiAlat}
                  onChange={(event) => updateField('alokasiAlat', event.target.value)}
                />
                <Input
                  id="hpp-m_target"
                  type="number"
                  min="0"
                  max="95"
                  step="1"
                  label="Target Margin (%)"
                  value={form.marginPct}
                  onChange={(event) => updateField('marginPct', event.target.value)}
                  error={fieldErrors.m_target}
                />
              </div>
              <p className="text-xs text-forest-800/75">
                Penyusutan alat per batch:{' '}
                <strong className="font-sans tabular-nums text-forest-900">
                  {result ? formatRupiah(result.breakdown.penyusutan_alat) : '—'}
                </strong>
              </p>
            </HppAccordionSection>
          </div>

          <HppSummaryCard
            result={result}
            isCalculating={isCalculating}
            calcError={calcError}
            calcAt={calcAt}
            isSaving={isSaving}
            marginPct={form.marginPct}
            recipeLabel={
              activeRecipe
                ? `${activeRecipe.nama_resep} · ${activeRecipe.product_nama}`
                : form.namaResep.trim() || 'Resep baru'
            }
            canDelete={Boolean(editingRecipeId)}
            onChangeMargin={(value) => updateField('marginPct', value)}
            onSave={() => void handleSave()}
            onNew={startNewRecipe}
            onRequestDelete={() => {
              const target = recipes.find((recipe) => recipe.id === editingRecipeId);
              if (target) requestDelete(target);
            }}
          />
        </div>
      )}

      <HppConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Hapus Resep HPP"
        message={
          <>
            Resep <strong>{deleteTarget?.nama_resep}</strong> untuk produk{' '}
            <strong>{deleteTarget?.product_nama}</strong> akan dihapus. Snapshot HPP produk tetap tersimpan
            sebagai nilai historis dan produk kembali berstatus HPP estimasi.
          </>
        }
        confirmLabel="Ya, Hapus Resep"
        isBusy={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <HppConfirmDialog
        isOpen={Boolean(unsavedPrompt)}
        title="Ada perubahan yang belum disimpan. Tinggalkan?"
        message={
          <>
            Perubahan pada <strong>{unsavedPrompt?.label || 'form HPP'}</strong> akan dibuang. Pilih{' '}
            <strong>Tetap di Sini</strong> untuk melanjutkan pengeditan, atau <strong>Tinggalkan</strong>{' '}
            untuk membuang perubahan.
          </>
        }
        confirmLabel="Tinggalkan"
        cancelLabel="Tetap di Sini"
        onCancel={stayHere}
        onConfirm={leaveWithoutSaving}
      />
    </section>
  );
}

export default HppCalculatorPage;


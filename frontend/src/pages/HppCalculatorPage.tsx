import { Calculator } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorState } from '../components/ui/ErrorState';
import { Select } from '../components/ui/Input';
import { PageHeader } from '../components/ui/PageHeader';
import { TableSkeleton } from '../components/ui/Skeleton';
import { HppConfirmDialog } from '../features/hpp/HppConfirmDialog';
import { HppRecipeFormSections } from '../features/hpp/HppRecipeFormSections';
import { HppSummaryCard } from '../features/hpp/HppSummaryCard';
import { useHppFeature } from '../features/hpp/useHppFeature';
import type { ExtendedErrorCode } from '../lib/errors';
import { hppErrorCode } from '../services/hppService';
import { cn } from '../utils/cn';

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

            <HppRecipeFormSections
              form={form}
              products={products}
              materials={materials}
              materialById={materialById}
              result={result}
              fieldErrors={fieldErrors}
              openSections={openSections}
              completeness={completeness}
              zeroWmaItems={zeroWmaItems}
              onToggleSection={toggleSection}
              onUpdateField={updateField}
              onUpdateItem={updateItem}
              onAddItem={addItem}
              onRemoveItem={removeItem}
            />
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
            <strong>{deleteTarget?.product_nama}</strong> akan dihapus. Snapshot HPP produk tetap
            tersimpan sebagai nilai historis dan produk kembali berstatus HPP estimasi.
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
            <strong>Tetap di Sini</strong> untuk melanjutkan pengeditan, atau{' '}
            <strong>Tinggalkan</strong> untuk membuang perubahan.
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

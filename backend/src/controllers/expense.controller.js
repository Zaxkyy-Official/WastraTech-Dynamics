const expenseService = require('../services/expense.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const result = await expenseService.listExpensesWithMeta(req.query);
    return sendSuccess(res, result, 'Riwayat pengeluaran berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function scanOcr(req, res, next) {
  try {
    const result = await expenseService.scanReceiptWithOcr(req.file);
    return sendSuccess(res, result, result.message, 200, result.code);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const result = await expenseService.createExpense(req.body, req.user.id);
    const createdCount = result.created_materials?.length || 0;
    const message =
      createdCount > 0
        ? `Pengeluaran disimpan, ${createdCount} bahan baru didaftarkan ke Master Bahan, dan harga WMA diperbarui.`
        : 'Pengeluaran berhasil disimpan dan harga rata-rata bahan diperbarui.';
    return sendSuccess(res, result, message, 201);
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const expense = await expenseService.getExpenseById(req.params.id);
    return sendSuccess(res, { expense }, 'Detail pengeluaran berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const result = await expenseService.updateExpense(req.params.id, req.body);
    return sendSuccess(
      res,
      result,
      'Pengeluaran berhasil diperbarui beserta penyesuaian stok dan WMA bahan.',
    );
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await expenseService.deleteExpense(req.params.id);
    return sendSuccess(
      res,
      result,
      `Pengeluaran "${result.kode_pengeluaran}" berhasil dihapus dari database.`,
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, scanOcr, create, update, remove };

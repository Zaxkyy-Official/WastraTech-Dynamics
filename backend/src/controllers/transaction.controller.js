const transactionService = require('../services/transaction.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const [transactions, options] = await Promise.all([
      transactionService.listTransactions(req.query),
      transactionService.getTransactionOptions(),
    ]);
    return sendSuccess(
      res,
      {
        transactions,
        available_segments: options.segments,
        available_payment_methods: options.paymentMethods,
      },
      'Riwayat transaksi penjualan berhasil dimuat.',
    );
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const transaction = await transactionService.getTransactionById(req.params.id);
    return sendSuccess(res, { transaction }, 'Detail transaksi penjualan berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const result = await transactionService.createTransaction(req.body, req.user.id);
    return sendSuccess(res, result, 'Transaksi POS berhasil dicatat.', 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const transaction = await transactionService.updateTransaction(req.params.id, req.body);
    return sendSuccess(res, { transaction }, 'Data transaksi penjualan berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const transaction = await transactionService.updateStatus(req.params.id, req.body);
    return sendSuccess(res, { transaction }, 'Status pembayaran transaksi berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await transactionService.deleteTransaction(req.params.id);
    return sendSuccess(
      res,
      result,
      `Transaksi "${result.kode_transaksi}" berhasil dihapus dan stok produk dikembalikan.`,
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, updateStatus, remove };

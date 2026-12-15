const transactionService = require('../services/transaction.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const filters = req.validatedQuery || req.query;
    const [pageData, options] = await Promise.all([
      transactionService.listTransactionsPage(filters),
      transactionService.getTransactionOptions(),
    ]);
    const totalPages = pageData.limit > 0 ? Math.ceil(pageData.total / pageData.limit) : 0;
    return sendSuccess(
      res,
      {
        transactions: pageData.items,
        available_segments: options.segments,
        available_payment_methods: options.paymentMethods,
      },
      'Riwayat transaksi penjualan berhasil dimuat.',
      200,
      'OK',
      {
        pagination: {
          page: pageData.page,
          limit: pageData.limit,
          total: pageData.total,
          total_pages: totalPages,
        },
      },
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
    const result = await transactionService.createTransaction(req.body, {
      actorId: req.user.id,
      ip: req.ip,
    });
    return sendSuccess(res, result, 'Transaksi POS berhasil dicatat.', 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const transaction = await transactionService.updateTransaction(req.params.id, req.body, {
      actorId: req.user.id,
      ip: req.ip,
    });
    return sendSuccess(res, { transaction }, 'Data transaksi penjualan berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const transaction = await transactionService.updateStatus(req.params.id, req.body, {
      actorId: req.user.id,
      ip: req.ip,
    });
    return sendSuccess(res, { transaction }, 'Status pembayaran transaksi berhasil diperbarui.');
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await transactionService.deleteTransaction(req.params.id, {
      actorId: req.user.id,
      ip: req.ip,
    });
    return sendSuccess(
      res,
      result,
      `Transaksi "${result.kode_transaksi}" berhasil dihapus dan stok produk dikembalikan.`,
    );
  } catch (err) {
    return next(err);
  }
}

async function listReturns(req, res, next) {
  try {
    const returns = await transactionService.listTransactionReturns(req.params.id);
    return sendSuccess(res, { returns }, 'Riwayat retur transaksi berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function listPayments(req, res, next) {
  try {
    const payments = await transactionService.listTransactionPayments(req.params.id);
    return sendSuccess(res, { payments }, 'Riwayat pembayaran transaksi berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function createPayment(req, res, next) {
  try {
    const result = await transactionService.addTransactionPayment(req.params.id, req.body, {
      actorId: req.user.id,
      ip: req.ip,
    });
    const payment = result.payments[result.payments.length - 1] || null;
    return sendSuccess(
      res,
      { payment, transaction: result.transaction },
      'Pembayaran cicilan berhasil dicatat.',
      201,
    );
  } catch (err) {
    return next(err);
  }
}

async function createReturn(req, res, next) {
  try {
    const result = await transactionService.createTransactionReturn(req.params.id, req.body, {
      actorId: req.user.id,
      ip: req.ip,
    });
    return sendSuccess(
      res,
      result,
      `Retur parsial ${result.kode_retur} berhasil disimpan dan stok produk dikembalikan.`,
      201,
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  detail,
  create,
  update,
  updateStatus,
  remove,
  listReturns,
  createReturn,
  listPayments,
  createPayment,
};

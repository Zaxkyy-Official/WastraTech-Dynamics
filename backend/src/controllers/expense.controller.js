const expenseService = require('../services/expense.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const filters = req.validatedQuery || req.query;
    const result = await expenseService.listExpensesWithMeta(filters);
    const totalPages = result.limit > 0 ? Math.ceil(result.total / result.limit) : 0;
    return sendSuccess(
      res,
      {
        expenses: result.expenses,
        summary: result.summary,
        available_categories: result.available_categories,
      },
      'Riwayat pengeluaran berhasil dimuat.',
      200,
      'OK',
      {
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          total_pages: totalPages,
        },
      },
    );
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
    const result = await expenseService.createExpense(req.body, {
      actorId: req.user.id,
      role: req.user.role,
      ip: req.ip,
    });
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
    const result = await expenseService.updateExpense(req.params.id, req.body, {
      actorId: req.user.id,
      role: req.user.role,
      ip: req.ip,
    });
    return sendSuccess(
      res,
      result,
      result.approved
        ? 'Pengeluaran berhasil diverifikasi dan ditandai terverifikasi.'
        : 'Pengeluaran berhasil diperbarui beserta penyesuaian stok dan WMA bahan.',
    );
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await expenseService.deleteExpense(req.params.id, {
      actorId: req.user.id,
      role: req.user.role,
      ip: req.ip,
    });
    return sendSuccess(
      res,
      result,
      `Pengeluaran "${result.kode_pengeluaran}" berhasil dihapus dari database.`,
    );
  } catch (err) {
    return next(err);
  }
}

// UC-E08: unggah bukti nota ke bucket/prefix privat (bukan `/uploads` publik).
async function uploadReceipt(req, res, next) {
  try {
    const result = await expenseService.uploadExpenseReceipt(req.params.id, req.file, {
      actorId: req.user.id,
      role: req.user.role,
      ip: req.ip,
    });
    return sendSuccess(res, result, 'Bukti nota berhasil diunggah ke penyimpanan privat.', 201);
  } catch (err) {
    return next(err);
  }
}

// UC-E08: presigned GET ≤300 dtk; fallback streaming terautentikasi (local dev / ?mode=stream).
async function receipt(req, res, next) {
  try {
    const result = await expenseService.getExpenseReceipt(
      req.params.id,
      { actorId: req.user.id, role: req.user.role, ip: req.ip },
      { mode: req.query.mode },
    );

    res.setHeader('Cache-Control', 'no-store, private');

    if (result.mode === 'stream') {
      res.setHeader('Content-Type', result.content_type || 'image/webp');
      res.setHeader('Content-Disposition', 'inline; filename="bukti-nota.webp"');
      if (result.content_length) res.setHeader('Content-Length', String(result.content_length));
      result.stream.on('error', (err) => {
        console.warn(
          JSON.stringify({
            level: 'warn',
            scope: 'expense.receipt_stream',
            request_id: req.requestId || res.locals?.requestId || null,
            code: err?.code || err?.name || 'UNKNOWN',
          }),
        );
        res.destroy();
      });
      return result.stream.pipe(res);
    }

    return sendSuccess(
      res,
      { receipt_url: result.receipt_url, expires_in_seconds: result.expires_in_seconds },
      'URL bukti nota berhasil diterbitkan.',
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, scanOcr, create, update, remove, uploadReceipt, receipt };

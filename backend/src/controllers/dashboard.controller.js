const dashboardService = require('../services/dashboard.service');
const { sendSuccess } = require('../utils/response');

async function summary(req, res, next) {
  try {
    const data = await dashboardService.getDashboardSummary(req.query);
    return sendSuccess(res, data, 'Ringkasan dashboard berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

async function uploadData(req, res, next) {
  try {
    const origin = (req.body.data_origin || 'ASLI').toUpperCase();
    const result = await dashboardService.importTabularTransactions(
      req.file,
      origin,
      req.user.id,
      req.ip,
    );
    return sendSuccess(
      res,
      result,
      `Berhasil mengimpor ${result.inserted_rows} baris transaksi.`,
      201,
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { summary, uploadData };

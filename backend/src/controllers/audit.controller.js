const auditService = require('../services/audit.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    const { items, resolvedRefs, actors, page, limit, total } = await auditService.listAuditLogs(req.query);
    const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
    return sendSuccess(
      res,
      { audit_logs: items, resolved_refs: resolvedRefs, actors },
      'Audit log berhasil dimuat.',
      200,
      'OK',
      { pagination: { page, limit, total, total_pages: totalPages } },
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = { list };

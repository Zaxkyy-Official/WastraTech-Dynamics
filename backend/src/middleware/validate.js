const { AppError } = require('../utils/response');

function validate(schema, target = 'body', options = {}) {
  const { stripUnknown = true } = options;
  return (req, _res, next) => {
    const { error, value } = schema.validate(req[target], {
      abortEarly: false,
      stripUnknown,
    });
    if (error) {
      const details = error.details.map((d) => ({
        field: d.path.join('.') || (target === 'body' ? 'body' : target),
        message: d.message,
      }));
      return next(new AppError('Data masukan tidak valid.', 'VALIDATION_ERROR', 400, null, details));
    }
    // req.query adalah getter Express tanpa setter; nilai tervalidasi disimpan terpisah.
    if (target === 'query') {
      req.validatedQuery = value;
    } else {
      req[target] = value;
    }
    return next();
  };
}

module.exports = validate;


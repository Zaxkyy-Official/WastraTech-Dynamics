const { AppError } = require('../utils/response');

function validate(schema, target = 'body') {
  return (req, _res, next) => {
    const { error, value } = schema.validate(req[target], {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      const details = error.details.map((d) => d.message);
      return next(
        new AppError(
          `Data masukan tidak valid: ${details[0]}`,
          'VALIDATION_ERROR',
          400,
          { errors: details },
        ),
      );
    }
    req[target] = value;
    return next();
  };
}

module.exports = validate;

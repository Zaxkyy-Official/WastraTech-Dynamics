const dictionaryRepo = require('../repositories/dictionary.repo');
const { sendSuccess } = require('../utils/response');

async function getDictionary(req, res, next) {
  try {
    const dictionary = await dictionaryRepo.getDataDictionarySummary();
    return sendSuccess(res, dictionary, 'Kamus data 13 tabel berhasil dimuat.');
  } catch (err) {
    return next(err);
  }
}

module.exports = { getDictionary };

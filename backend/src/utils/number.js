// Helper pembulatan angka & konversi numerik konsisten untuk nominal/qty.

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function roundQty(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  return Number(value);
}

module.exports = {
  round2,
  roundQty,
  toNumberOrNull,
};

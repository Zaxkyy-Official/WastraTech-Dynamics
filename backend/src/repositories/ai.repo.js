const { query, parseJsonSafe } = require('../config/db');

async function listForecasts({ data_origin, periode } = {}) {
  const params = [];
  const conditions = [];
  if (data_origin && data_origin !== 'SEMUA') {
    params.push(data_origin);
    conditions.push(`data_origin = $${params.length}`);
  }
  if (periode) {
    params.push(periode);
    conditions.push(`periode = $${params.length}`);
  }
  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  // Dedup di SQL: satu kartu per target (baris terbaru) agar baris historis dari klik
  // "Hitung Ulang" maupun periode/origin lama tidak pernah tampil sebagai kartu kembar.
  const { rows } = await query(
    `SELECT DISTINCT ON (target) *
     FROM forecasts
     ${whereSql}
     ORDER BY target, created_at DESC, id DESC`,
    params,
  );
  return rows
    .map((r) => ({
      ...r,
      nilai_prediksi: Number(r.nilai_prediksi || 0),
      stok_pengaman: Number(r.stok_pengaman || 0),
      rekomendasi_order: Number(r.rekomendasi_order || 0),
      mae: Number(r.mae || 0),
      rmse: Number(r.rmse || 0),
    }))
    .sort((a, b) => String(a.target).localeCompare(String(b.target)));
}

/** Tulis hasil forecast secara idempoten: baris lama pada scope sama diganti, bukan ditumpuk. */
async function saveForecasts(items) {
  for (const item of items) {
    await query(
      `INSERT INTO forecasts (
        id, target, kategori_produk, periode, nilai_prediksi, stok_pengaman,
        rekomendasi_order, mae, rmse, model_version, data_origin
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (target, periode, data_origin) DO UPDATE SET
        kategori_produk = EXCLUDED.kategori_produk,
        nilai_prediksi = EXCLUDED.nilai_prediksi,
        stok_pengaman = EXCLUDED.stok_pengaman,
        rekomendasi_order = EXCLUDED.rekomendasi_order,
        mae = EXCLUDED.mae,
        rmse = EXCLUDED.rmse,
        model_version = EXCLUDED.model_version,
        created_at = NOW()`,
      [
        item.id,
        item.target,
        item.kategori_produk,
        item.periode,
        item.nilai_prediksi,
        item.stok_pengaman,
        item.rekomendasi_order,
        item.mae,
        item.rmse,
        item.model_version,
        item.data_origin,
      ],
    );
  }
  return listForecasts();
}

async function listAiInsights(limit = 10) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const { rows } = await query(
    `SELECT * FROM ai_insights ORDER BY created_at DESC LIMIT $1`,
    [safeLimit],
  );
  return rows.map((r) => ({
    ...r,
    isi_json: parseJsonSafe(r.isi_json, {}),
    is_fallback: Boolean(r.is_fallback),
  }));
}

async function saveAiInsight(payload) {
  await query(
    `INSERT INTO ai_insights (id, periode, prompt_version, isi_json, is_fallback, status)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      payload.id,
      payload.periode,
      payload.prompt_version,
      JSON.stringify(payload.isi_json),
      Boolean(payload.is_fallback),
      payload.status,
    ],
  );
  const { rows } = await query('SELECT * FROM ai_insights WHERE id = $1 LIMIT 1', [payload.id]);
  const r = rows[0];
  return {
    ...r,
    isi_json: parseJsonSafe(r.isi_json, {}),
    is_fallback: Boolean(r.is_fallback),
  };
}

async function listChatLogs(userId, limit = 20) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const params = [];
  let whereSql = '';
  if (userId) {
    whereSql = 'WHERE user_id = $1 OR user_id IS NULL';
    params.push(userId);
  }
  params.push(safeLimit);
  const { rows } = await query(
    `SELECT * FROM chat_logs ${whereSql} ORDER BY created_at DESC LIMIT $${params.length}`,
    params,
  );
  return rows.map((r) => ({
    ...r,
    ditolak_luar_konteks: Boolean(r.ditolak_luar_konteks),
  }));
}

async function saveChatLog(payload) {
  await query(
    `INSERT INTO chat_logs (id, user_id, pertanyaan, intent_terdeteksi, jawaban, sumber_rag, ditolak_luar_konteks)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      payload.id,
      payload.user_id || null,
      payload.pertanyaan,
      payload.intent_terdeteksi,
      payload.jawaban,
      payload.sumber_rag,
      Boolean(payload.ditolak_luar_konteks),
    ],
  );
  const { rows } = await query('SELECT * FROM chat_logs WHERE id = $1 LIMIT 1', [payload.id]);
  const r = rows[0];
  return {
    ...r,
    ditolak_luar_konteks: Boolean(r.ditolak_luar_konteks),
  };
}

module.exports = {
  listForecasts,
  saveForecasts,
  listAiInsights,
  saveAiInsight,
  listChatLogs,
  saveChatLog,
};

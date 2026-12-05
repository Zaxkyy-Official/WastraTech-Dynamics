const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const env = require('../src/config/env');
const { closePools, query } = require('../src/config/db');
const { calculateHpp } = require('../src/utils/hppCalculator');
const { resetLoginRateLimit } = require('../src/middleware/rateLimit');

let server;
let baseUrl;
let ownerToken;
let cashierToken;
let ephemeralOwner;
let ephemeralCashier;

async function api(pathUrl, { method = 'GET', token, body, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload = body;
  if (body && !formData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathUrl}`, {
    method,
    headers,
    body: formData || payload,
  });
  const json = await res.json();
  return { status: res.status, headers: res.headers, json };
}

test.before(async () => {
  const runSuffix = crypto.randomBytes(4).toString('hex');
  ephemeralOwner = {
    id: crypto.randomUUID(),
    nama: 'Anik Suprapti (Uji Integrasi)',
    email: `test.owner.${runSuffix}@azryabatik.local`,
    password: `${crypto.randomBytes(12).toString('hex')}Aa1!`,
  };
  ephemeralCashier = {
    id: crypto.randomUUID(),
    nama: 'Kasir Uji Integrasi',
    email: `test.cashier.${runSuffix}@azryabatik.local`,
    password: `${crypto.randomBytes(12).toString('hex')}Bb2!`,
  };
  const [ownerHash, cashierHash] = await Promise.all([
    bcrypt.hash(ephemeralOwner.password, 10),
    bcrypt.hash(ephemeralCashier.password, 10),
  ]);
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)',
    [ephemeralOwner.id, ephemeralOwner.nama, ephemeralOwner.email, ownerHash, 'owner', 1],
  );
  await query(
    'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)',
    [ephemeralCashier.id, ephemeralCashier.nama, ephemeralCashier.email, cashierHash, 'cashier', 1],
  );

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const userId of [ephemeralOwner?.id, ephemeralCashier?.id]) {
    if (userId) {
      await query('DELETE FROM users WHERE id = ?', [userId]).catch(() => {});
    }
  }
  resetLoginRateLimit();
  await closePools();
});

test('1. Health check terhubung ke XAMPP MariaDB', async () => {
  const { status, json } = await api('/health');
  assert.equal(status, 200);
  assert.equal(json.status, 'success');
  assert.equal(json.data.connected, true);
  assert.equal(json.data.dbClient, 'mysql');
});

test('2. Autentikasi RBAC owner & cashier dengan bcrypt/JWT serta penolakan UNAUTHORIZED', async () => {
  const bad = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralOwner.email, password: `WrongPass_${crypto.randomBytes(4).toString('hex')}` },
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.code, 'UNAUTHORIZED');
  resetLoginRateLimit();

  const ownerLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralOwner.email, password: ephemeralOwner.password },
  });
  assert.equal(ownerLogin.status, 200);
  assert.equal(ownerLogin.json.data.user.nama, ephemeralOwner.nama);
  assert.equal(ownerLogin.json.data.user.role, 'owner');
  ownerToken = ownerLogin.json.data.token;

  const cashierLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: ephemeralCashier.email, password: ephemeralCashier.password },
  });
  assert.equal(cashierLogin.status, 200);
  assert.equal(cashierLogin.json.data.user.role, 'cashier');
  cashierToken = cashierLogin.json.data.token;

  // Kasir dilarang mengakses endpoint dashboard pemilik
  const forbidden = await api('/dashboard/summary', { token: cashierToken });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.json.code, 'FORBIDDEN');
});

test('3. Kesesuaian kalkulasi HPP dinamis dengan golden test Python', async () => {
  const calc = calculateHpp({
    items: [
      { nama: 'Kain Mori', pemakaian_qty: 2.5, harga_wma: 42000, susut_persen: 4, jumlah_celup: 1 },
      { nama: 'Lilin Malam', pemakaian_qty: 0.85, harga_wma: 66000, susut_persen: 5, jumlah_celup: 1 },
      { nama: 'Indigosol', pemakaian_qty: 0.12, harga_wma: 340000, susut_persen: 3, jumlah_celup: 3 },
    ],
    m_canting: 2.5,
    u_canting: 150000,
    u_warna: 110000,
    u_lorod: 60000,
    biaya_energi: 72000,
    biaya_kemasan: 40000,
    nilai_perolehan: 1500000,
    nilai_sisa: 150000,
    umur_pakai: 150,
    alokasi_alat: 1.0,
    yield_qty: 1.0,
    m_target: 0.47,
  });
  assert.equal(calc.bb, 294177);
  assert.equal(calc.tkl, 545000);
  assert.equal(calc.bop, 121000);
  assert.equal(calc.hpp_unit, 960177);
  assert.equal(calc.harga_saran, 1811654.72);

  const matsRes = await api('/materials', { token: ownerToken });
  assert.equal(matsRes.status, 200);
  const byId = new Map(matsRes.json.data.materials.map((m) => [m.id, m]));
  const expectedLiveCalc = calculateHpp({
    items: [
      {
        nama: byId.get('33333333-3333-4333-8333-333333333301').nama,
        pemakaian_qty: 2.5,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333301').harga_rata_rata_tertimbang,
        susut_persen: 4,
        jumlah_celup: 1,
      },
      {
        nama: byId.get('33333333-3333-4333-8333-333333333302').nama,
        pemakaian_qty: 0.85,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333302').harga_rata_rata_tertimbang,
        susut_persen: 5,
        jumlah_celup: 1,
      },
      {
        nama: byId.get('33333333-3333-4333-8333-333333333305').nama,
        pemakaian_qty: 0.12,
        harga_wma: byId.get('33333333-3333-4333-8333-333333333305').harga_rata_rata_tertimbang,
        susut_persen: 3,
        jumlah_celup: 3,
      },
    ],
    m_canting: 2.5,
    u_canting: 150000,
    u_warna: 110000,
    u_lorod: 60000,
    biaya_energi: 72000,
    biaya_kemasan: 40000,
    nilai_perolehan: 1500000,
    nilai_sisa: 150000,
    umur_pakai: 150,
    alokasi_alat: 1.0,
    yield_qty: 1.0,
    m_target: 0.47,
  });

  const apiCalc = await api('/hpp/calculate', {
    method: 'POST',
    token: ownerToken,
    body: {
      yield_qty: 1,
      m_target: 0.47,
      m_canting: 2.5,
      u_canting: 150000,
      u_warna: 110000,
      u_lorod: 60000,
      biaya_energi: 72000,
      biaya_kemasan: 40000,
      nilai_perolehan: 1500000,
      nilai_sisa: 150000,
      umur_pakai: 150,
      alokasi_alat: 1.0,
      items: [
        { material_id: '33333333-3333-4333-8333-333333333301', pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 },
        { material_id: '33333333-3333-4333-8333-333333333302', pemakaian_qty: 0.85, susut_persen: 5, jumlah_celup: 1 },
        { material_id: '33333333-3333-4333-8333-333333333305', pemakaian_qty: 0.12, susut_persen: 3, jumlah_celup: 3 },
      ],
    },
  });
  assert.equal(apiCalc.status, 200);
  assert.equal(apiCalc.json.data.breakdown.hpp_unit, expectedLiveCalc.hpp_unit);
});

test('4. Proteksi POS harga di bawah HPP, transaksi valid, dan pembersihan uji', async () => {
  const blocked = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Coba Di Bawah HPP',
      metode_bayar: 'tunai',
      status_bayar: 'lunas',
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 900000,
        },
      ],
    },
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.json.code, 'VALIDATION_ERROR');
  assert.equal(blocked.json.data.below_hpp_warning, true);

  const created = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Integrasi POS #01',
      metode_bayar: 'transfer',
      status_bayar: 'dp',
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 1850000,
        },
      ],
    },
  });
  assert.equal(created.status, 201);
  const trxId = created.json.data.transaction.id;

  const patched = await api(`/transactions/${trxId}/status`, {
    method: 'PATCH',
    token: cashierToken,
    body: { status_bayar: 'lunas' },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.data.transaction.status_bayar, 'lunas');

  // Kembalikan stok dan hapus baris uji agar data seed tetap bersih
  await query('DELETE FROM transactions WHERE id = ?', [trxId]);
  await query('UPDATE products SET stok_tersedia = stok_tersedia + 1 WHERE id = ?', [
    '22222222-2222-4222-8222-222222222201',
  ]);
});

test('5. Kamus Data 13 tabel, metrik Arus Kas & Insight, dan alias rute AI/RAG/Forecast', async () => {
  const dict = await api('/dictionary', { token: ownerToken });
  assert.equal(dict.status, 200);
  assert.equal(dict.json.data.tables.length, 13);

  const dash = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.data.kpi.omzet > 0);
  assert.equal(typeof dash.json.data.kpi.kas_masuk_diterima, 'number');
  assert.equal(typeof dash.json.data.kpi.piutang_tertunda, 'number');
  assert.equal(typeof dash.json.data.kpi.transfer_total, 'number');
  assert.equal(typeof dash.json.data.kpi.tunai_total, 'number');
  assert.ok(Array.isArray(dash.json.data.business_insights) && dash.json.data.business_insights.length >= 4);

  const chatRes = await api('/chat', {
    method: 'POST',
    token: ownerToken,
    body: { pertanyaan: 'Apa resep masakan ayam goreng?' },
  });
  assert.equal(chatRes.status, 201);
  assert.equal(chatRes.json.data.chat_log.ditolak_luar_konteks, true);
  await query('DELETE FROM chat_logs WHERE id = ?', [chatRes.json.data.chat_log.id]);

  const weeklyRes = await api('/insights/weekly', {
    method: 'POST',
    token: ownerToken,
    body: { periode: 'Uji Integrasi Mingguan', data_origin: 'ASLI' },
  });
  assert.equal(weeklyRes.status, 201);
  assert.ok(weeklyRes.json.data.insight.isi_json.ringkasan);
  await query('DELETE FROM ai_insights WHERE id = ?', [weeklyRes.json.data.insight.id]);

  const fcRes = await api('/forecast/stock', {
    method: 'POST',
    token: ownerToken,
    body: { periode: 'Uji Integrasi Forecast', data_origin: 'SINTETIS', lead_time_hari: 3 },
  });
  assert.equal(fcRes.status, 201);
  assert.ok(fcRes.json.data.forecasts.length >= 2);
  await query('DELETE FROM forecasts WHERE periode = ?', ['Uji Integrasi Forecast']);
});

test('6. Health probe AI & Streamlit, OCR scan (/expenses/scan), simpan expense WMA, dan upload gambar produk', async () => {
  const [stRes, aiHealthRes] = await Promise.all([
    api('/health/streamlit'),
    api('/health/ai'),
  ]);
  assert.equal(stRes.status, 200);
  assert.equal(typeof stRes.json.data.reachable, 'boolean');
  assert.ok(stRes.json.data.url);

  assert.equal(aiHealthRes.status, 200);
  assert.equal(typeof aiHealthRes.json.data.reachable, 'boolean');
  assert.equal(aiHealthRes.json.data.ocr_endpoint, '/ocr/receipt');

  const samplePng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  // Uji alias /expenses/scan (mengembalikan hasil AI OCR atau draf fallback ramah tanpa raw 'fetch failed')
  const ocrForm = new FormData();
  ocrForm.append('file', new Blob([samplePng], { type: 'image/png' }), 'nota-uji.png');
  const ocrRes = await api('/expenses/scan', {
    method: 'POST',
    token: ownerToken,
    formData: ocrForm,
  });
  assert.equal(ocrRes.status, 200);
  assert.ok(ocrRes.json.data.ocr_log_id);
  assert.ok(Array.isArray(ocrRes.json.data.items) && ocrRes.json.data.items.length >= 1);
  if (ocrRes.json.data.fallback_reason) {
    assert.equal(ocrRes.json.data.fallback_reason.toLowerCase().includes('fetch failed'), false);
  }

  // Simpan pengeluaran terverifikasi beserta penautan ocr_logs dan pembaruan WMA materials
  const matRowsRes = await api('/materials', { token: ownerToken });
  const moriMat = matRowsRes.json.data.materials.find((m) => m.kategori_bahan === 'kain_mori');
  assert.ok(moriMat);
  const origMoriStock = Number(moriMat.stok_saat_ini);
  const origMoriWma = Number(moriMat.harga_rata_rata_tertimbang);

  let createdExpenseId = null;
  try {
    const saveExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Integrasi OCR',
        tanggal: '2026-11-22',
        kategori: 'bahan_baku',
        total: 430000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        ocr_log_id: ocrRes.json.data.ocr_log_id,
        items: [
          {
            material_id: moriMat.id,
            nama_bahan: moriMat.nama,
            qty: 10,
            satuan: moriMat.satuan,
            harga_satuan: 43000,
          },
        ],
      },
    });
    assert.equal(saveExp.status, 201);
    createdExpenseId = saveExp.json.data.expense.id;
    assert.equal(saveExp.json.data.wma_updates.length, 1);

    const ocrRowCheck = await query('SELECT model_config FROM ocr_logs WHERE id = ? LIMIT 1', [
      ocrRes.json.data.ocr_log_id,
    ]);
    assert.ok(['config_a_tesseract', 'config_b_gemini_vision'].includes(ocrRowCheck.rows[0]?.model_config));

    const expListRes = await api('/expenses', { token: ownerToken });
    assert.equal(expListRes.status, 200);
    const savedListedExp = expListRes.json.data.expenses.find((x) => x.id === createdExpenseId);
    assert.ok(savedListedExp);
    assert.ok(Array.isArray(savedListedExp.items) && savedListedExp.items.length >= 1);
    assert.ok(savedListedExp.ocr_summary);
  } finally {
    if (createdExpenseId) {
      await api(`/expenses/${createdExpenseId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      await query('DELETE FROM material_prices WHERE expense_id = ?', [createdExpenseId]).catch(() => {});
      await query('DELETE FROM ocr_logs WHERE expense_id = ?', [createdExpenseId]).catch(() => {});
      await query('DELETE FROM expenses WHERE id = ?', [createdExpenseId]).catch(() => {});
      await query(
        'UPDATE materials SET stok_saat_ini = ?, harga_rata_rata_tertimbang = ? WHERE id = ?',
        [origMoriStock, origMoriWma, moriMat.id],
      ).catch(() => {});
    }
    await query('DELETE FROM ocr_logs WHERE id = ?', [ocrRes.json.data.ocr_log_id]).catch(() => {});
  }

  // Kasir dilarang mengunggah gambar master produk
  const forbiddenImgForm = new FormData();
  forbiddenImgForm.append('image', new Blob([samplePng], { type: 'image/png' }), 'produk-uji.png');
  const forbiddenUpload = await api('/products/upload-image', {
    method: 'POST',
    token: cashierToken,
    formData: forbiddenImgForm,
  });
  assert.equal(forbiddenUpload.status, 403);

  // Pemilik berhasil mengunggah gambar produk, menyimpannya ke DB, lalu membersihkan artefak uji
  const imgForm = new FormData();
  imgForm.append('image', new Blob([samplePng], { type: 'image/png' }), 'produk-uji.png');
  const uploadRes = await api('/products/upload-image', {
    method: 'POST',
    token: ownerToken,
    formData: imgForm,
  });
  assert.equal(uploadRes.status, 201);
  const uploadedUrl = uploadRes.json.data.image_url;
  assert.ok(uploadedUrl.startsWith('/uploads/products/'));

  const staticOrigin = baseUrl.replace(/\/api\/v1$/, '');
  const staticCheck = await fetch(`${staticOrigin}${uploadedUrl}`);
  assert.equal(staticCheck.status, 200);

  let createdProductId = null;
  try {
    const createProd = await api('/products', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_produk: 'UJI-IMG-2026',
        nama: 'Batik Uji Upload Gambar',
        kategori: 'Kain Batik Tulis',
        harga_katalog: 1250000,
        satuan: 'pcs',
        stok_tersedia: 4,
        data_origin: 'ASLI',
        image_url: uploadedUrl,
      },
    });
    assert.equal(createProd.status, 201);
    createdProductId = createProd.json.data.product.id;
    assert.equal(createProd.json.data.product.image_url, uploadedUrl);
  } finally {
    if (createdProductId) {
      await query('DELETE FROM products WHERE id = ?', [createdProductId]);
    }
    const localFile = path.resolve(__dirname, '..', uploadedUrl.replace(/^\//, ''));
    if (fs.existsSync(localFile)) {
      fs.unlinkSync(localFile);
    }
  }
});

test('7. Pembaruan stok bahan baku via PUT /materials/:id dan proteksi RBAC kasir', async () => {
  const matListRes = await api('/materials', { token: ownerToken });
  assert.equal(matListRes.status, 200);
  const targetMat = matListRes.json.data.materials[0];
  assert.ok(targetMat);

  const origStock = Number(targetMat.stok_saat_ini);
  const origMin = Number(targetMat.stok_minimum);

  const denied = await api(`/materials/${targetMat.id}`, {
    method: 'PUT',
    token: cashierToken,
    body: { stok_saat_ini: origStock + 5, stok_minimum: origMin },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, 'FORBIDDEN');

  try {
    const updated = await api(`/materials/${targetMat.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: { stok_saat_ini: origStock + 7.5, stok_minimum: origMin + 2 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.data.material.stok_saat_ini, origStock + 7.5);
    assert.equal(updated.json.data.material.stok_minimum, origMin + 2);
  } finally {
    await api(`/materials/${targetMat.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: { stok_saat_ini: origStock, stok_minimum: origMin },
    });
  }
});

test('8. Filter kalender real-time hari berjalan serta payload all_materials dan catalog_products di dashboard', async () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayIso = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, '0')}-${String(nowWib.getUTCDate()).padStart(2, '0')}`;
  const yestWib = new Date(nowWib.getTime() - 86400000);
  const yesterdayIso = `${yestWib.getUTCFullYear()}-${String(yestWib.getUTCMonth() + 1).padStart(2, '0')}-${String(yestWib.getUTCDate()).padStart(2, '0')}`;

  const createdTrx = await api('/transactions', {
    method: 'POST',
    token: cashierToken,
    body: {
      pelanggan_tipe: 'B2C',
      nama_pelanggan_anonim: 'Uji Real-Time Kalender Hari Ini',
      metode_bayar: 'transfer',
      status_bayar: 'lunas',
      confirm_below_hpp: false,
      items: [
        {
          product_id: '22222222-2222-4222-8222-222222222201',
          qty: 1,
          harga_satuan: 1850000,
        },
      ],
    },
  });
  assert.equal(createdTrx.status, 201);
  const trxId = createdTrx.json.data.transaction.id;

  try {
    const todayDash = await api(
      `/dashboard/summary?data_origin=ASLI&start_date=${todayIso}&end_date=${todayIso}`,
      { token: ownerToken },
    );
    assert.equal(todayDash.status, 200);
    assert.ok(todayDash.json.data.kpi.jumlah_transaksi >= 1);
    assert.ok(todayDash.json.data.kpi.omzet >= 1850000);
    assert.ok(Array.isArray(todayDash.json.data.all_materials) && todayDash.json.data.all_materials.length >= 7);
    assert.ok(Array.isArray(todayDash.json.data.catalog_products) && todayDash.json.data.catalog_products.length >= 6);
    assert.ok(todayDash.json.data.last_updated_at);
    assert.equal(todayDash.json.data.trend_granularity, 'daily');

    const yestDash = await api(
      `/dashboard/summary?data_origin=ASLI&start_date=${yesterdayIso}&end_date=${yesterdayIso}`,
      { token: ownerToken },
    );
    assert.equal(yestDash.status, 200);
    assert.equal(yestDash.json.data.kpi.omzet < todayDash.json.data.kpi.omzet, true);
  } finally {
    await query('DELETE FROM transactions WHERE id = ?', [trxId]);
    await query('UPDATE products SET stok_tersedia = stok_tersedia + 1 WHERE id = ?', [
      '22222222-2222-4222-8222-222222222201',
    ]);
  }
});

test('9. Detail satu per satu & DELETE produk, bahan baku, riwayat harga beserta proteksi konflik FK', async () => {
  const seededProdDetail = await api('/products/22222222-2222-4222-8222-222222222201', { token: ownerToken });
  assert.equal(seededProdDetail.status, 200);
  assert.ok(Array.isArray(seededProdDetail.json.data.product.hpp_recipes));
  assert.ok(seededProdDetail.json.data.product.transaction_count >= 1);

  const conflictProdDelete = await api('/products/22222222-2222-4222-8222-222222222201', {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(conflictProdDelete.status, 409);
  assert.equal(conflictProdDelete.json.code, 'CONFLICT');

  const cashierForbidden = await api('/products/22222222-2222-4222-8222-222222222201', {
    method: 'DELETE',
    token: cashierToken,
  });
  assert.equal(cashierForbidden.status, 403);
  assert.equal(cashierForbidden.json.code, 'FORBIDDEN');

  const tempProd = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: 'UJI-DEL-PRD',
      nama: 'Batik Uji Hapus Sementara',
      kategori: 'Kain Batik Tulis',
      harga_katalog: 950000,
      satuan: 'pcs',
      stok_tersedia: 5,
      data_origin: 'ASLI',
    },
  });
  assert.equal(tempProd.status, 201);
  const tempProdId = tempProd.json.data.product.id;

  const delTempProd = await api(`/products/${tempProdId}`, {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(delTempProd.status, 200);

  const missingProd = await api(`/products/${tempProdId}`, { token: ownerToken });
  assert.equal(missingProd.status, 404);
  assert.equal(missingProd.json.code, 'NOT_FOUND');

  const seededMatDetail = await api('/materials/33333333-3333-4333-8333-333333333301', { token: ownerToken });
  assert.equal(seededMatDetail.status, 200);
  assert.ok(seededMatDetail.json.data.material.linked_recipes.length >= 1);

  const conflictMatDelete = await api('/materials/33333333-3333-4333-8333-333333333301', {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(conflictMatDelete.status, 409);
  assert.equal(conflictMatDelete.json.code, 'CONFLICT');

  const tempMat = await api('/materials', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_bahan: 'UJI-DEL-MAT',
      nama: 'Pewarna Uji Hapus Sementara',
      kategori_bahan: 'pewarna',
      satuan: 'kg',
      stok_saat_ini: 10,
      stok_minimum: 2,
      harga_rata_rata_tertimbang: 100000,
      data_origin: 'ASLI',
    },
  });
  assert.equal(tempMat.status, 201);
  const tempMatId = tempMat.json.data.material.id;

  try {
    const priceOne = await api(`/materials/${tempMatId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 100000, qty_beli: 10, sumber: 'manual', data_origin: 'ASLI' },
    });
    assert.equal(priceOne.status, 201);

    const priceTwo = await api(`/materials/${tempMatId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 140000, qty_beli: 10, sumber: 'manual', data_origin: 'ASLI' },
    });
    assert.equal(priceTwo.status, 201);
    assert.equal(priceTwo.json.data.wma_baru, 120000);

    const pricesRes = await api(`/materials/prices?material_id=${tempMatId}`, { token: ownerToken });
    const latestPriceRow = pricesRes.json.data.prices.find((p) => p.harga_per_satuan === 140000);
    assert.ok(latestPriceRow);

    const delPriceRes = await api(`/materials/prices/${latestPriceRow.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delPriceRes.status, 200);
    assert.equal(delPriceRes.json.data.wma_recalculated, true);
    assert.equal(delPriceRes.json.data.wma_baru, 100000);

    const delTempMat = await api(`/materials/${tempMatId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delTempMat.status, 200);

    const missingMat = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(missingMat.status, 404);
  } finally {
    await query('DELETE FROM materials WHERE id = ?', [tempMatId]);
  }
});

test('10. Edit lengkap Produk Katalog (PUT /products/:id) dan Riwayat Harga Bahan (PUT /material-prices/:id) dengan hitung ulang WMA', async () => {
  // Buat produk sementara lalu ubah seluruh atribut katalognya
  const tempProdRes = await api('/products', {
    method: 'POST',
    token: ownerToken,
    body: {
      kode_produk: 'UJI-EDT-01',
      nama: 'Batik Uji Awal Edit',
      kategori: 'Kain Batik Tulis',
      harga_katalog: 1100000,
      satuan: 'pcs',
      stok_tersedia: 4,
      data_origin: 'ASLI',
      image_url: '/products/sekar-jagad.svg',
    },
  });
  assert.equal(tempProdRes.status, 201);
  const tempProdId = tempProdRes.json.data.product.id;

  let tempMatAId = null;
  let tempMatBId = null;

  try {
    // Kasir ditolak mengedit produk
    const deniedProdEdit = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: cashierToken,
      body: { nama: 'Diubah Kasir' },
    });
    assert.equal(deniedProdEdit.status, 403);
    assert.equal(deniedProdEdit.json.code, 'FORBIDDEN');

    // Kode produk duplikat ditolak
    const dupCodeRes = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { kode_produk: 'PRD-BTK-01' },
    });
    assert.equal(dupCodeRes.status, 400);
    assert.equal(dupCodeRes.json.code, 'VALIDATION_ERROR');

    // Update lengkap produk oleh pemilik
    const updatedProd = await api(`/products/${tempProdId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        kode_produk: 'UJI-EDT-02',
        nama: 'Selendang Sutra Uji Teredit',
        kategori: 'Selendang',
        harga_katalog: 1350000,
        stok_tersedia: 9,
        satuan: 'lembar',
        image_url: '/products/selendang-sutra.svg',
      },
    });
    assert.equal(updatedProd.status, 200);
    const pData = updatedProd.json.data.product;
    assert.equal(pData.kode_produk, 'UJI-EDT-02');
    assert.equal(pData.nama, 'Selendang Sutra Uji Teredit');
    assert.equal(pData.kategori, 'Selendang');
    assert.equal(pData.harga_katalog, 1350000);
    assert.equal(pData.stok_tersedia, 9);
    assert.equal(pData.satuan, 'lembar');
    assert.equal(pData.image_url, '/products/selendang-sutra.svg');

    // Uji edit riwayat harga bahan + hitung ulang WMA otomatis pada dua bahan sementara
    const matARes = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'UJI-MP-A',
        nama: 'Bahan Uji WMA A',
        kategori_bahan: 'pewarna',
        satuan: 'kg',
        stok_saat_ini: 10,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 100000,
        data_origin: 'ASLI',
      },
    });
    assert.equal(matARes.status, 201);
    tempMatAId = matARes.json.data.material.id;

    const matBRes = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'UJI-MP-B',
        nama: 'Bahan Uji WMA B',
        kategori_bahan: 'pewarna',
        satuan: 'kg',
        stok_saat_ini: 5,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 80000,
        data_origin: 'ASLI',
      },
    });
    assert.equal(matBRes.status, 201);
    tempMatBId = matBRes.json.data.material.id;

    await api(`/materials/${tempMatAId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 100000, qty_beli: 10, tanggal: '2026-11-10', sumber: 'manual', data_origin: 'ASLI' },
    });
    await api(`/materials/${tempMatAId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: { harga_per_satuan: 140000, qty_beli: 10, tanggal: '2026-11-15', sumber: 'manual', data_origin: 'ASLI' },
    });

    const listPricesA = await api(`/materials/prices?material_id=${tempMatAId}`, { token: ownerToken });
    const targetPriceRow = listPricesA.json.data.prices.find((x) => x.harga_per_satuan === 140000);
    assert.ok(targetPriceRow);

    // Kasir ditolak mengedit riwayat harga
    const deniedPriceEdit = await api(`/material-prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: cashierToken,
      body: { harga_per_satuan: 200000 },
    });
    assert.equal(deniedPriceEdit.status, 403);

    // Pemilik mengubah harga menjadi 200000 (qty 10) -> WMA baru = (10*100000 + 10*200000)/20 = 150000
    const editedPrice = await api(`/material-prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        material_id: tempMatAId,
        tanggal: '2026-11-22',
        harga_per_satuan: 200000,
        qty_beli: 10,
        sumber: 'OCR',
      },
    });
    assert.equal(editedPrice.status, 200);
    assert.equal(editedPrice.json.data.price.sumber, 'ocr');
    assert.equal(editedPrice.json.data.wma_baru, 150000);

    const checkMatA = await api(`/materials/${tempMatAId}`, { token: ownerToken });
    assert.equal(checkMatA.json.data.material.harga_rata_rata_tertimbang, 150000);

    // Pindahkan entri ke bahan B dan cek WMA kedua bahan terhitung ulang
    const movedPrice = await api(`/material-prices/${targetPriceRow.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        material_id: tempMatBId,
        harga_per_satuan: 90000,
        qty_beli: 5,
        sumber: 'SEED',
      },
    });
    assert.equal(movedPrice.status, 200);
    assert.equal(movedPrice.json.data.material_id, tempMatBId);
    assert.equal(movedPrice.json.data.wma_baru, 90000);

    const checkMatAAfterMove = await api(`/materials/${tempMatAId}`, { token: ownerToken });
    assert.equal(checkMatAAfterMove.json.data.material.harga_rata_rata_tertimbang, 100000);
  } finally {
    await query('DELETE FROM products WHERE id = ?', [tempProdId]);
    if (tempMatAId) await query('DELETE FROM materials WHERE id = ?', [tempMatAId]);
    if (tempMatBId) await query('DELETE FROM materials WHERE id = ?', [tempMatBId]);
  }
});

test('11. Penambahan otomatis kategori kustom dan bahan baku baru + WMA dari verifikasi pengeluaran/OCR (/expenses)', async () => {
  let exp1Id = null;
  let exp2Id = null;
  let autoMatId = null;

  try {
    const firstExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Kemasan Jaya Probolinggo',
        tanggal: '2026-11-22',
        kategori: 'kemasan_eksklusif',
        total: 250000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            material_id: null,
            nama_item: 'Box Kemasan Batik Kraft',
            kategori_bahan: 'kemasan_eksklusif',
            qty: 20,
            satuan: 'pcs',
            harga_satuan: 12500,
          },
        ],
      },
    });
    assert.equal(firstExp.status, 201);
    exp1Id = firstExp.json.data.expense.id;
    assert.equal(firstExp.json.data.expense.kategori, 'kemasan_eksklusif');
    assert.equal(firstExp.json.data.created_materials.length, 1);
    autoMatId = firstExp.json.data.created_materials[0].id;
    assert.equal(firstExp.json.data.created_materials[0].nama, 'Box Kemasan Batik Kraft');
    assert.equal(firstExp.json.data.created_materials[0].kategori_bahan, 'kemasan_eksklusif');
    assert.equal(firstExp.json.data.created_materials[0].stok_saat_ini, 20);
    assert.equal(firstExp.json.data.created_materials[0].harga_rata_rata_tertimbang, 12500);

    // Pastikan muncul di /materials dan /materials/prices
    const matListRes = await api('/materials', { token: ownerToken });
    const foundMat = matListRes.json.data.materials.find((m) => m.id === autoMatId);
    assert.ok(foundMat);
    assert.equal(foundMat.harga_rata_rata_tertimbang, 12500);

    const priceListRes = await api(`/materials/prices?material_id=${autoMatId}`, { token: ownerToken });
    assert.equal(priceListRes.json.data.prices.length, 1);
    assert.equal(priceListRes.json.data.prices[0].harga_per_satuan, 12500);

    // Simpan nota kedua dengan item yang sama (tanpa material_id): tidak membuat duplikat, melainkan memperbarui WMA & stok
    const secondExp = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Kemasan Jaya Probolinggo',
        tanggal: '2026-11-22',
        kategori: 'kemasan_eksklusif',
        total: 350000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_bahan: 'Box Kemasan Batik Kraft',
            qty: 20,
            satuan: 'pcs',
            harga_satuan: 17500,
          },
        ],
      },
    });
    assert.equal(secondExp.status, 201);
    exp2Id = secondExp.json.data.expense.id;
    assert.equal(secondExp.json.data.created_materials.length, 0);
    assert.equal(secondExp.json.data.wma_updates[0].wma_baru, 15000);
    assert.equal(secondExp.json.data.wma_updates[0].stok_baru, 40);
  } finally {
    if (exp1Id) {
      await query('DELETE FROM material_prices WHERE expense_id = ?', [exp1Id]);
      await query('DELETE FROM ocr_logs WHERE expense_id = ?', [exp1Id]);
      await query('DELETE FROM expenses WHERE id = ?', [exp1Id]);
    }
    if (exp2Id) {
      await query('DELETE FROM material_prices WHERE expense_id = ?', [exp2Id]);
      await query('DELETE FROM ocr_logs WHERE expense_id = ?', [exp2Id]);
      await query('DELETE FROM expenses WHERE id = ?', [exp2Id]);
    }
    if (autoMatId) {
      await query('DELETE FROM materials WHERE id = ?', [autoMatId]);
    }
  }
});

test('12. Urutan teratas Riwayat Pengeluaran terbaru, CRUD PUT/DELETE /expenses/:id + rollback stok/WMA, & pemisahan Laba Bersih OPEX vs bahan baku', async () => {
  const dashBefore = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
  assert.equal(dashBefore.status, 200);
  const netProfitBefore = dashBefore.json.data.kpi.laba_bersih;
  const opexBefore = dashBefore.json.data.kpi.biaya_operasional;
  const belanjaBahanBefore = dashBefore.json.data.kpi.belanja_bahan_baku;

  let createdExpId = null;
  let tempMatId = null;

  try {
    // Simpan pengeluaran bahan_baku bertanggal nota lampau (2024-05-15)
    const createRes = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Riwayat Teratas',
        tanggal: '2024-05-15',
        kategori: 'bahan_baku',
        total: 500000,
        sumber: 'ocr',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Kain Uji CRUD Pengeluaran',
            kategori_bahan: 'kain_mori',
            qty: 10,
            satuan: 'meter',
            harga_satuan: 50000,
          },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    createdExpId = createRes.json.data.expense.id;
    tempMatId = createRes.json.data.created_materials[0]?.id;
    assert.ok(tempMatId);

    // Pastikan muncul di indeks pertama daftar riwayat meskipun tanggal nota 2024-05-15
    const listRes = await api('/expenses', { token: ownerToken });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.expenses[0].id, createdExpId);

    // Pastikan Laba Bersih dan Biaya Operasional tidak terpotong ganda oleh belanja bahan baku
    const dashAfterBahan = await api('/dashboard/summary?data_origin=ASLI', { token: ownerToken });
    assert.equal(dashAfterBahan.status, 200);
    assert.equal(dashAfterBahan.json.data.kpi.belanja_bahan_baku, belanjaBahanBefore + 500000);
    assert.equal(dashAfterBahan.json.data.kpi.biaya_operasional, opexBefore);
    assert.equal(dashAfterBahan.json.data.kpi.laba_bersih, netProfitBefore);

    // Ambil detail GET /expenses/:id
    const detailRes = await api(`/expenses/${createdExpId}`, { token: ownerToken });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data.expense.items.length, 1);

    // Edit pengeluaran (PUT /expenses/:id): qty menjadi 15, harga_satuan menjadi 60000
    const editRes = await api(`/expenses/${createdExpId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        toko: 'Toko Uji Riwayat Teredit',
        status_verifikasi: 'perlu_verifikasi',
        items: [
          {
            material_id: tempMatId,
            nama_bahan: 'Kain Uji CRUD Pengeluaran',
            kategori_bahan: 'kain_mori',
            qty: 15,
            satuan: 'meter',
            harga_satuan: 60000,
          },
        ],
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.json.data.expense.toko, 'Toko Uji Riwayat Teredit');
    assert.equal(editRes.json.data.expense.total, 900000);
    assert.equal(editRes.json.data.expense.status_verifikasi, 'perlu_verifikasi');

    const matAfterEdit = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(matAfterEdit.json.data.material.stok_saat_ini, 15);
    assert.equal(matAfterEdit.json.data.material.harga_rata_rata_tertimbang, 60000);

    // Kasir ditolak menghapus pengeluaran
    const deniedDelete = await api(`/expenses/${createdExpId}`, {
      method: 'DELETE',
      token: cashierToken,
    });
    assert.equal(deniedDelete.status, 403);

    // Pemilik menghapus pengeluaran -> 404 setelahnya dan stok bahan dikembalikan ke 0
    const delRes = await api(`/expenses/${createdExpId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delRes.status, 200);

    const missingExp = await api(`/expenses/${createdExpId}`, { token: ownerToken });
    assert.equal(missingExp.status, 404);
    createdExpId = null;

    const matAfterDelete = await api(`/materials/${tempMatId}`, { token: ownerToken });
    assert.equal(matAfterDelete.json.data.material.stok_saat_ini, 0);
  } finally {
    if (createdExpId) {
      await query('DELETE FROM material_prices WHERE expense_id = ?', [createdExpId]);
      await query('DELETE FROM ocr_logs WHERE expense_id = ?', [createdExpId]);
      await query('DELETE FROM expenses WHERE id = ?', [createdExpId]);
    }
    if (tempMatId) {
      await query('DELETE FROM materials WHERE id = ?', [tempMatId]);
    }
  }
});

test('13. Filter & pencarian GET /api/v1/expenses (q kode/toko/item bahan, sumber, status_verifikasi, kategori, rentang tanggal hari berjalan, & validasi Joi)', async () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayWib = `${nowWib.getUTCFullYear()}-${String(nowWib.getUTCMonth() + 1).padStart(2, '0')}-${String(nowWib.getUTCDate()).padStart(2, '0')}`;

  let expOcrId = null;
  let expManualId = null;
  let tempMat1Id = null;
  let tempMat2Id = null;

  try {
    const res1 = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'CV Filter Kemasan Solo',
        tanggal: todayWib,
        kategori: 'uji_filter_kemasan',
        total: 100000,
        sumber: 'ocr',
        status_verifikasi: 'perlu_verifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Kotak Batik Uji Filter 13',
            kategori_bahan: 'kemasan',
            qty: 4,
            satuan: 'box',
            harga_satuan: 25000,
          },
        ],
      },
    });
    assert.equal(res1.status, 201);
    expOcrId = res1.json.data.expense.id;
    const expOcrKode = res1.json.data.expense.kode_pengeluaran;
    tempMat1Id = res1.json.data.created_materials[0]?.id;

    const res2 = await api('/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        toko: 'Toko Filter Listrik Lama',
        tanggal: '2024-06-10',
        kategori: 'operasional',
        total: 75000,
        sumber: 'manual',
        status_verifikasi: 'terverifikasi',
        data_origin: 'ASLI',
        items: [
          {
            nama_item: 'Token Listrik Uji Filter 13',
            kategori_bahan: 'operasional',
            qty: 1,
            satuan: 'paket',
            harga_satuan: 75000,
          },
        ],
      },
    });
    assert.equal(res2.status, 201);
    expManualId = res2.json.data.expense.id;
    tempMat2Id = res2.json.data.created_materials[0]?.id;

    // 1. Cari lewat kode pengeluaran (?q=)
    const byCode = await api(`/expenses?q=${encodeURIComponent(expOcrKode)}`, { token: ownerToken });
    assert.equal(byCode.status, 200);
    assert.equal(byCode.json.data.expenses.length, 1);
    assert.equal(byCode.json.data.expenses[0].id, expOcrId);

    // 2. Cari lewat nama item bahan di dalam nota (?search=)
    const byItem = await api(`/expenses?search=${encodeURIComponent('Kotak Batik Uji Filter 13')}`, {
      token: ownerToken,
    });
    assert.equal(byItem.status, 200);
    assert.ok(byItem.json.data.expenses.some((e) => e.id === expOcrId));
    assert.ok(!byItem.json.data.expenses.some((e) => e.id === expManualId));

    // 3. Gabungan filter sumber, status_verifikasi, dan kategori + validasi summary
    const combo = await api(
      '/expenses?sumber=ocr&status_verifikasi=perlu_verifikasi&kategori=uji_filter_kemasan',
      { token: ownerToken },
    );
    assert.equal(combo.status, 200);
    assert.equal(combo.json.data.expenses.length, 1);
    assert.equal(combo.json.data.expenses[0].id, expOcrId);
    assert.equal(combo.json.data.summary.total_count, 1);
    assert.equal(combo.json.data.summary.total_nominal, 100000);
    assert.equal(combo.json.data.summary.perlu_verifikasi_count, 1);

    // 4. Filter rentang tanggal hari berjalan WIB
    const todayRange = await api(`/expenses?start_date=${todayWib}&end_date=${todayWib}`, {
      token: ownerToken,
    });
    assert.equal(todayRange.status, 200);
    assert.ok(todayRange.json.data.expenses.some((e) => e.id === expOcrId));
    assert.ok(!todayRange.json.data.expenses.some((e) => e.id === expManualId));

    // 5. Filter rentang tanggal terbalik tetap di-swap dan menjaring 2024-06-10
    const swappedRange = await api('/expenses?start_date=2024-06-15&end_date=2024-06-01', {
      token: ownerToken,
    });
    assert.equal(swappedRange.status, 200);
    assert.ok(swappedRange.json.data.expenses.some((e) => e.id === expManualId));

    // 6. available_categories tetap menyertakan kategori dinamis meski daftar sedang difilter kategori lain
    const filteredOp = await api('/expenses?kategori=operasional', { token: ownerToken });
    assert.equal(filteredOp.status, 200);
    assert.ok(filteredOp.json.data.available_categories.includes('uji_filter_kemasan'));

    // 7. Validasi Joi query menolak sumber & tanggal kalender tidak valid
    const badSumber = await api('/expenses?sumber=invalid_source', { token: ownerToken });
    assert.equal(badSumber.status, 400);
    assert.equal(badSumber.json.code, 'VALIDATION_ERROR');

    const badDate = await api('/expenses?start_date=2026-99-99', { token: ownerToken });
    assert.equal(badDate.status, 400);
    assert.equal(badDate.json.code, 'VALIDATION_ERROR');
  } finally {
    for (const id of [expOcrId, expManualId]) {
      if (id) {
        await query('DELETE FROM material_prices WHERE expense_id = ?', [id]);
        await query('DELETE FROM ocr_logs WHERE expense_id = ?', [id]);
        await query('DELETE FROM expenses WHERE id = ?', [id]);
      }
    }
    for (const matId of [tempMat1Id, tempMat2Id]) {
      if (matId) {
        await query('DELETE FROM materials WHERE id = ?', [matId]);
      }
    }
  }
});

test('14. Audit seluruh rute Edit (PUT) & Hapus (DELETE) Express dan CRUD penuh transaksi POS, resep HPP, master bahan, & riwayat harga', async () => {
  // 1. Verifikasi seluruh route PUT & DELETE penting terdaftar pada router Express
  const registeredRoutes = [];
  for (const layer of app._router.stack) {
    if (layer.name === 'router' && layer.regexp && layer.handle?.stack) {
      const prefixMatch = layer.regexp.source
        .replace(/\\\/\?\(\?=\\\/\|\$\)/g, '')
        .replace(/\\\//g, '/')
        .replace(/^\^/, '');
      for (const sub of layer.handle.stack) {
        if (sub.route) {
          const methods = Object.keys(sub.route.methods).map((m) => m.toUpperCase());
          registeredRoutes.push({ path: `${prefixMatch}${sub.route.path}`, methods });
        }
      }
    }
  }
  const hasRoute = (path, method) =>
    registeredRoutes.some((r) => r.path === path && r.methods.includes(method));

  assert.ok(hasRoute('/api/v1/expenses/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/expenses/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/materials/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/materials/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/products/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/products/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/material-prices/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/material-prices/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/material-prices/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/transactions/:id', 'DELETE'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'GET'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'PUT'));
  assert.ok(hasRoute('/api/v1/hpp/recipes/:id', 'DELETE'));

  const prodList = await api('/products', { token: ownerToken });
  const matList = await api('/materials', { token: ownerToken });
  const targetProd = prodList.json.data.products[0];
  const initialStock = Number(targetProd.stok_tersedia);

  let tempTrxId = null;
  let tempRecipeId = null;
  let tempMatId = null;

  try {
    // 2. Uji lengkap Transaksi POS: POST -> GET -> PUT -> DELETE + pemulihan stok
    const createTrx = await api('/transactions', {
      method: 'POST',
      token: ownerToken,
      body: {
        pelanggan_tipe: 'B2C',
        nama_pelanggan_anonim: 'Uji CRUD POS Sementara',
        metode_bayar: 'tunai',
        status_bayar: 'dp',
        data_origin: 'SINTETIS',
        confirm_below_hpp: true,
        items: [{ product_id: targetProd.id, qty: 2, harga_satuan: targetProd.harga_katalog }],
      },
    });
    assert.equal(createTrx.status, 201);
    tempTrxId = createTrx.json.data.transaction.id;

    const getTrx = await api(`/transactions/${tempTrxId}`, { token: ownerToken });
    assert.equal(getTrx.status, 200);

    const putTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        nama_pelanggan_anonim: 'Uji CRUD POS Diperbarui',
        pelanggan_tipe: 'B2B',
        metode_bayar: 'transfer',
        status_bayar: 'lunas',
      },
    });
    assert.equal(putTrx.status, 200);
    assert.equal(putTrx.json.data.transaction.nama_pelanggan_anonim, 'Uji CRUD POS Diperbarui');
    assert.equal(putTrx.json.data.transaction.status_bayar, 'lunas');

    const cashierDelTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'DELETE',
      token: cashierToken,
    });
    assert.equal(cashierDelTrx.status, 403);

    const delTrx = await api(`/transactions/${tempTrxId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delTrx.status, 200);
    tempTrxId = null;

    const prodAfterDel = await api(`/products/${targetProd.id}`, { token: ownerToken });
    assert.equal(Number(prodAfterDel.json.data.product.stok_tersedia), initialStock);

    // 3. Uji lengkap Resep HPP: POST -> GET -> PUT -> DELETE
    const firstMat = matList.json.data.materials[0];
    const createRec = await api('/hpp/recipes', {
      method: 'POST',
      token: ownerToken,
      body: {
        product_id: targetProd.id,
        nama_resep: 'Resep Uji CRUD 14',
        yield_qty: 2,
        m_target: 0.4,
        m_canting: 2,
        u_canting: 50000,
        u_warna: 40000,
        u_lorod: 20000,
        biaya_energi: 15000,
        biaya_kemasan: 10000,
        nilai_perolehan: 1000000,
        nilai_sisa: 100000,
        umur_pakai: 100,
        alokasi_alat: 1,
        items: [{ material_id: firstMat.id, pemakaian_qty: 2, susut_persen: 0, jumlah_celup: 1 }],
      },
    });
    assert.equal(createRec.status, 201);
    tempRecipeId = createRec.json.data.recipe.id;

    const getRec = await api(`/hpp/recipes/${tempRecipeId}`, { token: ownerToken });
    assert.equal(getRec.status, 200);

    const delRec = await api(`/hpp/recipes/${tempRecipeId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delRec.status, 200);
    const missingRec = await api(`/hpp/recipes/${tempRecipeId}`, { token: ownerToken });
    assert.equal(missingRec.status, 404);
    tempRecipeId = null;

    // 4. Uji lengkap PUT & DELETE Master Bahan Baku termasuk kode_bahan + GET /material-prices/:id
    const createMat = await api('/materials', {
      method: 'POST',
      token: ownerToken,
      body: {
        kode_bahan: 'MAT-CRUD14-A',
        nama: 'Bahan Uji CRUD 14',
        kategori_bahan: 'kemasan',
        satuan: 'pcs',
        stok_saat_ini: 10,
        stok_minimum: 2,
        harga_rata_rata_tertimbang: 1500,
        data_origin: 'ASLI',
      },
    });
    assert.equal(createMat.status, 201);
    tempMatId = createMat.json.data.material.id;

    const putMat = await api(`/materials/${tempMatId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        kode_bahan: 'MAT-CRUD14-B',
        nama: 'Bahan Uji CRUD 14 Edit',
        kategori_bahan: 'kemasan_eksklusif',
        satuan: 'box',
        stok_saat_ini: 25,
        stok_minimum: 5,
        harga_rata_rata_tertimbang: 2500,
      },
    });
    assert.equal(putMat.status, 200);
    assert.equal(putMat.json.data.material.kode_bahan, 'MAT-CRUD14-B');
    assert.equal(putMat.json.data.material.stok_saat_ini, 25);

    const pricesList = await api('/material-prices', { token: ownerToken });
    assert.equal(pricesList.status, 200);
    if (pricesList.json.data.prices.length > 0) {
      const onePriceId = pricesList.json.data.prices[0].id;
      const getOnePrice = await api(`/material-prices/${onePriceId}`, { token: ownerToken });
      assert.equal(getOnePrice.status, 200);
      assert.equal(getOnePrice.json.data.price.id, onePriceId);
    }

    const delMat = await api(`/materials/${tempMatId}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delMat.status, 200);
    tempMatId = null;
  } finally {
    if (tempTrxId) {
      await query('DELETE FROM transaction_items WHERE transaction_id = ?', [tempTrxId]);
      await query('DELETE FROM transactions WHERE id = ?', [tempTrxId]);
    }
    if (tempRecipeId) {
      await query('DELETE FROM hpp_recipe_items WHERE recipe_id = ?', [tempRecipeId]);
      await query('DELETE FROM hpp_recipes WHERE id = ?', [tempRecipeId]);
    }
    if (tempMatId) {
      await query('DELETE FROM material_prices WHERE material_id = ?', [tempMatId]);
      await query('DELETE FROM materials WHERE id = ?', [tempMatId]);
    }
  }
});

test('15. Pengamanan akun nonaktif (401/403), penolakan RBAC kasir di seluruh rute sensitif, & rate limiting login (429)', async () => {
  const probeId = crypto.randomUUID();
  const probeEmail = `inactive.probe.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
  const probePassword = `${crypto.randomBytes(10).toString('hex')}Cc3!`;
  const probeHash = await bcrypt.hash(probePassword, 10);

  try {
    await query(
      'INSERT INTO users (id, nama, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [probeId, 'Akun Uji Nonaktif', probeEmail, probeHash, 'cashier', 1],
    );

    const activeLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: probeEmail, password: probePassword },
    });
    assert.equal(activeLogin.status, 200);
    const issuedToken = activeLogin.json.data.token;

    // Nonaktifkan akun -> token lama ditolak 401 dan login baru ditolak 403 ACCOUNT_INACTIVE
    await query('UPDATE users SET is_active = 0 WHERE id = ?', [probeId]);

    const meAfterDeactivate = await api('/auth/me', { token: issuedToken });
    assert.equal(meAfterDeactivate.status, 401);
    assert.equal(meAfterDeactivate.json.code, 'UNAUTHORIZED');

    const loginInactive = await api('/auth/login', {
      method: 'POST',
      body: { email: probeEmail, password: probePassword },
    });
    assert.equal(loginInactive.status, 403);
    assert.equal(loginInactive.json.code, 'ACCOUNT_INACTIVE');

    // Verifikasi RBAC 403 kasir pada rute sensitif pemilik
    const dummyId = '00000000-0000-0000-0000-000000000000';
    const cashierBlockedTargets = [
      ['GET', '/dashboard/summary'],
      ['POST', '/products', { kode_produk: 'BLK-1', nama: 'Uji Blokir', kategori: 'Kain Batik Tulis', harga_katalog: 1000 }],
      ['DELETE', `/expenses/${dummyId}`],
      ['DELETE', `/transactions/${dummyId}`],
      ['DELETE', `/hpp/recipes/${dummyId}`],
    ];
    for (const [method, endpoint, body] of cashierBlockedTargets) {
      const blocked = await api(endpoint, { method, token: cashierToken, body });
      assert.equal(blocked.status, 403, `Kasir seharusnya 403 pada ${method} ${endpoint}`);
      assert.equal(blocked.json.code, 'FORBIDDEN');
    }

    // Verifikasi rate limiter login mengembalikan 429 setelah melewati batas maxAttempts
    resetLoginRateLimit();
    const rateTargetEmail = `ratelimit.${crypto.randomBytes(4).toString('hex')}@azryabatik.local`;
    for (let i = 0; i < env.loginRateLimit.maxAttempts; i += 1) {
      const attempt = await api('/auth/login', {
        method: 'POST',
        body: { email: rateTargetEmail, password: 'WrongPassword123!' },
      });
      assert.equal(attempt.status, 401);
    }
    const blockedAttempt = await api('/auth/login', {
      method: 'POST',
      body: { email: rateTargetEmail, password: 'WrongPassword123!' },
    });
    assert.equal(blockedAttempt.status, 429);
    assert.equal(blockedAttempt.json.code, 'RATE_LIMITED');
    assert.ok(Number(blockedAttempt.headers.get('retry-after')) >= 1);
  } finally {
    resetLoginRateLimit();
    await query('DELETE FROM users WHERE id = ?', [probeId]).catch(() => {});
  }
});

test('16. POS segmen & metode bayar kustom, DP + sisa_tagihan + kalender bayar, edit item (delta stok), pelunasan, & akurasi Dashboard', async () => {
  const prodRes = await api('/products', { token: ownerToken });
  assert.equal(prodRes.status, 200);
  const targetProduct = prodRes.json.data.products[0];
  assert.ok(targetProduct);

  const initialStock = Number(targetProduct.stok_tersedia);
  const unitPrice = Number(targetProduct.harga_katalog);
  const customSegment = 'Komunitas Wastra Probolinggo';
  const customMethod = 'QRIS Dinamis';

  let createdTrxId = null;
  try {
    // 1. Validasi DP >= total harus ditolak 400
    const badDpHigh = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        tanggal: '2026-11-28',
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Uji Validasi DP Berlebih',
        metode_bayar: customMethod,
        status_bayar: 'dp',
        nominal_dibayar: unitPrice * 2,
        tanggal_bayar: '2026-11-28',
        data_origin: 'ASLI',
        items: [{ product_id: targetProduct.id, qty: 2, harga_satuan: unitPrice }],
      },
    });
    assert.equal(badDpHigh.status, 400);
    assert.equal(badDpHigh.json.code, 'VALIDATION_ERROR');

    // 2. Buat transaksi dengan segmen kustom, metode bayar kustom, DP kustom (30%), & tanggal bayar/jatuh tempo
    const totalSale = unitPrice * 2;
    const customDp = Math.round(totalSale * 0.3);
    const expectedRemaining = Math.round((totalSale - customDp) * 100) / 100;

    const dashBefore = await api('/dashboard/summary', {
      token: ownerToken,
    });
    assert.equal(dashBefore.status, 200);

    const createRes = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        tanggal: '2026-11-28',
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Kolektor Komunitas Uji',
        metode_bayar: customMethod,
        status_bayar: 'dp',
        nominal_dibayar: customDp,
        tanggal_bayar: '2026-11-28',
        tanggal_jatuh_tempo: '2026-12-05',
        data_origin: 'ASLI',
        items: [{ product_id: targetProduct.id, qty: 2, harga_satuan: unitPrice }],
      },
    });
    assert.equal(createRes.status, 201);
    const createdTrx = createRes.json.data.transaction;
    createdTrxId = createdTrx.id;
    assert.equal(createdTrx.pelanggan_tipe, customSegment);
    assert.equal(createdTrx.metode_bayar, customMethod);
    assert.equal(createdTrx.status_bayar, 'dp');
    assert.equal(Number(createdTrx.nominal_dibayar), customDp);
    assert.equal(Number(createdTrx.sisa_tagihan), expectedRemaining);
    assert.ok(createdTrx.tanggal_bayar);
    assert.equal(createdTrx.tanggal_jatuh_tempo, '2026-12-05');

    // 3. Opsi dinamis segmen & metode tersimpan terbaca di GET /transactions
    const listRes = await api('/transactions', { token: cashierToken });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.data.available_segments.includes(customSegment));
    assert.ok(listRes.json.data.available_payment_methods.includes(customMethod));

    // 4. Dashboard merefleksikan nominal_dibayar & sisa_tagihan aktual + segmen kustom
    const dashCustom = await api(`/dashboard/summary?segmen=${encodeURIComponent(customSegment)}`, {
      token: ownerToken,
    });
    assert.equal(dashCustom.status, 200);
    assert.equal(Number(dashCustom.json.data.kpi.kas_masuk_diterima), customDp);
    assert.equal(Number(dashCustom.json.data.kpi.piutang_tertunda), expectedRemaining);
    assert.ok(dashCustom.json.data.available_segments.includes(customSegment));

    // 5. Edit full transaksi: ubah qty item 2 -> 3 dan lunasi status DP -> Lunas
    const updateRes = await api(`/transactions/${createdTrxId}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        pelanggan_tipe: customSegment,
        nama_pelanggan_anonim: 'Kolektor Komunitas Uji (Lunas)',
        metode_bayar: customMethod,
        status_bayar: 'lunas',
        tanggal: '2026-11-28',
        tanggal_bayar: '2026-11-29',
        items: [{ product_id: targetProduct.id, qty: 3, harga_satuan: unitPrice }],
      },
    });
    assert.equal(updateRes.status, 200);
    const updatedTrx = updateRes.json.data.transaction;
    assert.equal(updatedTrx.total, unitPrice * 3);
    assert.equal(updatedTrx.status_bayar, 'lunas');
    assert.equal(Number(updatedTrx.nominal_dibayar), unitPrice * 3);
    assert.equal(Number(updatedTrx.sisa_tagihan), 0);
    assert.equal(updatedTrx.tanggal_jatuh_tempo, null);

    // Pastikan stok produk berkurang tepat 3 unit dari stok awal
    const prodMidRes = await api(`/products/${targetProduct.id}`, { token: ownerToken });
    assert.equal(prodMidRes.status, 200);
    assert.equal(Number(prodMidRes.json.data.product.stok_tersedia), Math.max(0, initialStock - 3));
  } finally {
    if (createdTrxId) {
      await api(`/transactions/${createdTrxId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      // Pastikan stok kembali presisi ke nilai awal apabila stok awal sempat < 3
      await query('UPDATE products SET stok_tersedia = ? WHERE id = ?', [initialStock, targetProduct.id]).catch(
        () => {},
      );
    }
  }
});

test('17. Audit HPP: validasi NS <= NP, product_id PUT resep, sinkronisasi snapshot HPP saat WMA berubah & proteksi POS', async () => {
  const moriId = '33333333-3333-4333-8333-333333333301';
  const prodId = '22222222-2222-4222-8222-222222222201';
  const recipeId = '66666666-6666-4666-8666-666666666601';

  // 1. Validasi NS > NP pada POST /hpp/calculate harus ditolak 400
  const invalidCalc = await api('/hpp/calculate', {
    method: 'POST',
    token: ownerToken,
    body: {
      nilai_perolehan: 100000,
      nilai_sisa: 250000,
      umur_pakai: 100,
      alokasi_alat: 1,
      items: [{ material_id: moriId, pemakaian_qty: 2.5, susut_persen: 4, jumlah_celup: 1 }],
    },
  });
  assert.equal(invalidCalc.status, 400);
  assert.equal(invalidCalc.json.code, 'VALIDATION_ERROR');

  // 2. PUT /hpp/recipes/:id dengan product_id fiktif harus ditolak 404 NOT_FOUND
  const curRecipeRes = await api(`/hpp/recipes/${recipeId}`, { token: ownerToken });
  assert.equal(curRecipeRes.status, 200);
  const curRecipe = curRecipeRes.json.data.recipe;
  const fakeProdPut = await api(`/hpp/recipes/${recipeId}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      product_id: '00000000-0000-0000-0000-000000000000',
      nama_resep: curRecipe.nama_resep,
      yield_qty: curRecipe.yield_qty,
      m_target: curRecipe.m_target,
      m_canting: curRecipe.m_canting,
      u_canting: curRecipe.u_canting,
      u_warna: curRecipe.u_warna,
      u_lorod: curRecipe.u_lorod,
      biaya_energi: curRecipe.biaya_energi,
      biaya_kemasan: curRecipe.biaya_kemasan,
      nilai_perolehan: curRecipe.nilai_perolehan,
      nilai_sisa: curRecipe.nilai_sisa,
      umur_pakai: curRecipe.umur_pakai,
      alokasi_alat: curRecipe.alokasi_alat,
      items: curRecipe.items.map((it) => ({
        material_id: it.material_id,
        pemakaian_qty: it.pemakaian_qty,
        susut_persen: it.susut_persen,
        jumlah_celup: it.jumlah_celup,
      })),
    },
  });
  assert.equal(fakeProdPut.status, 404);
  assert.equal(fakeProdPut.json.code, 'NOT_FOUND');

  // 2b. Ubah product_id resep via PUT /hpp/recipes/:id dan pastikan tersimpan persisten lalu kembalikan ke semula
  const secondProdId = '22222222-2222-4222-8222-222222222202';
  const recipeItemsPayload = curRecipe.items.map((it) => ({
    material_id: it.material_id,
    pemakaian_qty: it.pemakaian_qty,
    susut_persen: it.susut_persen,
    jumlah_celup: it.jumlah_celup,
  }));
  const recipeBasePayload = {
    nama_resep: curRecipe.nama_resep,
    yield_qty: curRecipe.yield_qty,
    m_target: curRecipe.m_target,
    m_canting: curRecipe.m_canting,
    u_canting: curRecipe.u_canting,
    u_warna: curRecipe.u_warna,
    u_lorod: curRecipe.u_lorod,
    biaya_energi: curRecipe.biaya_energi,
    biaya_kemasan: curRecipe.biaya_kemasan,
    nilai_perolehan: curRecipe.nilai_perolehan,
    nilai_sisa: curRecipe.nilai_sisa,
    umur_pakai: curRecipe.umur_pakai,
    alokasi_alat: curRecipe.alokasi_alat,
    items: recipeItemsPayload,
  };
  try {
    const switchProdRes = await api(`/hpp/recipes/${recipeId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { ...recipeBasePayload, product_id: secondProdId },
    });
    assert.equal(switchProdRes.status, 200);
    assert.equal(switchProdRes.json.data.recipe.product_id, secondProdId);

    const verifySwitchRes = await api(`/hpp/recipes/${recipeId}`, { token: ownerToken });
    assert.equal(verifySwitchRes.status, 200);
    assert.equal(verifySwitchRes.json.data.recipe.product_id, secondProdId);
  } finally {
    await api(`/hpp/recipes/${recipeId}`, {
      method: 'PUT',
      token: ownerToken,
      body: { ...recipeBasePayload, product_id: prodId },
    }).catch(() => {});
  }

  // 3. Sinkronisasi otomatis WMA bahan baku -> hpp_recipes.hpp_unit_snapshot -> products -> proteksi POS
  const [matBeforeRes, prodBeforeRes] = await Promise.all([
    api(`/materials/${moriId}`, { token: ownerToken }),
    api(`/products/${prodId}`, { token: ownerToken }),
  ]);
  assert.equal(matBeforeRes.status, 200);
  assert.equal(prodBeforeRes.status, 200);
  const origWma = Number(matBeforeRes.json.data.material.harga_rata_rata_tertimbang);
  const origStock = Number(matBeforeRes.json.data.material.stok_saat_ini);
  const origProdHpp = Number(prodBeforeRes.json.data.product.hpp_unit_snapshot);

  let createdPriceId = null;
  try {
    // Tambah riwayat harga Kain Mori sangat tinggi agar WMA & HPP naik signifikan
    const priceRes = await api(`/materials/${moriId}/prices`, {
      method: 'POST',
      token: ownerToken,
      body: {
        harga_per_satuan: origWma * 5,
        qty_beli: 100,
        sumber: 'manual',
        data_origin: 'ASLI',
      },
    });
    assert.equal(priceRes.status, 201);
    const listPrices = await api(`/materials/${moriId}`, { token: ownerToken });
    const recentPrices = listPrices.json.data.material.recent_prices || [];
    createdPriceId =
      recentPrices.find(
        (p) => Number(p.harga_per_satuan) === origWma * 5 && Number(p.qty_beli) === 100,
      )?.id || recentPrices[0]?.id;
    assert.ok(createdPriceId);

    const newWma = Number(priceRes.json.data.wma_baru);
    assert.ok(newWma > origWma);

    const prodAfterRes = await api(`/products/${prodId}`, { token: ownerToken });
    assert.equal(prodAfterRes.status, 200);
    const newProdHpp = Number(prodAfterRes.json.data.product.hpp_unit_snapshot);
    assert.ok(newProdHpp > origProdHpp, 'Snapshot HPP produk harus ikut naik saat WMA bahan naik');

    // Harga jual tepat di tengah antara HPP lama dan HPP baru harus diblokir POS (below_hpp_warning)
    const midPrice = Math.round((origProdHpp + newProdHpp) / 2);
    const posBlocked = await api('/transactions', {
      method: 'POST',
      token: cashierToken,
      body: {
        pelanggan_tipe: 'B2C',
        nama_pelanggan_anonim: 'Uji Sinkronisasi HPP WMA',
        metode_bayar: 'tunai',
        status_bayar: 'lunas',
        confirm_below_hpp: false,
        items: [{ product_id: prodId, qty: 1, harga_satuan: midPrice }],
      },
    });
    assert.equal(posBlocked.status, 400);
    assert.equal(posBlocked.json.data.below_hpp_warning, true);
  } finally {
    if (createdPriceId) {
      await api(`/material-prices/${createdPriceId}`, { method: 'DELETE', token: ownerToken }).catch(() => {});
      await query('UPDATE materials SET stok_saat_ini = ? WHERE id = ?', [origStock, moriId]).catch(() => {});
    }
  }

  // Pastikan HPP produk dan WMA kembali tepat ke nilai awal setelah riwayat harga uji dihapus
  const [matRestoredRes, prodRestoredRes] = await Promise.all([
    api(`/materials/${moriId}`, { token: ownerToken }),
    api(`/products/${prodId}`, { token: ownerToken }),
  ]);
  assert.equal(Number(matRestoredRes.json.data.material.harga_rata_rata_tertimbang), origWma);
  assert.equal(Number(prodRestoredRes.json.data.product.hpp_unit_snapshot), origProdHpp);
});

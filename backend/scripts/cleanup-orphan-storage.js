#!/usr/bin/env node
/**
 * M-08: pembersih orphan object storage (products/*, receipts/*).
 * Membandingkan object di storage dengan products.image_key & expenses.bukti_key,
 * lalu menghapus orphan berumur > 24 jam. Idempoten; aman untuk cron/systemd harian.
 * Dilarang mencetak kredensial; hanya ringkasan jumlah.
 */
const fs = require('fs');
const path = require('path');

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
const env = require('../src/config/env');
const { query, closePools } = require('../src/config/db');
const storage = require('../src/services/storage');

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LOCAL_PRODUCTS = path.resolve(__dirname, '../uploads');
const LOCAL_RECEIPTS = path.resolve(__dirname, '../private-uploads');

function walkLocal(root, prefix, out) {
  if (!fs.existsSync(root)) return;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) stack.push(full);
      else out.push({ key: `${prefix}/${path.relative(root, full).replace(/\\/g, '/')}`, at: st.mtimeMs });
    }
  }
}

async function listLocal() {
  const objects = [];
  walkLocal(LOCAL_PRODUCTS, 'products', objects);
  walkLocal(LOCAL_RECEIPTS, 'receipts', objects);
  return objects;
}

async function listS3() {
  const { S3Client, ListObjectsV2Command } = require('@aws-sdk/client-s3');
  const { endpoint, region, bucket, accessKeyId, secretAccessKey, forcePathStyle } = env.storage.s3;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return [];
  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle,
    credentials: { accessKeyId, secretAccessKey },
  });
  const objects = [];
  for (const prefix of ['products/', 'receipts/']) {
    let token;
    do {
      const res = await client.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const item of res.Contents || []) {
        objects.push({ key: item.Key, at: item.LastModified ? new Date(item.LastModified).getTime() : 0 });
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
  }
  return objects;
}

async function main() {
  const [{ rows: products }, { rows: expenses }] = await Promise.all([
    query('SELECT image_key FROM products WHERE image_key IS NOT NULL'),
    query('SELECT bukti_key FROM expenses WHERE bukti_key IS NOT NULL'),
  ]);
  const valid = new Set();
  for (const row of products) if (row.image_key) valid.add(row.image_key);
  for (const row of expenses) if (row.bukti_key) valid.add(row.bukti_key);

  const objects = env.storage.driver === 's3' ? await listS3() : await listLocal();
  const now = Date.now();
  let deleted = 0;
  let skippedYoung = 0;

  for (const obj of objects) {
    if (!obj.key || valid.has(obj.key)) continue;
    // Thumbnail produk adalah turunan image_key; jangan dianggap orphan.
    const derivedMain = obj.key.startsWith('products/thumb/')
      ? obj.key.replace('products/thumb/', 'products/')
      : null;
    if (derivedMain && valid.has(derivedMain)) continue;
    if (now - obj.at <= MAX_AGE_MS) {
      skippedYoung += 1;
      continue;
    }
    try {
      await storage.deleteObject(obj.key);
      deleted += 1;
    } catch {
      // Lewati object yang gagal dihapus; percobaan berikutnya akan menanganinya.
    }
  }

  console.log(
    JSON.stringify({
      level: 'info',
      scope: 'storage.orphan_cleanup',
      driver: env.storage.driver,
      listed: objects.length,
      deleted,
      skipped_young: skippedYoung,
    }),
  );
}

main()
  .catch((err) => {
    console.error(JSON.stringify({ level: 'error', scope: 'storage.orphan_cleanup', code: err?.code || 'UNKNOWN' }));
    process.exitCode = 1;
  })
  .finally(() => closePools());

import { formatDateId, formatDateTimeId, formatNumber, formatRupiah } from './format';

export const SEGMENT_PRESETS = [
  { value: 'B2G', label: 'B2G Instansi/Dinas' },
  { value: 'B2B', label: 'B2B Korporat/Sekolah' },
  { value: 'B2C', label: 'B2C Kolektor/Umum' },
];

export const PAYMENT_METHOD_PRESETS = [
  { value: 'transfer', label: 'Transfer Bank' },
  { value: 'tunai', label: 'Tunai' },
  { value: 'qris', label: 'QRIS' },
];

const STORAGE_KEY = 'azrya_custom_pos_options_v1';

const THERMAL_BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];

export function formatSegmentLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'B2C Kolektor/Umum';
  const matched = SEGMENT_PRESETS.find((item) => item.value.toLowerCase() === raw.toLowerCase());
  return matched ? matched.label : raw;
}

export function formatPaymentMethodLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'Transfer Bank';
  const matched = PAYMENT_METHOD_PRESETS.find((item) => item.value.toLowerCase() === raw.toLowerCase());
  return matched ? matched.label : raw;
}

export function formatPaymentStatusLabel(status) {
  if (status === 'lunas') return 'Lunas';
  if (status === 'dp') return 'DP (Uang Muka)';
  if (status === 'belum_bayar') return 'Belum Bayar';
  return String(status || 'Lunas');
}

export function mergeOptionLists(presets, serverValues = [], localValues = []) {
  const map = new Map();
  for (const p of presets) {
    map.set(p.value.toLowerCase(), { value: p.value, label: p.label, isCustom: false });
  }
  for (const raw of [...(serverValues || []), ...(localValues || [])]) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!map.has(key)) {
      map.set(key, { value: cleaned, label: cleaned, isCustom: true });
    }
  }
  return [...map.values()];
}

export function readStoredCustomOptions() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { segments: [], paymentMethods: [] };
  }
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      segments: Array.isArray(parsed.segments) ? parsed.segments : [],
      paymentMethods: Array.isArray(parsed.paymentMethods) ? parsed.paymentMethods : [],
    };
  } catch {
    return { segments: [], paymentMethods: [] };
  }
}

export function saveStoredCustomOption(kind, value) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const cleaned = String(value || '').trim();
  if (!cleaned) return;
  const current = readStoredCustomOptions();
  const list = kind === 'segment' ? current.segments : current.paymentMethods;
  const exists = list.some((item) => item.toLowerCase() === cleaned.toLowerCase());
  if (exists) return;
  const next = {
    segments: kind === 'segment' ? [...current.segments, cleaned] : current.segments,
    paymentMethods: kind === 'method' ? [...current.paymentMethods, cleaned] : current.paymentMethods,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi browser
  }
}

function padPair(left, right, width) {
  const l = String(left || '').slice(0, Math.max(8, width - String(right || '').length - 1));
  const r = String(right || '');
  const spaces = Math.max(1, width - l.length - r.length);
  return `${l}${' '.repeat(spaces)}${r}`;
}

function sanitizeAscii(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '');
}

export function computeTransactionPaymentSummary(trx) {
  const total = Number(trx?.total || 0);
  const status = trx?.status_bayar || 'lunas';
  const paid =
    trx?.nominal_dibayar !== null && trx?.nominal_dibayar !== undefined
      ? Number(trx.nominal_dibayar)
      : status === 'lunas'
        ? total
        : status === 'dp'
          ? Math.round(total * 0.5)
          : 0;
  const remaining =
    trx?.sisa_tagihan !== null && trx?.sisa_tagihan !== undefined
      ? Number(trx.sisa_tagihan)
      : Math.max(0, Math.round(total - paid));
  return { total, status, paid, remaining };
}

export function buildPlainTextReceipt(trx, lineWidth = 32) {
  if (!trx) return '';
  const sep = '-'.repeat(lineWidth);
  const dbl = '='.repeat(lineWidth);
  const { total, status, paid, remaining } = computeTransactionPaymentSummary(trx);
  const lines = [
    'AZRYA BATIK PROBOLINGGO',
    'Workshop & Galeri Batik Tulis',
    dbl,
    `No. Nota : ${trx.kode_transaksi || '-'}`,
    `Tanggal  : ${formatDateTimeId(trx.tanggal)}`,
    `Pelanggan: ${trx.nama_pelanggan_anonim || '-'}`,
    `Segmen   : ${formatSegmentLabel(trx.pelanggan_tipe)}`,
    `Metode   : ${formatPaymentMethodLabel(trx.metode_bayar)}`,
    sep,
  ];

  for (const item of trx.items || []) {
    lines.push(sanitizeAscii(item.product_nama || 'Produk Batik'));
    const left = `${formatNumber(item.qty)} x ${formatRupiah(item.harga_satuan)}`;
    const right = formatRupiah(item.subtotal);
    lines.push(padPair(left, right, lineWidth));
  }

  lines.push(sep);
  lines.push(padPair('Total Penjualan', formatRupiah(total), lineWidth));
  lines.push(padPair('Status Bayar', formatPaymentStatusLabel(status), lineWidth));
  lines.push(padPair(status === 'dp' ? 'Uang Muka (DP)' : 'Nominal Dibayar', formatRupiah(paid), lineWidth));
  lines.push(padPair('Sisa Tagihan', formatRupiah(remaining), lineWidth));

  if (trx.tanggal_bayar) {
    lines.push(padPair(status === 'dp' ? 'Tgl Bayar DP' : 'Tgl Lunas', formatDateId(trx.tanggal_bayar), lineWidth));
  }
  if (trx.tanggal_jatuh_tempo && status !== 'lunas') {
    lines.push(padPair('Jatuh Tempo', formatDateId(trx.tanggal_jatuh_tempo), lineWidth));
  }

  lines.push(dbl);
  lines.push('Terima kasih atas kepercayaan');
  lines.push('Anda pada karya Azrya Batik.');
  return lines.map(sanitizeAscii).join('\n');
}

export function buildEscPosBytes(trx, widthMode = '58mm') {
  const lineWidth = widthMode === '80mm' ? 48 : 32;
  const textBody = buildPlainTextReceipt(trx, lineWidth);
  const headerCmd = [0x1b, 0x40, 0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01];
  const titleBytes = Array.from(new TextEncoder().encode('AZRYA BATIK\n'));
  const resetAlignCmd = [0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00];
  const bodyWithoutFirstLine = textBody.split('\n').slice(1).join('\n');
  const bodyBytes = Array.from(new TextEncoder().encode(`${bodyWithoutFirstLine}\n\n\n`));
  const cutCmd = [0x1d, 0x56, 0x42, 0x03];
  return new Uint8Array([...headerCmd, ...titleBytes, ...resetAlignCmd, ...bodyBytes, ...cutCmd]);
}

export function isWebBluetoothSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);
}

export async function connectBluetoothPrinter(onDisconnect) {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Peramban ini belum mendukung Web Bluetooth. Gunakan Google Chrome atau Microsoft Edge di desktop/Android, atau klik Cetak Browser (Thermal / Wi-Fi / USB).',
    );
  }

  let device;
  try {
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_BLE_SERVICES,
    });
  } catch (err) {
    if (err?.name === 'NotFoundError') {
      throw new Error('Pemilihan printer Bluetooth dibatalkan oleh pengguna.');
    }
    throw new Error(err?.message || 'Gagal membuka pemindai printer Bluetooth.');
  }

  if (onDisconnect) {
    device.addEventListener('gattserverdisconnected', () => {
      onDisconnect(device);
    });
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let writableChar = null;

  for (const service of services) {
    const chars = await service.getCharacteristics();
    const candidate = chars.find(
      (c) => c.properties?.writeWithoutResponse || c.properties?.write,
    );
    if (candidate) {
      writableChar = candidate;
      break;
    }
  }

  if (!writableChar) {
    throw new Error(
      `Perangkat "${device.name || 'Printer BLE'}" terhubung tetapi tidak menyediakan layanan cetak serial ESC/POS yang kompatibel.`,
    );
  }

  return {
    device,
    deviceName: device.name || 'Printer Thermal Bluetooth',
    characteristic: writableChar,
  };
}

export async function printViaBluetooth(connection, trx, widthMode = '58mm') {
  if (!connection?.characteristic) {
    throw new Error('Printer Bluetooth belum terhubung.');
  }
  const bytes = buildEscPosBytes(trx, widthMode);
  const chunkSize = 180;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.slice(offset, offset + chunkSize);
    if (connection.characteristic.properties?.writeWithoutResponse && connection.characteristic.writeValueWithoutResponse) {
      await connection.characteristic.writeValueWithoutResponse(slice);
    } else {
      await connection.characteristic.writeValue(slice);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export function downloadReceiptText(trx) {
  if (!trx || typeof window === 'undefined') return;
  const content = buildPlainTextReceipt(trx, 40);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Struk-${trx.kode_transaksi || 'AzryaBatik'}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

// Helper murni untuk format sumbu Y Rupiah ringkas & normalisasi data Combo Chart.
// Tanpa dependensi bundler agar dapat diuji langsung melalui `node --test`.

export interface TrendInputPoint {
  key?: string;
  periode?: string;
  label?: string;
  omzet?: number | string | null;
  pendapatan?: number | string | null;
  hpp?: number | string | null;
}

export interface NormalizedTrendPoint {
  key: string;
  xLabel: string;
  tooltipLabel: string;
  omzet: number;
  hpp: number;
  laba: number;
  margin_pct: number;
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const MONTH_LONG_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const MONTH_LOOKUP: Record<string, number> = {
  jan: 1,
  januari: 1,
  feb: 2,
  februari: 2,
  mar: 3,
  maret: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  jul: 7,
  juli: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
};

function toSafeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/** Format Rupiah ringkas untuk sumbu Y: `Rp0`, `Rp750rb`, `Rp12,5jt`, `Rp1,5M`, `-Rp2,5jt`. */
export function formatCompactRupiah(amount: number | string | null | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num === 0) return 'Rp0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);

  const formatScaled = (scaled: number, suffix: string) => {
    const rounded = Math.round(scaled * 10) / 10;
    const text = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(1).replace('.', ',');
    return `${sign}Rp${text}${suffix}`;
  };

  if (abs >= 999_950_000) return formatScaled(abs / 1_000_000_000, 'M');
  if (abs >= 999_950) return formatScaled(abs / 1_000_000, 'jt');
  if (abs >= 1_000) return formatScaled(abs / 1_000, 'rb');
  return `${sign}Rp${Math.round(abs)}`;
}

/** Format Rupiah penuh dengan spasi untuk tooltip: `Rp 39.620.000`, `-Rp 2.500.000`. */
export function formatTooltipRupiah(amount: number | string | null | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num === 0) return 'Rp 0';
  const abs = Math.round(Math.abs(num));
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return num < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

/** Format persentase margin Indonesia (koma desimal, 1 digit): `37,8%`. */
export function formatMarginPercent(pct: number | null | undefined): string {
  const num = Number(pct);
  if (!Number.isFinite(num)) return '0,0%';
  return `${new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(num)}%`;
}

interface ParsedPeriodKey {
  kind: 'month' | 'day' | 'raw';
  year?: number;
  month?: number;
  day?: number;
  rawLabel: string;
}

function parsePeriodMeta(row: TrendInputPoint): ParsedPeriodKey {
  const rawKey = String(row.key || '').trim();
  const rawLabel = String(row.periode || row.label || rawKey || '-').trim();

  // 1. ISO daily key: YYYY-MM-DD
  const dayMatch = (rawKey || rawLabel).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dayMatch) {
    const year = Number(dayMatch[1]);
    const month = Number(dayMatch[2]);
    const day = Number(dayMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { kind: 'day', year, month, day, rawLabel };
    }
  }

  // 2. ISO monthly key: YYYY-MM
  const monthMatch = (rawKey || rawLabel).match(/^(\d{4})-(\d{2})$/);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = Number(monthMatch[2]);
    if (month >= 1 && month <= 12) {
      return { kind: 'month', year, month, rawLabel };
    }
  }

  // 3. Text like "Nov 2026" or "November 2026" or "Nov"
  const textMonthMatch = rawLabel.match(/^([A-Za-z]+)(?:\s+(\d{4}))?$/);
  if (textMonthMatch) {
    const month = MONTH_LOOKUP[textMonthMatch[1].toLowerCase()];
    if (month) {
      const year = textMonthMatch[2] ? Number(textMonthMatch[2]) : undefined;
      return { kind: 'month', year, month, rawLabel };
    }
  }

  // 4. Text like "14 Des" or "14 Des 2026"
  const textDayMatch = rawLabel.match(/^(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?$/);
  if (textDayMatch) {
    const day = Number(textDayMatch[1]);
    const month = MONTH_LOOKUP[textDayMatch[2].toLowerCase()];
    if (month && day >= 1 && day <= 31) {
      const year = textDayMatch[3] ? Number(textDayMatch[3]) : undefined;
      return { kind: 'day', year, month, day, rawLabel };
    }
  }

  return { kind: 'raw', rawLabel };
}

/**
 * Normalisasi array tren menjadi seri siap render untuk Combo Chart:
 * - Menghitung `laba = omzet - hpp` dan `margin_pct` (aman terhadap `omzet === 0`, tanpa `NaN`/`Infinity`).
 * - Otomatis menambahkan 2 digit tahun (`Des '26`, `Jan '27`) pada sumbu X bila data melintasi > 1 tahun.
 */
export function normalizeTrendData(
  rows: ReadonlyArray<TrendInputPoint> | null | undefined
): NormalizedTrendPoint[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const parsed = rows.map((row) => parsePeriodMeta(row));
  const distinctYears = new Set(
    parsed.map((item) => item.year).filter((y): y is number => typeof y === 'number')
  );
  const spansMultipleYears = distinctYears.size > 1;

  return rows.map((row, index) => {
    const meta = parsed[index];
    const omzet = toSafeNumber(row.omzet ?? row.pendapatan);
    const hpp = toSafeNumber(row.hpp);
    const laba = Math.round((omzet - hpp) * 100) / 100;
    const margin_pct = omzet > 0 ? Math.round((laba / omzet) * 1000) / 10 : 0;

    let xLabel = meta.rawLabel;
    let tooltipLabel = meta.rawLabel;

    if (meta.kind === 'month' && meta.month) {
      const shortName = MONTH_SHORT_ID[meta.month - 1];
      const longName = MONTH_LONG_ID[meta.month - 1];
      xLabel =
        spansMultipleYears && meta.year
          ? `${shortName} '${String(meta.year).slice(-2)}`
          : shortName;
      tooltipLabel = meta.year ? `${longName} ${meta.year}` : longName;
    } else if (meta.kind === 'day' && meta.month && meta.day) {
      const shortName = MONTH_SHORT_ID[meta.month - 1];
      const longName = MONTH_LONG_ID[meta.month - 1];
      xLabel =
        spansMultipleYears && meta.year
          ? `${meta.day} ${shortName} '${String(meta.year).slice(-2)}`
          : `${meta.day} ${shortName}`;
      tooltipLabel = meta.year
        ? `${meta.day} ${longName} ${meta.year}`
        : `${meta.day} ${longName}`;
    }

    return {
      key: String(row.key || `${meta.rawLabel}-${index}`),
      xLabel,
      tooltipLabel,
      omzet,
      hpp,
      laba,
      margin_pct,
    };
  });
}

export function hasNegativeProfit(points: ReadonlyArray<NormalizedTrendPoint>): boolean {
  return points.some((point) => point.laba < 0);
}

export function buildTrendAriaLabel(
  points: ReadonlyArray<NormalizedTrendPoint>,
  periodDescription?: string
): string {
  if (points.length === 0) {
    return 'Grafik tren Omzet, HPP Produksi, dan Laba Kotor: belum ada data untuk filter ini.';
  }
  const first = points[0].tooltipLabel;
  const last = points[points.length - 1].tooltipLabel;
  const span = first === last ? first : `${first} hingga ${last}`;
  const context = periodDescription ? ` (${periodDescription})` : '';
  return `Grafik batang dan garis tren Omzet, HPP Produksi, dan Laba Kotor untuk ${points.length} titik periode dari ${span}${context}.`;
}

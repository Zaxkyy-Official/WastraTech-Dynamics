// Filter periode dinamis berbasis WIB (Asia/Jakarta, UTC+7 tanpa DST).
// Modul murni tanpa dependensi bundler agar bisa diuji langsung dengan `node --test`.

export type PeriodPresetKey =
  | 'all'
  | 'today'
  | 'last_7_days'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'specific_month'
  | 'custom_range';

export interface PeriodFilterState {
  preset: PeriodPresetKey;
  /** Khusus `specific_month`: bulan 1–12. */
  month?: number;
  /** Khusus `specific_month`: tahun empat digit. */
  year?: number;
  /** Khusus `custom_range`: `YYYY-MM-DD`. */
  start_date?: string;
  /** Khusus `custom_range`: `YYYY-MM-DD`. */
  end_date?: string;
}

export interface ResolvedPeriodRange {
  start_date?: string;
  end_date?: string;
  chip_label: string;
  range_label: string;
  swapped?: boolean;
}

export interface PeriodOption {
  value: PeriodPresetKey;
  label: string;
}

export const DEFAULT_PERIOD_STATE: PeriodFilterState = { preset: 'all' };

export const QUICK_PRESET_KEYS: ReadonlyArray<PeriodPresetKey> = [
  'all',
  'today',
  'last_7_days',
  'this_month',
  'last_month',
  'this_quarter',
  'this_year',
];

export const SPECIFIC_PRESET_KEYS: ReadonlyArray<PeriodPresetKey> = [
  'specific_month',
  'custom_range',
];

const ALL_PRESET_KEYS = new Set<string>([...QUICK_PRESET_KEYS, ...SPECIFIC_PRESET_KEYS]);

export const MONTH_SHORT_ID = [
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

export const MONTH_LONG_ID = [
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

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toIso({ year, month, day }: DateParts): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Jumlah hari dalam bulan (1–12), termasuk Februari tahun kabisat. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Tanggal kalender hari ini menurut WIB, terlepas dari zona waktu perangkat. */
export function getWibToday(now: Date = new Date()): DateParts {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  return {
    year: wib.getUTCFullYear(),
    month: wib.getUTCMonth() + 1,
    day: wib.getUTCDate(),
  };
}

function shiftDays(parts: DateParts, days: number): DateParts {
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function parseIsoDate(value: unknown): DateParts | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(ISO_DATE_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR || year > MAX_YEAR) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

/** `true` bila string adalah tanggal kalender valid `YYYY-MM-DD` (tahun 2000–2100). */
export function isValidIsoDate(value: unknown): value is string {
  return parseIsoDate(value) !== null;
}

function isValidMonth(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 12;
}

function isValidYear(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= MIN_YEAR && Number(value) <= MAX_YEAR;
}

function quarterOf(month: number): number {
  return Math.floor((month - 1) / 3) + 1;
}

function formatDayMonth(parts: DateParts): string {
  return `${parts.day} ${MONTH_SHORT_ID[parts.month - 1]}`;
}

function formatFullDate(parts: DateParts): string {
  return `${formatDayMonth(parts)} ${parts.year}`;
}

/** Label rentang ramah pemilik UMKM: `14 Des 2026`, `1 Des – 31 Des 2026`, `28 Des 2025 – 3 Jan 2026`. */
export function formatRangeLabel(startIso: string, endIso: string): string {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (!start || !end) return 'Semua waktu';
  if (startIso === endIso) return formatFullDate(start);
  if (start.year === end.year) return `${formatDayMonth(start)} – ${formatFullDate(end)}`;
  return `${formatFullDate(start)} – ${formatFullDate(end)}`;
}

function monthRange(year: number, month: number): { start: DateParts; end: DateParts } {
  return {
    start: { year, month, day: 1 },
    end: { year, month, day: daysInMonth(year, month) },
  };
}

/** Label preset dinamis (tidak ada bulan/tahun hardcoded). */
export function getPresetLabel(preset: PeriodPresetKey, now: Date = new Date()): string {
  const today = getWibToday(now);
  switch (preset) {
    case 'all':
      return 'Semua Periode';
    case 'today':
      return 'Hari Ini';
    case 'last_7_days':
      return '7 Hari Terakhir';
    case 'this_month':
      return `Bulan Ini (${MONTH_SHORT_ID[today.month - 1]} ${today.year})`;
    case 'last_month': {
      const prevYear = today.month === 1 ? today.year - 1 : today.year;
      const prevMonth = today.month === 1 ? 12 : today.month - 1;
      return `Bulan Lalu (${MONTH_SHORT_ID[prevMonth - 1]} ${prevYear})`;
    }
    case 'this_quarter':
      return `Triwulan Ini (Q${quarterOf(today.month)} ${today.year})`;
    case 'this_year':
      return `Tahun Ini (${today.year})`;
    case 'specific_month':
      return 'Pilih Bulan Tertentu...';
    case 'custom_range':
      return 'Rentang Tanggal Kustom...';
    default:
      return 'Semua Periode';
  }
}

/** Opsi dropdown terkelompok: Preset Cepat & Pilih Spesifik. */
export function getPeriodOptionGroups(now: Date = new Date()): {
  quick: PeriodOption[];
  specific: PeriodOption[];
} {
  return {
    quick: QUICK_PRESET_KEYS.map((key) => ({ value: key, label: getPresetLabel(key, now) })),
    specific: SPECIFIC_PRESET_KEYS.map((key) => ({ value: key, label: getPresetLabel(key, now) })),
  };
}

/** Daftar tahun dinamis (terbaru dulu): tahun ini s.d. `span - 1` tahun sebelumnya. */
export function getYearOptions(now: Date = new Date(), span = 4, include?: number): number[] {
  const { year } = getWibToday(now);
  const years: number[] = [];
  for (let i = 0; i < Math.max(1, span); i += 1) years.push(year - i);
  if (isValidYear(include) && !years.includes(include)) {
    years.push(include);
    years.sort((a, b) => b - a);
  }
  return years;
}

/** Nilai awal yang masuk akal saat pengguna berpindah ke preset spesifik. */
export function createPeriodState(
  preset: PeriodPresetKey,
  now: Date = new Date(),
  previous?: PeriodFilterState
): PeriodFilterState {
  const today = getWibToday(now);
  if (preset === 'specific_month') {
    return {
      preset,
      month: isValidMonth(previous?.month) ? previous?.month : today.month,
      year: isValidYear(previous?.year) ? previous?.year : today.year,
    };
  }
  if (preset === 'custom_range') {
    const fallbackStart = toIso({ year: today.year, month: today.month, day: 1 });
    const fallbackEnd = toIso(today);
    return {
      preset,
      start_date: isValidIsoDate(previous?.start_date) ? previous?.start_date : fallbackStart,
      end_date: isValidIsoDate(previous?.end_date) ? previous?.end_date : fallbackEnd,
    };
  }
  return { preset };
}

/**
 * Hitung rentang tanggal kanonik `YYYY-MM-DD` untuk `GET /dashboard/summary`.
 * `all` tidak menghasilkan `start_date`/`end_date` (backend menghitung semua waktu).
 */
export function resolvePeriodRange(
  state: PeriodFilterState | null | undefined,
  now: Date = new Date()
): ResolvedPeriodRange {
  const safe = sanitizePeriodState(state, now);
  const today = getWibToday(now);
  const build = (start: DateParts, end: DateParts, chip: string, swapped?: boolean) => {
    const startIso = toIso(start);
    const endIso = toIso(end);
    const resolved: ResolvedPeriodRange = {
      start_date: startIso,
      end_date: endIso,
      chip_label: chip,
      range_label: formatRangeLabel(startIso, endIso),
    };
    if (swapped) resolved.swapped = true;
    return resolved;
  };

  switch (safe.preset) {
    case 'today':
      return build(today, today, getPresetLabel('today', now));
    case 'last_7_days':
      return build(shiftDays(today, -6), today, getPresetLabel('last_7_days', now));
    case 'this_month': {
      const { start, end } = monthRange(today.year, today.month);
      return build(start, end, getPresetLabel('this_month', now));
    }
    case 'last_month': {
      const prevYear = today.month === 1 ? today.year - 1 : today.year;
      const prevMonth = today.month === 1 ? 12 : today.month - 1;
      const { start, end } = monthRange(prevYear, prevMonth);
      return build(start, end, getPresetLabel('last_month', now));
    }
    case 'this_quarter': {
      const q = quarterOf(today.month);
      const firstMonth = (q - 1) * 3 + 1;
      const lastMonth = firstMonth + 2;
      return build(
        { year: today.year, month: firstMonth, day: 1 },
        { year: today.year, month: lastMonth, day: daysInMonth(today.year, lastMonth) },
        getPresetLabel('this_quarter', now)
      );
    }
    case 'this_year':
      return build(
        { year: today.year, month: 1, day: 1 },
        { year: today.year, month: 12, day: 31 },
        getPresetLabel('this_year', now)
      );
    case 'specific_month': {
      const month = safe.month as number;
      const year = safe.year as number;
      const { start, end } = monthRange(year, month);
      return build(start, end, `${MONTH_LONG_ID[month - 1]} ${year}`);
    }
    case 'custom_range': {
      let start = parseIsoDate(safe.start_date) as DateParts;
      let end = parseIsoDate(safe.end_date) as DateParts;
      let swapped = false;
      if (toIso(start) > toIso(end)) {
        const tmp = start;
        start = end;
        end = tmp;
        swapped = true;
      }
      return build(start, end, 'Rentang Kustom', swapped);
    }
    case 'all':
    default:
      return { chip_label: 'Semua Periode', range_label: 'Semua waktu' };
  }
}

/**
 * Normalisasi state periode dari sumber tak tepercaya (localStorage / format lama).
 * Nilai lama seperti `"Mei 2026"`, `"Q2 2026"`, atau objek rusak → fallback aman `all`.
 */
export function sanitizePeriodState(raw: unknown, now: Date = new Date()): PeriodFilterState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_PERIOD_STATE };
  const candidate = raw as Record<string, unknown>;
  const preset = typeof candidate.preset === 'string' ? candidate.preset : '';
  if (!ALL_PRESET_KEYS.has(preset)) return { ...DEFAULT_PERIOD_STATE };

  if (preset === 'specific_month') {
    const month = Number(candidate.month);
    const year = Number(candidate.year);
    if (isValidMonth(month) && isValidYear(year)) return { preset, month, year };
    return createPeriodState('specific_month', now);
  }
  if (preset === 'custom_range') {
    const start = candidate.start_date;
    const end = candidate.end_date;
    if (isValidIsoDate(start) && isValidIsoDate(end)) {
      return { preset, start_date: start, end_date: end };
    }
    return createPeriodState('custom_range', now);
  }
  return { preset: preset as PeriodPresetKey };
}

/** Bentuk persist minimal: kunci preset + parameter khusus, tanpa tanggal hasil hitung. */
export function serializePeriodState(state: PeriodFilterState): PeriodFilterState {
  if (state.preset === 'specific_month') {
    return { preset: state.preset, month: state.month, year: state.year };
  }
  if (state.preset === 'custom_range') {
    return { preset: state.preset, start_date: state.start_date, end_date: state.end_date };
  }
  return { preset: state.preset };
}

/** Label singkat (≤40 karakter) untuk parameter `periode` di endpoint AI. */
export function getPeriodApiLabel(resolved: ResolvedPeriodRange): string {
  const label = resolved.start_date ? resolved.range_label : 'Semua Periode';
  return label.length > 40 ? label.slice(0, 40) : label;
}

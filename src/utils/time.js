/**
 * Util waktu: database menyimpan UTC, API menampilkan WIB (Asia/Jakarta).
 *
 * Asia/Jakarta tidak mengenal daylight saving time sejak 1921, jadi offset
 * +07:00 dapat dipakai sebagai konstanta. Untuk pembacaan nilai dari DB kami
 * tetap memakai Intl.DateTimeFormat dengan timeZone agar tidak ada asumsi
 * tersembunyi tentang zona waktu mesin.
 */

export const TIMEZONE = 'Asia/Jakarta';
export const WIB_OFFSET_MINUTES = 7 * 60;

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const wibFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * @param {Date} date
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number }}
 */
export function wibParts(date) {
  const asDate = toDate(date, 'date');
  const parts = Object.fromEntries(
    wibFormatter.formatToParts(asDate).map((part) => [part.type, part.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/**
 * 'YYYY-MM-DD' dalam WIB — dipakai untuk kode order dan filter laporan.
 * @param {Date} date
 * @returns {string}
 */
export function wibDayKey(date) {
  const { year, month, day } = wibParts(date);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * 'YYMMDD' dalam WIB (dipakai pada kode order).
 * @param {Date} date
 * @returns {string}
 */
export function wibShortDate(date) {
  return wibDayKey(date).slice(2).replaceAll('-', '');
}

/**
 * 'YYYY-MM-DD HH:mm:ss' dalam WIB untuk ditampilkan ke manusia.
 * @param {Date} date
 * @returns {string}
 */
export function formatWibDateTime(date) {
  if (!date) return null;
  const { year, month, day, hour, minute, second } = wibParts(date);
  const join = (value, size = 2) => String(value).padStart(size, '0');
  return `${join(year, 4)}-${join(month)}-${join(day)} ${join(hour)}:${join(minute)}:${join(second)}`;
}

/**
 * ISO string dengan penanda offset +07:00, contoh: 2026-11-07T14:05:00+07:00.
 * Ini format baku untuk field waktu pada response API.
 * @param {Date|null|undefined} date
 * @returns {string|null}
 */
export function toWibIso(date) {
  if (!date) return null;
  const asDate = toDate(date, 'date');
  const shifted = new Date(asDate.getTime() + WIB_OFFSET_MINUTES * 60_000);
  return `${shifted.toISOString().replace('Z', '')}+07:00`;
}

/**
 * Awal satu hari WIB sebagai objek Date (UTC).
 * @param {string} dayKey 'YYYY-MM-DD' (dianggap tanggal WIB)
 * @returns {Date}
 */
export function startOfWibDayUtc(dayKey) {
  if (!DATE_KEY_PATTERN.test(String(dayKey ?? ''))) {
    throw new TypeError('Format tanggal harus YYYY-MM-DD');
  }
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - WIB_OFFSET_MINUTES * 60_000);
}

/**
 * Rentang [start, end) untuk satu hari WIB.
 * @param {string} dayKey 'YYYY-MM-DD'
 * @returns {{ start: Date, end: Date }}
 */
export function wibDayRangeUtc(dayKey) {
  const start = startOfWibDayUtc(dayKey);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

/**
 * Tanggal WIB hari ini (berdasarkan jam server yang diset ke WIB, atau UTC).
 * @param {Date} [reference]
 * @returns {string}
 */
export function todayWib(reference = new Date()) {
  return wibDayKey(reference);
}

/** Tambah menit (boleh negatif) ke sebuah waktu. */
export function addMinutes(date, minutes) {
  return new Date(toDate(date, 'date').getTime() + minutes * 60_000);
}

/** Waktu sudah lewat? */
export function isPast(date, reference = new Date()) {
  return toDate(date, 'date').getTime() <= toDate(reference, 'reference').getTime();
}

/**
 * Normalisasi nilai waktu dari Prisma/string menjadi Date.
 * @param {Date|string|number|null|undefined} value
 * @param {string} [label]
 * @returns {Date|null}
 */
export function toDate(value, label = 'value') {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new TypeError(`Waktu "${label}" tidak valid`);
    }
    return value;
  }
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new TypeError(`Waktu "${label}" tidak valid: ${value}`);
    }
    return parsed;
  }
  throw new TypeError(`Waktu "${label}" kosong`);
}

export default {
  TIMEZONE,
  WIB_OFFSET_MINUTES,
  wibParts,
  wibDayKey,
  wibShortDate,
  formatWibDateTime,
  toWibIso,
  startOfWibDayUtc,
  wibDayRangeUtc,
  todayWib,
  addMinutes,
  isPast,
  toDate,
};

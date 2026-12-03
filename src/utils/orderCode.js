/**
 * Pembuat kode order dan token pelacakan.
 *
 * Kode order : ORD-YYMMDD-XXXX (YYMMDD memakai tanggal WIB, XXXX empat karakter
 *              acak dari alfabet yang bebas karakter ambigu 0/O/1/I).
 * Tracking   : 32 byte acak diubah menjadi hex (64 karakter).
 */
import { randomBytes } from 'node:crypto';
import { wibShortDate } from './time.js';

/** 32 karakter: A-Z tanpa I dan O, digit 2-9 tanpa 0 dan 1. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
const MAX_RETRIES = 25;

/**
 * Ambil satu karakter acak seragam dari alfabet kode.
 * @param {Buffer} bytes
 * @param {number} offset
 * @returns {string}
 */
function charFrom(bytes, offset) {
  // Penolakan (rejection sampling) menghindari bias modulo: nilai byte >= 224
  // (kelipatan 32 terbesar) dibuang agar setiap karakter berpeluang sama.
  let index = offset;
  let byte = bytes[index % bytes.length];
  while (byte >= 224) {
    index += 1;
    byte = bytes[index % bytes.length];
  }
  return CODE_ALPHABET[byte % CODE_ALPHABET.length];
}

/**
 * Bangkitkan satu kandidat kode order untuk tanggal tertentu.
 * @param {string} shortDate 'YYMMDD'
 * @returns {string}
 */
function buildCandidate(shortDate) {
  let bytes = randomBytes(8);
  let suffix = '';
  let cursor = 0;
  while (suffix.length < CODE_LENGTH) {
    suffix += charFrom(bytes, cursor);
    cursor += 1;
    if (cursor >= bytes.length) {
      bytes = Buffer.concat([bytes, randomBytes(8)]);
    }
  }
  return `ORD-${shortDate}-${suffix}`;
}

/**
 * Buat kode order baru. `exists` dipakai untuk mengecek keunikan terhadap
 * database sehingga tabrakan (sangat kecil tapi mungkin) dapat dihindari.
 *
 * @param {(code: string) => boolean | Promise<boolean>} exists
 *        pengembali true bila kode sudah dipakai
 * @param {Date} [reference] waktu acuan (default sekarang)
 * @returns {Promise<string>}
 */
export async function generateOrderCode(exists, reference = new Date()) {
  const shortDate = wibShortDate(reference);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const candidate = buildCandidate(shortDate);
    // eslint-disable-next-line no-await-in-loop
    const taken = await exists(candidate);
    if (!taken) return candidate;
  }

  throw new Error(
    'Gagal membuat kode order unik setelah beberapa kali percobaan, coba lagi'
  );
}

/**
 * Token pelacakan publik (32 byte acak, hex) untuk endpoint tanpa login.
 * @returns {string}
 */
export function generateTrackingToken() {
  return randomBytes(32).toString('hex');
}

/**
 * Key/iv publik untuk Midtrans tidak diperlukan; fungsi ini membuat id
 * transaksi unik per percobaan bayar: ORDERCODE-<timestamp epoch ms>.
 * @param {string} orderCode
 * @param {Date} [reference]
 * @returns {string}
 */
export function buildMidtransOrderId(orderCode, reference = new Date()) {
  return `${orderCode}-${reference.getTime()}`;
}

/**
 * Validasi format kode order (dipakai validator Zod).
 * @param {string} code
 * @returns {boolean}
 */
export function isValidOrderCode(code) {
  return /^ORD-\d{6}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(String(code ?? ''));
}

export default {
  generateOrderCode,
  generateTrackingToken,
  buildMidtransOrderId,
  isValidOrderCode,
};

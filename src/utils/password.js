/**
 * Password hashing (bcrypt cost 12 sesuai spesifikasi).
 *
 * Cost sengaja konstanta, bukan env: menurunkan cost karena alasan kenyamanan
 * adalah risiko keamanan, jadi perubahan nilai harus lewat review kode.
 */
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';

export const BCRYPT_COST = 12;

/**
 * @param {string} plain
 * @returns {Promise<string>} hash bcrypt ($2b$12$...)
 */
export function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_COST);
}

/**
 * perbandingan timing-safe milik bcrypt.
 * @param {string} plain
 * @param {string|null|undefined} hash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(plain, hash) {
  if (typeof hash !== 'string' || hash.length === 0) return false;
  return bcrypt.compare(plain, hash);
}

/**
 * Hash tetap untuk membandingkan password ketika email tidak ditemukan,
 * supaya durasi respons tidak membocorkan keberadaan akun (user enumeration).
 * Dihitung malas (lazy) agar tidak memperlambat boot.
 */

let dummyHashPromise = null;

/** @returns {Promise<string>} */
export function getDummyPasswordHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash(randomBytes(16).toString('hex'), BCRYPT_COST);
  }
  return dummyHashPromise;
}

export default { BCRYPT_COST, hashPassword, verifyPassword, getDummyPasswordHash };

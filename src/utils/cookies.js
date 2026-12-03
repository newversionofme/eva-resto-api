/**
 * Cookie autentikasi.
 *
 * - Refresh token HANYA dikirim lewat cookie httpOnly (tidak pernah di body).
 *   Path-nya dibatasi ke /api/auth agar tidak ikut terkirim ke endpoint lain.
 * - Access token (15 menit) dikembalikan di body dan dibaca kembali dari
 *   header `Authorization: Bearer`. Cookie access ikut didukung supaya
 *   pengujian lewat curl/browser lebih praktis.
 * - SameSite & Secure dikontrol dari .env (COOKIE_SAME_SITE, COOKIE_SECURE).
 */
import env from '../config/env.js';

export const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * @param {{ maxAgeMs: number, path?: string }} input
 * @returns {import('express').CookieOptions}
 */
export function buildCookieOptions({ maxAgeMs, path = '/' }) {
  return {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    domain: env.cookie.domain,
    path,
    maxAge: Math.max(0, Math.round(maxAgeMs)),
  };
}

/**
 * Pasang cookie refresh token.
 * @param {import('express').Response} res
 * @param {{ refreshToken: string, refreshMaxAgeMs: number }} tokens
 */
export function setRefreshCookie(res, tokens) {
  res.cookie(
    env.cookie.refreshName,
    tokens.refreshToken,
    buildCookieOptions({ maxAgeMs: tokens.refreshMaxAgeMs, path: REFRESH_COOKIE_PATH })
  );
}

/**
 * Hapus cookie sesi. Opsi `path`/`domain` wajib identik dengan saat memasang,
 * kalau tidak browser mengabaikannya.
 * @param {import('express').Response} res
 */
export function clearAuthCookies(res) {
  const shared = {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    domain: env.cookie.domain,
    maxAge: 0,
  };
  res.clearCookie(env.cookie.refreshName, { ...shared, path: REFRESH_COOKIE_PATH });
  res.clearCookie(env.cookie.accessName, { ...shared, path: '/' });
}

/**
 * Ambil token dari request.
 * @param {import('express').Request} req
 * @param {'access'|'refresh'} kind
 * @returns {string|null}
 */
export function readToken(req, kind) {
  if (kind === 'refresh') {
    const value = req.cookies?.[env.cookie.refreshName];
    return typeof value === 'string' && value.length > 0 ? value : null;
  }

  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const value = header.slice('Bearer '.length).trim();
    if (value.length > 0) return value;
  }

  const fromCookie = req.cookies?.[env.cookie.accessName];
  return typeof fromCookie === 'string' && fromCookie.length > 0 ? fromCookie : null;
}

export default { buildCookieOptions, setRefreshCookie, clearAuthCookies, readToken, REFRESH_COOKIE_PATH };

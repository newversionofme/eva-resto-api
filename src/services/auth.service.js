/**
 * Auth service: login, refresh (rotasi), logout, profil.
 *
 * - Password diverifikasi dengan bcrypt (timing-safe).
 * - Email tidak ditemukan tetap memicu perbandingan hash dummy supaya durasi
 *   respons tidak mengungkap apakah sebuah email terdaftar (user enumeration).
 * - Refresh token disimpan sebagai hash SHA-256 dan dirotasi tiap refresh.
 */
import prisma from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { verifyPassword, getDummyPasswordHash } from '../utils/password.js';
import { toSafeUser, AUTH_SELECT, SAFE_SELECT } from './user.service.js';
import {
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshTokenByValue,
  revokeAllRefreshTokens,
} from './token.service.js';

const INVALID_CREDENTIALS_MESSAGE = 'Email atau password salah';

/**
 * @param {{ email: string, password: string, ip?: string }} input
 * @returns {Promise<{ user: object, tokens: object }>}
 */
export async function login({ email, password, ip }) {
  const user = await prisma.user.findUnique({ where: { email }, select: AUTH_SELECT });

  if (!user) {
    // Samakan biaya komputasi dengan kasus password salah.
    await verifyPassword(password, await getDummyPasswordHash());
    logger.warn({ email, ip }, 'Login gagal: email tidak terdaftar');
    throw AppError.unauthorized(INVALID_CREDENTIALS_MESSAGE);
  }

  const passwordOk = await verifyPassword(password, user.passwordHash);
  if (!passwordOk) {
    logger.warn({ email, ip }, 'Login gagal: password salah');
    throw AppError.unauthorized(INVALID_CREDENTIALS_MESSAGE);
  }

  if (!user.isActive) {
    logger.warn({ email, userId: user.id, ip }, 'Login ditolak: akun nonaktif');
    throw AppError.forbidden('Akun Anda sudah dinonaktifkan, hubungi administrator');
  }

  const tokens = await issueTokenPair(user);
  logger.info({ userId: user.id, email, ip, role: user.role }, 'Login berhasil');

  return { user: toSafeUser(user), tokens };
}

/**
 * Rotasi refresh token menjadi sesi baru.
 * @param {string|null} refreshToken token dari cookie
 */
export async function refreshSession(refreshToken) {
  if (!refreshToken) {
    throw AppError.unauthorized('Sesi tidak ditemukan, silakan login ulang');
  }

  const rotated = await rotateRefreshToken(refreshToken);
  logger.info({ userId: rotated.user.id, event: 'token.refreshed' }, 'Sesi diperpanjang');

  return { user: toSafeUser(rotated.user), tokens: rotated.tokens };
}

/**
 * Cabut sesi. Cookie refresh selalu dicabut; bila user juga terautentikasi,
 * seluruh refresh token milik user tersebut ikut dicabut.
 * @param {{ refreshToken: string|null, userId?: number }} input
 * @returns {Promise<{ revoked: number }>}
 */
export async function logoutSession({ refreshToken, userId }) {
  let revoked = 0;
  if (refreshToken) revoked += await revokeRefreshTokenByValue(refreshToken);
  if (userId) revoked += await revokeAllRefreshTokens(userId);
  return { revoked };
}

/**
 * Profil terbaru user (role/status dibaca ulang dari database).
 * @param {number} userId
 */
export async function getProfile(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: SAFE_SELECT });
  if (!user) throw AppError.unauthorized('Akun tidak ditemukan, silakan login ulang');
  return toSafeUser(user);
}

export default { login, refreshSession, logoutSession, getProfile };

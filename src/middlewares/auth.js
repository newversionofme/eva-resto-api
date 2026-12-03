/**
 * Middleware autentikasi (JWT access token).
 *
 * Token dibaca dari cookie httpOnly, dengan fallback ke header
 * `Authorization: Bearer <token>` agar API tetap mudah diuji via curl.
 *
 * Tidak ada token / token rusak / kedaluwarsa -> 401.
 * User ditemukan tapi nonaktif -> 403.
 */
import prisma from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../services/token.service.js';
import { SAFE_SELECT } from '../services/user.service.js';
import { requireRole } from './requireRole.js';
import { readToken } from '../utils/cookies.js';

/**
 * Wajib login. Mengisi `req.user` dengan data aman (tanpa passwordHash).
 * @type {import('express').RequestHandler}
 */
export async function authenticate(req, res, next) {
  try {
    const token = readToken(req, 'access');
    if (!token) {
      throw AppError.unauthorized('Anda harus login untuk mengakses bagian ini');
    }

    const payload = verifyAccessToken(token);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw AppError.unauthorized('Token akses tidak valid');
    }

    // Status user dibaca ulang tiap request: admin bisa menonaktifkan akun
    // dan akses harus berhenti segera tanpa menunggu token kedaluwarsa.
    const user = await prisma.user.findUnique({ where: { id: userId }, select: SAFE_SELECT });
    if (!user) {
      throw AppError.unauthorized('Akun tidak ditemukan, silakan login ulang');
    }
    if (!user.isActive) {
      throw AppError.forbidden('Akun Anda sudah dinonaktifkan, hubungi administrator');
    }

    req.user = user;
    req.token = token;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Login opsional: bila ada token valid, `req.user` diisi; kalau tidak ada
 * atau token rusak, request tetap lanjut. Dipakai logout supaya sesi masih
 * bisa ditutup meski access token sudah kedaluwarsa.
 * @type {import('express').RequestHandler}
 */
export async function optionalAuthenticate(req, res, next) {
  const token = readToken(req, 'access');
  if (!token) return next();

  try {
    const payload = verifyAccessToken(token);
    const userId = Number(payload.sub);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: SAFE_SELECT });
    if (user?.isActive) {
      req.user = user;
      req.token = token;
    }
  } catch {
    // Sengaja diabaikan: request tanpa sesi tetap valid untuk endpoint ini.
  }
  return next();
}

/** Guard role diimpor dari ./requireRole.js agar bisa dipakai sendiri. */
export { requireRole };

export default { authenticate, optionalAuthenticate, requireRole };

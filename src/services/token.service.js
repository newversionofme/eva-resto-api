/**
 * Token service: JWT access token + refresh token acak yang disimpan
 * sebagai hash SHA-256 di tabel RefreshToken dan dirotasi tiap refresh.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import prisma from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

const REFRESH_TOKEN_BYTES = 48;

/** '15m' | '7d' | '30s' | '2h' -> milliseconds */
export function durationToMs(value) {
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(String(value).trim());
  if (!match) {
    throw new Error(`Format durasi token tidak valid: ${value}`);
  }
  const amount = Number(match[1]);
  const unitMs = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2]];
  return amount * unitMs;
}

export const ACCESS_TOKEN_MS = durationToMs(env.jwt.accessExpiresIn);
export const REFRESH_TOKEN_MS = durationToMs(env.jwt.refreshExpiresIn);

/**
 * Isi payload JWT access: hanya identifikasi user. Data sensitif lain tidak
 * boleh dititipkan di token (isinya mudah dibaca klien).
 * @param {{ id: number, role: string, name: string, email: string }} user
 */
export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role, name: user.name, email: user.email },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessExpiresIn, algorithm: 'HS256' }
  );
}

/**
 * @param {string} token
 * @returns {{ sub: string, role: string, name: string, email: string, iat: number, exp: number }}
 * @throws {AppError} 401 untuk token rusak/kedaluwarsa
 */
export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.jwt.accessSecret, { algorithms: ['HS256'] });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized('Sesi Anda berakhir, silakan login ulang');
    }
    throw AppError.unauthorized('Token akses tidak valid');
  }
}

/** Token refresh acak (bukan JWT): DB hanya menyimpan hash-nya. */
export function generateRefreshToken() {
  return crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/** SHA-256 hex, disimpan di kolom `tokenHash`. */
export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * @param {{ userId: number, token: string, expiresAt: Date, tx?: typeof prisma }} input
 */
export async function storeRefreshToken({ userId, token, expiresAt, tx }) {
  const db = tx ?? prisma;
  await db.refreshToken.create({
    data: { userId, tokenHash: hashRefreshToken(token), expiresAt },
  });
}

/**
 * Buat pasangan token baru untuk satu user dan tulis refresh token ke DB.
 * @param {{ id: number, role: string, name: string, email: string }} user
 * @returns {Promise<{ accessToken: string, refreshToken: string, accessMaxAgeMs: number, refreshMaxAgeMs: number }>}
 */
export async function issueTokenPair(user) {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();

  await storeRefreshToken({
    userId: user.id,
    token: refreshToken,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
  });

  return {
    accessToken,
    refreshToken,
    accessMaxAgeMs: ACCESS_TOKEN_MS,
    refreshMaxAgeMs: REFRESH_TOKEN_MS,
  };
}

/**
 * Rotasi refresh token: token lama ditandai revoked, token baru dibuat,
 * semuanya dalam SATU transaksi database.
 *
 * Deteksi reuse: bila token yang dikirim sudah pernah dipakai (revokedAt terisi),
 * kami anggap sesi dibobol dan mencabut seluruh refresh token user tersebut.
 *
 * @param {string} presentedToken
 * @returns {Promise<{ user: object, tokens: { accessToken: string, refreshToken: string, accessMaxAgeMs: number, refreshMaxAgeMs: number } }>}
 */
export async function rotateRefreshToken(presentedToken) {
  const tokenHash = hashRefreshToken(presentedToken);

  const outcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.refreshToken.findFirst({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing) {
      return { status: 'not-found' };
    }

    if (existing.revokedAt) {
      // Token pernah dipakai lalu diminta lagi: kemungkinan dicuri.
      // Pencabutan massal dilakukan DI LUAR transaksi, karena melempar error
      // di dalam transaksi akan membatalkan (rollback) efek pencabutan itu.
      return { status: 'reused', userId: existing.userId };
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      return { status: 'expired' };
    }

    if (!existing.user.isActive) {
      return { status: 'inactive' };
    }

    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    const user = existing.user;
    const accessToken = signAccessToken(user);
    const refreshToken = generateRefreshToken();

    await storeRefreshToken({
      userId: user.id,
      token: refreshToken,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
      tx,
    });

    return {
      status: 'ok',
      user,
      tokens: {
        accessToken,
        refreshToken,
        accessMaxAgeMs: ACCESS_TOKEN_MS,
        refreshMaxAgeMs: REFRESH_TOKEN_MS,
      },
    };
  });

  switch (outcome.status) {
    case 'ok':
      return { user: outcome.user, tokens: outcome.tokens };
    case 'reused':
      await revokeAllRefreshTokens(outcome.userId);
      logger.warn(
        { userId: outcome.userId, event: 'token.reuse.detected' },
        'Refresh token dipakai ulang, seluruh sesi user dicabut'
      );
      throw AppError.unauthorized('Sesi tidak valid, silakan login ulang');
    case 'expired':
      throw AppError.unauthorized('Sesi telah kedaluwarsa, silakan login ulang');
    case 'inactive':
      throw AppError.forbidden('Akun Anda sudah dinonaktifkan');
    default:
      throw AppError.unauthorized('Sesi tidak valid, silakan login ulang');
  }
}

/** Cabut satu refresh token (logout). */
export async function revokeRefreshTokenByValue(token) {
  if (!token) return 0;
  const result = await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** Cabut seluruh sesi milik satu user (dipakai admin & deteksi reuse). */
export async function revokeAllRefreshTokens(userId) {
  const result = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** Hapus token kedaluwarsa/revoked lama (dipakai cron pada Tahap 5). */
export async function purgeExpiredRefreshTokens(before = new Date()) {
  const result = await prisma.refreshToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: before } }, { revokedAt: { not: null } }] },
  });
  return result.count;
}

export default {
  ACCESS_TOKEN_MS,
  REFRESH_TOKEN_MS,
  durationToMs,
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  storeRefreshToken,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshTokenByValue,
  revokeAllRefreshTokens,
  purgeExpiredRefreshTokens,
};


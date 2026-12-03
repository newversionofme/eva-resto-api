/**
 * Rate limiter terpusat (express-rate-limit).
 *
 * - globalLimiter     : dipasang di seluruh /api
 * - orderLimiter      : POST /orders (anti spam order)
 * - trackLimiter      : endpoint tanpa login yang memakai token lacak
 * - voucherLimiter    : POST /vouchers/validate (jaga-jaga brute force kode)
 * - loginLimiter      : POST /auth/login, 5 percobaan / 15 menit / IP+email
 * - webhookLimiter    : longgar, khusus notifikasi Midtrans
 *
 * Semua limiter memakai IP yang sudah memperhitungkan `trust proxy` (diatur
 * di app.js) dan melempar AppError 429 agar penanganannya seragam.
 */
import rateLimit from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';
import env from '../config/env.js';

/** Handler standar: lempar AppError supaya format error konsisten. */
const rejectTooManyRequests = (req, res, next, options) => {
  next(
    AppError.tooManyRequests(
      `Terlalu banyak permintaan, coba lagi dalam ${Math.ceil(
        Number(options.resetTime ?? 0) / 1000
      ) || 60} detik`
    )
  );
};

const baseOptions = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rejectTooManyRequests,
};

export const globalLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.globalMax,
});

/** POST /orders — 10 order / menit / IP. */
export const orderLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.orderWindowMs,
  max: env.rateLimit.orderMax,
});

/** Endpoint pelacakan publik — dibatasi per IP agar token sulit ditebak. */
export const trackLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.trackWindowMs,
  max: env.rateLimit.trackMax,
});

/** Validasi voucher publik — rawan ditebak kodenya. */
export const voucherLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.trackWindowMs,
  max: env.rateLimit.trackMax,
});

/**
 * Login: 5 percobaan per 15 menit per kombinasi IP + email.
 * Kegagalan dihitung (skipSuccessfulRequests = false) supaya attempts tidak
 * ter-reset oleh login berhasil dari IP yang sama.
 */
export const loginLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.loginWindowMs,
  max: env.rateLimit.loginMax,
  keyGenerator: (req) => {
    const email = String(req.body?.email ?? '')
      .trim()
      .toLowerCase();
    return `${req.ip}|${email}`;
  },
  handler: (req, res, next) => {
    next(AppError.tooManyRequests('Terlalu banyak percobaan login, coba lagi dalam 15 menit'));
  },
});

/** Notifikasi Midtrans: longgar, tidak boleh memblokir webhook. */
export const webhookLimiter = rateLimit({
  ...baseOptions,
  windowMs: env.rateLimit.webhookWindowMs,
  max: env.rateLimit.webhookMax,
});

export default {
  globalLimiter,
  orderLimiter,
  trackLimiter,
  voucherLimiter,
  loginLimiter,
  webhookLimiter,
};

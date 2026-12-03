/**
 * Guard role (dipakai setelah `authenticate`).
 *
 * @param {...('ADMIN'|'CASHIER')} roles role yang diizinkan
 * @returns {import('express').RequestHandler}
 */
import { AppError } from '../utils/AppError.js';

export function requireRole(...roles) {
  const allowed = new Set(roles.flat());

  return function requireRoleMiddleware(req, res, next) {
    if (!req.user) {
      return next(AppError.unauthorized('Anda harus login untuk mengakses bagian ini'));
    }
    if (!allowed.has(req.user.role)) {
      return next(
        AppError.forbidden(
          `Hanya role ${[...allowed].join(' atau ')} yang dapat mengakses bagian ini`
        )
      );
    }
    return next();
  };
}

export default requireRole;

/**
 * 404 untuk rute yang tidak dikenal. Diletakkan setelah semua rute dan
 * sebelum errorHandler.
 */
import { AppError } from '../utils/AppError.js';

/**
 * @type {import('express').RequestHandler}
 */
export function notFoundHandler(req, res, next) {
  return next(
    AppError.notFound(`Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`, {
      path: req.path,
    })
  );
}

export default notFoundHandler;

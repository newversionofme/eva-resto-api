/**
 * Error yang "diharapkan" (operational error).
 *
 * Hanya pesan dari AppError yang boleh sampai ke klien; error lain dianggap
 * bug dan ditutupi dengan pesan generik oleh errorHandler.
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  UNPROCESSABLE: 'UNPROCESSABLE_ENTITY',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  PAYMENT_UPSTREAM_ERROR: 'PAYMENT_UPSTREAM_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
};

export class AppError extends Error {
  /**
   * @param {number} statusCode  HTTP status (400, 401, 403, 404, 409, 422, 429, 500, 502)
   * @param {string} code        mesin-terbaca, UPPER_SNAKE_CASE
   * @param {string} message     pesan untuk klien, Bahasa Indonesia
   * @param {Array|Object} [details]  detail opsional (mis. error per field)
   */
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(message, details, code = ERROR_CODES.VALIDATION_ERROR) {
    return new AppError(400, code, message, details);
  }

  static unauthorized(message = 'Anda harus login untuk mengakses bagian ini', details) {
    return new AppError(401, ERROR_CODES.UNAUTHORIZED, message, details);
  }

  static forbidden(message = 'Anda tidak punya hak akses untuk aksi ini', details) {
    return new AppError(403, ERROR_CODES.FORBIDDEN, message, details);
  }

  static notFound(message = 'Data yang Anda cari tidak ditemukan', details) {
    return new AppError(404, ERROR_CODES.NOT_FOUND, message, details);
  }

  static conflict(message, details) {
    return new AppError(409, ERROR_CODES.CONFLICT, message, details);
  }

  static unprocessable(message, details) {
    return new AppError(422, ERROR_CODES.UNPROCESSABLE, message, details);
  }

  static tooManyRequests(message = 'Terlalu banyak permintaan, coba lagi beberapa saat lagi', details) {
    return new AppError(429, ERROR_CODES.TOO_MANY_REQUESTS, message, details);
  }

  static badGateway(message, details) {
    return new AppError(502, ERROR_CODES.PAYMENT_UPSTREAM_ERROR, message, details);
  }

  static internal(message = 'Terjadi kesalahan pada server, silakan coba lagi') {
    return new AppError(500, ERROR_CODES.INTERNAL_ERROR, message);
  }

  /** Ubah menjadi objek sesuai kontrak response error API. */
  toResponseBody() {
    const body = {
      success: false,
      error: { code: this.code, message: this.message },
    };
    if (this.details !== undefined) body.error.details = this.details;
    return body;
  }
}

export default AppError;

/**
 * Error handler terpusat.
 *
 * - AppError  -> status + kode + pesan Bahasa Indonesia sesuai kontrak API.
 * - ZodError  -> 400 dengan detail per field.
 * - Prisma    -> dipetakan ke 404/409 yang ramah.
 * - Lainnya   -> log lengkap (termasuk stack), klien hanya menerima 500 generik.
 *
 * PENTING: tidak pernah membocorkan stack trace, passwordHash, tokenHash,
 * rawNotification, atau detail driver database ke klien.
 */
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import multer from 'multer';
import { AppError, ERROR_CODES } from '../utils/AppError.js';
import { logger } from '../config/logger.js';

/** Ubah ZodError menjadi daftar detail seragam. */
function zodDetails(error) {
  const details = [];

  for (const issue of error.issues) {
    // .strict() melapor lewat issue "unrecognized_keys" tanpa path field.
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys ?? []) {
        details.push({
          field: key,
          message: `Field "${key}" tidak dikenal dan tidak boleh dikirim`,
          code: issue.code,
        });
      }
      continue;
    }

    details.push({
      field: issue.path.join('.') || '(body)',
      message: issue.message,
      code: issue.code,
    });
  }

  return details;
}

/**
 * Prisma error -> AppError yang bisa dibaca klien.
 * @param {unknown} error
 * @returns {AppError|null}
 */
function fromPrismaError(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') {
      return AppError.notFound('Data yang Anda cari tidak ditemukan');
    }
    if (error.code === 'P2002') {
      const target = error?.meta?.target;
      const fields = Array.isArray(target) ? target.join(', ') : String(target ?? 'field');
      return AppError.conflict(`Nilai "${fields}" sudah dipakai data lain`);
    }
    if (error.code === 'P2003') {
      return AppError.badRequest('Data terkait tidak ditemukan atau masih dipakai data lain');
    }
    if (error.code === 'P2024') {
      return new AppError(503, ERROR_CODES.INTERNAL_ERROR, 'Basis data sedang sibuk, coba lagi');
    }
    // Kode lain: jangan bocorkan detail teknis.
    return AppError.internal();
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return AppError.badRequest('Data yang dikirim tidak sesuai format yang diminta');
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return new AppError(503, ERROR_CODES.INTERNAL_ERROR, 'Basis data belum siap, coba lagi');
  }
  if (error instanceof Prisma.PrismaClientRustPanicError) {
    return AppError.internal();
  }

  return null;
}

/** Error bawaan library yang perlu diterjemahkan. */
function fromLibraryError(error) {
  if (error instanceof ZodError) {
    return AppError.badRequest('Data yang Anda kirim tidak valid', zodDetails(error));
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return AppError.badRequest('Ukuran gambar terlalu besar, maksimal 2 MB');
    }
    return AppError.badRequest(`Upload gagal: ${error.message}`);
  }

  // JSON body rusak (dilempar body-parser sebagai SyntaxError dengan .type)
  if (error instanceof SyntaxError && error.type === 'entity.parse.failed') {
    return AppError.badRequest('Body request bukan JSON yang valid');
  }
  if (error instanceof SyntaxError && error.type === 'entity.too.large') {
    return AppError.badRequest('Body request terlalu besar');
  }

  // express-rate-limit meneruskan error dengan status saat handler melempar
  if (typeof error?.status === 'number' && error.status === 429 && !error.code) {
    return AppError.tooManyRequests();
  }

  return null;
}

/**
 * @type {import('express').ErrorRequestHandler}
 */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let appError = error instanceof AppError ? error : null;

  if (!appError) {
    appError = fromLibraryError(error) ?? fromPrismaError(error);
  }

  if (!appError) {
    // Error tak terduga: simpan detail lengkap di log, kirim pesan generik.
    logger.error(
      {
        err: error,
        method: req.method,
        url: req.originalUrl,
        statusCode: 500,
        requestId: req.id,
      },
      'Unhandled error'
    );
    appError = AppError.internal();
  } else if (appError.statusCode >= 500) {
    logger.error(
      {
        err: error,
        method: req.method,
        url: req.originalUrl,
        statusCode: appError.statusCode,
        requestId: req.id,
      },
      'Server error'
    );
  } else {
    logger.warn(
      {
        method: req.method,
        url: req.originalUrl,
        statusCode: appError.statusCode,
        code: appError.code,
        requestId: req.id,
      },
      appError.message
    );
  }

  const body = appError.toResponseBody();
  // Request id hanya dibuka untuk error server, supaya klien bisa melapor
  // tanpa menerima detail internal.
  if (req.id && appError.statusCode >= 500) {
    body.error.requestId = req.id;
  }

  return res.status(appError.statusCode).json(body);
}

export default errorHandler;

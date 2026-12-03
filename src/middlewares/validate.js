/**
 * Middleware validasi Zod.
 *
 * Pemakaian:
 *   router.post('/orders', validate({ body: createOrderSchema }), controller.create)
 *
 * Hasil parse ditulis ulang ke req.body / req.query / req.params DAN
 * req.validated = { body, query, params }. Controller disarankan membaca
 * req.validated.* supaya tidak terikat versi Express.
 *
 * Skema pemanggil WAJIB memakai .strict() agar field tak dikenal ditolak.
 */
import { AppError } from '../utils/AppError.js';

const TARGETS = ['params', 'query', 'body'];

/**
 * Ubah issue Zod menjadi daftar detail yang konsisten + mudah dibaca klien.
 * @param {'params'|'query'|'body'} target
 * @param {Array<object>} issues
 */
function toDetails(target, issues) {
  const details = [];

  for (const issue of issues) {
    // .strict() melaporkan field asing lewat issue "unrecognized_keys".
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys ?? []) {
        details.push({
          in: target,
          field: key,
          message: `Field "${key}" tidak dikenal dan tidak boleh dikirim`,
          code: issue.code,
        });
      }
      continue;
    }

    details.push({
      in: target,
      field: issue.path.join('.') || '(root)',
      message: issue.message,
      code: issue.code,
    });
  }

  return details;
}

/**
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 * @returns {import('express').RequestHandler}
 */
export function validate(schemas) {
  return function validateRequest(req, res, next) {
    const details = [];
    const parsed = { body: req.body, query: req.query, params: req.params };

    for (const target of TARGETS) {
      const schema = schemas[target];
      if (!schema) continue;

      const result = schema.safeParse(req[target] ?? {});
      if (result.success) {
        parsed[target] = result.data;
        continue;
      }

      details.push(...toDetails(target, result.error.issues));
    }

    if (details.length > 0) {
      // Pesan selalu Bahasa Indonesia; detail per field dikirim apa adanya.
      return next(AppError.badRequest('Data yang Anda kirim tidak valid', details));
    }

    req.body = parsed.body;
    req.params = parsed.params;
    try {
      req.query = parsed.query;
    } catch {
      Object.defineProperty(req, 'query', {
        value: parsed.query,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }

    req.validated = parsed;
    return next();
  };
}

export default validate;

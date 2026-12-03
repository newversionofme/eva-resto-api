/**
 * Express app (tanpa listen) — diekspor agar bisa dipakai supertest.
 *
 * Urutan middleware penting:
 *  1. trust proxy + helmet + compression + CORS whitelist
 *  2. body parser (json/urlencoded/cookie)
 *  3. request logging (pino-http)
 *  4. global rate limiter
 *  5. static uploads (gambar menu)
 *  6. router /api
 *  7. notFound -> errorHandler
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';

import env from './config/env.js';
import { logger } from './config/logger.js';
import apiRouter from './routes/index.js';
import { AppError } from './utils/AppError.js';
import { globalLimiter } from './middlewares/rateLimiters.js';
import { notFoundHandler } from './middlewares/notFound.js';
import { errorHandler } from './middlewares/errorHandler.js';

/** Path yang dibebaskan dari rate limit global (health probe & webhook). */
const RATE_LIMIT_EXEMPT_PATHS = ['/api/health', '/health'];

/** Daftar tambahan yang dibebaskan ketika modul pembayaran dimuat. */
export const WEBHOOK_EXEMPT_PATH = '/api/payments/midtrans/notification';

const UPLOAD_ROOT = path.resolve(process.cwd(), env.upload.dir);

// Pastikan folder upload ada sebelum Express mendaftarkan static handler.
mkdirSync(UPLOAD_ROOT, { recursive: true });

export function buildCorsOptions() {
  const allowed = new Set(env.corsOrigins);

  return {
    origin(origin, callback) {
      // Tidak ada header Origin: request dari curl/Postman/server Midtrans.
      if (!origin) return callback(null, true);
      if (allowed.has(origin)) return callback(null, true);
      // Tolak dengan 403 (bukan 500): origin bukan bug server.
      return callback(
        AppError.forbidden(`Origin ${origin} tidak diizinkan oleh CORS_ORIGINS`)
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Requested-With',
      'Accept',
    ],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-Total-Count'],
    maxAge: 600,
  };
}

export function createApp() {
  const app = express();

  // Proxy/Ngrok di belakang NAT: percayai X-Forwarded-For supaya req.ip dan
  // rate limit per IP bekerja benar.
  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');
  app.set('etag', 'strong');

  app.use(
    helmet({
      // Gambar menu disajikan dari domain API ke <img> milik frontend Vue.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
      referrerPolicy: { policy: 'no-referrer-when-downgrade' },
    })
  );

  app.use(compression());
  app.use(cors(buildCorsOptions()));

  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(cookieParser());

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming =
          req.headers['x-request-id'] ?? req.headers['request-id'] ?? randomUUID();
        res.setHeader('X-Request-Id', String(incoming));
        return String(incoming);
      },
      autoLogging: {
        // Health probe akan membanjiri log.
        ignore: (req) => req.url === '/api/health' || req.url === '/health',
      },
      customLogLevel: (req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        if (req.method !== 'GET') return 'info';
        return 'debug';
      },
      customSuccessMessage: (req, res) =>
        `${req.method} ${req.originalUrl ?? req.url} -> ${res.statusCode}`,
      serializers: {
        req: (req) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split('?')[0],
          ip: req.ip,
        }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    })
  );

  // Static gambar menu: hanya file hasil upload multer, tanpa index listing.
  app.use(
    '/uploads',
    express.static(UPLOAD_ROOT, {
      index: false,
      dotfiles: 'deny',
      fallthrough: true,
      maxAge: '1h',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  app.use((req, res, next) => {
    const exempt =
      RATE_LIMIT_EXEMPT_PATHS.includes(req.path) || req.path === WEBHOOK_EXEMPT_PATH;
    if (exempt) return next();
    return globalLimiter(req, res, next);
  });

  // Root probe tanpa prefix /api (memudahkan monitoring sederhana).
  app.get('/health', (req, res) =>
    res.status(200).json({ success: true, data: { status: 'ok' } })
  );

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;

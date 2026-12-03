/**
 * Centralised, Zod-validated environment configuration.
 *
 * The process refuses to boot when a required variable is missing or invalid:
 * the error message is written in Bahasa Indonesia and lists every problem.
 *
 * Nothing else in the codebase reads `process.env` directly.
 */
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    const normalised = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'y', 'on'].includes(normalised)) return true;
    if (['0', 'false', 'no', 'n', 'off'].includes(normalised)) return false;
    throw new Error(`nilai boolean tidak valid: "${value}"`);
  });

const csvList = z
  .string()
  .min(1, 'wajib diisi, minimal satu origin (pisahkan dengan koma)')
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
  )
  .pipe(z.array(z.string().min(1)).min(1, 'hasil parsing kosong, periksa formatnya'));

/**
 * `trust proxy` accepts `true`, `false`, a hop count or a named preset
 * ("loopback", "common", ...). We keep whatever Express understands.
 */
const trustProxyValue = z.string().min(1).transform((value) => {
  const normalised = value.trim().toLowerCase();
  if (normalised === 'true') return true;
  if (normalised === 'false') return false;
  if (/^\d+$/.test(normalised)) return Number(normalised);
  return value.trim();
});

const tokenDuration = z
  .string()
  .min(2)
  .regex(/^\d+\s*(s|m|h|d)$/, 'format harus angka + unit (s/m/h/d), contoh: 15m atau 7d');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_NAME: z.string().min(1).max(80).default('EVA RESTO AND COFFEE API'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().min(1).default('0.0.0.0'),

    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL wajib diisi')
      .regex(/^mysql(?:x)?:\/\//i, 'DATABASE_URL harus diawali mysql://'),
    DATABASE_URL_TEST: z.string().optional().default(''),

    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'minimal 32 karakter (buat dengan: openssl rand -hex 32)')
      .default(''),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, 'minimal 32 karakter (buat dengan: openssl rand -hex 32)')
      .default(''),
    JWT_ACCESS_EXPIRES_IN: tokenDuration.default('15m'),
    JWT_REFRESH_EXPIRES_IN: tokenDuration.default('7d'),

    COOKIE_ACCESS_NAME: z.string().min(1).default('eva_access_token'),
    COOKIE_REFRESH_NAME: z.string().min(1).default('eva_refresh_token'),
    COOKIE_DOMAIN: z.string().optional().default(''),
    COOKIE_SECURE: booleanish.optional(),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    CORS_ORIGINS: csvList,
    TRUST_PROXY: trustProxyValue.default('loopback'),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    LOG_PRETTY: booleanish.default(false),

    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
    RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().min(1).default(100),
    RATE_LIMIT_ORDER_MAX: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_ORDER_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
    RATE_LIMIT_LOGIN_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(900),
    RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(5),
    RATE_LIMIT_TRACK_MAX: z.coerce.number().int().min(1).default(30),
    RATE_LIMIT_TRACK_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
    RATE_LIMIT_WEBHOOK_MAX: z.coerce.number().int().min(1).default(120),
    RATE_LIMIT_WEBHOOK_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),

    UPLOAD_DIR: z.string().min(1).default('uploads'),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(20).default(2),
    PUBLIC_BASE_URL: z.string().optional().default(''),

    MIDTRANS_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
    MIDTRANS_SERVER_KEY: z.string().optional().default(''),
    MIDTRANS_CLIENT_KEY: z.string().optional().default(''),
    MIDTRANS_CORE_API_URL: z
      .string()
      .url()
      .default('https://app.sandbox.midtrans.com/api/v1'),
    MIDTRANS_SNAP_URL: z
      .string()
      .url()
      .default('https://app.sandbox.midtrans.com/snap/v1/transactions'),

    CRON_EXPIRE_EXPRESSION: z.string().min(1).default('* * * * *'),
    ENABLE_CRON: booleanish.default(true),

    ADMIN_NAME: z.string().optional().default('Head Office Admin'),
    ADMIN_EMAIL: z.string().optional().default(''),
    ADMIN_PASSWORD: z.string().optional().default(''),
    CASHIER_NAME: z.string().optional().default('Kasir 01'),
    CASHIER_EMAIL: z.string().optional().default(''),
    CASHIER_PASSWORD: z.string().optional().default(''),
    SEED_RESET_PASSWORDS: booleanish.default(false),
  })
  .superRefine((value, ctx) => {

    const addIssue = (path, message) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });

    if (!value.JWT_ACCESS_SECRET) {
      addIssue(
        'JWT_ACCESS_SECRET',
        'wajib diisi (buat nilainya dengan: openssl rand -hex 32)'
      );
    }
    if (!value.JWT_REFRESH_SECRET) {
      addIssue(
        'JWT_REFRESH_SECRET',
        'wajib diisi (buat nilainya dengan: openssl rand -hex 32)'
      );
    }
    if (
      value.JWT_ACCESS_SECRET &&
      value.JWT_REFRESH_SECRET &&
      value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET
    ) {
      addIssue('JWT_REFRESH_SECRET', 'tidak boleh sama dengan JWT_ACCESS_SECRET');
    }

    if (value.NODE_ENV === 'production') {
      if (value.CORS_ORIGINS.some((origin) => /localhost|127\.0\.0\.1|\*/.test(origin))) {
        addIssue(
          'CORS_ORIGINS',
          'tidak boleh memuat localhost atau wildcard saat NODE_ENV=production'
        );
      }
      if (value.MIDTRANS_ENV !== 'production') {
        addIssue(
          'MIDTRANS_ENV',
          'harus "production" saat NODE_ENV=production (jangan pakai sandbox di server nyata)'
        );
      }
      if (!value.MIDTRANS_SERVER_KEY || !value.MIDTRANS_CLIENT_KEY) {
        addIssue(
          'MIDTRANS_SERVER_KEY',
          'MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY wajib diisi saat NODE_ENV=production'
        );
      }
    }

    // Kunci sandbox dan production tidak boleh tertukar.
    if (value.MIDTRANS_SERVER_KEY) {
      const looksSandbox = value.MIDTRANS_SERVER_KEY.startsWith('SB-');
      if (value.MIDTRANS_ENV === 'sandbox' && !looksSandbox) {
        addIssue(
          'MIDTRANS_SERVER_KEY',
          'MIDTRANS_ENV=sandbox tetapi MIDTRANS_SERVER_KEY tidak diawali "SB-" — sepertinya kunci production'
        );
      }
      if (value.MIDTRANS_ENV === 'production' && looksSandbox) {
        addIssue(
          'MIDTRANS_SERVER_KEY',
          'MIDTRANS_ENV=production tetapi MIDTRANS_SERVER_KEY sandbox ("SB-")'
        );
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const lines = parsed.error.issues.map(
    (issue) => `  - ${issue.path.join('.')}: ${issue.message}`
  );
  throw new Error(
    [
      'Konfigurasi environment tidak valid, server tidak bisa dimulai:',
      ...lines,
      '',
      'Periksa kembali isi file .env Anda (lihat .env.example).',
    ].join('\n')
  );
}

const raw = parsed.data;

/** Value object consumed by the rest of the application. */
export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  isDevelopment: raw.NODE_ENV === 'development',
  appName: raw.APP_NAME,
  port: raw.PORT,
  host: raw.HOST,

  databaseUrl: raw.DATABASE_URL,
  databaseUrlTest: raw.DATABASE_URL_TEST,

  jwt: {
    accessSecret: raw.JWT_ACCESS_SECRET,
    refreshSecret: raw.JWT_REFRESH_SECRET,
    accessExpiresIn: raw.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: raw.JWT_REFRESH_EXPIRES_IN,
  },

  cookie: {
    accessName: raw.COOKIE_ACCESS_NAME,
    refreshName: raw.COOKIE_REFRESH_NAME,
    domain: raw.COOKIE_DOMAIN || undefined,
    // Refresh cookie harus aman di production walaupun lupa menyetel flag.
    secure: raw.COOKIE_SECURE ?? raw.NODE_ENV === 'production',
    sameSite: raw.COOKIE_SAME_SITE,
  },

  corsOrigins: raw.CORS_ORIGINS,
  trustProxy: raw.TRUST_PROXY,

  logLevel: raw.LOG_LEVEL,
  logPretty: raw.LOG_PRETTY,

  rateLimit: {
    windowMs: raw.RATE_LIMIT_WINDOW_SECONDS * 1000,
    globalMax: raw.RATE_LIMIT_GLOBAL_MAX,
    orderWindowMs: raw.RATE_LIMIT_ORDER_WINDOW_SECONDS * 1000,
    orderMax: raw.RATE_LIMIT_ORDER_MAX,
    loginWindowMs: raw.RATE_LIMIT_LOGIN_WINDOW_SECONDS * 1000,
    loginMax: raw.RATE_LIMIT_LOGIN_MAX,
    trackWindowMs: raw.RATE_LIMIT_TRACK_WINDOW_SECONDS * 1000,
    trackMax: raw.RATE_LIMIT_TRACK_MAX,
    webhookWindowMs: raw.RATE_LIMIT_WEBHOOK_WINDOW_SECONDS * 1000,
    webhookMax: raw.RATE_LIMIT_WEBHOOK_MAX,
  },

  upload: {
    dir: raw.UPLOAD_DIR,
    maxBytes: raw.MAX_UPLOAD_MB * 1024 * 1024,
    publicBaseUrl: raw.PUBLIC_BASE_URL,
  },

  midtrans: {
    environment: raw.MIDTRANS_ENV,
    serverKey: raw.MIDTRANS_SERVER_KEY,
    clientKey: raw.MIDTRANS_CLIENT_KEY,
    coreApiUrl: raw.MIDTRANS_CORE_API_URL,
    snapUrl: raw.MIDTRANS_SNAP_URL,
    isConfigured: raw.MIDTRANS_SERVER_KEY.length > 0 && raw.MIDTRANS_CLIENT_KEY.length > 0,
  },

  jobs: {
    expireCronExpression: raw.CRON_EXPIRE_EXPRESSION,
    enabled: raw.ENABLE_CRON,
  },

  seed: {
    adminName: raw.ADMIN_NAME,
    adminEmail: raw.ADMIN_EMAIL,
    adminPassword: raw.ADMIN_PASSWORD,
    cashierName: raw.CASHIER_NAME,
    cashierEmail: raw.CASHIER_EMAIL,
    cashierPassword: raw.CASHIER_PASSWORD,
    resetPasswords: raw.SEED_RESET_PASSWORDS,
  },
};

export default env;

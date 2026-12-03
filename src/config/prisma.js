/**
 * Prisma Client singleton.
 *
 * - Satu instance untuk seluruh proses (hindari koneksi berlebih).
 * - Pada mode test, `DATABASE_URL_TEST` dipakai bila tersedia sehingga
 *   test selalu berjalan di database terpisah.
 */
import { PrismaClient } from '@prisma/client';
import env from './env.js';
import { logger } from './logger.js';

const GLOBAL_KEY = Symbol.for('eva-resto.prisma');

/** URL yang benar-benar dipakai instance ini (sudah melalui override test). */
export function resolveDatabaseUrl() {
  if (env.isTest && env.databaseUrlTest) return env.databaseUrlTest;
  return env.databaseUrl;
}

function createPrismaClient() {
  return new PrismaClient({
    datasources: {
      db: { url: resolveDatabaseUrl() },
    },
    log: env.isTest
      ? []
      : [
          { emit: 'stdout', level: 'warn' },
          { emit: 'stdout', level: 'error' },
        ],
    errorFormat: env.isProduction ? 'minimal' : 'pretty',
  });
}

// `node --watch` dan supertest mengimpor modul berulang kali; simpan client
// di globalThis supaya connection pool tetap satu.
const store = globalThis;

if (!store[GLOBAL_KEY]) {
  store[GLOBAL_KEY] = createPrismaClient();
}

export const prisma = store[GLOBAL_KEY];

/** Buka koneksi (dipakai saat boot dan oleh health check). */
export async function connectPrisma() {
  await prisma.$connect();
  return prisma;
}

/**
 * Tutup koneksi dengan aman. Dipanggil saat graceful shutdown dan di
 * akhir setiap test.
 */
export async function disconnectPrisma() {
  if (!store[GLOBAL_KEY]) return;
  try {
    await prisma.$disconnect();
  } catch (error) {
    logger.warn({ err: error }, 'Gagal menutup koneksi Prisma dengan rapi');
  }
}

/**
 * Cek cepat apakah database bisa diakses. Dipakai endpoint /health.
 * @returns {Promise<{ ok: boolean, latencyMs: number, error?: string }>}
 */
export async function checkDatabase() {
  const startedAt = process.hrtime.bigint();
  try {
    // Query termurah yang mungkin: membaca satu baris tanpa mengambil data.
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Number(process.hrtime.bigint() - startedAt) / 1e6 };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
      error: error?.message ?? 'unknown error',
    };
  }
}

export default prisma;

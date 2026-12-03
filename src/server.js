/**
 * Titik masuk proses: HTTP server + graceful shutdown.
 *
 * (Socket.IO dan node-cron baru didaftarkan pada tahap integrasi pembayaran
 * dan realtime; keduanya akan disambungkan di file ini agar urutan shutdown
 * tetap terkontrol.)
 *
 * Shutdown: SIGTERM/SIGINT -> stop terima koneksi baru -> tunggu request
 * yang sedang berjalan -> tutup Prisma -> exit. Bila melewati batas waktu,
 * paksa exit agar orkestrator (Docker/K8s) tidak mematikan kita dengan KILL.
 */
import http from 'node:http';
import env from './config/env.js';
import { logger } from './config/logger.js';
import { connectPrisma, disconnectPrisma } from './config/prisma.js';
import { app } from './app.js';

/** Maksimal waktu menunggu request selesai sebelum dipaksa exit. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

async function bootstrap() {
  // Gagal cepat kalau database tidak bisa dihubungi: lebih baik restart
  // berulang daripada melayani traffic tanpa data.
  try {
    await connectPrisma();
  } catch (error) {
    logger.fatal(
      { err: error, databaseUrl: env.databaseUrl.replace(/\/\/.*@/, '//***@') },
      'Tidak bisa terhubung ke database. Periksa DATABASE_URL di .env'
    );
    process.exit(1);
  }

  const server = http.createServer(app);

  server.listen(env.port, env.host, () => {
    logger.info(
      {
        host: env.host,
        port: env.port,
        env: env.nodeEnv,
        corsOrigins: env.corsOrigins,
        trustProxy: env.trustProxy,
      },
      `EVA RESTO API siap di http://${env.host}:${env.port}/api`
    );
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.fatal(
        { port: env.port },
        `Port ${env.port} sudah dipakai proses lain, ubah PORT di .env`
      );
      process.exit(1);
    }
    logger.fatal({ err: error }, 'HTTP server error');
    process.exit(1);
  });

  let shuttingDown = false;

  /**
   * @param {NodeJS.Signals | 'unhandledRejection' | 'uncaughtException'} reason
   * @param {Error} [error]
   */
  async function shutdown(reason, error) {
    if (shuttingDown) {
      logger.warn({ reason }, 'Shutdown sudah berjalan, diabaikan');
      return;
    }
    shuttingDown = true;

    if (error) {
      logger.fatal({ err: error, reason }, 'Kecualaran tidak tertangani, berhenti');
    } else {
      logger.info({ reason }, 'Menyambut sinyal berhenti, menutup server dengan rapi');
    }

    const forceExit = setTimeout(() => {
      logger.error(
        { timeoutMs: SHUTDOWN_TIMEOUT_MS },
        'Shutdown melewati batas waktu, paksa keluar'
      );
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    // Jangan menahan event loop hanya karena timer ini.
    forceExit.unref();

    try {
      await new Promise((resolve, reject) => {
        server.close((closeError) => (closeError ? reject(closeError) : resolve()));
      });
      logger.info('HTTP server ditutup');
    } catch (closeError) {
      logger.error({ err: closeError }, 'Gagal menutup HTTP server dengan rapi');
    }

    try {
      await disconnectPrisma();
      logger.info('Koneksi database ditutup');
    } catch (dbError) {
      logger.error({ err: dbError }, 'Gagal menutup koneksi database');
    }

    clearTimeout(forceExit);
    process.exit(error ? 1 : 0);
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    void shutdown('unhandledRejection', reason instanceof Error ? reason : new Error(String(reason)));
  });
  process.on('uncaughtException', (error) => {
    void shutdown('uncaughtException', error);
  });

  return server;
}

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'Gagal memulai aplikasi');
  process.exit(1);
});

/**
 * GET /health — pemeriksaan kesiapan layanan (dipakai load balancer,
 * monitoring, dan `npm run dev`).
 *
 * Tidak memakai auth, tidak dilindungi rate limit ketat, dan sengaja murah:
 * satu query `SELECT 1` untuk memastikan koneksi database hidup.
 */
import { Router } from 'express';
import { checkDatabase } from '../config/prisma.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toWibIso } from '../utils/time.js';

const router = Router();

router.get(
  '/health',
  asyncHandler(async (req, res) => {
    const db = await checkDatabase();
    const healthy = db.ok;

    return res.status(healthy ? 200 : 503).json({
      success: healthy,
      data: {
        status: healthy ? 'ok' : 'degraded',
        service: 'eva-resto-api',
        database: db.ok ? 'up' : 'down',
        dbLatencyMs: Math.round(db.latencyMs * 100) / 100,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: toWibIso(new Date()),
      },
    });
  })
);

export default router;

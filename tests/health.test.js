/**
 * Smoke test layer HTTP: formate response, /health, 404, dan 500 generik.
 * (Suite lengkap tiap aturan bisnis ditulis pada Tahap 7.)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { app } from '../src/app.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { notFoundHandler } from '../src/middlewares/notFound.js';
import { disconnectPrisma } from '../src/config/prisma.js';

describe('GET /api/health', () => {
  it('200 dengan bentuk response standar', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('up');
    expect(typeof res.body.data.uptimeSeconds).toBe('number');
    // Waktu selalu ditampilkan WIB (+07:00) walau DB menyimpan UTC.
    expect(res.body.data.timestamp).toMatch(/\+07:00$/);
  });

  it('menyembunyikan header server dan memberi request id', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeTruthy();
  });
});

describe('rute tidak dikenal', () => {
  it('404 dengan kode NOT_FOUND dan pesan Bahasa Indonesia', async () => {
    const res = await request(app).get('/api/tidak-ada').expect(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint GET /api/tidak-ada tidak ditemukan',
        details: { path: '/api/tidak-ada' },
      },
    });
  });
});

describe('error handler', () => {
  let probingApp;

  beforeAll(() => {
    probingApp = express();
    probingApp.get('/boom', () => {
      throw new Error('RAHASIA_INTERNAL_JANGAN_DIKIRIM');
    });
    probingApp.get('/bad-json', express.json(), (req, res) => res.json(req.body));
    probingApp.use(notFoundHandler);
    probingApp.use(errorHandler);
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('error tak terduga menjadi 500 generik tanpa bocorkan pesan asli', async () => {
    const res = await request(probingApp).get('/boom').expect(500);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('Terjadi kesalahan pada server, silakan coba lagi');
    expect(JSON.stringify(res.body)).not.toContain('RAHASIA_INTERNAL_JANGAN_DIKIRIM');
    expect(res.body.error).not.toHaveProperty('stack');
  });
});

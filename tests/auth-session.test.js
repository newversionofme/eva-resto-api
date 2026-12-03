/**
 * Tahap 2 — POST /api/auth/refresh: rotasi, hash-only, deteksi penyalahgunaan.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { disconnectPrisma } from '../src/config/prisma.js';
import env from '../src/config/env.js';
import { prisma, cleanDatabase, createStaff, cookieValue } from './helpers/testDb.js';

beforeAll(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await cleanDatabase();
  await disconnectPrisma();
});

/** Login dan kembalikan nilai refresh token mentah dari cookie. */
async function loginAndGetRefresh(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return {
    login: res,
    refreshToken: cookieValue(res, env.cookie.refreshName),
    accessToken: res.body.data.accessToken,
  };
}

function refreshCookie(raw) {
  return `${env.cookie.refreshName}=${raw}`;
}

describe('POST /api/auth/refresh', () => {
  it('tanpa cookie -> 401', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/Sesi/);
  });

  it('refresh token asing -> 401 dan tidak ada baris DB yang berubah', async () => {
    const before = await prisma.refreshToken.count();

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie('tokenAcakYangTidakPernahDiterbitkan'));

    expect(res.status).toBe(401);
    expect(await prisma.refreshToken.count()).toBe(before);
  });

  it('sukses: token baru diterbitkan, token lama ditandai revoked', async () => {
    const { user, password } = await createStaff({ role: 'ADMIN' });
    const { refreshToken } = await loginAndGetRefresh(user.email, password);

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken));

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(user.email);
    expect(typeof res.body.data.accessToken).toBe('string');

    const newRefresh = cookieValue(res, env.cookie.refreshName);
    expect(newRefresh).toBeTruthy();
    expect(newRefresh).not.toBe(refreshToken);

    const rows = await prisma.refreshToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.revokedAt !== null)).toHaveLength(1);
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);
  });

  it('database hanya menyimpan hash, bukan token mentah', async () => {
    const { user, password } = await createStaff();
    const { refreshToken } = await loginAndGetRefresh(user.email, password);

    const stored = await prisma.refreshToken.findFirst({ where: { userId: user.id } });
    expect(stored.tokenHash).not.toBe(refreshToken);
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('memakai ulang refresh token lama -> 401 dan seluruh sesi user dicabut', async () => {
    const { user, password } = await createStaff();
    const first = await loginAndGetRefresh(user.email, password);

    const rotated = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(first.refreshToken));
    expect(rotated.status).toBe(200);
    const secondRefresh = cookieValue(rotated, env.cookie.refreshName);

    // Penyerang mencoba token yang sudah pernah dipakai.
    const reuse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(first.refreshToken));
    expect(reuse.status).toBe(401);

    // Token hasil rotasi ikut tidak berlaku (sesi user dicabut penuh).
    const after = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(secondRefresh));
    expect(after.status).toBe(401);

    const active = await prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(active).toBe(0);
  });

  it('refresh token kedaluwarsa -> 401', async () => {
    const { user, password } = await createStaff();
    const { refreshToken } = await loginAndGetRefresh(user.email, password);

    await prisma.refreshToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken));
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/kedaluwarsa/i);
  });

  it('user dinonaktifkan -> refresh ditolak 403', async () => {
    const { user, password } = await createStaff();
    const { refreshToken } = await loginAndGetRefresh(user.email, password);

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/dinonaktifkan/);
  });
});

/**
 * Tahap 2 — POST /api/auth/login.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { disconnectPrisma } from '../src/config/prisma.js';
import env from '../src/config/env.js';
import { prisma, cleanDatabase, createStaff, uniqueEmail, cookieValue } from './helpers/testDb.js';

beforeAll(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await cleanDatabase();
  await disconnectPrisma();
});

describe('POST /api/auth/login', () => {
  it('200: access token di body, refresh token HANYA di cookie httpOnly', async () => {
    const { user, password } = await createStaff({ role: 'ADMIN' });

    const res = await request(app).post('/api/auth/login').send({ email: user.email, password });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ id: user.id, role: 'ADMIN', isActive: true });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(res.body.data.tokenType).toBe('Bearer');
    expect(res.body.data.expiresIn).toBe(900);

    expect(cookieValue(res, env.cookie.refreshName).length).toBeGreaterThan(40);
    const setCookieLine = (res.headers['set-cookie'] ?? []).find((line) =>
      line.startsWith(`${env.cookie.refreshName}=`)
    );
    expect(setCookieLine).toMatch(/HttpOnly/i);
    expect(setCookieLine).toMatch(/SameSite=Lax/i);
    expect(setCookieLine).toMatch(/Path=\/api\/auth/i);
    expect(setCookieLine).not.toContain(res.body.data.accessToken);
  });

  it('email tidak terdaftar dan password salah memakai pesan identik (401)', async () => {
    const { user, password } = await createStaff();

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'tidakada@evaresto.test', password });
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'PasswordSalah123' });

    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.body.error.code).toBe('UNAUTHORIZED');
    expect(unknownEmail.body.error.message).toBe('Email atau password salah');
    expect(wrongPassword.body.error.message).toBe('Email atau password salah');
  });

  it('email dinormalisasi (trim + lowercase) sebelum dicocokkan', async () => {
    const { user, password } = await createStaff({ email: uniqueEmail('caps') });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: `  ${user.email.toUpperCase()}  `, password });

    expect(res.status).toBe(200);
  });

  it('akun nonaktif -> 403', async () => {
    const { user, password } = await createStaff({ isActive: false });

    const res = await request(app).post('/api/auth/login').send({ email: user.email, password });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toMatch(/dinonaktifkan/);
  });

  it('field tak dikenal ditolak oleh Zod .strict -> 400 + detail', async () => {
    const { user, password } = await createStaff();

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password, role: 'ADMIN' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0]).toMatchObject({ in: 'body', field: 'role' });
  });

  it('format email invalid -> 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'bukan-email', password: 'Password123' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((detail) => detail.field)).toContain('email');
  });
});


describe('POST /api/auth/login — rate limit', () => {
  it('dibatasi 5 percobaan per 15 menit per IP + email -> 429', async () => {
    const { user } = await createStaff({ email: uniqueEmail('brute') });

    const attempts = [];
    for (let i = 0; i < 5; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      attempts.push(
        await request(app)
          .post('/api/auth/login')
          .send({ email: user.email, password: 'SalahTerus123' })
      );
    }
    expect(attempts.every((res) => res.status === 401)).toBe(true);

    const sixth = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'SalahTerus123' });

    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(sixth.body.error.message).toMatch(/percobaan login/);
  });

  it('email lain pada IP yang sama tidak ikut terblokir', async () => {
    const { user, password } = await createStaff({ email: uniqueEmail('bebas') });

    const res = await request(app).post('/api/auth/login').send({ email: user.email, password });
    expect(res.status).toBe(200);
  });
});

describe('GET /api/auth/me', () => {
  it('tanpa token -> 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/harus login/);
  });

  it('token acak -> 401', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer asal-asalan');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('token yang isinya dimanipulasi -> 401 (signature tidak valid)', async () => {
    const { user, password } = await createStaff({ role: 'CASHIER' });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password });

    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: String(user.id), role: 'ADMIN', email: user.email, exp: 9999999999 })
    ).toString('base64url');
    const forgedToken = `${loginRes.body.data.accessToken.split('.')[0]}.${forgedPayload}.abc`;

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forgedToken}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('token valid -> 200 profil user dengan waktu format WIB', async () => {
    const { user, password } = await createStaff({ role: 'ADMIN' });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: user.id, email: user.email, role: 'ADMIN' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.createdAt).toMatch(/\+07:00$/);
  });

  it('akun dinonaktifkan setelah login -> akses langsung ditolak 403', async () => {
    const { user, password } = await createStaff();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password });

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/dinonaktifkan/);
  });
});

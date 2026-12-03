/**
 * Tahap 2 — manajemen user (CRUD /api/admin/users) + guard role.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { disconnectPrisma } from '../src/config/prisma.js';
import env from '../src/config/env.js';
import {
  prisma,
  cleanDatabase,
  createStaff,
  uniqueEmail,
  bearer,
  cookieValue,
  login,
  refreshCookieHeader,
  PASSWORD_UJIAN,
} from './helpers/testDb.js';

let admin;
let adminToken;

beforeAll(async () => {
  await cleanDatabase();
});

beforeEach(async () => {
  // Database bersih per test + admin baru (email unik => tidak kena rate limit login).
  await cleanDatabase();
  ({ user: admin, accessToken: adminToken } = await createLoggedInStaff({ role: 'ADMIN' }));
});

afterAll(async () => {
  await cleanDatabase();
  await disconnectPrisma();
});

/** Buat staf, login, kembalikan user + access token + refresh token mentah. */
async function createLoggedInStaff(input) {
  const { user, password } = await createStaff(input);
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password });

  return {
    user,
    password,
    accessToken: loginRes.body.data.accessToken,
    refreshToken: cookieValue(loginRes, env.cookie.refreshName),
  };
}

describe('guard autentikasi & role', () => {
  it('tanpa token -> 401', async () => {
    const res = await request(app).get('/api/admin/users');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('CASHIER mengakses /admin/users -> 403', async () => {
    const cashier = await createLoggedInStaff({ role: 'CASHIER' });

    const res = await request(app)
      .get('/api/admin/users')
      .set(bearer(cashier.accessToken));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toMatch(/ADMIN/);
  });

  it('CASHIER membuat user -> 403', async () => {
    const cashier = await createLoggedInStaff({ role: 'CASHIER' });

    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(cashier.accessToken))
      .send({ name: 'Kasir Baru', email: uniqueEmail('baru'), password: 'PasswordBaru123' });

    expect(res.status).toBe(403);
  });

  it('token dari secret yang berbeda -> 401', async () => {
    const jwt = await import('jsonwebtoken');
    const forged = jwt.default.sign(
      { sub: '1', role: 'ADMIN' },
      'secret-yang-sama-sekali-tidak-dipakai-aplikasi-ini-xx',
      { expiresIn: '5m' }
    );

    const res = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/admin/users', () => {
  it('201 membuat user, password di-hash, tanpa passwordHash di response', async () => {
    const email = uniqueEmail('newstaff');

    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(adminToken))
      .send({ name: 'Kasir Shift Malam', email, password: 'PasswordKasir123', role: 'CASHIER' });

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email, role: 'CASHIER', isActive: true });
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(stored.passwordHash).not.toContain('PasswordKasir123');
  });

  it('email duplikat -> 409', async () => {
    const payload = {
      name: 'Duplikan',
      email: uniqueEmail('dupes'),
      password: 'PasswordDupes123',
    };

    const first = await request(app)
      .post('/api/admin/users')
      .set(bearer(adminToken))
      .send(payload);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/admin/users')
      .set(bearer(adminToken))
      .send({ ...payload, name: 'Nama Berbeda' });

    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/sudah terdaftar/);
  });

  it('password lemah (<8 karakter) -> 400', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(adminToken))
      .send({ name: 'Lemah', email: uniqueEmail('lemah'), password: 'abc12' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.some((d) => /minimal 8/.test(d.message))).toBe(true);
  });

  it('role tidak dikenal -> 400', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(adminToken))
      .send({
        name: 'Role Salah',
        email: uniqueEmail('role'),
        password: 'PasswordRole123',
        role: 'OWNER',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain('role');
  });
});


describe('GET /api/admin/users', () => {
  beforeEach(async () => {
    await createStaff({ role: 'CASHIER', name: 'Kasir Pagi' });
    await createStaff({ role: 'CASHIER', name: 'Kasir Malam' });
    await createStaff({ role: 'ADMIN', name: 'Admin Daerah' });
  });

  it('200 dengan daftar + meta paginasi, tanpa passwordHash', async () => {
    const res = await request(app).get('/api/admin/users?limit=2').set(bearer(adminToken));

    expect(res.status).toBe(200);
    expect(res.body.data.users).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 2, totalItems: 4, totalPages: 2 });
    expect(res.body.meta.hasNextPage).toBe(true);
    expect(res.body.data.users.every((user) => user.passwordHash === undefined)).toBe(true);
  });

  it('filter role dan q (nama/email)', async () => {
    const byRole = await request(app)
      .get('/api/admin/users?role=CASHIER&limit=100')
      .set(bearer(adminToken));
    expect(byRole.body.data.users.every((user) => user.role === 'CASHIER')).toBe(true);
    expect(byRole.body.data.users.length).toBeGreaterThanOrEqual(2);

    const byName = await request(app)
      .get('/api/admin/users?q=Kasir Malam')
      .set(bearer(adminToken));
    expect(byName.body.data.users).toHaveLength(1);
    expect(byName.body.data.users[0].name).toBe('Kasir Malam');
  });

  it('page ke-2 mengembalikan sisa data', async () => {
    const res = await request(app)
      .get('/api/admin/users?limit=2&page=2')
      .set(bearer(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.meta.hasPrevPage).toBe(true);
    expect(res.body.data.users).toHaveLength(2);
  });

  it('limit > 100 dan page 0 -> 400', async () => {
    const tooBig = await request(app).get('/api/admin/users?limit=101').set(bearer(adminToken));
    const zeroPage = await request(app).get('/api/admin/users?page=0').set(bearer(adminToken));

    expect(tooBig.status).toBe(400);
    expect(zeroPage.status).toBe(400);
  });

  it('query tak dikenal ditolak (.strict)', async () => {
    const res = await request(app)
      .get('/api/admin/users?sortByHidden=id')
      .set(bearer(adminToken));
    expect(res.status).toBe(400);
    expect(res.body.error.details[0]).toMatchObject({ in: 'query', field: 'sortByHidden' });
  });

  it('user id tidak dikenal -> 404', async () => {
    const res = await request(app).get('/api/admin/users/999999').set(bearer(adminToken));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('id non-integer -> 400', async () => {
    const res = await request(app).get('/api/admin/users/abc').set(bearer(adminToken));
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/admin/users/:id', () => {
  it('mengubah nama & role target', async () => {
    const { user } = await createStaff({ role: 'CASHIER' });

    const res = await request(app)
      .patch(`/api/admin/users/${user.id}`)
      .set(bearer(adminToken))
      .send({ name: 'Kasir Promosi', role: 'ADMIN' });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: 'Kasir Promosi', role: 'ADMIN' });
  });

  it('menonaktifkan akun sendiri -> 409', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${admin.id}`)
      .set(bearer(adminToken))
      .send({ isActive: false });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/menonaktifkan akun sendiri/);
  });

  it('mengubah role akun sendiri -> 409', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${admin.id}`)
      .set(bearer(adminToken))
      .send({ role: 'CASHIER' });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/mengubah role akun sendiri/);
  });

  it('body kosong -> 400', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${admin.id}`)
      .set(bearer(adminToken))
      .send({});

    expect(res.status).toBe(400);
  });

  it('email ganda -> 409', async () => {
    const other = await createStaff({ role: 'CASHIER' });

    const res = await request(app)
      .patch(`/api/admin/users/${other.user.id}`)
      .set(bearer(adminToken))
      .send({ email: admin.email });

    expect(res.status).toBe(409);
  });

  it('mengganti password target mencabut sesinya (refresh lama 401)', async () => {
    const target = await createStaff({ role: 'CASHIER' });
    const targetSession = await login(app, { email: target.user.email, password: target.password });
    expect(targetSession.res.status).toBe(200);

    const res = await request(app)
      .patch(`/api/admin/users/${target.user.id}`)
      .set(bearer(adminToken))
      .send({ password: 'PasswordBaruSekali123' });

    expect(res.status).toBe(200);
    expect(res.body.data.revokedSessions).toBe(1);

    const refreshAfter = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookieHeader(targetSession.refreshToken));
    expect(refreshAfter.status).toBe(401);

    // Password lama ditolak, password baru diterima.
    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: target.user.email, password: PASSWORD_UJIAN });
    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: target.user.email, password: 'PasswordBaruSekali123' });

    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });
});

describe('DELETE /api/admin/users/:id', () => {
  it('menghapus user lain dan mencabut sesinya', async () => {
    const target = await createStaff({ role: 'CASHIER' });
    await login(app, { email: target.user.email, password: target.password });

    const res = await request(app)
      .delete(`/api/admin/users/${target.user.id}`)
      .set(bearer(adminToken));

    expect(res.status).toBe(200);
    expect(res.body.data.deleted).toBe(true);
    expect(await prisma.user.findUnique({ where: { id: target.user.id } })).toBeNull();
    expect(await prisma.refreshToken.count({ where: { userId: target.user.id } })).toBe(0);
  });

  it('menghapus akun sendiri -> 409', async () => {
    const res = await request(app)
      .delete(`/api/admin/users/${admin.id}`)
      .set(bearer(adminToken));

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/menghapus akun sendiri/);
  });

  it('CASHIER mencoba menghapus -> 403', async () => {
    const cashier = await createLoggedInStaff({ role: 'CASHIER' });
    const victim = await createStaff({ role: 'CASHIER' });

    const res = await request(app)
      .delete(`/api/admin/users/${victim.user.id}`)
      .set(bearer(cashier.accessToken));

    expect(res.status).toBe(403);
  });
});


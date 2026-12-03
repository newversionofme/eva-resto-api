/**
 * Helper database + sesi untuk test.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import prisma from '../../src/config/prisma.js';
import env from '../../src/config/env.js';
import { hashPassword } from '../../src/utils/password.js';

export { prisma };

export const PASSWORD_UJIAN = 'PasswordUjian123';

/** Urutan delete menghormati foreign key. */
const MODEL_CLEAN_ORDER = [
  'payment',
  'orderItem',
  'order',
  'refreshToken',
  'optionChoice',
  'optionGroup',
  'menuItem',
  'category',
  'voucher',
  'setting',
  'user',
];

/** Kosongkan seluruh tabel (dipakai beforeAll/beforeEach). */
export async function cleanDatabase() {
  for (const model of MODEL_CLEAN_ORDER) {
    // eslint-disable-next-line no-await-in-loop
    await prisma[model].deleteMany();
  }
}

let emailCounter = 0;

/**
 * Email unik per test: kunci rate limiter login adalah IP + email, jadi tiap
 * test memakai email sendiri supaya kuota 5 percobaan tidak saling memblokir.
 */
export function uniqueEmail(prefix = 'staff') {
  emailCounter += 1;
  return `${prefix}.${emailCounter}.${crypto.randomBytes(4).toString('hex')}@evaresto.test`;
}

// Hash dihitung sekali per password (hemat waktu: bcrypt cost 12 ~250ms).
const hashCache = new Map();
async function sharedHash(password) {
  if (!hashCache.has(password)) {
    hashCache.set(password, await hashPassword(password));
  }
  return hashCache.get(password);
}

/**
 * Buat akun staf langsung di database.
 * @param {{ email?: string, password?: string, role?: 'ADMIN'|'CASHIER', isActive?: boolean, name?: string }} input
 * @returns {Promise<{ user: object, password: string }>}
 */
export async function createStaff(input = {}) {
  const email = (
    input.email ?? uniqueEmail(input.role === 'ADMIN' ? 'admin' : 'kasir')
  ).toLowerCase();
  const password = input.password ?? PASSWORD_UJIAN;

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name ?? `${input.role ?? 'CASHIER'} Test`,
      passwordHash: await sharedHash(password),
      role: input.role ?? 'CASHIER',
      isActive: input.isActive ?? true,
    },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  return { user, password };
}

/** Nilai mentah sebuah cookie dari response (null bila tidak ada). */
export function cookieValue(res, name) {
  const setCookie = res.headers['set-cookie'] ?? [];
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  const pair = list.map((line) => line.split(';')[0]).find((item) => item.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

/** String header Cookie untuk refresh token. */
export function refreshCookieHeader(rawToken) {
  return `${env.cookie.refreshName}=${rawToken}`;
}

/** Login lewat API, return token akses + refresh token mentah. */
export async function login(app, { email, password }) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return {
    res,
    accessToken: res.body?.data?.accessToken ?? null,
    refreshToken: cookieValue(res, env.cookie.refreshName),
  };
}

/** Login + buat agent supertest yang menyimpan cookie sesi. */
export async function loginAgent(app, { email, password }) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });

  if (res.status !== 200) {
    throw new Error(`loginAgent gagal (HTTP ${res.status}): ${JSON.stringify(res.body)}`);
  }

  return { agent, accessToken: res.body.data.accessToken, user: res.body.data.user, res };
}

/** Header Authorization Bearer. */
export function bearer(accessToken) {
  return { Authorization: `Bearer ${accessToken}` };
}

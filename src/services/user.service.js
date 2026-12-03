/**
 * User service: CRUD akun staf (ADMIN/CASHIER) + mapper aman.
 *
 * Aturan bisnis Tahap 2:
 *  - email unik
 *  - admin tidak boleh menonaktifkan atau menghapus akun sendiri
 *  - minimal satu ADMIN aktif harus selalu tersisa
 *  - perubahan role/status/password mencabut seluruh sesi (refresh token) user
 *  - passwordHash tidak pernah keluar dari service ini
 */
import prisma from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword } from '../utils/password.js';
import { revokeAllRefreshTokens } from './token.service.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { toWibIso } from '../utils/time.js';

/** Kolom yang boleh dikirim ke klien. */
export const SAFE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

/** Kolom yang dibutuhkan service autentikasi (termasuk hash, hanya internal). */
export const AUTH_SELECT = { ...SAFE_SELECT, passwordHash: true };

/**
 * Normalisasi user untuk response: waktu menjadi WIB ISO, tanpa hash.
 * @param {object} user
 */
export function toSafeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: toWibIso(user.createdAt),
    updatedAt: toWibIso(user.updatedAt),
  };
}

/**
 * Daftar user dengan filter + paginasi.
 * @param {object} query hasil validasi listUsersQuerySchema
 */
export async function listUsers(query) {
  const { page, limit, skip, take } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });

  const where = {};
  if (query.role) where.role = query.role;
  if (query.isActive !== undefined) where.isActive = query.isActive === 'true';
  if (query.q) {
    where.OR = [{ name: { contains: query.q } }, { email: { contains: query.q } }];
  }

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: SAFE_SELECT,
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take,
    }),
  ]);

  return {
    users: users.map(toSafeUser),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

/** @param {number} id */
export async function getUserById(id) {
  const user = await prisma.user.findUnique({ where: { id }, select: SAFE_SELECT });
  if (!user) throw AppError.notFound('User tidak ditemukan');
  return toSafeUser(user);
}

/**
 * @param {{ name: string, email: string, password: string, role: 'ADMIN'|'CASHIER', isActive: boolean }} data
 */
export async function createUser(data) {
  const existing = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true },
  });
  if (existing) {
    throw AppError.conflict('Email sudah terdaftar sebagai akun lain');
  }

  const passwordHash = await hashPassword(data.password);

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
      isActive: data.isActive,
    },
    select: SAFE_SELECT,
  });

  return toSafeUser(user);
}

/**
 * Jumlah ADMIN aktif selain user tertentu (dipakai proteksi "admin terakhir").
 * @param {number} exceptUserId
 */
async function countOtherActiveAdmins(exceptUserId) {
  return prisma.user.count({
    where: { role: 'ADMIN', isActive: true, id: { not: exceptUserId } },
  });
}

/**
 * Update sebagian.
 * @param {number} id
 * @param {object} data field yang diubah (sudah tervalidasi)
 * @param {{ id: number, role: string }} actor admin yang melakukan aksi
 */
export async function updateUser(id, data, actor) {
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!target) throw AppError.notFound('User tidak ditemukan');

  const isSelf = actor.id === id;

  if (isSelf && data.isActive === false) {
    throw AppError.conflict('Anda tidak bisa menonaktifkan akun sendiri');
  }
  if (isSelf && data.role && data.role !== target.role) {
    throw AppError.conflict('Anda tidak bisa mengubah role akun sendiri');
  }

  if (data.email && data.email !== target.email) {
    const taken = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (taken) throw AppError.conflict('Email sudah terdaftar sebagai akun lain');
  }

  // Proteksi "admin aktif terakhir".
  const willBeAdmin = (data.role ?? target.role) === 'ADMIN';
  const willBeActive = data.isActive ?? target.isActive;
  if (target.role === 'ADMIN' && target.isActive && !(willBeAdmin && willBeActive)) {
    const others = await countOtherActiveAdmins(id);
    if (others === 0) {
      throw AppError.conflict(
        'Minimal satu akun ADMIN aktif harus tersisa, buat ADMIN lain terlebih dahulu'
      );
    }
  }

  const updateData = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.email !== undefined) updateData.email = data.email;
  if (data.role !== undefined) updateData.role = data.role;
  if (data.isActive !== undefined) updateData.isActive = data.isActive;

  let passwordChanged = false;
  if (data.password !== undefined) {
    updateData.passwordHash = await hashPassword(data.password);
    passwordChanged = true;
  }

  const user = await prisma.user.update({
    where: { id },
    data: updateData,
    select: SAFE_SELECT,
  });

  // Perubahan kredensial/akses membuat sesi lama tidak berlaku lagi.
  const shouldRevokeSessions =
    passwordChanged || data.isActive === false || (data.role !== undefined && data.role !== target.role);

  let revokedSessions = 0;
  if (shouldRevokeSessions) {
    revokedSessions = await revokeAllRefreshTokens(id);
  }

  return { user: toSafeUser(user), revokedSessions };
}

/**
 * Hard delete akun. Relasi `Payment.receivedByUserId` memakai SetNull sehingga
 * riwayat transaksi tetap utuh; refresh token user ikut terhapus (Cascade).
 * @param {number} id
 * @param {{ id: number }} actor
 */
export async function deleteUser(id, actor) {
  if (actor.id === id) {
    throw AppError.conflict('Anda tidak bisa menghapus akun sendiri');
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, isActive: true },
  });
  if (!target) throw AppError.notFound('User tidak ditemukan');

  if (target.role === 'ADMIN' && target.isActive) {
    const others = await countOtherActiveAdmins(id);
    if (others === 0) {
      throw AppError.conflict(
        'Minimal satu akun ADMIN aktif harus tersisa, buat ADMIN lain terlebih dahulu'
      );
    }
  }

  const revokedSessions = await revokeAllRefreshTokens(id);
  await prisma.user.delete({ where: { id } });

  return { id, revokedSessions };
}

export default {
  SAFE_SELECT,
  AUTH_SELECT,
  toSafeUser,
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
};


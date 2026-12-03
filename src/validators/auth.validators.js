/**
 * Skema Zod untuk autentikasi.
 * Semua objek .strict(): field tak dikenal ditolak dengan 400.
 */
import { z } from 'zod';

export const emailField = z
  .string({ required_error: 'Email wajib diisi', invalid_type_error: 'Email harus teks' })
  .trim()
  .min(1, 'Email wajib diisi')
  .max(190, 'Email terlalu panjang')
  .email('Format email tidak valid')
  .toLowerCase();

export const passwordField = z
  .string({ required_error: 'Password wajib diisi' })
  .min(1, 'Password wajib diisi')
  .max(100, 'Password terlalu panjang');

/** POST /auth/login */
export const loginSchema = z
  .object({
    email: emailField,
    password: passwordField,
  })
  .strict();

/**
 * POST /auth/refresh — token dibaca dari cookie httpOnly, jadi body tidak
 * dipakai. Skema strict tetap dipasang agar field asing ditolak.
 */
export const refreshSchema = z.object({}).strict();

/** POST /auth/logout */
export const logoutSchema = z.object({}).strict();

export default { loginSchema, refreshSchema, logoutSchema, emailField, passwordField };

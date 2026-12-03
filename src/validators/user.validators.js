/**
 * Skema Zod untuk manajemen user (Admin).
 */
import { z } from 'zod';
import { emailField, passwordField } from './auth.validators.js';

const roleField = z
  .enum(['ADMIN', 'CASHIER'], { errorMap: () => ({ message: 'Role harus ADMIN atau CASHIER' }) });

const positiveId = z.coerce
  .number({ invalid_type_error: 'ID user harus angka' })
  .int('ID user harus bilangan bulat')
  .positive('ID user tidak valid');

/** GET /admin/users */
export const listUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1, 'Halaman minimal 1').optional(),
    limit: z.coerce.number().int().min(1).max(100, 'Maksimal 100 data per halaman').optional(),
    role: roleField.optional(),
    isActive: z
      .enum(['true', 'false'], { errorMap: () => ({ message: 'isActive harus true atau false' }) })
      .optional(),
    q: z.string().trim().max(80, 'Pencarian maksimal 80 karakter').optional(),
  })
  .strict();

/** POST /admin/users */
export const createUserSchema = z
  .object({
    name: z
      .string({ required_error: 'Nama wajib diisi' })
      .trim()
      .min(2, 'Nama minimal 2 karakter')
      .max(120, 'Nama maksimal 120 karakter'),
    email: emailField,
    password: z
      .string({ required_error: 'Password wajib diisi' })
      .min(8, 'Password minimal 8 karakter')
      .max(100, 'Password maksimal 100 karakter')
      .regex(/[A-Za-z]/, 'Password harus memuat minimal satu huruf')
      .regex(/\d/, 'Password harus memuat minimal satu angka'),
    role: roleField.default('CASHIER'),
    isActive: z.boolean().default(true),
  })
  .strict();

/** PATCH /admin/users/:id */
export const updateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nama minimal 2 karakter')
      .max(120, 'Nama maksimal 120 karakter')
      .optional(),
    email: emailField.optional(),
    role: roleField.optional(),
    isActive: z.boolean().optional(),
    password: passwordField.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Kirim minimal satu field yang ingin diubah',
  })
  .refine((value) => value.password === undefined || value.password.length >= 8, {
    message: 'Password minimal 8 karakter',
    path: ['password'],
  });

/** Parameter :id untuk route user. */
export const userParamsSchema = z
  .object({ id: positiveId })
  .strict();

export default {
  listUsersQuerySchema,
  createUserSchema,
  updateUserSchema,
  userParamsSchema,
};

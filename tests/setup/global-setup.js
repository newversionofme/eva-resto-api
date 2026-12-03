/**
 * Setup global Vitest:
 *  1. pindahkan Prisma ke DATABASE_URL_TEST (database test terpisah)
 *  2. aplikasikan migrasi pada database tersebut
 *
 * Jadi `npm test` tidak pernah menyentuh database development.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Proyek = dua level di atas tests/setup/ */
const rootDir = path.resolve(here, '..', '..');
dotenv.config({ path: path.join(rootDir, '.env'), quiet: true });

export default function setup() {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      'DATABASE_URL_TEST belum diisi. Salin .env.example ke .env dan tentukan database test terpisah.'
    );
  }
  if (testUrl === process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL_TEST tidak boleh sama dengan DATABASE_URL (database development).');
  }

  process.env.DATABASE_URL = testUrl;

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: rootDir,
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'pipe',
  });
}

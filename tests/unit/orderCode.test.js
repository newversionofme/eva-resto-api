/**
 * Unit test utils/orderCode.js + utils/pagination.js.
 */
import { describe, it, expect } from 'vitest';
import {
  generateOrderCode,
  generateTrackingToken,
  buildMidtransOrderId,
  isValidOrderCode,
} from '../../src/utils/orderCode.js';
import { parsePagination, buildPaginationMeta } from '../../src/utils/pagination.js';

describe('generateOrderCode', () => {
  it('memakai format ORD-YYMMDD-XXXX berdasarkan tanggal WIB', async () => {
    // 2026-11-07T17:30Z = 2026-11-08 00:30 WIB
    const code = await generateOrderCode(() => false, new Date('2026-11-07T17:30:00.000Z'));
    expect(code.startsWith('ORD-261108-')).toBe(true);
    expect(isValidOrderCode(code)).toBe(true);
  });

  it('tidak memuat karakter ambigu 0/O/1/I', async () => {
    for (let i = 0; i < 200; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const code = await generateOrderCode(() => false);
      const suffix = code.slice(-4);
      expect(suffix).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    }
  });

  it('mencoba ulang saat kode sudah dipakai lalu berhenti setelah batas', async () => {
    let calls = 0;
    const code = await generateOrderCode(() => {
      calls += 1;
      return calls < 3; // dua tabrakan pertama, lalu bebas
    });
    expect(calls).toBe(3);
    expect(isValidOrderCode(code)).toBe(true);

    await expect(generateOrderCode(() => true)).rejects.toThrow(/kode order unik/);
  });
});

describe('generateTrackingToken', () => {
  it('64 karakter hex (32 byte) dan berbeda tiap panggilan', () => {
    const a = generateTrackingToken();
    const b = generateTrackingToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});

describe('buildMidtransOrderId', () => {
  it('ORDERCODE-<epoch ms>', () => {
    const when = new Date('2026-11-07T10:00:00.000Z');
    expect(buildMidtransOrderId('ORD-261107-A2C3', when)).toBe(`ORD-261107-A2C3-${when.getTime()}`);
  });
});

describe('parsePagination', () => {
  it('memakai default saat query kosong', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
  });

  it('membatasi limit maksimal dan menolak page < 1', () => {
    expect(parsePagination({ page: '0', limit: '500' })).toEqual({
      page: 1,
      limit: 100,
      skip: 0,
      take: 100,
    });
  });

  it('menghitung skip', () => {
    expect(parsePagination({ page: '3', limit: '15' })).toEqual({
      page: 3,
      limit: 15,
      skip: 30,
      take: 15,
    });
  });
});

describe('buildPaginationMeta', () => {
  it('meta lengkap untuk halaman tengah', () => {
    expect(buildPaginationMeta({ page: 2, limit: 10, total: 35 })).toEqual({
      page: 2,
      limit: 10,
      totalItems: 35,
      totalPages: 4,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it('total 0 tetap punya 1 halaman', () => {
    const meta = buildPaginationMeta({ page: 1, limit: 10, total: 0 });
    expect(meta.totalPages).toBe(1);
    expect(meta.hasNextPage).toBe(false);
  });
});

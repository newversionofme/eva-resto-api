/**
 * Unit test utils/time.js — konversi UTC <-> WIB.
 */
import { describe, it, expect } from 'vitest';
import {
  wibDayKey,
  wibShortDate,
  formatWibDateTime,
  toWibIso,
  startOfWibDayUtc,
  wibDayRangeUtc,
  addMinutes,
  isPast,
  toDate,
} from '../../src/utils/time.js';

describe('wibDayKey / wibShortDate', () => {
  it('tanggal UTC 17:30 sudah jadi hari berikutnya di WIB', () => {
    const utc = new Date('2026-11-07T17:30:00.000Z'); // 00:30 WIB 8 November
    expect(wibDayKey(utc)).toBe('2026-11-08');
    expect(wibShortDate(utc)).toBe('261108');
  });

  it('tanggal UTC 09:00 tetap tanggal yang sama di WIB', () => {
    expect(wibDayKey(new Date('2026-11-07T09:00:00.000Z'))).toBe('2026-11-07');
  });
});

describe('formatWibDateTime / toWibIso', () => {
  it('menampilkan jam WIB', () => {
    const utc = new Date('2026-11-07T02:05:09.000Z');
    expect(formatWibDateTime(utc)).toBe('2026-11-07 09:05:09');
    expect(toWibIso(utc)).toBe('2026-11-07T09:05:09.000+07:00');
    expect(toWibIso(null)).toBeNull();
  });
});

describe('startOfWibDayUtc / wibDayRangeUtc', () => {
  it('00:00 WIB = 17:00 UTC hari sebelumnya', () => {
    expect(startOfWibDayUtc('2026-11-07').toISOString()).toBe('2026-11-06T17:00:00.000Z');
  });

  it('rentang sehari tepat 24 jam dan bersifat [start, end)', () => {
    const { start, end } = wibDayRangeUtc('2026-11-07');
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(end.toISOString()).toBe('2026-11-07T17:00:00.000Z');
  });

  it('menolak format tanggal yang salah', () => {
    expect(() => startOfWibDayUtc('07-11-2026')).toThrow(TypeError);
  });
});

describe('helper kecil', () => {
  it('addMinutes dan isPast', () => {
    const base = new Date('2026-11-07T10:00:00.000Z');
    expect(addMinutes(base, 15).toISOString()).toBe('2026-11-07T10:15:00.000Z');
    expect(addMinutes(base, -5).toISOString()).toBe('2026-11-07T09:55:00.000Z');
    expect(isPast(new Date('2020-01-01T00:00:00.000Z'), base)).toBe(true);
    expect(isPast(new Date('2030-01-01T00:00:00.000Z'), base)).toBe(false);
  });

  it('toDate menormalkan string/millis dan menolak nilai rusak', () => {
    expect(toDate('2026-11-07T10:00:00.000Z').toISOString()).toBe('2026-11-07T10:00:00.000Z');
    expect(toDate(0).toISOString()).toBe('1970-01-01T00:00:00.000Z');
    expect(() => toDate('bukan-tanggal')).toThrow(TypeError);
    expect(() => toDate(null)).toThrow(TypeError);
  });
});

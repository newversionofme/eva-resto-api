/**
 * Unit test utils/money.js — fungsi murni, tanpa database.
 * Angkacontoh memakai tax_rate=10 dan service_rate=5 sesuai seed default.
 */
import { describe, it, expect } from 'vitest';
import {
  computeLineTotal,
  computeSubtotal,
  computeDiscount,
  computeOrderTotals,
  computeCashChange,
  toMoneyInt,
  formatIdr,
} from '../../src/utils/money.js';

describe('toMoneyInt', () => {
  it('membulatkan dan menolak nilai negatif / non-angka', () => {
    expect(toMoneyInt(12999.6)).toBe(13000);
    expect(() => toMoneyInt(-1)).toThrow(RangeError);
    expect(() => toMoneyInt('abc')).toThrow(TypeError);
  });
});

describe('computeLineTotal', () => {
  it('menjumlahkan priceDelta lalu mengali dengan quantity', () => {
    const line = computeLineTotal({ unitPrice: 48000, optionDeltas: [18000, 7000], quantity: 2 });
    expect(line.unitPriceTotal).toBe(73000);
    expect(line.optionsTotalPerUnit).toBe(25000);
    expect(line.lineTotal).toBe(146000);
  });

  it('menganggap opsi tanpa delta sebagai nol', () => {
    expect(computeLineTotal({ unitPrice: 16000, quantity: 3 }).lineTotal).toBe(48000);
  });
});

describe('computeSubtotal', () => {
  it('menjumlahkan lineTotal tanpa mengubah urutan', () => {
    expect(computeSubtotal([{ lineTotal: 146000 }, { lineTotal: 48000 }])).toBe(194000);
    expect(computeSubtotal([])).toBe(0);
  });
});

describe('computeDiscount', () => {
  it('PERCENT: 10% dari subtotal', () => {
    expect(computeDiscount({ subtotal: 144000, voucher: { type: 'PERCENT', value: 10 } })).toBe(
      14400
    );
  });

  it('PERCENT: dibatasi maxDiscount', () => {
    const discount = computeDiscount({
      subtotal: 500000,
      voucher: { type: 'PERCENT', value: 10, maxDiscount: 25000 },
    });
    expect(discount).toBe(25000);
  });

  it('FIXED: tidak boleh melebihi subtotal', () => {
    expect(computeDiscount({ subtotal: 3000, voucher: { type: 'FIXED', value: 5000 } })).toBe(3000);
  });

  it('tanpa voucher = nol', () => {
    expect(computeDiscount({ subtotal: 100000, voucher: null })).toBe(0);
  });

  it('menolak tipe voucher tak dikenal', () => {
    expect(() => computeDiscount({ subtotal: 1000, voucher: { type: 'BOGUS', value: 1 } })).toThrow(
      TypeError
    );
  });
});

describe('computeOrderTotals (urutan rumus baku)', () => {
  it('line: (48000+25000)*2 dan 16000*3 -> subtotal 194000', () => {
    const result = computeOrderTotals({
      items: [
        { unitPrice: 48000, optionDeltas: [18000, 7000], quantity: 2 },
        { unitPrice: 16000, quantity: 3 },
      ],
      taxRate: 10,
      serviceRate: 5,
    });

    expect(result.subtotal).toBe(194000);
    expect(result.discountAmount).toBe(0);
    expect(result.dpp).toBe(194000);
    expect(result.serviceAmount).toBe(9700); // round(194000 * 5 / 100)
    expect(result.taxAmount).toBe(20370); // round((194000 + 9700) * 10 / 100)
    expect(result.totalAmount).toBe(224070);
  });

  it('voucher diterapkan sebelum service & tax (dpp = subtotal - discount)', () => {
    const result = computeOrderTotals({
      items: [{ unitPrice: 48000, quantity: 3 }],
      voucher: { type: 'PERCENT', value: 10, minOrder: 100000, maxDiscount: 25000 },
      taxRate: 10,
      serviceRate: 5,
    });

    expect(result.subtotal).toBe(144000);
    expect(result.discountAmount).toBe(14400);
    expect(result.dpp).toBe(129600);
    expect(result.serviceAmount).toBe(6480);
    expect(result.taxAmount).toBe(13608);
    expect(result.totalAmount).toBe(149688);
    expect(result.voucherApplied).toBe(true);
    expect(result.voucherRejectReason).toBeNull();
  });

  it('menolak voucher yang belum memenuhi minOrder', () => {
    const result = computeOrderTotals({
      items: [{ unitPrice: 50000, quantity: 1 }],
      voucher: { type: 'PERCENT', value: 10, minOrder: 100000 },
      taxRate: 10,
      serviceRate: 5,
    });

    expect(result.discountAmount).toBe(0);
    expect(result.voucherApplied).toBe(false);
    expect(result.voucherRejectReason).toMatch(/minimal pesanan/i);
    expect(result.totalAmount).toBe(50000 + 2500 + 5250);
  });

  it('membulatkan ganjil dengan Math.round (contoh 14999 * 10% = 1500)', () => {
    const result = computeOrderTotals({
      items: [{ unitPrice: 14999, quantity: 1 }],
      voucher: { type: 'PERCENT', value: 10 },
      taxRate: 10,
      serviceRate: 5,
    });

    expect(result.discountAmount).toBe(1500); // round(1499.9)
    expect(result.serviceAmount).toBe(675); // round(13499 * 5 / 100)
    expect(result.taxAmount).toBe(1417); // round(14174 * 10 / 100)
    expect(result.totalAmount).toBe(13499 + 675 + 1417);
  });

  it('menolak persentase pajak/layanan di luar 0-100', () => {
    expect(() =>
      computeOrderTotals({ items: [{ unitPrice: 1000, quantity: 1 }], taxRate: 101, serviceRate: 5 })
    ).toThrow(RangeError);
  });
});

describe('computeCashChange', () => {
  it('menghitung kembalian', () => {
    expect(computeCashChange({ total: 149688, received: 200000 }).change).toBe(50312);
  });

  it('uang kurang -> error', () => {
    expect(() => computeCashChange({ total: 100000, received: 90000 })).toThrow(RangeError);
  });
});

describe('formatIdr', () => {
  it('memakai format Rupiah tanpa spasi', () => {
    expect(formatIdr(149688)).toBe('Rp149.688');
    expect(formatIdr(0)).toBe('Rp0');
  });
});

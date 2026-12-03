/**
 * Uang & perhitungan pesanan.
 *
 * Aturan (urutan baku, semua nilai Rupiah berupa integer):
 *   lineTotal = (price + jumlah priceDelta pilihan) * quantity
 *   subtotal  = jumlah semua lineTotal
 *   discount  = hasil voucher (dibatasi maxDiscount, tidak boleh > subtotal)
 *   dpp       = subtotal - discount
 *   service   = round(dpp * service_rate / 100)
 *   tax       = round((dpp + service) * tax_rate / 100)
 *   total     = dpp + service + tax
 *
 * Semua fungsi di file ini MURNI: tidak menyentuh database, tidak membaca env,
 * tidak memodifikasi argumen. Pembulatan memakai Math.round.
 */

const IDR_GROUPING = new Intl.NumberFormat('id-ID', { useGrouping: true });

/**
 * Paksa nilai uang menjadi integer non-negatif yang aman.
 * @param {unknown} value
 * @param {string} [label] dipakai pada pesan error agar mudah dilacak
 * @returns {number}
 */
export function toMoneyInt(value, label = 'amount') {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    throw new TypeError(`Nilai uang "${label}" bukan angka yang valid`);
  }
  const rounded = Math.round(num);
  if (rounded < 0) {
    throw new RangeError(`Nilai uang "${label}" tidak boleh negatif`);
  }
  return rounded;
}

/**
 * Total satu baris item pesanan.
 * @param {{ unitPrice: number, optionDeltas?: number[], quantity: number }} line
 * @returns {{ unitPriceTotal: number, optionsTotalPerUnit: number, quantity: number, lineTotal: number }}
 */
export function computeLineTotal(line) {
  const unitPrice = toMoneyInt(line.unitPrice, 'unitPrice');
  const quantity = toMoneyInt(line.quantity, 'quantity');
  const deltas = Array.isArray(line.optionDeltas) ? line.optionDeltas : [];

  // priceDelta per pilihan bisa bernilai 0 atau positif; total opsi dijaga
  // agar tidak pernah negatif meskipun data pilihan cacat.
  const optionsTotalPerUnit = Math.max(
    0,
    deltas.reduce((sum, delta) => sum + Math.round(Number(delta) || 0), 0)
  );
  const unitPriceTotal = unitPrice + optionsTotalPerUnit;

  return {
    unitPriceTotal,
    optionsTotalPerUnit,
    quantity,
    lineTotal: unitPriceTotal * quantity,
  };
}

/**
 * Subtotal = penjumlahan seluruh lineTotal.
 * @param {Array<{ lineTotal: number }>} lines
 * @returns {number}
 */
export function computeSubtotal(lines) {
  return lines.reduce((sum, line) => sum + toMoneyInt(line.lineTotal, 'lineTotal'), 0);
}

/**
 * Hitung potongan voucher terhadap subtotal.
 * - PERCENT: round(subtotal * value / 100)
 * - FIXED  : value
 * Kemudian dibatasi maxDiscount (bila ada) dan tidak boleh melebihi subtotal.
 *
 * @param {object} input
 * @param {number} input.subtotal
 * @param {{ type: 'PERCENT'|'FIXED', value: number, maxDiscount?: number|null }|null} [input.voucher]
 * @returns {number} potongan dalam Rupiah (0 bila tidak ada voucher)
 */
export function computeDiscount({ subtotal, voucher }) {
  const safeSubtotal = toMoneyInt(subtotal, 'subtotal');
  if (!voucher) return 0;

  const value = toMoneyInt(voucher.value, 'voucher.value');
  let discount;

  if (voucher.type === 'PERCENT') {
    discount = Math.round((safeSubtotal * value) / 100);
  } else if (voucher.type === 'FIXED') {
    discount = value;
  } else {
    throw new TypeError(`Tipe voucher tidak dikenal: ${voucher.type}`);
  }

  const maxDiscount =
    voucher.maxDiscount === null || voucher.maxDiscount === undefined
      ? Number.POSITIVE_INFINITY
      : toMoneyInt(voucher.maxDiscount, 'voucher.maxDiscount');

  return Math.min(Math.max(discount, 0), maxDiscount, safeSubtotal);
}

/** Persentase harus 0 - 100 dan berupa angka. */
function normalizeRate(value, label) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new RangeError(`Persentase ${label} harus berada di rentang 0 - 100`);
  }
  return num;
}

/**
 * Rangkai seluruh rumus perhitungan pesanan.
 *
 * @param {object} input
 * @param {Array<{ unitPrice: number, optionDeltas?: number[], quantity: number, menuItemId?: number, name?: string }>} input.items
 * @param {{ type: 'PERCENT'|'FIXED', value: number, minOrder?: number, maxDiscount?: number|null }|null} [input.voucher]
 * @param {number} input.taxRate     persen, contoh 10
 * @param {number} input.serviceRate persen, contoh 5
 * @param {boolean} [input.ignoreMinOrder] true bila pemanggil sudah memvalidasi minOrder
 *   (mis. saat pembuatan order validasi minOrder dilakukan terhadap subtotal
 *   dengan aturan bisnis; flag ini mencegah pengecekan ganda)
 * @returns {{
 *   lines: Array<object>,
 *   subtotal: number,
 *   discountAmount: number,
 *   dpp: number,
 *   serviceAmount: number,
 *   taxAmount: number,
 *   totalAmount: number,
 *   voucherApplied: boolean,
 *   voucherRejectReason: string|null
 * }}
 */
export function computeOrderTotals({
  items,
  voucher = null,
  taxRate,
  serviceRate,
  ignoreMinOrder = false,
}) {
  if (!Array.isArray(items)) {
    throw new TypeError('items harus berupa array');
  }

  const safeTaxRate = normalizeRate(taxRate, 'tax_rate');
  const safeServiceRate = normalizeRate(serviceRate, 'service_rate');

  const lines = items.map((item) => ({
    menuItemId: item.menuItemId ?? null,
    name: item.name ?? null,
    quantity: toMoneyInt(item.quantity, 'quantity'),
    ...computeLineTotal(item),
  }));

  const subtotal = computeSubtotal(lines);

  let discountAmount = 0;
  let voucherApplied = false;
  let voucherRejectReason = null;

  if (voucher) {
    const minOrder = toMoneyInt(voucher.minOrder ?? 0, 'voucher.minOrder');
    if (!ignoreMinOrder && subtotal < minOrder) {
      voucherRejectReason = `Minimal pesanan ${minOrder} untuk memakai voucher ini`;
    } else {
      discountAmount = computeDiscount({ subtotal, voucher });
      if (discountAmount > 0) {
        voucherApplied = true;
      } else {
        voucherRejectReason = 'Voucher tidak memberikan potongan';
      }
    }
  }

  const dpp = subtotal - discountAmount;
  const serviceAmount = Math.round((dpp * safeServiceRate) / 100);
  const taxAmount = Math.round(((dpp + serviceAmount) * safeTaxRate) / 100);
  const totalAmount = dpp + serviceAmount + taxAmount;

  return {
    lines,
    subtotal,
    discountAmount,
    dpp,
    serviceAmount,
    taxAmount,
    totalAmount,
    voucherApplied,
    voucherRejectReason,
  };
}

/**
 * Pecah pembayaran kasir tunai: kembalian = uang diterima - total.
 * @param {{ total: number, received: number }} input
 * @returns {{ total: number, received: number, change: number }}
 */
export function computeCashChange({ total, received }) {
  const safeTotal = toMoneyInt(total, 'total');
  const safeReceived = toMoneyInt(received, 'cashReceived');
  if (safeReceived < safeTotal) {
    throw new RangeError('Uang diterima kurang dari total pembayaran');
  }
  return { total: safeTotal, received: safeReceived, change: safeReceived - safeTotal };
}

/**
 * Format angka Rupiah untuk ditampilkan ke manusia, contoh: Rp45.000.
 * @param {number} value
 * @returns {string}
 */
export function formatIdr(value) {
  return `Rp${IDR_GROUPING.format(toMoneyInt(value, 'value'))}`;
}

export default {
  toMoneyInt,
  computeLineTotal,
  computeSubtotal,
  computeDiscount,
  computeOrderTotals,
  computeCashChange,
  formatIdr,
};


/**
 * Konfigurasi Midtrans Snap + Core API memakai library resmi `midtrans-client`.
 *
 * Client dibuat sekali per proses (singleton). Bila kunci belum diisi, kami
 * sengaja TIDAK mengakhiri proses: order pembayaran online akan gagal dengan
 * pesan 500/502 yang jelas lewat `assertMidtransConfigured()`, sehingga
 * `npm run dev` tetap bisa jalan untuk pengembangan fitur lain.
 */
import MidtransClient from 'midtrans-client';
import env from './env.js';
import { AppError } from '../utils/AppError.js';

let snapClient = null;
let coreApiClient = null;

/** Pesan jelas untuk operator saat .env belum lengkap. */
export function assertMidtransConfigured() {
  if (!env.midtrans.isConfigured) {
    throw AppError.internal(
      'Pembayaran online belum dapat dipakai: isi MIDTRANS_SERVER_KEY dan MIDTRANS_CLIENT_KEY di .env'
    );
  }
}

/**
 * Snap client (dipakai untuk membuat transaction token / redirect URL).
 * @returns {MidtransClient.Snap}
 */
export function getMidtransSnapClient() {
  assertMidtransConfigured();
  if (snapClient) return snapClient;

  snapClient = new MidtransClient.Snap({
    isProduction: env.midtrans.environment === 'production',
    serverKey: env.midtrans.serverKey,
    clientKey: env.midtrans.clientKey,
  });

  return snapClient;
}

/**
 * Header otorisasi untuk Midtrans Status API (Basic auth memakai server key).
 * Dipakai webhook untuk mengonfirmasi status transaksi langsung ke Midtrans.
 * @returns {string}
 */
export function buildMidtransAuthHeader() {
  assertMidtransConfigured();
  return `Basic ${Buffer.from(`${env.midtrans.serverKey}:`).toString('base64')}`;
}

/**
 * Bangun URL Status API untuk satu order_id Midtrans.
 * @param {string} midtransOrderId
 * @returns {string}
 */
export function buildMidtransStatusUrl(midtransOrderId) {
  return `${env.midtrans.coreApiUrl.replace(/\/$/, '')}/transactions/${encodeURIComponent(
    midtransOrderId
  )}/status`;
}

/** Reset singleton (dipakai test). */
export function resetMidtransClients() {
  snapClient = null;
}

export default {
  assertMidtransConfigured,
  getMidtransSnapClient,
  buildMidtransAuthHeader,
  buildMidtransStatusUrl,
  resetMidtransClients,
};

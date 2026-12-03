# EVA RESTO AND COFFEE — Backend API

> **REST API + realtime untuk sistem pemesanan online EVA RESTO AND COFFEE**
> (Masakan Sunda, Masakan Padang, Appetizer, Dessert, minuman kopi & non-kopi).
> Backend saja; frontend Vue 3 dibuat terpisah.

## Deskripsi

Backend untuk sistem pemesanan online restoran **EVA RESTO AND COFFEE**, dibangun
sebagai REST API + realtime end-to-end: katalog menu & varian opsi, autentikasi
staf (ADMIN & CASHIER) dengan *refresh token rotation*, manajemen user oleh ADMIN,
voucher diskon, pemesanan (dine-in / takeaway / delivery), pembayaran kasir &
online via **Midtrans Snap**, pelacakan order realtime via **Socket.IO**, dan
laporan harian.

Dikembangkan secara bertahap dan sudah dilengkapi fondasi yang solid —
validasi **Zod** pada seluruh input, *constraint check silang* pada env, rate
limiting per endpoint, response & pesan error terstruktur berbahasa Indonesia,
unit test + integration test (Vitest & supertest), serta koleksi **Postman** siap
import untuk mencoba API tanpa menulis curl.

**Status pengembangan:** Tahap 1 (fondasi) ✅ · Tahap 2 (auth + refresh rotation +
manajemen user) ✅ · Tahap 3–7 (katalog, order, pembayaran, realtime, laporan,
test lengkap) menyusul.

---

**Status Tahap 2 selesai** — autentikasi staf (login/refresh/logout/me), middleware
`authenticate` + `requireRole`, dan CRUD user khusus ADMIN. Fondasi Tahap 1 (config,
skema, seed, utils, error handler, `/health`) tetap dipakai. Endpoint katalog, order,
pembayaran, realtime, dan laporan menyusul di Tahap 3–6.

## Stack

Node.js 20+ (ESM) · Express 4 · Prisma + MySQL 8 · Zod · JWT + bcrypt(cost 12) ·
Socket.IO · Midtrans Snap (sandbox) · helmet / cors / express-rate-limit · pino ·
node-cron · multer · Vitest + supertest.

## Menjalankan

```bash
cp .env.example .env       # lalu isi DATABASE_URL, JWT_*_SECRET, CORS_ORIGINS, ADMIN_*/CASHIER_*
openssl rand -hex 32       # contoh generator untuk JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
npm install
npm run prisma:migrate     # buat/apply migrasi (dev)
npm run prisma:seed        # idempoten, aman dijalankan berulang
npm run dev                # http://127.0.0.1:4000/api
npm test                   # Vitest (pakai DATABASE_URL_TEST)
```

### MySQL lokal dengan Docker (opsional, dipakai saat pengembangan)

```bash
docker run -d --name eva-resto-mysql -e MYSQL_ROOT_PASSWORD=root \
  -e MYSQL_DATABASE=eva_resto -p 3307:3306 mysql:8.4
docker exec -i eva-resto-mysql mysql -uroot -proot -e \
  "CREATE DATABASE IF NOT EXISTS eva_resto_test; \
   CREATE USER IF NOT EXISTS 'eva'@'%' IDENTIFIED BY 'eva'; \
   GRANT ALL PRIVILEGES ON *.* TO 'eva'@'%'; FLUSH PRIVILEGES;"
```

Dengan perintah di atas, nilai `.env` untuk pengembangan adalah
`mysql://eva:eva@127.0.0.1:3307/eva_resto` dan
`DATABASE_URL_TEST=mysql://eva:eva@127.0.0.1:3307/eva_resto_test`.

## Kontrak response

```jsonc
// sukses
{ "success": true, "data": { }, "meta": { } }
// error — pesan selalu Bahasa Indonesia
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Status yang dipakai: 400, 401, 403, 404, 409, 422, 429, 500, 502.

## Endpoint yang sudah aktif

| Method | Path | Auth | Keterangan |
| ------ | ---- | ---- | ---------- |
| GET | `/api/health` | publik | Liveness + cek koneksi database. Bebas rate limit. |
| GET | `/health` | publik | Alias singkat untuk monitoring. |
| POST | `/api/auth/login` | publik | Login staf. Rate limit 5/15 menit per IP+email. |
| POST | `/api/auth/refresh` | cookie | Rotasi refresh token + access token baru. |
| POST | `/api/auth/logout` | publik* | Cabut sesi (access dan/atau refresh). |
| GET | `/api/auth/me` | Bearer/cookie | Profil user aktif. |
| GET | `/api/admin/users` | ADMIN | Daftar + filter (`role`, `isActive`, `q`, `page`, `limit`). |
| POST | `/api/admin/users` | ADMIN | Buat user. |
| GET | `/api/admin/users/:id` | ADMIN | Detail user. |
| PATCH | `/api/admin/users/:id` | ADMIN | Ubah sebagian (termasuk reset password). |
| DELETE | `/api/admin/users/:id` | ADMIN | Hapus akun. |
| * | lain | — | 404 `NOT_FOUND` dengan pesan Bahasa Indonesia. |

### Coba via Postman

Koleksi siap import: `postman/EVA-RESTO-API.postman_collection.json` (18 request,
terbagi folder `00 - System`, `01 - Auth`, `02 - Admin: Manajemen User`).

```bash
docker start eva-resto-mysql                      # MySQL di port 3307
nvm use 22                                        # project butuh Node >= 20
npm run dev                                       # http://127.0.0.1:4000/api
```

Cara pakai: **File > Import** file JSON di atas, pastikan Postman
*Settings > Requests > Automatically persist cookies* aktif, lalu jalankan
`POST /auth/login (ADMIN)` — access token tersimpan otomatis ke variabel
koleksi `accessToken` untuk request terautentikasi berikutnya.

Kredensial seed: `admin@evaresto.test` / `SeedAdmin2026` (ADMIN) dan
`kasir@evaresto.test` / `SeedKasir2026` (CASHIER).

## Autentikasi (Tahap 2)

Model token:

- **Access token**: JWT HS256, 15 menit (`JWT_ACCESS_EXPIRES_IN`), payload hanya
  `{ sub, role, name, email }`. Dikirim di body login/refresh dan dibaca kembali
  dari header `Authorization: Bearer <token>` (fallback: cookie `COOKIE_ACCESS_NAME`).
- **Refresh token**: 48 byte acak (base64url), 7 hari (`JWT_REFRESH_EXPIRES_IN`).
  **Tidak pernah muncul di body** — hanya cookie `httpOnly; SameSite=<env>; Path=/api/auth`,
  dan di database disimpan sebagai **hash SHA-256** pada `RefreshToken.tokenHash`.
- **Rotasi wajib**: tiap `POST /api/auth/refresh` menandai token lama `revokedAt`,
  membuat token baru (satu transaksi). Memakai token yang sudah revoked dianggap
  percobaan penyalahgunaan → **seluruh refresh token user itu dicabut** → 401.
- Logout mencabut sesi dan menghapus cookie; memanggilmaya tanpa sesi tetap 200 (idempoten).
- Status user (`isActive`) dibaca ulang dari DB di setiap request terautentikasi, jadi
  akun yang dinonaktifkan langsung mendapat **403** walau token masih berlaku.

Frontend Vue perlu memakai `withCredentials: true` (axios) / `credentials: "include"` (fetch)
karena refresh token lewat cookie, dan `CORS_ORIGINS` harus memuat origin frontend.

```bash
# 1) login: simpan cookie refresh ke jar, ambil access token dari body
LOGIN=$(curl -s -c /tmp/jar.txt -X POST http://127.0.0.1:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@evaresto.test","password":"<ADMIN_PASSWORD di .env>"}')
TOKEN=$(printf '%s' "$LOGIN" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).data.accessToken')

# 2) profil
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:4000/api/auth/me

# 3) daftar user (ADMIN saja)
curl -s -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:4000/api/admin/users?limit=2&role=CASHIER'

# 4) buat user baru
curl -s -X POST http://127.0.0.1:4000/api/admin/users \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Kasir 02","email":"kasir02@evaresto.test","password":"PasswordKasir02","role":"CASHIER"}'

# 5) perpanjang sesi (rotasi refresh token, cookie diperbarui ke jar yang sama)
curl -s -b /tmp/jar.txt -c /tmp/jar.txt -X POST http://127.0.0.1:4000/api/auth/refresh

# 6) logout
curl -s -b /tmp/jar.txt -X POST http://127.0.0.1:4000/api/auth/logout
```

## Keputusan teknis Tahap 1

- **Uang selalu `Int` (Rupiah)**, pembulatan memakai `Math.round` dengan urutan baku
  (`utils/money.js`): `lineTotal → subtotal → discount → dpp → service → tax → total`.
  Semua fungsi murni dan sudah ditutup unit test.
- **Waktu disimpan UTC**, dibaca/disajikan WIB (`utils/time.js`): `toWibIso()`
  menghasilkan `2026-11-07T09:05:09.000+07:00`. Kode order memakai tanggal WIB.
- **Kode order** `ORD-YYMMDD-XXXX`, alfabet bebas karakter ambigu (`0O1I`), penolakan
  bias lewat rejection sampling; `trackingToken` = 32 byte hex untuk lacak tanpa login.
- **Rate limit**: global 100/menit/IP; limiter khusus (order 10/menit, login 5/15menit
  per IP+email, webhook longgar) sudah disiapkan di `middlewares/rateLimiters.js`.
- **CORS** whitelist dari `CORS_ORIGINS`; origin asing → **403** (bukan 500).
  Request tanpa header `Origin` (curl/Postman/server Midtrans) diizinkan.
- **`trust proxy`** dapat diset lewat `.env` (`TRUST_PROXY=1` untuk nginx/ngrok).
- **Env fail-fast**: `config/env.js` Zod-validating, menolak start dengan daftar masalah
  (Bahasa Indonesia) bila wajib kosong/tidak valid, termasuk cek silang
  (secret JWT kembar, kunci Midtrans sandbox vs `MIDTRANS_ENV`, origin localhost di production).
- **Seed** idempoten (upsert by `slug`/`code`/`email`/`key`), kredensial dari `.env`,
  password tidak ditimpa kecuali `SEED_RESET_PASSWORDS=true`.
- **Soft delete** menu via `deletedAt`; `Order` menyimpan snapshot
  (`nameSnapshot`, `unitPriceSnapshot`, `optionsSnapshot`) supaya riwayat tidak berubah
  saat menu diedit.

## Struktur

```
src/
  config/       env.js logger.js prisma.js midtrans.js
  routes/       index.js health.routes.js auth.routes.js user.routes.js
  controllers/  auth.controller.js user.controller.js
  services/     token.service.js auth.service.js user.service.js
  middlewares/  auth.js requireRole.js validate.js errorHandler.js notFound.js rateLimiters.js
                (upload.js: Tahap 3)
  validators/   auth.validators.js user.validators.js
  utils/        AppError.js asyncHandler.js money.js orderCode.js pagination.js time.js
                password.js cookies.js respond.js
  jobs/         expireOrders.job.js (Tahap 5)
  sockets/      index.js (Tahap 6)
  app.js  server.js
prisma/         schema.prisma seed.js migrations/
scripts/        lint-imports.mjs (alat review: `npm run lint:imports`)
tests/          health.test.js auth.test.js auth-session.test.js user-admin.test.js
                unit/{money,time,orderCode}.test.js  helpers/testDb.js  setup/global-setup.js
```

## Rencana tahap

1 ✅ fondasi · 2 ✅ auth + refresh rotation + manajemen user · 3 kategori/menu/opsi/upload/settings ·
4 voucher + create order + idempotency + pelacakan + bayar kasir · 5 Midtrans Snap,
webhook, cron kedaluwarsa · 6 Socket.IO + endpoint admin order + laporan harian ·
7 suite test lengkap + README (ngrok & contoh curl) + tinjauan risiko.

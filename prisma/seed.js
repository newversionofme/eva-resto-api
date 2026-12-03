/**
 * Seed data EVA RESTO AND COFFEE.
 *
 * Idempotent: aman dijalankan berulang (`npm run prisma:seed`).
 *  - User     -> upsert by email (password hanya di-hash ulang bila
 *                SEED_RESET_PASSWORDS=true atau user baru dibuat)
 *  - Category -> upsert by slug
 *  - MenuItem -> upsert by slug
 *  - OptionGroup / OptionChoice -> upsert by (menuItemId, name) / (groupId, name),
 *                grup yang tidak ada di definisi seed dihapus (cascade ke choice)
 *  - Voucher  -> upsert by code
 *  - Setting  -> dibuat bila belum ada (nilai yang sudah diubah admin tidak ditimpa)
 *
 * Kredensial admin & kasir dibaca dari .env, tidak di-hardcode di sini.
 */
import bcrypt from 'bcrypt';
import { prisma, disconnectPrisma } from '../src/config/prisma.js';
import env from '../src/config/env.js';

const BCRYPT_ROUNDS = 12;
const NOW = new Date();
const daysFromNow = (days) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

/** Kategori Masakan Sunda, Masakan Padang, Appetizer & Dessert, Minuman. */
const CATEGORIES = [
  { name: 'Masakan Sunda', slug: 'masakan-sunda', sortOrder: 1 },
  { name: 'Masakan Padang', slug: 'masakan-padang', sortOrder: 2 },
  { name: 'Appetizer & Dessert', slug: 'appetizer-dessert', sortOrder: 3 },
  { name: 'Minuman', slug: 'minuman', sortOrder: 4 },
];

/**
 * 12 menu item. Harga dalam Rupiah (integer).
 * optionGroups memakai komposisi tipe SINGLE/MULTIPLE agar aturan
 * isRequired / minSelect / maxSelect ikut teruji lewat data nyata.
 */
const MENU_ITEMS = [
  {
    slug: 'nasi-timbel-komplet',
    category: 'masakan-sunda',
    name: 'Nasi Timbel Komplet',
    description:
      'Nasi pulen dibungkus daun pisang, ayam bakar bumbu kuning, tahu tempe, sambal terasi, dan sayur asem.',
    price: 48000,
    isBestSeller: true,
    isSpicy: true,
    isVegetarian: false,
    sortOrder: 1,
    optionGroups: [
      {
        name: 'Level Sambal',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Tidak Pedas', priceDelta: 0 },
          { name: 'Sedang', priceDelta: 0 },
          { name: 'Extra Pedas', priceDelta: 0 },
        ],
      },
      {
        name: 'Tambah Lauk',
        type: 'MULTIPLE',
        isRequired: false,
        minSelect: 0,
        maxSelect: 3,
        choices: [
          { name: 'Ayam Bakar Tambahan', priceDelta: 18000 },
          { name: 'Tahu + Tempe', priceDelta: 7000 },
          { name: 'Telur Dadar', priceDelta: 8000 },
          { name: 'Sambal Teri', priceDelta: 5000 },
        ],
      },
    ],
  },
  {
    slug: 'sayur-asem-sunda',
    category: 'masakan-sunda',
    name: 'Sayur Asem Sunda',
    description: 'Kacang panjang, labu siam, jagung manis, dan melinua dalam kuah asem segar.',
    price: 18000,
    isBestSeller: false,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 2,
    optionGroups: [],
  },
  {
    slug: 'sate-maranggi',
    category: 'masakan-sunda',
    name: 'Sate Maranggi',
    description: 'Sate sapi bumbu ketumbar dan kecap, disajikan dengan sambal tomat dan acar.',
    price: 45000,
    isBestSeller: true,
    isSpicy: true,
    isVegetarian: false,
    sortOrder: 3,
    optionGroups: [
      {
        name: 'Jumlah Tusuk',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: '10 Tusuk', priceDelta: 0 },
          { name: '15 Tusuk', priceDelta: 20000 },
        ],
      },
    ],
  },
  {
    slug: 'rendang-daging-sapi',
    category: 'masakan-padang',
    name: 'Rendang Daging Sapi',
    description: 'Daging sapi dimasak lama bersama santan dan rempah, kering dan gurih.',
    price: 68000,
    isBestSeller: true,
    isSpicy: true,
    isVegetarian: false,
    sortOrder: 1,
    optionGroups: [
      {
        name: 'Porsi',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Reguler', priceDelta: 0 },
          { name: 'Besar', priceDelta: 25000 },
        ],
      },
    ],
  },
  {
    slug: 'ayam-pop',
    category: 'masakan-padang',
    name: 'Ayam Pop',
    description: 'Ayam rebus bumbu khas Padang, digoreng sebentar, disajikan dengan sambal korek.',
    price: 42000,
    isBestSeller: false,
    isSpicy: false,
    isVegetarian: false,
    sortOrder: 2,
    optionGroups: [
      {
        name: 'Pilihan Sambal',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Sambal Korek', priceDelta: 0 },
          { name: 'Sambal Ijo', priceDelta: 0 },
          { name: 'Tanpa Sambal', priceDelta: 0 },
        ],
      },
    ],
  },
  {
    slug: 'gulai-tunjang',
    category: 'masakan-padang',
    name: 'Gulai Tunjang',
    description: 'Kikil sapi dalam kuah gulai santan berbumbu, khas rumah makan Padang.',
    price: 55000,
    isBestSeller: false,
    isSpicy: true,
    isVegetarian: false,
    // Contoh menu habis: sengaja dibuat tidak tersedia agar alur "habis cepat"
    // bisa langsung diuji lewat endpoint publik.
    isAvailable: false,
    sortOrder: 3,
    optionGroups: [
      {
        name: 'Level Pedas',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Tidak Pedas', priceDelta: 0 },
          { name: 'Pedas', priceDelta: 0 },
        ],
      },
    ],
  },
];

const MENU_ITEMS_APPETIZER_DESSERT_MINUMAN = [
  {
    slug: 'tahu-gejrot-sunda',
    category: 'appetizer-dessert',
    name: 'Tahu Gejrot Sunda',
    description: 'Tahu goreng tipis dengan kuah asam pedas bawang dan cabai rawit.',
    price: 20000,
    isBestSeller: false,
    isSpicy: true,
    isVegetarian: true,
    sortOrder: 1,
    optionGroups: [
      {
        name: 'Level Pedas',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Sedang', priceDelta: 0 },
          { name: 'Pedas Nendang', priceDelta: 0 },
        ],
      },
    ],
  },
  {
    slug: 'pisang-goreng-madu',
    category: 'appetizer-dessert',
    name: 'Pisang Goreng Madu',
    description: 'Pisang raja goreng dengan madu asli, bisa ditambah topping.',
    price: 25000,
    isBestSeller: true,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 2,
    optionGroups: [
      {
        name: 'Topping',
        type: 'MULTIPLE',
        isRequired: false,
        minSelect: 0,
        maxSelect: 2,
        choices: [
          { name: 'Keju Parut', priceDelta: 6000 },
          { name: 'Cokelat Leleh', priceDelta: 6000 },
          { name: 'Es Krim Vanilla', priceDelta: 10000 },
          { name: 'Kacang Sangrai', priceDelta: 5000 },
        ],
      },
    ],
  },
  {
    slug: 'colenak-tempurak',
    category: 'appetizer-dessert',
    name: 'Colenak (Cokelat Keu Tempurak)',
    description: 'Singkong bakar dengan gula merah, kelapa muda, dan lelehan keju.',
    price: 22000,
    isBestSeller: false,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 3,
    optionGroups: [
      {
        name: 'Suhu',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Hangat', priceDelta: 0 },
          { name: 'Dingin', priceDelta: 0 },
        ],
      },
    ],
  },
  {
    slug: 'es-kopi-susu-gula-aren',
    category: 'minuman',
    name: 'Es Kopi Susu Gula Aren',
    description: 'Single origin Temanggung, susu segar, dan gula aren cair.',
    price: 25000,
    isBestSeller: true,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 1,
    optionGroups: [
      {
        name: 'Ukuran',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Regular 200ml', priceDelta: 0 },
          { name: 'Large 300ml', priceDelta: 6000 },
        ],
      },
      {
        name: 'Level Manis',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: '30%', priceDelta: 0 },
          { name: '50%', priceDelta: 0 },
          { name: '70%', priceDelta: 0 },
          { name: '100%', priceDelta: 0 },
        ],
      },
      {
        name: 'Tambahan',
        type: 'MULTIPLE',
        isRequired: false,
        minSelect: 0,
        maxSelect: 2,
        choices: [
          { name: 'Extra Shot', priceDelta: 8000 },
          { name: 'Shot Espresso', priceDelta: 7000 },
          { name: 'Pandan Syrup', priceDelta: 4000 },
        ],
      },
    ],
  },
  {
    slug: 'cappuccino-panas',
    category: 'minuman',
    name: 'Cappuccino Panas',
    description: 'Espresso dengan microfoam susu, ditaburi cokelat bubuk.',
    price: 28000,
    isBestSeller: false,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 2,
    optionGroups: [
      {
        name: 'Jenis Susu',
        type: 'SINGLE',
        isRequired: true,
        minSelect: 1,
        maxSelect: 1,
        choices: [
          { name: 'Full Cream', priceDelta: 0 },
          { name: 'Oat', priceDelta: 8000 },
          { name: 'Almond', priceDelta: 8000 },
          { name: 'Tanpa Susu', priceDelta: 0 },
        ],
      },
    ],
  },
  {
    slug: 'es-cincau-hijau',
    category: 'minuman',
    name: 'Es Cincau Hijau',
    description: 'Cincau hijau serut, santan encer, dan gula merah. Segar, tanpa kopi.',
    price: 16000,
    isBestSeller: false,
    isSpicy: false,
    isVegetarian: true,
    sortOrder: 3,
    optionGroups: [
      {
        name: 'Level Gula',
        type: 'SINGLE',
        isRequired: false,
        minSelect: 0,
        maxSelect: 1,
        choices: [
          { name: 'Manis Biasa', priceDelta: 0 },
          { name: 'Kurang Manis', priceDelta: 0 },
        ],
      },
    ],
  },
];

const ALL_MENU_ITEMS = [...MENU_ITEMS, ...MENU_ITEMS_APPETIZER_DESSERT_MINUMAN];

/** 1 PERCENT + 1 FIXED. */
const VOUCHERS = [
  {
    code: 'SUNDAHEMAT10',
    type: 'PERCENT',
    value: 10,
    minOrder: 100000,
    maxDiscount: 25000,
    quota: 100,
    startsAt: daysFromNow(-7),
    endsAt: daysFromNow(30),
    isActive: true,
  },
  {
    code: 'KOPIHEMAT5K',
    type: 'FIXED',
    value: 5000,
    minOrder: 25000,
    maxDiscount: null,
    quota: 50,
    startsAt: daysFromNow(-1),
    endsAt: daysFromNow(14),
    isActive: true,
  },
];

/** Nilai default pengaturan (rate dalam persen). */
const SETTINGS = [
  { key: 'restaurant_name', value: 'EVA RESTO AND COFFEE' },
  { key: 'tax_rate', value: '10' },
  { key: 'service_rate', value: '5' },
  { key: 'cashier_expire_minutes', value: '15' },
  { key: 'online_expire_minutes', value: '60' },
  { key: 'is_open', value: 'true' },
  { key: 'allow_delivery', value: 'false' },
];

/**
 * Validasi kredensial seed dari .env. Tidak ada password default di kode.
 */
function assertSeedCredentials() {
  const missing = [];
  if (!env.seed.adminEmail) missing.push('ADMIN_EMAIL');
  if (!env.seed.adminPassword) missing.push('ADMIN_PASSWORD');
  if (!env.seed.cashierEmail) missing.push('CASHIER_EMAIL');
  if (!env.seed.cashierPassword) missing.push('CASHIER_PASSWORD');

  if (missing.length > 0) {
    throw new Error(
      `Seed tidak bisa berjalan: variabel .env berikut masih kosong -> ${missing.join(', ')}`
    );
  }
  if (env.seed.adminEmail.toLowerCase() === env.seed.cashierEmail.toLowerCase()) {
    throw new Error('Seed tidak bisa berjalan: ADMIN_EMAIL dan CASHIER_EMAIL tidak boleh sama');
  }
}

/**
 * Upsert user. Password tidak ditimpa saat seed ulang kecuali
 * SEED_RESET_PASSWORDS=true, supaya perubahan password oleh admin tidak hilang.
 * @param {{ email: string, name: string, password: string, role: 'ADMIN'|'CASHIER' }} account
 */
async function seedUser(account) {
  const email = account.email.toLowerCase();
  const passwordHash = await bcrypt.hash(account.password, BCRYPT_ROUNDS);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      name: account.name,
      role: account.role,
      isActive: true,
      ...(env.seed.resetPasswords ? { passwordHash } : {}),
    },
    create: { email, name: account.name, passwordHash, role: account.role, isActive: true },
  });

  return { id: user.id, email: user.email, role: user.role };
}

async function seedCategory(category) {
  return prisma.category.upsert({
    where: { slug: category.slug },
    update: { name: category.name, sortOrder: category.sortOrder, isActive: true },
    create: { ...category, isActive: true },
  });
}

async function seedVoucher(voucher) {
  return prisma.voucher.upsert({
    where: { code: voucher.code },
    update: {
      type: voucher.type,
      value: voucher.value,
      minOrder: voucher.minOrder,
      maxDiscount: voucher.maxDiscount,
      quota: voucher.quota,
      startsAt: voucher.startsAt,
      endsAt: voucher.endsAt,
      isActive: voucher.isActive,
    },
    create: voucher,
  });
}

/** Setting hanya dibuat bila belum ada - nilai produksi tidak boleh tertimpa. */
async function seedSetting(setting) {
  return prisma.setting.upsert({
    where: { key: setting.key },
    update: {},
    create: setting,
  });
}


/** Sinkronisasi grup opsi + pilihan milik satu menu item (idempotent). */
async function seedOptionGroups(menuItemId, groups) {
  const keptGroupIds = [];

  for (const group of groups) {
    // Each group is keyed by (menuItemId, name) so reruns never duplicate.
    // eslint-disable-next-line no-await-in-loop
    const savedGroup = await prisma.optionGroup.upsert({
      where: { menuItemId_name: { menuItemId, name: group.name } },
      update: {
        type: group.type,
        isRequired: group.isRequired,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
      },
      create: {
        menuItemId,
        name: group.name,
        type: group.type,
        isRequired: group.isRequired,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
      },
    });
    keptGroupIds.push(savedGroup.id);

    const keptChoiceIds = [];
    for (const choice of group.choices) {
      // eslint-disable-next-line no-await-in-loop
      const savedChoice = await prisma.optionChoice.upsert({
        where: { groupId_name: { groupId: savedGroup.id, name: choice.name } },
        update: { priceDelta: choice.priceDelta, isAvailable: true },
        create: {
          groupId: savedGroup.id,
          name: choice.name,
          priceDelta: choice.priceDelta,
          isAvailable: true,
        },
      });
      keptChoiceIds.push(savedChoice.id);
    }

    // Choice yang tidak ada di definisi seed dibersihkan.
    // eslint-disable-next-line no-await-in-loop
    await prisma.optionChoice.deleteMany({
      where: { groupId: savedGroup.id, id: { notIn: keptChoiceIds } },
    });
  }

  // Group yang tidak ada di definisi seed dihapus (cascade ke choice).
  await prisma.optionGroup.deleteMany({ where: { menuItemId, id: { notIn: keptGroupIds } } });
}

async function seedMenuItem(item, categoryIdsBySlug) {
  const categoryId = categoryIdsBySlug[item.category];
  if (!categoryId) {
    throw new Error(`Kategori "${item.category}" tidak ditemukan saat seed menu "${item.slug}"`);
  }

  const payload = {
    slug: item.slug,
    categoryId,
    name: item.name,
    description: item.description,
    price: item.price,
    isAvailable: item.isAvailable ?? true,
    isBestSeller: item.isBestSeller ?? false,
    isSpicy: item.isSpicy ?? false,
    isVegetarian: item.isVegetarian ?? false,
    sortOrder: item.sortOrder,
  };

  const saved = await prisma.menuItem.upsert({
    where: { slug: item.slug },
    // deletedAt dinolkan: seed ulang mengaktifkan kembali menu yang pernah
    // di-soft delete oleh admin.
    update: { ...payload, deletedAt: null },
    create: payload,
  });

  await seedOptionGroups(saved.id, item.optionGroups ?? []);
  return { slug: saved.slug, optionGroups: (item.optionGroups ?? []).length };
}

export async function main() {
  assertSeedCredentials();

  const admin = await seedUser({
    email: env.seed.adminEmail,
    name: env.seed.adminName,
    password: env.seed.adminPassword,
    role: 'ADMIN',
  });

  const cashier = await seedUser({
    email: env.seed.cashierEmail,
    name: env.seed.cashierName,
    password: env.seed.cashierPassword,
    role: 'CASHIER',
  });

  const categories = [];
  for (const category of CATEGORIES) {
    // eslint-disable-next-line no-await-in-loop
    categories.push(await seedCategory(category));
  }
  const categoryIdsBySlug = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

  const menuItems = [];
  for (const item of ALL_MENU_ITEMS) {
    // eslint-disable-next-line no-await-in-loop
    menuItems.push(await seedMenuItem(item, categoryIdsBySlug));
  }

  const vouchers = [];
  for (const voucher of VOUCHERS) {
    // eslint-disable-next-line no-await-in-loop
    vouchers.push(await seedVoucher(voucher));
  }

  const settings = [];
  for (const setting of SETTINGS) {
    // eslint-disable-next-line no-await-in-loop
    settings.push(await seedSetting(setting));
  }

  const summary = {
    users: { admin: admin.email, cashier: cashier.email },
    categories: categories.length,
    menuItems: menuItems.length,
    optionGroups: menuItems.reduce((sum, item) => sum + item.optionGroups, 0),
    vouchers: vouchers.map((voucher) => voucher.code),
    settings: settings.length,
  };

  // Output konsol langsung agar mudah dibaca operator.
  console.info('[seed] selesai:', JSON.stringify(summary, null, 2));
  return summary;
}

const invokedDirectly =
  typeof process.argv[1] === 'string' &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (invokedDirectly) {
  main()
    .then(async () => {
      await disconnectPrisma();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error('[seed] gagal:', error?.message ?? error);
      await disconnectPrisma();
      process.exit(1);
    });
}

export { CATEGORIES, VOUCHERS, SETTINGS, ALL_MENU_ITEMS as MENU_ITEMS };


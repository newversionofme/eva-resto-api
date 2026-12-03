/**
 * Alat bantu review (bukan bagian dari test): mendeteksi import yang tidak
 * dipakai di seluruh kode. Jalankan: node scripts/lint-imports.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (full.endsWith('.js')) files.push(full);
  }
  return files;
}

const targets = [
  ...walk(path.join(root, 'src')),
  ...walk(path.join(root, 'prisma')),
  ...walk(path.join(root, 'tests')),
];

let problems = 0;

for (const file of targets) {
  const source = readFileSync(file, 'utf8');
  // Gabungkan import multi-baris menjadi satu baris agar mudah diurai.
  const joined = source.replace(/^import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"];?/gm, (chunk) =>
    chunk.replace(/\s+/g, ' ')
  );
  const lines = joined.split('\n');
  const importLines = lines.filter((line) => line.trimStart().startsWith('import'));
  const importBlock = importLines.join('\n');
  const body = lines.filter((line) => !line.trimStart().startsWith('import')).join('\n');

  const named = [...importBlock.matchAll(/import\s*\{([^}]*)\}\s*from/g)]
    .flatMap((match) => match[1].split(','))
    .map((token) => token.trim().split(' as ').pop().trim())
    .filter(Boolean);

  const defaults = [...importBlock.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from/g)].map(
    (match) => match[1]
  );

  const namespace = [...importBlock.matchAll(/import\s+\*\s+as\s+([A-Za-z_$][\w$]*)/g)].map(
    (match) => match[1]
  );

  for (const name of [...named, ...defaults, ...namespace]) {
    if (name === 'default') continue;
    if (!new RegExp(`\\b${name}\\b`).test(body)) {
      console.log(`UNUSED IMPORT ${path.relative(root, file)} -> ${name}`);
      problems += 1;
    }
  }
}

console.log(problems === 0 ? 'OK: tidak ada import tak terpakai' : `${problems} potensi masalah`);
process.exit(problems === 0 ? 0 : 1);

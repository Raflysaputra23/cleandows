import { build } from 'esbuild';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const modeDev = process.env.CLEANDOWS_DEV === '1';

const opsiBuildUmum = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: modeDev,
};

const MODUL_PRELOAD_DIIZINKAN = new Set(['electron']);

// Pastikan bundle preload tidak memuat modul Node.js yang ditolak sandbox Electron
function pastikanPreloadAmanSandbox(filePreload) {
  const isiBundle = readFileSync(filePreload, 'utf8');
  const polaRequire = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;
  const modulTerlarang = new Set();

  for (const cocok of isiBundle.matchAll(polaRequire)) {
    const namaModul = cocok[1];
    if (!MODUL_PRELOAD_DIIZINKAN.has(namaModul)) {
      modulTerlarang.add(namaModul);
    }
  }

  if (modulTerlarang.size > 0) {
    throw new Error(
      `Bundle preload memuat modul di luar allowlist sandbox Electron: ${Array.from(modulTerlarang).join(', ')}`,
    );
  }
}

async function jalankanBuildElectron() {
  mkdirSync(path.resolve('dist-electron/main'), { recursive: true });
  mkdirSync(path.resolve('dist-electron/preload'), { recursive: true });

  const filePreloadOutput = path.resolve('dist-electron/preload/index.js');

  await Promise.all([
    build({
      ...opsiBuildUmum,
      entryPoints: [path.resolve('electron/main/index.ts')],
      outfile: path.resolve('dist-electron/main/index.js'),
    }),
    build({
      ...opsiBuildUmum,
      entryPoints: [path.resolve('electron/preload/index.ts')],
      outfile: filePreloadOutput,
    }),
  ]);

  pastikanPreloadAmanSandbox(filePreloadOutput);
}

jalankanBuildElectron().catch((err) => {
  console.error('Gagal mem-build proses Electron:', err);
  process.exit(1);
});

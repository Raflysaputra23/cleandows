import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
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

async function jalankanBuildElectron() {
  mkdirSync(path.resolve('dist-electron/main'), { recursive: true });
  mkdirSync(path.resolve('dist-electron/preload'), { recursive: true });

  await Promise.all([
    build({
      ...opsiBuildUmum,
      entryPoints: [path.resolve('electron/main/index.ts')],
      outfile: path.resolve('dist-electron/main/index.js'),
    }),
    build({
      ...opsiBuildUmum,
      entryPoints: [path.resolve('electron/preload/index.ts')],
      outfile: path.resolve('dist-electron/preload/index.js'),
    }),
  ]);
}

jalankanBuildElectron().catch((err) => {
  console.error('Gagal mem-build proses Electron:', err);
  process.exit(1);
});

# Cleandows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun aplikasi desktop Windows interaktif on-demand (Cleandows) berbasis Electron + React + TypeScript dengan 4 pilar aman: Cleaner Aman, Dev Cache (opt-in), Detektif Storage, dan Monitor RAM & Startup, lengkap dengan Mode Normal default + relaunch Mode Admin (UAC).

**Architecture:** Main process Electron (Node.js + jembatan PowerShell `-EncodedCommand` untuk API Windows tertentu) mengelola seluruh akses filesystem, validasi keamanan berlapis (`penjagaKeamananPath`), pemindaian paralel terkendali, dan manajemen proses/Registry `StartupApproved`. Renderer React + Tailwind CSS terisolasi penuh (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`) dan hanya berkomunikasi lewat channel IPC allowlist di `preload`.

**Tech Stack:** Electron, React 19, TypeScript 5, Vite, Tailwind CSS v4, Lucide React, esbuild (bundle main/preload CJS), Vitest, electron-builder (target Windows `dir`).

**Spec:** `docs/superpowers/specs/2026-12-19-cleandows-design.md`

---

## Global Constraints

- Platform target: Windows 10/11 64-bit; runtime terverifikasi Node.js `v26.13.1`, npm `11.20.0`, Windows PowerShell 5.1.
- Keamanan Electron wajib: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; seluruh operasi OS lewat `ipcMain` ber-allowlist via `preload` (`contextBridge`), tanpa raw shell command atau path hapus permanen bebas dari renderer.
- Jembatan PowerShell (`jembatanWindows`) wajib memakai `execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', base64Utf16Le])` + `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` + output JSON (`ConvertTo-Json`) tanpa interpolasi string shell mentah.
- Penjaga keamanan path (`penjagaKeamananPath`): hapus permanen hanya berdasarkan `kategoriId` terdaftar yang di-resolve di main process; wajib `path.resolve` + `lstat` menolak symlink/junction/reparse escape; file terkunci (`EBUSY`/`EPERM`/`EACCES`) di-skip aman dan dilaporkan sebagai `dilewati`.
- Anti-goals keras: nol sentuh file pribadi (`Documents`, `Desktop`, `Pictures`, `Videos`, `Music`, proyek, atau hapus otomatis `Downloads`); nol sentuh cookies/password/localStorage/IndexedDB/history/bookmarks browser; nol hapus permanen dari Detektif Storage; nol tutup proses kritis Windows/akun sistem; nol Registry Cleaner; nol background daemon/tray (tutup jendela = `app.quit()` langsung, 0 MB RAM).
- Packaging Windows memakai `electron-builder` target `dir` (`win-unpacked\Cleandows.exe`), bukan `portable`.
- Aturan kode global pemilik: **nol komentar bahasa Inggris** (hanya komentar bahasa Indonesia singkat di bagian penting); penamaan identifier campuran Indonesia-Inggris yang jelas (`hitungUkuranFolder`, `bersihkanCacheAman`, dll.); prinsip YAGNI & minimalis.
- Seluruh unit test Vitest wajib berjalan 100% di fixture sementara (`os.tmpdir()`) dan tidak pernah menyentuh file asli pengguna atau Registry asli Windows.

## Review Focus

1. **NTFS Directory Junction / Symlink Escape di dalam `%TEMP%` atau folder cache** yang menunjuk ke folder pribadi/proyek: pembersih wajib mendeteksi junction/symlink via `lstat` dan melewatinya tanpa mengikuti target, sehingga file di luar folder target 100% utuh *(dikunci oleh test di Task 3 & Task 5)*.
2. **File sesi penting browser (`Cookies`, `Login Data`, `Bookmarks`, `History`, `Web Data`, `places.sqlite`, `cookies.sqlite`) berada satu direktori dengan folder cache:** scanner & cleaner hanya boleh menyentuh subfolder cache spesifik (`Cache\Cache_Data`, `Code Cache`, `GPUCache`, `GrShaderCache`, `ShaderCache`, dan `Local\...\cache2\entries` untuk Firefox) dan tidak pernah menyentuh file profil penting *(dikunci oleh test di Task 4 & Task 5)*.
3. **Payload IPC tidak sah / path traversal (`..`, UNC `\\server\share`, root `C:\`, `C:\Windows\*`, `Program Files`, `Documents`, `hiberfil.sys`, `kategoriId` palsu, atau direktori yang dikirim ke `trashItem`):** `penjagaKeamananPath` & `registerIpc` wajib menolak seluruh input tersebut dan hanya mengizinkan `trashItem` pada **file biasa non-sistem** *(dikunci oleh test di Task 3 & Task 8)*.
4. **`Get-Process` di Mode Normal (tanpa Admin) dan proteksi proses sistem (`SessionId === 0`, blocklist case-insensitive, serta PID Cleandows sendiri):** tidak boleh memakai `Get-Process -IncludeUserName` (gagal tanpa Admin); wajib menandai `SessionId === 0`, 22 proses kritis blocklist, dan proses Cleandows/Electron sebagai `bolehTutup: false` dan menolak aksi tutup *(dikunci oleh test di Task 7)*.
5. **Quirk PowerShell 5.1 (`ConvertTo-Json` mengembalikan objek tunggal untuk 1 hasil & string kosong untuk 0 hasil, path UTF-8/spasi), batal UAC (`1223`), serta pemulihan `wuauserv` saat hapus gagal:** wajib menormalisasi hasil JSON 0/1/N item ke array, menangani UAC cancel tanpa menutup aplikasi Mode Normal, dan menyalakan ulang `wuauserv` di blok `finally` jika sebelumnya berjalan *(dikunci oleh test di Task 2 & Task 5)*.

---

## File Structure

- **Konfigurasi Root:** `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `vitest.config.ts`, `electron-builder.yml`, `index.html`.
- **`shared/`:**
  - `shared/types.ts` — Seluruh kontrak tipe IPC, model domain 4 pilar, dan interface `CleandowsApi`.
  - `shared/formatUkuran.ts` — Formatter byte (`B`/`KB`/`MB`/`GB`) dan helper persentase.
- **`electron/main/`:**
  - `electron/main/jembatanWindows.ts` — Eksekutor PowerShell `-EncodedCommand`, normalisasi JSON 0/1/N item, dan UTF-8 output.
  - `electron/main/modeAdmin.ts` — Deteksi status Administrator & relaunch elevasi UAC (`dir` & dev mode).
  - `electron/main/penjagaKeamananPath.ts` — Validasi path, anti-traversal, deteksi symlink/junction, self-exclusion `%TEMP%`, dan guard `bolehPindahKeRecycleBin`.
  - `electron/main/katalogSampah.ts` — Katalog statis/dinamis 6 kategori Area User, 4 kategori Area Sistem, dan 8 target Dev Cache.
  - `electron/main/scannerSampah.ts` — Pemindai sampah paralel aman, detektor browser aktif, progress & `AbortSignal`.
  - `electron/main/pembersihSampah.ts` — Eksekutor pembersihan aman (grace period Temp 5 menit, skip file terkunci, stop/start `wuauserv` di `finally`, `Clear-RecycleBin`).
  - `electron/main/detektifStorage.ts` — Daftar drive lokal, Biang Kerok Umum, pemindai pohon paralel anti-junction, dan aksi aman (`showItemInFolder` / `trashItem`).
  - `electron/main/monitorRamStartup.ts` — Snapshot RAM & pengelompokan proses, blocklist 22 proses kritis, tutup aplikasi halus/paksa, dan pembaca/penulis `StartupApproved`.
  - `electron/main/registerIpc.ts` — Registrasi channel IPC allowlist dengan validasi input ketat dan `AbortController` aktif.
  - `electron/main/index.ts` — Lifecycle Electron, single-instance lock, `BrowserWindow` (`1120x720`, min `920x620`, `sandbox: true`), tutup jendela = `app.quit()`.
- **`electron/preload/`:**
  - `electron/preload/index.ts` — `contextBridge.exposeInMainWorld('cleandowsApi', ...)` terbatas hanya pada channel terdaftar.
- **`src/`:**
  - `src/main.tsx`, `src/index.css`, `src/env.d.ts`, `src/App.tsx` — Shell aplikasi, topbar status Drive C & Mode Admin, sidebar navigasi 3 menu + toggle tema Gelap/Terang.
  - `src/components/ModalKonfirmasi.tsx`, `src/components/KartuRingkasanMetrik.tsx` — Komponen UI bersama.
  - `src/pages/HalamanCleaner.tsx` — Halaman Pilar 1 & Pilar 2 (Cleaner Aman & Dev Cache).
  - `src/pages/HalamanDetektifStorage.tsx` — Halaman Pilar 3 (Biang Kerok Umum & Peta Folder Drill-down).
  - `src/pages/HalamanRamStartup.tsx` — Halaman Pilar 4 (Monitor RAM 3 detik & Manajer Startup).
- **`tests/`:**
  - `formatUkuran.test.ts`, `jembatanWindows.test.ts`, `modeAdmin.test.ts`, `penjagaKeamananPath.test.ts`, `katalogDanScannerSampah.test.ts`, `pembersihSampah.test.ts`, `detektifStorage.test.ts`, `monitorRamStartup.test.ts`, `registerIpc.test.ts`.

---

### Task 1: Inisialisasi Repo, Scaffold Tooling, & Shared Contracts

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `vitest.config.ts`, `electron-builder.yml`, `index.html`
- Create: `shared/types.ts`, `shared/formatUkuran.ts`
- Test: `tests/formatUkuran.test.ts`

**Interfaces:**
- Consumes: tidak ada (task fondasi).
- Produces:
  - `shared/types.ts`: `InfoDrive`, `StatusModeAdmin`, `HasilRelaunchAdmin`, `KategoriSampahId`, `GrupKategoriSampah`, `SampelFile`, `HasilScanKategori`, `RingkasanScanSampah`, `ProgressScan`, `HasilBersihKategori`, `RingkasanBersihSampah`, `ItemBiangKerok`, `ItemInstallerDownloads`, `NodeStorage`, `HasilDetektifStorage`, `InfoRam`, `DetailProses`, `GrupProsesRam`, `HasilTutupAplikasi`, `SumberStartup`, `ItemStartup`, `CleandowsApi`.
  - `shared/formatUkuran.ts`:
    - `formatByte(bytes: number): string`
    - `hitungPersentase(terpakai: number, total: number): number`

- [ ] **Step 1: Inisialisasi git repo & commit dokumen spec dan plan**

Run:
```powershell
git init
git add docs/superpowers/specs/2026-12-19-cleandows-design.md docs/superpowers/plans/2026-12-19-cleandows.md
git commit -m "docs: simpan spesifikasi desain dan rencana implementasi Cleandows"
```
Expected: commit berhasil tanpa error.

- [ ] **Step 2: Buat `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `vitest.config.ts`, `electron-builder.yml`, `index.html` dan install dependensi**

Script wajib di `package.json`:
- `"dev"`: jalankan Vite (`http://localhost:5173`) + build electron (`esbuild` CJS) + `wait-on` + `electron .`
- `"build:renderer"`: `vite build`
- `"build:electron"`: bundle `electron/main/index.ts` → `dist-electron/main/index.js` dan `electron/preload/index.ts` → `dist-electron/preload/index.js` (`--platform=node --format=cjs --external:electron`)
- `"build"`: `npm run build:renderer && npm run build:electron` (di PowerShell pakai script Node/npm-run-all/sequential `npm run ...`)
- `"typecheck"`: `tsc --noEmit && tsc -p tsconfig.node.json --noEmit`
- `"test"`: `vitest run`
- `"dist:dir"`: `npm run build && electron-builder --win dir`

Konfigurasi `electron-builder.yml`:
```yaml
appId: com.rafly.cleandows
productName: Cleandows
directories:
  output: release
files:
  - dist/**
  - dist-electron/**
  - package.json
win:
  target:
    - dir
```

Install dependensi:
```powershell
npm install electron react react-dom lucide-react
npm install -D typescript vite @vitejs/plugin-react tailwindcss @tailwindcss/vite @types/react @types/react-dom @types/node vitest electron-builder concurrently wait-on cross-env
```
Expected: `node_modules` terpasang dan `package-lock.json` terbuat.

- [ ] **Step 3: Tulis kontrak tipe lengkap di `shared/types.ts`**

Pastikan seluruh union & interface berikut didefinisikan persis:
- `KategoriSampahId`: `'user-temp' | 'recycle-bin' | 'thumbnail-cache' | 'directx-shader' | 'user-wer-dumps' | 'browser-cache' | 'win-temp' | 'windows-update' | 'delivery-optimization' | 'system-logs-dumps' | 'dev-npm' | 'dev-pip' | 'dev-yarn' | 'dev-pnpm' | 'dev-composer' | 'dev-gradle' | 'dev-nuget' | 'dev-vscode'`
- `GrupKategoriSampah`: `'aman-user' | 'aman-sistem' | 'dev-cache'`
- `StatusModeAdmin`: `{ isAdmin: boolean; username: string }`
- `HasilRelaunchAdmin`: `{ status: 'diluncurkan' | 'dibatalkan' | 'gagal'; pesan: string }`
- `HasilScanKategori`: `{ id: KategoriSampahId; nama: string; deskripsi: string; konsekuensi?: string; grup: GrupKategoriSampah; perluAdmin: boolean; terkunci: boolean; tercentangDefault: boolean; totalByte: number; jumlahFile: number; pathTarget: string[]; sampelTerbesar: SampelFile[]; catatan?: string }`
- `RingkasanScanSampah`: `{ kategori: HasilScanKategori[]; browserAktif: string[]; totalByteSiapBersih: number; waktuScanMs: number; dibatalkan: boolean }`
- `ProgressScan`: `{ tahap: string; labelAktif: string; persen?: number; terhitungByte?: number }`
- `HasilBersihKategori`: `{ id: KategoriSampahId; nama: string; berhasilByte: number; jumlahDihapus: number; jumlahDilewati: number; error?: string }`
- `RingkasanBersihSampah`: `{ hasilPerKategori: HasilBersihKategori[]; totalDibebaskanByte: number; totalFileDihapus: number; totalFileDilewati: number }`
- `NodeStorage`: `{ nama: string; path: string; ukuranByte: number; apakahFolder: boolean; aksesDitolak: boolean; bolehPindahRecycleBin: boolean; anak?: NodeStorage[] }`
- `HasilDetektifStorage`: `{ driveRoot: string; biangKerok: { fileSistem: ItemBiangKerok[]; topAppData: NodeStorage[]; installerDownloads: ItemInstallerDownloads[] }; pohonRoot: NodeStorage; dibatalkan: boolean }`
- `GrupProsesRam`: `{ namaAplikasi: string; totalMemoryByte: number; jumlahProses: number; adalahSistem: boolean; bolehTutup: boolean; prosesList: DetailProses[] }`
- `HasilTutupAplikasi`: `{ status: 'ditutup' | 'masihAktif' | 'ditolak' | 'gagal'; pesan: string }`
- `SumberStartup`: `'hkcu-run' | 'hkcu-folder' | 'hklm-run' | 'hklm-run32' | 'hklm-folder'`
- `ItemStartup`: `{ id: string; nama: string; perintah: string; sumber: SumberStartup; labelSumber: string; aktif: boolean; perluAdmin: boolean; bisaDiubah: boolean }`
- `CleandowsApi`: seluruh method IPC + `onProgressScan` / `onProgressBersih` mengembalikan fungsi unsubscribe `() => void`.

- [ ] **Step 4: Tulis failing test `tests/formatUkuran.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { formatByte, hitungPersentase } from '../shared/formatUkuran';

describe('formatUkuran', () => {
  it('memformat byte menjadi B, KB, MB, dan GB secara akurat', () => {
    expect(formatByte(0)).toBe('0 B');
    expect(formatByte(-10)).toBe('0 B');
    expect(formatByte(Number.NaN)).toBe('0 B');
    expect(formatByte(512)).toBe('512 B');
    expect(formatByte(1536)).toBe('1.5 KB');
    expect(formatByte(50 * 1024 * 1024)).toBe('50.0 MB');
    expect(formatByte(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');
  });

  it('menghitung persentase dengan aman dalam rentang 0-100', () => {
    expect(hitungPersentase(0, 0)).toBe(0);
    expect(hitungPersentase(50, 200)).toBe(25);
    expect(hitungPersentase(250, 200)).toBe(100);
  });
});
```

- [ ] **Step 5: Verifikasi test gagal, implementasikan `shared/formatUkuran.ts`, lalu verifikasi PASS & typecheck**

Run: `npx vitest run tests/formatUkuran.test.ts` (Expected: FAIL).
Implementasikan `formatByte(bytes: number): string` dan `hitungPersentase(terpakai: number, total: number): number` di `shared/formatUkuran.ts` (komentar singkat bahasa Indonesia jika perlu).
Run: `npx vitest run tests/formatUkuran.test.ts` (Expected: PASS) dan `npm run typecheck` (Expected: exit 0).

- [ ] **Step 6: Commit Task 1**

```powershell
git add package.json package-lock.json tsconfig.json tsconfig.node.json vite.config.ts vitest.config.ts electron-builder.yml index.html shared/ tests/formatUkuran.test.ts
git commit -m "chore: inisialisasi scaffold Electron React TS dan kontrak shared"
```

---

### Task 2: Jembatan PowerShell Aman (`jembatanWindows.ts`) & Mode Admin UAC (`modeAdmin.ts`)

**Files:**
- Create: `electron/main/jembatanWindows.ts`, `electron/main/modeAdmin.ts`
- Test: `tests/jembatanWindows.test.ts`, `tests/modeAdmin.test.ts`

**Interfaces:**
- Consumes: `StatusModeAdmin`, `HasilRelaunchAdmin` (`shared/types.ts`).
- Produces:
  - `encodePerintahPowershell(script: string): string`
  - `pastikanArray<T>(data: T | T[] | null | undefined): T[]`
  - `jalankanPowershellJson<T>(script: string, opsi?: { timeoutMs?: number; runner?: ExecFileRunner }): Promise<T>`
  - `jalankanPowershellTeks(script: string, opsi?: { timeoutMs?: number; runner?: ExecFileRunner }): Promise<string>`
  - `cekStatusAdmin(deps?: { runner?: ExecFileRunner }): Promise<StatusModeAdmin>`
  - `bangunArgumenRelaunch(opsi: { isPackaged: boolean; execPath: string; appPath: string; devServerUrl?: string }): { filePath: string; args: string[] }`
  - `mintaModeAdmin(deps: { isPackaged: boolean; execPath: string; appPath: string; devServerUrl?: string; releaseSingleInstanceLock: () => void; quit: () => void; runner?: ExecFileRunner }): Promise<HasilRelaunchAdmin>`

- [ ] **Step 1: Tulis failing tests `tests/jembatanWindows.test.ts` & `tests/modeAdmin.test.ts`**

Assertions wajib mencakup:
1. `encodePerintahPowershell` menyertakan `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;` dan meng-encode UTF-16LE base64 yang bila di-decode cocok persis.
2. `jalankanPowershellJson` memanggil `powershell.exe` dengan `['-NoProfile', '-NonInteractive', '-EncodedCommand', ...]` tanpa interpolasi shell mentah; path berkarakter spasi/Unicode tetap aman.
3. *(Review Focus #5)* `pastikanArray(null)` → `[]`, `pastikanArray({ id: 1 })` → `[{ id: 1 }]`, `pastikanArray([{ id: 1 }, { id: 2 }])` → array sama; `jalankanPowershellJson` mengembalikan `null` bila stdout kosong (0 hasil `ConvertTo-Json`).
4. `bangunArgumenRelaunch` untuk `isPackaged: true` mengembalikan `{ filePath: 'D:\\Cleandows\\Cleandows.exe', args: [] }`, dan untuk `isPackaged: false` menyertakan `appPath` dan `'--dev-url=' + devServerUrl`.
5. *(Review Focus #5)* `mintaModeAdmin` melepas `releaseSingleInstanceLock()` sebelum meluncurkan `Start-Process -Verb RunAs`; jika runner gagal dengan error UAC cancel (`1223` / `The operation was canceled by the user`), mengembalikan `{ status: 'dibatalkan', pesan: expect.stringContaining('dibatalkan') }` dan **tidak** memanggil `quit()`; jika sukses, memanggil `quit()` dan mengembalikan `{ status: 'diluncurkan', pesan: expect.any(String) }`.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/jembatanWindows.test.ts tests/modeAdmin.test.ts`
Expected: FAIL karena modul belum dibuat.

- [ ] **Step 3: Implementasikan `electron/main/jembatanWindows.ts` & `electron/main/modeAdmin.ts`**

Detail implementasi kunci:
- `ExecFileRunner` dapat di-inject untuk unit test tanpa menjalankan PowerShell nyata; default memanggil `promisify(execFile)` dengan `windowsHide: true`, `maxBuffer: 16 * 1024 * 1024`, dan `timeout`.
- Di `modeAdmin.ts`, skrip relaunch mengirim argumen dengan menyandikan tiap string via literal Base64 / PowerShell array aman (tidak pernah melakukan string concatenation mentah ke `ArgumentList`).
- Bila `Start-Process` gagal karena dibatalkan user (deteksi kode `1223` atau pesan `canceled by the user`), kembalikan `{ status: 'dibatalkan', pesan: 'Mode Admin dibatalkan. Cleandows tetap berjalan dalam Mode Normal.' }` tanpa menutup aplikasi.

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/jembatanWindows.test.ts tests/modeAdmin.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```powershell
git add electron/main/jembatanWindows.ts electron/main/modeAdmin.ts tests/jembatanWindows.test.ts tests/modeAdmin.test.ts
git commit -m "feat: tambah jembatan PowerShell aman dan mekanisme Mode Admin UAC"
```

---

### Task 3: Penjaga Keamanan Path (`penjagaKeamananPath.ts`)

**Files:**
- Create: `electron/main/penjagaKeamananPath.ts`
- Test: `tests/penjagaKeamananPath.test.ts`

**Interfaces:**
- Consumes: `NodeJS.ProcessEnv`, `fs.promises.lstat`.
- Produces:
  - `EnvPaths` (`{ userProfile: string; localAppData: string; appData: string; tempDir: string; windowsDir: string; programData: string; systemDrive: string }`)
  - `ambilEnvPathsWindows(env?: NodeJS.ProcessEnv): EnvPaths`
  - `normalisasiPathWindows(targetPath: string): string`
  - `apakahPathTerlarang(targetPath: string, envPaths: EnvPaths): boolean`
  - `validasiPathDiDalamRoot(rootPath: string, targetPath: string): boolean`
  - `apakahTautanAtauReparse(targetPath: string): Promise<boolean>`
  - `apakahDiDalamDirektoriAplikasi(targetPath: string, execPath: string): boolean`
  - `bolehPindahKeRecycleBin(targetPath: string, envPaths: EnvPaths): Promise<{ boleh: boolean; alasan?: string }>`

- [ ] **Step 1: Tulis failing tests `tests/penjagaKeamananPath.test.ts`**

Assertions wajib mencakup:
1. *(Review Focus #3)* `apakahPathTerlarang` mengembalikan `true` untuk: `C:\`, `D:\`, `\\server\share\file`, `C:\Windows\System32`, `C:\Windows\WinSxS`, `C:\Windows\Prefetch`, `C:\Program Files`, `C:\Program Files (x86)`, `envPaths.userProfile`, `Documents`, `Desktop`, `Pictures`, `Videos`, `Music`, dan `AppData` langsung; mengembalikan `false` untuk `C:\Users\Rafly\AppData\Local\Temp\sampah.tmp` dan `C:\Users\Rafly\Downloads\installer.exe`.
2. `validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRoot\\..\\Documents\\skripsi.docx')` → `false`; `validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRoot\\sub\\a.log')` → `true`.
3. *(Review Focus #1)* Buat direktori sementara di `os.tmpdir()`, buat folder luar berisi file penting, lalu buat **NTFS directory junction nyata** (`fs.symlinkSync(luarDir, junctionPath, 'junction')`) di dalam folder target → `apakahTautanAtauReparse(junctionPath)` mengembalikan `true`, sedangkan folder normal mengembalikan `false`.
4. `apakahDiDalamDirektoriAplikasi('C:\\Users\\Rafly\\AppData\\Local\\Temp\\cleandows\\app.dll', 'C:\\Users\\Rafly\\AppData\\Local\\Temp\\cleandows\\Cleandows.exe')` → `true`.
5. *(Review Focus #3)* `bolehPindahKeRecycleBin`:
   - Menolak direktori (hanya file biasa `isFile()` yang boleh).
   - Menolak junction/symlink.
   - Menolak file di `C:\Windows\...`, `C:\Program Files\...`, `C:\ProgramData\...`, serta `C:\hiberfil.sys`, `C:\pagefile.sys`, `C:\swapfile.sys`, dan path UNC `\\...`.
   - Mengizinkan file biasa di `Downloads\setup.exe`.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/penjagaKeamananPath.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `electron/main/penjagaKeamananPath.ts`**

Pastikan semua perbandingan path memakai `path.win32.resolve` (atau `path.resolve` di Windows) + lowercase untuk case-insensitivity Windows, dan cek reparse/junction menggunakan `fs.promises.lstat` (`stats.isSymbolicLink()`) + bila perlu fallback pengecekan atribut reparse agar 100% aman di Windows NTFS.

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/penjagaKeamananPath.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 3**

```powershell
git add electron/main/penjagaKeamananPath.ts tests/penjagaKeamananPath.test.ts
git commit -m "feat: tambah penjagaKeamananPath untuk validasi path dan anti-junction"
```

---

### Task 4: Katalog Kategori & Scanner Sampah + Dev Cache (`katalogSampah.ts`, `scannerSampah.ts`)

**Files:**
- Create: `electron/main/katalogSampah.ts`, `electron/main/scannerSampah.ts`
- Test: `tests/katalogDanScannerSampah.test.ts`

**Interfaces:**
- Consumes: `shared/types.ts`, `EnvPaths`, `apakahTautanAtauReparse`, `apakahDiDalamDirektoriAplikasi`, `jalankanPowershellJson`.
- Produces:
  - `DefinisiTargetKategori`: struktur deskripsi tiap kategori (`id`, `nama`, `deskripsi`, `konsekuensi`, `grup`, `perluAdmin`, `tercentangDefault`, `jenis: 'folder' | 'pola-file' | 'recycle-bin' | 'delivery-optimization'`, `daftarPath`, `filterFile?`).
  - `bangunKatalogSampah(envPaths: EnvPaths): Promise<DefinisiTargetKategori[]>`
  - `deteksiBrowserAktif(deps?: { runner?: ExecFileRunner }): Promise<string[]>`
  - `pindaiSemuaSampah(opsi: { isAdmin: boolean; envPaths?: EnvPaths; execPath?: string; signal?: AbortSignal; onProgress?: (p: ProgressScan) => void; deps?: ScannerDeps }): Promise<RingkasanScanSampah>`

- [ ] **Step 1: Tulis failing tests `tests/katalogDanScannerSampah.test.ts`**

Buat fixture lengkap di `os.tmpdir()` yang mensimulasikan `envPaths` palsu:
1. Area User: `user-temp`, `thumbnail-cache` (hanya `thumbcache_*.db` & `iconcache_*.db` yang dihitung, file lain di `Explorer` diabaikan), `directx-shader`, `user-wer-dumps`, `browser-cache` (Chrome `Default` + `Profile 1`, Edge `Default`, Firefox `Profiles\abc.default\cache2\entries`).
2. *(Review Focus #2)* Letakkan file palsu `Cookies`, `Login Data`, `Bookmarks`, `History`, `Web Data` di folder profil Chrome dan `places.sqlite`, `cookies.sqlite` di `AppData\Roaming\Mozilla\Firefox\Profiles\abc.default\` → `pindaiSemuaSampah` tidak boleh memasukkan byte atau sampel dari file-file tersebut ke `browser-cache`!
3. Area Sistem: `win-temp`, `windows-update`, `delivery-optimization`, `system-logs-dumps` (dan pastikan `C:\Windows\Prefetch` tidak ada dalam katalog!). Saat `isAdmin: false`, kategori Area Sistem memiliki `terkunci: true`, `tercentangDefault: false`, dan tidak dihitung ke `totalByteSiapBersih`.
4. Dev Cache: buat fixture hanya untuk `dev-npm` dan `dev-vscode` (dengan `settings.json` & `.vscode\extensions` yang harus diabaikan, hanya `Cache`, `CachedData`, `CachedExtensionVSIXs`, `GPUCache` yang dihitung), sementara `dev-pip`/`dev-gradle` kosong/tidak ada → hanya `dev-npm` & `dev-vscode` yang muncul di hasil scan dengan `tercentangDefault: false` dan `konsekuensi` terisi.
5. `sampelTerbesar` maksimal 5 file terurut descending berdasarkan ukuran; junction di dalam Temp diabaikan; `signal.abort()` membatalkan scan dengan `dibatalkan: true`.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/katalogDanScannerSampah.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `electron/main/katalogSampah.ts` & `electron/main/scannerSampah.ts`**

Detail penting:
- Profil browser Chromium: pindai `Default` dan `Profile *` di `Google\Chrome\User Data`, `Microsoft\Edge\User Data`, `BraveSoftware\Brave-Browser\User Data`, `Opera Software\Opera Stable`, `Vivaldi\User Data` → hanya subfolder `Cache\Cache_Data`, `Code Cache`, `GPUCache`, `GrShaderCache`, `ShaderCache`.
- Recycle Bin: hitung ukuran lewat PowerShell `SHQueryRecycleBinW` (via `Add-Type` kecil) atau `Shell.Application`; jika gagal/mocked, fallback aman tanpa crash.
- Dev Cache: `dev-pnpm` hanya menunjuk `%LOCALAPPDATA%\pnpm-cache` (tidak pernah `pnpm-store`); `dev-composer` hanya `%LOCALAPPDATA%\Composer\cache`.

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/katalogDanScannerSampah.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```powershell
git add electron/main/katalogSampah.ts electron/main/scannerSampah.ts tests/katalogDanScannerSampah.test.ts
git commit -m "feat: tambah katalog kategori sampah aman dan scanner multi-profil"
```

---

### Task 5: Mesin Pembersih Sampah Aman (`pembersihSampah.ts`)

**Files:**
- Create: `electron/main/pembersihSampah.ts`
- Test: `tests/pembersihSampah.test.ts`

**Interfaces:**
- Consumes: `katalogSampah.ts`, `penjagaKeamananPath.ts`, `jembatanWindows.ts`, `shared/types.ts`.
- Produces:
  - `GRACE_PERIOD_TEMP_MS = 5 * 60 * 1000`
  - `bersihkanKategoriTerpilih(opsi: { kategoriIds: KategoriSampahId[]; isAdmin: boolean; envPaths?: EnvPaths; execPath?: string; sekarangMs?: number; signal?: AbortSignal; onProgress?: (p: ProgressScan) => void; deps?: PembersihDeps }): Promise<RingkasanBersihSampah>`

- [ ] **Step 1: Tulis failing tests `tests/pembersihSampah.test.ts`**

Assertions wajib mencakup:
1. Menolak/melaporkan error kategori tidak dikenal atau kategori `perluAdmin: true` ketika `isAdmin: false`.
2. Menghapus *isi* folder Temp dan mempertahankan folder `%TEMP%` induk tetap ada; file yang `mtimeMs` lebih baru dari `sekarangMs - 5 * 60 * 1000` dilewati (`jumlahDilewati`); file di dalam `path.dirname(execPath)` dilewati.
3. *(Review Focus #1 — Pinning Test)* Buat folder luar berisi `tugas-kuliah.docx`, buat NTFS junction di dalam `%TEMP%` mengarah ke folder luar itu → setelah `bersihkanKategoriTerpilih(['user-temp'])`, `tugas-kuliah.docx` masih ada dan isinya 100% utuh!
4. *(Review Focus #2 — Pinning Test)* Fixture profil Chrome & Firefox berisi `Cookies`, `Login Data`, `Bookmarks`, `History`, `places.sqlite`, `cookies.sqlite` + file cache → setelah `bersihkanKategoriTerpilih(['browser-cache'])`, file cache terhapus sedangkan seluruh file sesi/login/history 100% utuh!
5. Simulasi file terkunci (`EBUSY`/`EPERM`) via injectable `hapusFile` → file lain tetap terhapus dan `jumlahDilewati` bertambah.
6. *(Review Focus #5 — Pinning Test)* Untuk `windows-update` dengan `isAdmin: true`: verifikasi `wuauserv` dihentikan sebelum membersihkan `SoftwareDistribution\Download` dan **selalu dijalankan ulang di blok `finally`** meskipun terjadi error penghapusan di tengah jalan; verifikasi `recycle-bin` memanggil `Clear-RecycleBin -Force` dan `delivery-optimization` memanggil `Delete-DeliveryOptimizationCache -Force` + fallback aman.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/pembersihSampah.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `electron/main/pembersihSampah.ts`**

Detail keamanan kritis:
- Seluruh path dicek ulang dengan `apakahPathTerlarang`, `validasiPathDiDalamRoot`, dan `apakahTautanAtauReparse` sebelum `unlink`/`rm`.
- Folder induk kategori **tidak pernah** dihapus.
- Gunakan `try { ... } finally { ... }` untuk memastikan `wuauserv` kembali dinyalakan jika sebelumnya berstatus `Running`.

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/pembersihSampah.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 5**

```powershell
git add electron/main/pembersihSampah.ts tests/pembersihSampah.test.ts
git commit -m "feat: tambah mesin pembersih sampah aman dengan proteksi symlink dan wuauserv"
```

---

### Task 6: Detektif Storage (`detektifStorage.ts`)

**Files:**
- Create: `electron/main/detektifStorage.ts`
- Test: `tests/detektifStorage.test.ts`

**Interfaces:**
- Consumes: `penjagaKeamananPath.ts`, `jembatanWindows.ts`, `shared/types.ts`.
- Produces:
  - `BATAS_INSTALLER_BESAR_BYTE = 50 * 1024 * 1024`
  - `daftarDriveLokal(deps?: { runner?: ExecFileRunner }): Promise<InfoDrive[]>`
  - `pindaiBiangKerokUmum(opsi: { driveRoot: string; envPaths?: EnvPaths; signal?: AbortSignal }): Promise<{ fileSistem: ItemBiangKerok[]; topAppData: NodeStorage[]; installerDownloads: ItemInstallerDownloads[] }>`
  - `pindaiPohonStorage(opsi: { rootPath: string; concurrency?: number; signal?: AbortSignal; onProgress?: (p: ProgressScan) => void; readdirImpl?: typeof fs.promises.opendir }): Promise<NodeStorage>`
  - `bukaItemDiExplorer(targetPath: string, shellApi?: { showItemInFolder: (p: string) => void }): Promise<void>`
  - `pindahItemKeRecycleBin(targetPath: string, opsi?: { envPaths?: EnvPaths; shellApi?: { trashItem: (p: string) => Promise<void> } }): Promise<{ berhasil: boolean; alasan?: string }>`

- [ ] **Step 1: Tulis failing tests `tests/detektifStorage.test.ts`**

Assertions wajib mencakup:
1. `pindaiPohonStorage` menghitung total ukuran pohon direktori secara akurat, mengurutkan `anak` descending berdasarkan `ukuranByte`, serta mengabaikan NTFS junction/symlink agar **tidak terjadi double-counting**.
2. Folder yang melempar `EACCES`/`EPERM` tercatat dengan `aksesDitolak: true` dan `ukuranByte: 0`, bukan melempar uncaught exception.
3. `pindaiBiangKerokUmum`:
   - Mendeteksi top 5 subfolder terbesar gabungan `%LOCALAPPDATA%` dan `%APPDATA%`.
   - Mendeteksi file `.exe`, `.msi`, `.msix`, `.zip`, `.iso` di `Downloads` yang `> 50 MB` (`BATAS_INSTALLER_BESAR_BYTE`) dan mengabaikan file `<= 50 MB` atau ekstensi dokumen (`.pdf`, `.docx`).
   - Membaca ukuran item file sistem baca-saja (`hiberfil.sys`, `pagefile.sys`, `swapfile.sys`, `Windows\WinSxS`) dengan penjelasan bahasa Indonesia dan `bolehPindahRecycleBin: false`.
4. `pindahItemKeRecycleBin` memanggil `bolehPindahKeRecycleBin` terlebih dahulu: menolak folder maupun file sistem dan **tidak** memanggil `shellApi.trashItem`; hanya memanggil `trashItem` untuk file non-sistem aman. (Pastikan tidak ada fungsi hapus permanen di modul ini.)

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/detektifStorage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `electron/main/detektifStorage.ts`**

Gunakan `fs.promises.opendir` dengan worker queue berbatas concurrency (default `12`) + throttling callback `onProgress` (misal tiap 150 ms) agar UI tidak kewalahan event IPC saat memindai `C:\`.

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/detektifStorage.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 6**

```powershell
git add electron/main/detektifStorage.ts tests/detektifStorage.test.ts
git commit -m "feat: tambah Detektif Storage anti-junction dan pemindah aman Recycle Bin"
```

---

### Task 7: Monitor RAM & Manajer Startup (`monitorRamStartup.ts`)

**Files:**
- Create: `electron/main/monitorRamStartup.ts`
- Test: `tests/monitorRamStartup.test.ts`

**Interfaces:**
- Consumes: `jembatanWindows.ts`, `shared/types.ts`.
- Produces:
  - `BLOCKLIST_PROSES_KRITIS: ReadonlySet<string>`
  - `apakahProsesDilindungi(proses: { nama: string; pid: number; sessionId: number }, selfPids: ReadonlySet<number>): boolean`
  - `kelompokkanProsesRam(daftarMentah: RawProsesWindows[], selfPids: ReadonlySet<number>): GrupProsesRam[]`
  - `ambilSnapshotRam(opsi?: { selfPids?: ReadonlySet<number>; deps?: { runner?: ExecFileRunner } }): Promise<{ infoRam: InfoRam; daftarGrup: GrupProsesRam[] }>`
  - `tutupAplikasiAman(opsi: { pids: number[]; mode: 'halus' | 'paksa'; tungguMs?: number; selfPids?: ReadonlySet<number>; deps?: { runner?: ExecFileRunner } }): Promise<HasilTutupAplikasi>`
  - `decodeStartupApproved(bytes: Uint8Array | null | undefined): boolean`
  - `encodeStartupApproved(aktif: boolean, nowMs?: number): number[]`
  - `daftarAplikasiStartup(opsi: { isAdmin: boolean; deps?: { runner?: ExecFileRunner } }): Promise<ItemStartup[]>`
  - `ubahStatusStartup(opsi: { id: string; sumber: SumberStartup; namaNilai: string; aktif: boolean; isAdmin: boolean; deps?: { runner?: ExecFileRunner } }): Promise<{ berhasil: boolean; alasan?: string }>`

- [ ] **Step 1: Tulis failing tests `tests/monitorRamStartup.test.ts`**

Assertions wajib mencakup:
1. *(Review Focus #4 — Pinning Test)* `ambilSnapshotRam` memakai script PowerShell tanpa `-IncludeUserName` (aman di Mode Normal) dan mengambil `SessionId`, `Id`, `ProcessName`, `WorkingSet64`.
2. *(Review Focus #4 — Pinning Test)* `apakahProsesDilindungi` mengembalikan `true` untuk seluruh 22 proses kritis blocklist secara case-insensitive (`SVCHOST`, `Explorer`, `lsass`), untuk `sessionId === 0`, serta untuk `selfPids` (Cleandows sendiri).
3. `kelompokkanProsesRam` menggabungkan beberapa proses dengan nama sama (misal `chrome` 3 PID) menjadi satu `GrupProsesRam`, menjumlahkan `totalMemoryByte`, dan mengurutkan descending.
4. `tutupAplikasiAman` menolak (mengembalikan `{ status: 'ditolak' }`) jika salah satu PID berstatus dilindungi; untuk PID normal dengan `mode: 'halus'`, memanggil `CloseMainWindow()` dan mengembalikan `'masihAktif'` bila proses belum berhenti setelah jeda, sedangkan `'paksa'` memanggil `Stop-Process -Force`.
5. `decodeStartupApproved`: `null`/`[]` → `true`; byte `[0x02, ...]` / `[0x06, ...]` → `true`; byte `[0x03, ...]` → `false`.
6. `encodeStartupApproved(false)` menghasilkan array 12 angka diawali `0x03` + 3 byte `0x00` + 8 byte FILETIME little-endian; `encodeStartupApproved(true)` menghasilkan 12 angka diawali `0x02` dan 11 byte `0x00`; `decodeStartupApproved(new Uint8Array(encodeStartupApproved(val))) === val`.
7. `ubahStatusStartup` menolak sumber `'hklm-run' | 'hklm-run32' | 'hklm-folder'` saat `isAdmin: false`.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/monitorRamStartup.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `electron/main/monitorRamStartup.ts`**

Konversi FILETIME Windows dari JS epoch `nowMs`: `BigInt(nowMs + 11644473600000) * 10000n`, lalu tulis 8 byte little-endian pada indeks `4..11` dari array 12-byte `REG_BINARY`. Untuk `ubahStatusStartup`, tulis nilai `StartupApproved` menggunakan parameter PowerShell aman (tanpa menghapus entri Run asli maupun file StartupFolder).

- [ ] **Step 4: Run tests dan typecheck**

Run: `npx vitest run tests/monitorRamStartup.test.ts` -> Expected: PASS.
Run: `npm run typecheck` -> Expected: PASS.

- [ ] **Step 5: Commit Task 7**

```powershell
git add electron/main/monitorRamStartup.ts tests/monitorRamStartup.test.ts
git commit -m "feat: tambah Monitor RAM dengan blocklist sistem dan Manajer Startup StartupApproved"
```

---

### Task 8: IPC Tervalidasi (`registerIpc.ts`), Preload Bridge (`electron/preload/index.ts`), & Main Entry (`electron/main/index.ts`)

**Files:**
- Create: `electron/main/registerIpc.ts`, `electron/preload/index.ts`, `electron/main/index.ts`
- Test: `tests/registerIpc.test.ts`

**Interfaces:**
- Consumes: seluruh modul `electron/main/*` dari Tasks 2–7 & `shared/types.ts`.
- Produces:
  - `daftarHandlerIpc(ipcMain: IpcMainLike, deps: IpcServices): void` (`electron/main/registerIpc.ts`)
  - `window.cleandowsApi: CleandowsApi` (`electron/preload/index.ts`)
  - Main window lifecycle (`electron/main/index.ts`)

- [ ] **Step 1: Tulis failing tests `tests/registerIpc.test.ts`**

Assertions wajib mencakup *(Review Focus #3 — Pinning Test)*:
1. Channel `cleaner:bersihkan` menolak payload non-array, array kosong, atau `kategoriId` ilegal (`'../etc'` atau `'arbitrary-id'`) dengan melempar Error validasi dan **tidak** memanggil `pembersihSampah`.
2. Channel `detektif:pindahRecycleBin` menolak payload non-string, path relatif, atau meneruskan hasil penolakan aman `{ berhasil: false }` tanpa memanggil `trashItem` sembarangan.
3. Channel `ram:tutupAplikasi` menolak array `pids` kosong/negatif/non-integer atau `mode` selain `'halus' | 'paksa'`.
4. Channel `startup:ubahStatus` menolak `sumber` di luar union `SumberStartup` atau `aktif` non-boolean.
5. Channel `app:batalkanOperasi` membatalkan `AbortController` dari scan yang sedang berjalan.

- [ ] **Step 2: Run test untuk memastikan gagal**

Run: `npx vitest run tests/registerIpc.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasikan `registerIpc.ts`, `electron/preload/index.ts`, & `electron/main/index.ts`**

Detail wajib di `electron/main/index.ts`:
- `app.requestSingleInstanceLock()`: bila gagal (instance lain sudah jalan dan tidak sedang elevasi), langsung `app.quit()`.
- Tangkap argumen `--dev-url=...` saat mode dev elevated agar window admin bisa memuat `VITE_DEV_SERVER_URL`.
- `BrowserWindow`: `width: 1120`, `height: 720`, `minWidth: 920`, `minHeight: 620`, `autoHideMenuBar: true`, `webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }`.
- `window-all-closed` → selalu `app.quit()` (0 proses background).
- Di `preload/index.ts`: hanya ekspos method yang ada di `CleandowsApi` dan wrapper listener `onProgressScan` / `onProgressBersih` yang mengembalikan fungsi cleanup `ipcRenderer.removeListener`.

- [ ] **Step 4: Run tests, typecheck, dan build electron**

Run: `npx vitest run tests/registerIpc.test.ts` -> Expected: PASS.
Run: `npm run typecheck && npm run build:electron` -> Expected: PASS dan menghasilkan `dist-electron/main/index.js` & `dist-electron/preload/index.js`.

- [ ] **Step 5: Commit Task 8**

```powershell
git add electron/main/registerIpc.ts electron/preload/index.ts electron/main/index.ts tests/registerIpc.test.ts
git commit -m "feat: tambah IPC allowlist tervalidasi, preload sandbox, dan entrypoint Electron"
```

---

### Task 9: Shell UI, Komponen Bersama, & Halaman Cleaner (`src/App.tsx`, `src/pages/HalamanCleaner.tsx`)

**Files:**
- Create: `src/main.tsx`, `src/index.css`, `src/env.d.ts`, `src/App.tsx`, `src/components/ModalKonfirmasi.tsx`, `src/components/KartuRingkasanMetrik.tsx`, `src/pages/HalamanCleaner.tsx`

**Interfaces:**
- Consumes: `window.cleandowsApi` (`CleandowsApi`), `shared/types.ts`, `shared/formatUkuran.ts`.
- Produces: Shell utama Cleandows + halaman penuh Pilar 1 (Cleaner Aman) & Pilar 2 (Dev Cache).

- [ ] **Step 1: Buat `src/env.d.ts`, `src/index.css`, `src/main.tsx`, `src/components/ModalKonfirmasi.tsx`, dan `src/components/KartuRingkasanMetrik.tsx`**

Detail:
- `src/index.css`: impor Tailwind CSS v4 (`@import "tailwindcss";`) dengan variabel tema gelap (default) dan tema terang (`data-tema="terang"`).
- `ModalKonfirmasi.tsx`: mendukung judul, deskripsi dampak, daftar item ringkas, checkbox/peringatan bahaya (untuk aksi hapus permanen di Cleaner), tombol `Batal` dan tombol konfirmasi dengan state loading.

- [ ] **Step 2: Buat `src/pages/HalamanCleaner.tsx`**

Ketentuan perilaku wajib dari spec:
- Tombol **Scan Sampah** + progress bar real-time + tombol **Batalkan**.
- Banner ramah jika `browserAktif.length > 0` (*"Browser sedang terbuka — tutup browser terlebih dahulu agar seluruh cache dapat dibersihkan"*).
- Kelompok 1: **Sampah Aman** (Area User + Area Sistem dengan badge `Aman` / `Perlu Mode Admin`; kategori sistem nonaktif saat `!isAdmin`).
- Kelompok 2: **Dev Cache (Opsional)** (hanya muncul jika terdeteksi `> 0 B`, **selalu unchecked default**, menampilkan keterangan konsekuensi).
- Setiap baris bisa di-expand untuk melihat `pathTarget` dan maksimal 5 `sampelTerbesar`.
- Footer sticky: total `Terpilih: X GB` + tombol **Bersihkan Terpilih** → `ModalKonfirmasi` → eksekusi + progress → kartu **Ringkasan Hasil** (`totalDibebaskanByte`, `totalFileDihapus`, `totalFileDilewati`) + memanggil callback refresh kapasitas Drive C di topbar.

- [ ] **Step 3: Buat `src/App.tsx`**

Sesuai sketsa Section 6 spec:
- Topbar: logo/judul `Cleandows`, kapasitas Drive C (`X GB terpakai / Y GB (Z%)`), badge `Mode Normal` / `Mode Admin`, tombol `Aktifkan Mode Admin` (muncul jika `!isAdmin`) + banner/toast non-blocking jika UAC dibatalkan.
- Sidebar kiri: 3 tab (`Cleaner`, `Detektif Storage`, `RAM & Startup`) + tombol toggle tema `Gelap` / `Terang` (tersimpan di `localStorage`).

- [ ] **Step 4: Verifikasi typecheck & Vite build**

Run: `npm run typecheck && npm run build`
Expected: PASS tanpa error TypeScript atau bundler.

- [ ] **Step 5: Commit Task 9**

```powershell
git add src/
git commit -m "feat: bangun shell UI tema gelap/terang dan halaman Cleaner Aman + Dev Cache"
```

---

### Task 10: Halaman Detektif Storage, Halaman RAM & Startup, & Verifikasi Packaging `dir`

**Files:**
- Create: `src/pages/HalamanDetektifStorage.tsx`, `src/pages/HalamanRamStartup.tsx`
- Modify: `src/App.tsx` (hubungkan tab `Detektif Storage` & `RAM & Startup`)

**Interfaces:**
- Consumes: `window.cleandowsApi`, `ModalKonfirmasi`, `KartuRingkasanMetrik`, `shared/types.ts`, `shared/formatUkuran.ts`.
- Produces: Aplikasi Cleandows lengkap dengan 4 pilar fitur & build `release/win-unpacked/Cleandows.exe`.

- [ ] **Step 1: Buat `src/pages/HalamanDetektifStorage.tsx`**

Ketentuan perilaku wajib dari spec:
- Dropdown pemilih drive (`C:\` default) + tombol **Pindai Drive** & **Batalkan** + progress folder aktif.
- **Bagian Atas — Kartu Biang Kerok Umum:**
  1. File Sistem Besar Windows (`hiberfil.sys`, `pagefile.sys`, `swapfile.sys`, `Windows\WinSxS`) dengan penjelasan bahasa Indonesia (**hanya baca-saja**, nol tombol hapus).
  2. Top 5 subfolder terbesar di `AppData` (tombol `Buka di Explorer` + klik untuk drill-down jika ada).
  3. Installer & Arsip Besar di `Downloads` (`> 50 MB`) dengan tombol `Buka di Explorer` dan tombol `Pindah ke Recycle Bin` (lewat `ModalKonfirmasi`).
- **Bagian Bawah — Peta Folder Terbesar (Drill-down):**
  - Breadcrumb navigasi path aktif, daftar folder & file terurut terbesar, bar persentase, ikon gembok `"Akses Ditolak / Perlu Mode Admin"` bila `aksesDitolak === true`.
  - Tombol `Buka di Explorer` untuk semua item, dan tombol `Pindah ke Recycle Bin` **hanya jika `item.bolehPindahRecycleBin === true`** (lewat `ModalKonfirmasi`). **Tidak ada tombol hapus permanen sama sekali.**

- [ ] **Step 2: Buat `src/pages/HalamanRamStartup.tsx` & hubungkan ke `src/App.tsx`**

Ketentuan perilaku wajib dari spec:
- Kartu ringkasan RAM (Total, Terpakai, Tersedia, persentase).
- Polling otomatis **setiap 3 detik** menggunakan `setInterval` hanya saat halaman `ram-startup` aktif dan `!document.hidden` (cleanup interval saat pindah tab, minimize, atau unmount).
- Sub-tab 1 — **Aplikasi Berjalan (RAM):** daftar `GrupProsesRam` terkelompok yang dapat di-expand melihat PID, toggle `"Tampilkan proses sistem (baca saja)"`, tombol **Tutup** (nonaktif bila `!bolehTutup`) → `ModalKonfirmasi` (*"Simpan pekerjaanmu dulu..."*) → panggil mode `'halus'`; jika hasil `'masihAktif'`, tampilkan tawaran modal kedua untuk `mode: 'paksa'`.
- Sub-tab 2 — **Aplikasi Startup:** daftar `ItemStartup` dengan badge sumber (`User` vs `Sistem`), label `"Perlu Mode Admin"` untuk entri HKLM/AllUsers saat Mode Normal, dan switch toggle reversibel (`ubahStatusStartup`).

- [ ] **Step 3: Jalankan verifikasi menyeluruh (tests, typecheck, build, dan packaging `dir`)**

Run:
```powershell
npm test
npm run typecheck
npm run build
npm run dist:dir
```
Expected:
- `npm test` → seluruh 9 file test PASS (0 failed, 0 skipped).
- `npm run typecheck` → exit code 0.
- `npm run build` → `dist/` dan `dist-electron/` terbuat.
- `npm run dist:dir` → `release/win-unpacked/Cleandows.exe` terbuat (target `dir`, bukan `portable`).

*(Setelah build berhasil, siapkan ringkasan checklist verifikasi manual Windows 11 dari Section 8 spec untuk dijalankan bersama Rafly saat serah terima.)*

- [ ] **Step 4: Commit Task 10**

```powershell
git add src/pages/HalamanDetektifStorage.tsx src/pages/HalamanRamStartup.tsx src/App.tsx
git commit -m "feat: lengkapi Detektif Storage, Monitor RAM & Startup, dan build Windows dir"
```

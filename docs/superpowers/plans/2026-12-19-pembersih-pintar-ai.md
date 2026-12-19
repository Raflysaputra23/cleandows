# Rencana Implementasi: Pembersih Pintar (AI Agent v2.0.0)

**Tujuan:** Menambahkan menu chat AI **Pembersih Pintar** berbasis BYOK (*Google Gemini* & *OpenAI-compatible*) dengan *tool-calling* terbatas di *main process*, penyimpanan API key terenkripsi DPAPI, validasi *ground truth* backend, saran struktur folder baca-saja, serta *fallback offline* tanpa menyentuh alur logika fitur inti yang sudah berjalan normal.

**Spec:** [2026-12-19-pembersih-pintar-ai-design.md](../specs/2026-12-19-pembersih-pintar-ai-design.md)

## Batasan Global
- Jangan mengubah file fitur inti: `HalamanCleaner.tsx`, `HalamanDetektifStorage.tsx`, `HalamanRamStartup.tsx`, `katalogSampah.ts`, `scannerSampah.ts`, `pembersihSampah.ts`, `detektifStorage.ts`, `monitorRamStartup.ts`, `modeAdmin.ts`, `penjagaKeamananPath.ts`, `jembatanWindows.ts`, dan `vite.config.ts`.
- Seluruh komentar kode wajib berbahasa Indonesia singkat; nol karakter non-ASCII di `src/`; preload tetap terisolasi hanya `require("electron")`.

## Review Focus
1. **Kebocoran kredensial / SSRF BYOK:** `validasiBaseUrlAi` memblokir `http://`, IP lokal/privat (`127.0.0.1`, `169.254.169.254`, `10.*`, `192.168.*`, `[::1]`); `safeStorage` fail-closed saat enkripsi nonaktif; `sanitasiPesanErrorAi` menyembunyikan API key.
2. **Halusinasi AI pada daftar hapus:** `rekomendasiCleaner` membuang ID fiktif & memaksa `dev-cache` `tercentangAwal: false`; `rekomendasiRecycleBin` wajib berasal dari output tool sesi (*tool-output grounding*) dan lolos `bolehDirekomendasikanAiRecycleBin` + `lstat`.
3. **Privasi metadata & prompt injection:** `inspeksiStrukturFolderAman` menyamarkan `<USER_PROFILE>`, memblokir `AppData`/sistem/`.ssh`/`.git`, dan tidak mengirim nama dokumen pribadi.
4. **Model tanpa dukungan *tool-calling*:** Otomatis jatuh ke mode *fallback* kontekstual 1-shot JSON dengan validator keamanan yang sama.
5. **Offline / Abort / Preload Sandbox:** Error offline menghasilkan `kodeError: 'offline'`; `batalkanOperasi('ai')` menghentikan request `fetch`; build script menguji `dist-electron/preload/index.js`.

## Daftar Task
- **Task 1:** Perluas `shared/channelIpc.ts`, `shared/types.ts`, dan `electron/preload/index.ts`.
- **Task 2:** Implementasi & test `electron/main/konfigAi.ts` (`tests/konfigAi.test.ts`).
- **Task 3:** Implementasi & test `electron/main/asistenAi.ts` (`tests/asistenAi.test.ts`).
- **Task 4:** Wiring IPC di `electron/main/registerIpc.ts` & `electron/main/index.ts` serta perluasan `tests/registerIpc.test.ts`.
- **Task 5:** Buat `src/pages/HalamanPembersihPintar.tsx` dan tambahkan tab di `src/App.tsx`.
- **Task 6:** Bump versi ke `2.0.0` di `package.json` & `package-lock.json` dan perbarui `README.md`.
- **Task 7:** Verifikasi `typecheck`, seluruh `npm test`, `npm run build`, `npx electron-builder --win dir`, hash `app.asar`, smoke-test `Cleandows.exe`, commit, dan buat tag `v2.0.0`.

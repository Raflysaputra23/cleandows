# Desain Fitur: Pembersih Pintar (AI Agent Khusus Cleandows)

Tanggal: 2026-12-19  
Status: Disetujui oleh pemilik (M. Rafly Saputra)  
Target Versi: **v2.0.0**

---

## 1. Tujuan, Cakupan & Batasan
- **Tujuan:** Menambahkan menu baru **Pembersih Pintar** berupa asisten chat AI khusus Cleandows yang memahami seluruh fitur sistem (`Cleaner`, `Detektif Storage`, `RAM & Startup`, `Mode Admin`), dapat memindai kondisi perangkat secara cerdas lalu memilihkan daftar sampah yang **direkomendasikan dihapus** vs **jangan dihapus**, serta memberikan **saran struktur folder yang rapi (baca-saja)** — sementara keputusan akhir dan konfirmasi penghapusan tetap sepenuhnya di tangan pengguna.
- **Hybrid Offline + Online:** Seluruh fitur inti Cleandows tetap berjalan **100% offline**. Hanya **Pembersih Pintar** yang membutuhkan koneksi internet, dengan pesan fallback ramah bila sedang *offline* atau API key belum diisi.
- **Goals:**
  - Tab ke-4 **Pembersih Pintar** di sidebar `src/App.tsx` dengan antarmuka chat, tombol *quick prompts*, panel pengaturan AI (BYOK), indikator status online/offline, progres live pemindaian, tombol **Batalkan**, dan **Reset Chat**.
  - BYOK Multi-Provider (**Google Gemini** dan **OpenAI-Compatible** dengan preset cepat **OpenAI**, **Groq**, **OpenRouter**, dan **Custom HTTPS**) memakai `fetch` bawaan Node.js 22 di *main process* (nol SDK eksternal baru).
  - 3 jenis kartu hasil interaktif di dalam chat: **Rekomendasi Cleaner**, **Rekomendasi Recycle Bin**, dan **Saran Struktur Folder (Baca-Saja)**.
  - *Domain guardrail*: menolak dengan sopan pertanyaan di luar konteks Cleandows.
- **Non-Goals:** Tidak memindahkan/mengubah folder pribadi secara otomatis; tidak ada server proxy backend; tidak membaca isi file pribadi; tidak menyimpan riwayat chat ke disk (hanya di state memori sesi berjalan).
- **Anti-Goals:** AI mustahil menghapus file, menutup aplikasi, atau mengubah startup tanpa konfirmasi pengguna; mustahil meloloskan file pribadi/sistem/`AppData`/kredensial ke daftar hapus; tidak melonggarkan CSP renderer (`connect-src 'none'`) maupun sandbox preload (`require("electron")` saja).

---

## 2. Pendekatan Arsitektur yang Dipilih
- **Dipilih — Pendekatan 1 (AI Agent dengan *Tool-Calling* Terbatas di Main Process + Fallback Otomatis):** AI memanggil 5 alat baca-saja sesuai kebutuhan pertanyaan, seluruh rekomendasi divalidasi ulang terhadap *ground truth* backend, dan bila model pilihan pengguna tidak mendukung *tool-calling*, sistem otomatis turun ke mode *fallback* kontekstual 1-shot JSON.
- **Ditinggalkan:** *Single-shot context injection* murni (kaku untuk pertanyaan berantai), panggilan API dari renderer (melanggar CSP & mengekspos API key), dan penambahan SDK berat (membengkakkan `app.asar`).

---

## 3. Keamanan, Privasi & BYOK (`electron/main/konfigAi.ts` & `electron/main/asistenAi.ts`)
1. **Penyimpanan API Key Terenkripsi (DPAPI Windows):**
   - Disimpan di `path.join(app.getPath('userData'), 'cleandows-ai-config.json')` dengan API key terenkripsi memakai `safeStorage.encryptString` (fail-closed jika enkripsi OS tidak tersedia).
   - Renderer tidak pernah menerima API key mentah (hanya `sudahAdaApiKey` dan petunjuk 4 karakter terakhir `****XXXX`).
   - Endpoint Gemini dikunci ke `https://generativelanguage.googleapis.com` dengan API key dikirim via header `x-goog-api-key`. Endpoint `openai-compatible` wajib `https://`, tanpa kredensial URL/query/hash, dan memblokir host/IP lokal/privat untuk mencegah SSRF. Nama model divalidasi `/^[a-zA-Z0-9._:/-]+$/`.
   - Seluruh pesan error HTTP disanitasi agar API key tidak pernah muncul di UI.
2. **Privasi Metadata:**
   - Username Windows pada path disamarkan menjadi `<USER_PROFILE>\...` sebelum dikirim ke provider AI.
   - Inspeksi struktur folder hanya mengirim **nama subfolder** dan **rekap jumlah + total ukuran per ekstensi** (nama dokumen pribadi `.pdf`, `.docx`, `.xlsx`, `.jpg`, kode sumber, dll. tidak pernah dikirim).
   - Nama file spesifik hanya dikirim untuk installer/arsip besar (`> 50 MB`) di `Downloads` serta kandidat non-dokumen besar (`> 50 MB`: `.exe`, `.msi`, `.msix`, `.iso`, `.img`, `.zip`, `.rar`, `.7z`, `.cab`, `.log`, `.tmp`, `.bak`, `.dmp`) pada drive/folder non-pribadi yang diminta pengguna.
   - Folder sistem (`Windows`, `Program Files`, `ProgramData`, `System Volume Information`, `$Recycle.Bin`), `AppData`, dan folder/file kredensial/VCS (`.ssh`, `.aws`, `.gnupg`, `.kube`, `.docker`, `.git`, `.env*`, `.npmrc`, `*.key`, `*.pem`, `*.pfx`, `*.kdbx`, dll.) diblokir total.
3. **5 Alat Baca-Saja + Validasi *Ground Truth* Backend:**
   - `pindai_sampah_cleaner` -> `pindaiSemuaSampah`
   - `daftar_drive_lokal` -> `daftarDriveLokal`
   - `ringkasan_biang_kerok(driveRoot)` -> memakai cache pohon drive bila tersedia atau mode cepat berbatas waktu singkat.
   - `inspeksi_struktur_folder(targetPath, kedalamanMaks=2)` -> batas 1–2 level, 80 entri/folder & 150 entri total, anti-junction.
   - `ringkasan_ram_startup` -> `ambilSnapshotRam` (top 15 grup) + `daftarAplikasiStartup`.
   - Seluruh output rekomendasi (`rekomendasiCleaner`, `rekomendasiRecycleBin`, `saranStrukturFolder`) diverifikasi ulang terhadap data scan nyata dan policy guard sebelum dikirim ke UI.

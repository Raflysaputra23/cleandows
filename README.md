# Cleandows

Aplikasi desktop **Windows 10 / Windows 11** interaktif untuk membersihkan sampah sistem yang aman dihapus, memantau penumpuk kapasitas penyimpanan lintas drive, serta memantau penggunaan RAM dan aplikasi Startup dibangun dengan **Electron**, **React**, **TypeScript**, dan **Tailwind CSS**.

---

## Fitur Utama

### 1. Cleaner Aman
- **Area User & Area Sistem (Mode Admin):** Memindai dan membersihkan file sementara Windows/User, Recycle Bin, Thumbnail Cache, DirectX Shader Cache, laporan crash/dump WER, cache browser (Chrome, Edge, Brave, Opera, Firefox **hanya folder cache**, bukan cookies/login/bookmark), Windows Update Cache, Delivery Optimization, dan System Logs/Dumps.
- **Dev Cache (Opsional):** Mendeteksi cache tool developer (`npm`, `pip`, `yarn`, `pnpm`, `composer`, `gradle`, `nuget`, `VS Code`) secara *opt-in* (tidak pernah tercentang otomatis) lengkap dengan keterangan konsekuensinya.
- **Mode Normal & Mode Admin (UAC):** Kategori area sistem otomatis terkunci saat Mode Normal dan dapat dibuka dengan relaunch **Mode Admin** melalui prompt UAC Windows.

### 2. Detektif Storage
- **Pilihan Multi-Drive & Scan All:** Pindai satu drive, beberapa drive yang dicentang, atau seluruh drive lokal sekaligus dengan progress bar terpadu dan dukungan pembatalan kapan saja.
- **Biang Kerok Umum:** Merangkum file memori sistem besar (`hiberfil.sys`, `pagefile.sys`, `swapfile.sys`, `Windows\WinSxS`) secara baca-saja, Top 5 folder `AppData` terbesar (sesuai drive yang dipindai), serta installer/arsip besar (`> 50 MB`) di folder `Downloads`.
- **Peta Folder Terbesar:** Penelusuran pohon folder secara interaktif (*drill-down*) dengan tombol **Buka di Explorer** dan **Pindah ke Recycle Bin** khusus untuk file non-sistem yang aman.

### 3. Monitor RAM & Manajer Startup
- **Pemantauan RAM Langsung:** Menampilkan ringkasan kapasitas RAM total, terpakai, dan tersedia beserta daftar proses yang dikelompokkan per aplikasi.
- **Tutup Aplikasi Aman:** Mendukung penutupan halus dan tutup paksa untuk aplikasi non-sistem dengan verifikasi PID agar tidak salah menutup proses inti Windows maupun aplikasi Cleandows sendiri.
- **Manajer Startup:** Membaca entri startup Windows (`HKCU`/`HKLM Run`, `Run32`, folder Startup) dengan toggle aktif/nonaktif berbasis `StartupApproved`.

### 4. Pembersih Pintar (AI Agent - v2.0.0)
- **Asisten Chat Khusus Cleandows:** Dilengkapi tombol *quick prompts*, dukungan percakapan natural, dan *domain guardrail* khusus pembersihan serta penataan Windows.
- **BYOK Multi-Provider & Enkripsi DPAPI:** Mendukung **Google Gemini** dan **OpenAI-Compatible** (**OpenAI**, **Groq**, **OpenRouter**, serta endpoint HTTPS kustom). API key pribadi disimpan terenkripsi lokal memakai Electron `safeStorage` (DPAPI Windows).
- **Hybrid Offline + Online:** Seluruh fitur inti (`Cleaner`, `Detektif Storage`, `RAM & Startup`) tetap berjalan **100% offline**. Hanya **Pembersih Pintar** yang membutuhkan internet serta menampilkan pesan fallback ramah saat perangkat sedang offline.
- **Pemilih Sampah & Saran Struktur Folder (Baca-Saja):** AI memindai kondisi perangkat secara baca-saja, memvalidasi hasil terhadap guard keamanan Cleandows, lalu menampilkan daftar rekomendasi hapus vs jangan dihapus serta rencana struktur folder rapi. Eksekusi pembersihan tetap menunggu konfirmasi pengguna.

### 5. Antarmuka & Tema
- Mendukung tema **Gelap** (default) dan **Terang**, tipografi offline **Space Grotesk** + **Poppins**, serta ikon **Lucide**.

---

## Prinsip Keamanan
- **Bebas Sentuh Data Pribadi:** Tidak pernah menghapus file di `Documents`, `Desktop`, `Pictures`, `Videos`, `Music`, folder `OneDrive`, cookies/password/riwayat browser, maupun `Windows\Prefetch`.
- **Anti-NTFS Junction & Reparse Point:** Pemindaian dan penghapusan selalu memverifikasi tiap segmen path agar tidak menembus *junction* atau *symlink* ke folder di luar target.
- **Grace Period File Temp:** File sementara di `Temp` yang masih baru (`<= 5 menit` berdasarkan `mtime` maupun `birthtime`) tidak ikut dihapus agar aplikasi yang sedang berjalan tetap aman.
- **Tanpa Hapus Permanen di Detektif Storage:** Aksi penghapusan file di Detektif Storage hanya memindahkan item non-sistem ke **Recycle Bin**.
- **Isolasi Electron:** Renderer berjalan dengan `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, preload terisolasi dari modul Node.js, dan Content Security Policy (CSP) produksi.

---

## Prasyarat Sistem
- **OS:** Windows 10 / Windows 11 (64-bit)
- **Runtime Pengembangan:** Node.js v20+ atau v22+ beserta `npm`
- **PowerShell:** Windows PowerShell 5.1 (bawaan Windows)

---

## Batasan Sistem
- **Khusus Windows 10 / Windows 11 (64-bit):** Aplikasi ini **belum mendukung Linux maupun macOS** karena mengandalkan Windows PowerShell, API Win32, Registry `StartupApproved`, elevasi UAC, serta struktur path dan sistem berkas NTFS Windows.
- **Kebutuhan Mode Admin (UAC):** Pembersihan kategori Area Sistem (Windows Temp, Windows Update, Delivery Optimization, System Logs/Dumps), akses sebagian folder sistem terlindungi di Detektif Storage, penutupan aplikasi berelevasi, serta pengaturan startup `HKLM` memerlukan **Mode Admin**.
- **File Sedang Dipakai & Grace Period:** File atau cache yang sedang dikunci proses aktif (termasuk browser yang masih berjalan) serta file sementara di `Temp` yang berusia `<= 5 menit` otomatis dilewati demi stabilitas aplikasi yang sedang berjalan.
- **Konektivitas AI (Mode Hybrid):** Menu **Pembersih Pintar** membutuhkan koneksi internet dan API key pribadi (BYOK) dari pengguna; saat perangkat offline, hanya tab AI yang menunda permintaan sementara seluruh fitur utama tetap berjalan normal offline.
- **Target Packaging:** Perintah `npm run dist:dir` menghasilkan folder aplikasi portabel di `release/win-unpacked/Cleandows.exe` (`target: dir`) tanpa *code signing* sertifikat digital maupun installer NSIS bawaan.

---

## Instalasi & Penggunaan

```powershell
# 1. Clone repository
git clone <url-repo>
cd cleandows

# 2. Pasang dependensi
npm install

# 3. Jalankan dalam mode pengembangan
npm run dev
```

### Script Perintah Lainnya
- **`npm run typecheck`** — Memeriksa tipe TypeScript untuk renderer, shared, tests, dan main process.
- **`npm test`** — Menjalankan seluruh unit test dengan Vitest.
- **`npm run build`** — Mem-build bundle frontend (`dist/`) dan Electron (`dist-electron/`).
- **`npm run dist:dir`** — Mem-build dan mengemas aplikasi desktop Windows siap pakai ke `release/win-unpacked/Cleandows.exe`.

---

## Struktur Proyek
- `src/` — Antarmuka React + Tailwind CSS (`App.tsx`, halaman fitur, komponen UI)
- `electron/main/` — Layanan backend main process, jembatan PowerShell, penjaga keamanan path, dan handler IPC
- `electron/preload/` — Preload script aman yang mengekspor `window.cleandowsApi`
- `shared/` — Kontrak tipe TypeScript, daftar channel IPC (`channelIpc.ts`), dan utilitas format ukuran
- `tests/` — Suite unit test Vitest untuk seluruh modul backend dan IPC
- `scripts/` — Script build Electron (`build-electron.mjs`) termasuk pengecekan keamanan preload sandbox

---

## Lisensi
Hak cipta dilindungi undang-undang — **All Rights Reserved (Personal-Use Source-Available)**.

- Pengguna individu **diizinkan** meng-clone, mem-build, dan menjalankan aplikasi ini apa adanya hanya untuk penggunaan pribadi dan non-komersial di perangkat milik sendiri.
- **Dilarang keras** memodifikasi, mendistribusikan ulang, menjual, mem-rebrand, atau menggunakan kode sumber maupun binary aplikasi ini untuk tujuan komersial tanpa izin tertulis terlebih dahulu dari pemegang hak cipta (**M. Rafly Saputra**).

Ketentuan lengkap dapat dilihat pada berkas [LICENSE](./LICENSE).

---

**Author:** M. Rafly Saputra

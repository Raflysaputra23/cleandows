# Dokumen Desain — Cleandows

**Tanggal:** 19 Desember 2026  
**Pemilik & Pengguna Target:** M. Rafly Saputra (Full-stack Web Developer & mahasiswa)  
**Platform Target:** Windows 10 / Windows 11 (64-bit)  
**Status:** Disetujui (19 Desember 2026)

> **Catatan Penandaan:** Item tanpa label khusus berasal langsung dari keputusan dan kebutuhan pengguna. Item yang ditandai `[Keputusan Desain]` adalah keputusan teknis/perilaku yang ditetapkan oleh tim perancang agar spesifikasi lengkap dan siap diimplementasikan.

---

## 1. Identitas, Latar Belakang, & Tujuan

**Cleandows** adalah aplikasi desktop Windows interaktif *on-demand* untuk membersihkan sampah sistem yang aman dihapus, melacak penyebab penyimpanan Drive C membengkak, serta memantau penggunaan RAM dan aplikasi Startup secara aman—dengan pengalaman visual yang ringkas dan jelas seperti aplikasi pembersih di HP Android.

### Masalah yang Diselesaikan
Laptop Windows pribadi yang dipakai untuk kuliah, coding, dan menginstall berbagai aplikasi sering mengalami pembengkakan kapasitas Drive C secara diam-diam tanpa jelas penyebabnya, bahkan saat tidak melakukan aktivitas berat. Pembersih bawaan atau alat pihak ketiga yang agresif berisiko menghapus file pribadi, merusak sesi login browser, atau memodifikasi registry Windows secara tidak aman.

### Kriteria Sukses
1. Sekali **Scan**, Cleandows langsung menampilkan estimasi ruang sampah yang aman dibersihkan beserta rincian kategori, serta menyediakan **Detektif Storage** untuk memetakan folder/file terbesar penyebab Drive C penuh.
2. Proses pembersihan berjalan cepat, **0 insiden** hilangnya data pribadi, proyek kuliah/kerja, atau sesi login browser, dan melaporkan total kapasitas yang benar-benar berhasil dibebaskan.
3. Pengguna dapat memantau aplikasi yang paling boros RAM (dengan penutupan aplikasi yang aman) serta menonaktifkan/mengaktifkan kembali aplikasi Startup secara reversibel.
4. Aplikasi bersifat *on-demand*: saat jendela ditutup, seluruh proses berhenti total (**0 MB RAM** di latar belakang).

---

## 2. Goals, Non-Goals, & Anti-Goals

### Goals (Tujuan Utama)
- Aplikasi desktop mandiri interaktif yang dibuka hanya saat dibutuhkan.
- 4 pilar fitur utama:
  1. **Cleaner Aman** (area user + area sistem via Mode Admin).
  2. **Dev Cache** (deteksi otomatis cache developer tools, bersifat *opt-in* / tidak tercentang default).
  3. **Detektif Storage** (investigasi penyebab storage penuh & file besar non-sistem).
  4. **Monitor RAM & Startup** (pemantauan proses boros RAM + pengelola Startup reversibel).
- Alur wajib sebelum menghapus apa pun: **Scan → Preview ukuran & rincian → Konfirmasi**.
- Berjalan dalam **Mode Normal** secara default tanpa popup UAC, dengan tombol **Mode Admin** (relaunch UAC) saat pengguna ingin membersihkan area sistem Windows.
- Antarmuka berbahasa Indonesia yang modern dan bersih (tema gelap sebagai default + toggle tema terang `[Keputusan Desain]`).

### Non-Goals (Di Luar Cakupan v1)
- Tidak ada *background daemon*, ikon *system tray*, notifikasi otomatis, atau pembersihan terjadwal.
- Tidak ada fitur *"RAM Booster / Force Empty Working Set"* (karena di Windows justru menurunkan performa aplikasi yang harus memuat ulang memori).
- Tidak ada *Registry Cleaner* (manfaat di Windows modern nyaris nol, risiko merusak sistem tinggi).
- Tidak ada *uninstaller* aplikasi penuh atau pencari file duplikat lintas seluruh disk.
- Tidak menargetkan macOS atau Linux (khusus Windows 10/11 64-bit).
- 100% lokal/offline tanpa telemetri, akun cloud, atau *auto-updater*.

### Anti-Goals (Hal yang Wajib Dicegah — Kegagalan Fatal)
- Menyentuh atau menghapus file pribadi (`Documents`, `Desktop`, `Pictures`, `Videos`, `Music`, folder proyek/kuliah, atau menghapus otomatis isi `Downloads`).
- Menghapus cookies, password tersimpan, `localStorage`/`IndexedDB` sesi login, history, atau bookmarks browser.
- Menyediakan tombol **hapus permanen** di dalam fitur **Detektif Storage**.
- Mengizinkan penutupan proses kritis Windows atau proses milik akun sistem.
- Menyentuh `C:\Windows\System32`, `C:\Windows\WinSxS`, `C:\Program Files`, `C:\Program Files (x86)`, `C:\Windows\Prefetch`, atau menghapus folder `AppData` secara keseluruhan.

---

## 3. Lingkungan, Batasan Teknis, & Aturan Keamanan

### Lingkungan Terverifikasi di Laptop Pengguna
- **OS:** Windows 11 (`Microsoft Windows NT 10.0.26300.0`)
- **Runtime:** Node.js `v26.13.1`, npm `11.20.0`
- **Shell Sistem:** Windows PowerShell 5.1 bawaan

### Keamanan Arsitektur Electron (Wajib)
- Renderer dikonfigurasi ketat dengan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.
- Seluruh akses filesystem dan sistem Windows hanya berada di `main` process dan diekspos lewat daftar channel *allowlist* di `preload` (`contextBridge.exposeInMainWorld`).
- `ipcMain` tidak pernah menerima raw shell command atau path bebas yang bisa langsung dihapus permanen dari renderer.

### Jembatan PowerShell Aman (`jembatanWindows`)
Untuk operasi khas Windows yang tidak tersedia langsung di API standar Node.js (cek status Admin, ukuran/kosongkan Recycle Bin, kontrol layanan `wuauserv`, Delivery Optimization, info proses & RAM, serta Registry `StartupApproved`), seluruh panggilan wajib memakai:
```ts
execFile('powershell.exe', [
  '-NoProfile',
  '-NonInteractive',
  '-EncodedCommand',
  Buffer.from(script, 'utf16le').toString('base64'),
])
```
- Dilarang menyisipkan input pengguna atau path dinamis lewat interpolasi string shell mentah (gunakan parameter/variabel aman yang divalidasi di sisi Node.js).
- Seluruh output PowerShell dikembalikan sebagai JSON terstruktur (`ConvertTo-Json`) dengan batas kedalaman yang sesuai agar mudah diparse dan tahan error encoding.

### Penjaga Keamanan Path (`penjagaKeamananPath`)
- Penghapusan permanen di **Cleaner Aman** dan **Dev Cache** hanya menerima **ID kategori terdaftar** (`kategoriId`), lalu main process yang me-resolve path target asli (bukan path mentah dari renderer).
- Setiap operasi traversal dan penghapusan wajib memakai `path.resolve` dan `fs.promises.lstat`:
  - **Tolak symlink/junction/reparse point escape:** jangan pernah mengikuti symlink atau Windows directory junction keluar dari folder target (mencegah terhapusnya folder proyek/sistem tertaut).
  - Selalu pastikan path target berada di bawah root yang diharapkan dan bukan root drive (`C:\`), folder profil user langsung, atau folder terlarang (`Windows\System32`, `Program Files`, `Documents`, dll.).
- File yang sedang dikunci aplikasi lain (`EBUSY`, `EPERM`, `EACCES`) **tidak boleh menggagalkan seluruh proses**: file dilewati secara aman dan dicatat ke daftar `"dilewati (sedang dipakai)"`.

### Aturan Kode Global Pemilik Proyek
- **Komentar kode:** Jangan menulis komentar dalam bahasa Inggris. Berikan komentar hanya pada bagian penting menggunakan **bahasa Indonesia yang singkat dan mudah dipahami**.
- **Penamaan:** Gunakan campuran bahasa Indonesia dan Inggris yang jelas (contoh: `hitungUkuranFolder`, `bersihkanCacheAman`, `detektifStorage`).
- **Minimalis (YAGNI):** Utamakan helper/standard library yang sudah ada tanpa abstraksi atau fitur spekulatif di luar spesifikasi.

---

## 4. Pendekatan yang Dipertimbangkan

Sebelum memilih teknologi, dua alternatif lain dievaluasi dan dibandingkan:

1. **Opsi 1 — Python Desktop Native (`Python 3.14` + `CustomTkinter` + Win32 API):**
   - *Kelebihan:* Paling ringan di disk (hanya beberapa MB) dan RAM (~35–50 MB saat dibuka), serta memanggil Win32 API secara langsung lewat `ctypes`/`winreg`.
   - *Kekurangan:* Kebebasan layout, tabel interaktif, dan visual UI lebih terbatas dibanding teknologi web; memakai basis kode Python, bukan stack web harian pengguna.
2. **Opsi 2 — Node.js + Web UI via Microsoft Edge (`--app` mode):**
   - *Kelebihan:* UI web modern tanpa membundel Chromium baru.
   - *Kekurangan:* Menumpang proses Edge eksternal sehingga lifecycle penutupan aplikasi dan relaunch UAC Mode Admin lebih rapuh.
3. **Opsi 3 — Electron + React + TypeScript *(DIPILIH)*:**
   - *Kelebihan:* Memberikan kebebasan penuh membangun UI modern ala cleaner Android dengan React + Tailwind CSS, jendela desktop mandiri yang stabil (tutup jendela = 0 MB RAM), kontrol IPC yang terisolasi, serta codebase TypeScript/React yang sangat mudah dikembangkan sendiri oleh pengguna.
   - *Trade-off yang diterima:* Proyek dan bundle memakan ~300–450 MB di disk dan ~150–250 MB RAM **hanya selama jendela dibuka** (langsung 0 MB saat ditutup), serta memerlukan jembatan PowerShell (`jembatanWindows`) untuk beberapa operasi Registry/Win32 tertentu.

*(Catatan: Tauri/Rust dan C#/WPF tidak dipertimbangkan karena Rust/MSVC Build Tools dan .NET SDK belum terpasang di laptop pengguna; memasangnya akan memakan 2–8 GB storage Drive C.)*

---

## 5. Arsitektur & Spesifikasi 4 Pilar Fitur

### 5.1 Struktur Modul Utama
- `electron/main/`
  - `index.ts`: lifecycle Electron, single-instance lock, manajemen jendela (`1120×720`, minimum `920×620`, tutup jendela langsung `app.quit()`), handler IPC.
  - `modeAdmin.ts`: deteksi status Administrator dan alur relaunch elevasi UAC.
  - `jembatanWindows.ts`: eksekutor PowerShell `-EncodedCommand` dengan timeout dan parsing JSON.
  - `penjagaKeamananPath.ts`: validasi kategori, resolusi path aman, deteksi symlink/junction/reparse point, daftar proteksi path terlarang.
  - `scannerSampah.ts` & `pembersihSampah.ts`: mesin scan & bersih Cleaner Aman + Dev Cache dengan dukungan cancel (`AbortController`) dan progress callback.
  - `detektifStorage.ts`: pemindai pohon direktori paralel terkendali, kartu "Biang Kerok Umum", dan aksi aman (`showItemInFolder` / `trashItem`).
  - `monitorRamStartup.ts`: pembaca metrik RAM & pengelompokan proses aplikasi, proteksi tutup aplikasi, serta pembaca/penulis Registry `StartupApproved`.
- `electron/preload/index.ts`: bridge IPC minimal berbasis `contextBridge`.
- `src/`: antarmuka React + TypeScript + Tailwind CSS.

### 5.2 Mekanisme Mode Normal & Mode Admin (Relaunch UAC)
- Saat aplikasi dibuka pertama kali, Cleandows berjalan dalam **Mode Normal** tanpa popup UAC.
- Main process mengecek status elevasi saat startup menggunakan `[Security.Principal.WindowsPrincipal]::GetCurrent()` / `IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)`.
- Topbar menampilkan status `Mode Normal` atau `Mode Admin`:
  - Jika **Mode Normal**: tombol **"Aktifkan Mode Admin"** tersedia di topbar (dan pengingat di kategori sistem yang terkunci).
  - Saat diklik, main process menjalankan `Start-Process` dengan `-Verb RunAs` (mendukung mode dev `electron.exe` beserta argumen app path, maupun mode packaged `Cleandows.exe`).
  - **Penting untuk Single-Instance Lock:** Sebelum proses baru dimulai atau lewat flag argumen `--elevating` / pelepasan `app.releaseSingleInstanceLock()`, pastikan instance elevated yang baru tidak ditolak oleh lock instance lama; setelah peluncuran elevated berhasil tanpa pembatalan UAC, instance lama langsung `app.quit()`.
  - Jika pengguna menekan **Cancel/No** pada dialog UAC Windows (atau error `1223`), instance Mode Normal tetap aktif dan menampilkan pesan info singkat bahwa Mode Admin dibatalkan.

### 5.3 Pilar 1: Cleaner Aman (`scannerSampah` & `pembersihSampah`)
- **Aturan umum pembersihan folder:** Selalu hapus *isi* di dalam folder target, **jangan pernah** menghapus folder induknya (misalnya `%TEMP%` atau `SoftwareDistribution\Download` tetap ada dalam keadaan kosong).
- **Grace period file aktif `[Keputusan Desain]`:** Pada folder Temp (`%TEMP%` dan `C:\Windows\Temp`), lewati file yang dimodifikasi dalam **5 menit terakhir** agar tidak mengganggu proses instalasi atau aplikasi yang sedang berjalan.

#### A. Kategori Area User (Tersedia di Mode Normal & Mode Admin)
1. **File Sementara User:** `%TEMP%` / `%LOCALAPPDATA%\Temp` (sebagai perlindungan tambahan, selalu kecualikan direktori executable Cleandows yang sedang berjalan jika berada di bawah `%TEMP%`).
2. **Recycle Bin:** Hitung ukuran & jumlah item via `SHQueryRecycleBinW` (melalui `Add-Type` di PowerShell) atau `Shell.Application`; bersihkan via `Clear-RecycleBin -Force -ErrorAction SilentlyContinue`.
3. **Thumbnail & Icon Cache:** File `thumbcache_*.db` dan `iconcache_*.db` di `%LOCALAPPDATA%\Microsoft\Windows\Explorer` (file yang terkunci Explorer dilewati aman).
4. **DirectX Shader Cache:** Isi `%LOCALAPPDATA%\D3DSCache`.
5. **Crash Dumps & Laporan Error User:** Isi `%LOCALAPPDATA%\CrashDumps`, `%LOCALAPPDATA%\Microsoft\Windows\WER\ReportArchive`, dan `%LOCALAPPDATA%\Microsoft\Windows\WER\ReportQueue`.
6. **Cache Browser (HANYA Cache — NOL Cookies, Password, History, Session):**
   - Mendeteksi otomatis browser yang terpasang dan seluruh profilnya (`Default`, `Profile 1`, `Profile 2`, dll.):
     - **Google Chrome:** `%LOCALAPPDATA%\Google\Chrome\User Data\<Profil>\` → hanya subfolder `Cache\Cache_Data`, `Code Cache`, `GPUCache`, `GrShaderCache`, `ShaderCache`.
     - **Microsoft Edge:** `%LOCALAPPDATA%\Microsoft\Edge\User Data\<Profil>\` → subfolder cache Chromium yang sama.
     - **Brave / Opera / Vivaldi (jika ada):** pola subfolder cache Chromium yang sama pada direktori profil masing-masing.
     - **Mozilla Firefox (jika ada):** HANYA `%LOCALAPPDATA%\Mozilla\Firefox\Profiles\*\cache2\entries` (tidak pernah menyentuh `%APPDATA%\Mozilla\Firefox` tempat cookies/sesi login berada).
   - **Deteksi Browser Aktif:** Sebelum/saat scan dan konfirmasi, cek apakah proses browser terkait (`chrome.exe`, `msedge.exe`, `brave.exe`, `firefox.exe`, dll.) sedang berjalan. Tampilkan info ramah: *"Browser sedang terbuka — tutup browser terlebih dahulu agar seluruh cache dapat dibersihkan"* (Cleandows tidak pernah melakukan *force-kill* browser secara otomatis; file yang terkunci tetap dilewati aman).

#### B. Kategori Area Sistem (Terkunci di Mode Normal dengan badge `"Perlu Mode Admin"`; Aktif di Mode Admin)
1. **File Sementara Windows:** Isi `C:\Windows\Temp` (lewati file `< 5 menit` & file terkunci).
2. **Cache Windows Update:** Isi `C:\Windows\SoftwareDistribution\Download`.
   - Sebelum menghapus, hentikan sementara layanan `wuauserv` (`Stop-Service -Name wuauserv -Force`), bersihkan isi folder `Download`, lalu **wajib** jalankan kembali `Start-Service -Name wuauserv` di blok `finally` agar Windows Update tetap berfungsi normal.
3. **Delivery Optimization Cache:** Jalankan `Delete-DeliveryOptimizationCache -Force` (dengan fallback pembersihan aman folder cache terkait jika cmdlet tidak tersedia).
4. **Log & Error Sistem:** Isi `C:\ProgramData\Microsoft\Windows\WER\ReportArchive`, `ReportQueue`, dan `C:\Windows\Minidump`.
- *(Sengaja tidak disertakan `[Keputusan Desain]`: `C:\Windows\Prefetch` tidak dibersihkan karena ukurannya kecil dan menghapusnya memperlambat waktu buka aplikasi.)*

#### Alur UI Pilar 1 & Pilar 2
1. Pengguna menekan tombol **Scan Sampah** (dengan tombol **Batalkan** jika ingin berhenti di tengah jalan).
2. Hasil tampil dalam dua kelompok jelas: **Sampah Aman** (tercentang default untuk kategori yang aktif; kategori sistem tetap nonaktif di Mode Normal) dan **Dev Cache** (selalu *unchecked* secara default).
3. Setiap baris menampilkan nama kategori, badge status (`Aman`, `Perlu Mode Admin`, atau `Opsional`), deskripsi singkat apa yang dihapus, jumlah file, dan total ukuran. Baris bisa di-expand untuk melihat path target dan sampel file terbesar `[Keputusan Desain]`.
4. Klik **Bersihkan Terpilih** → muncul **Modal Konfirmasi** yang merangkum total ukuran yang akan dihapus permanen, daftar kategori terpilih, serta peringatan jika ada browser yang masih terbuka.
5. Setelah eksekusi selesai, tampil **Ringkasan Hasil**: total ukuran berhasil dibebaskan, jumlah file terhapus, jumlah file yang dilewati karena terkunci/sedang dipakai, dan kapasitas Drive C langsung diperbarui.

### 5.4 Pilar 2: Dev Cache (Opt-In Manual)
- Saat Scan, Cleandows mengecek apakah folder cache masing-masing tools benar-benar ada dan berukuran `> 0 B` (tools yang tidak ada tidak ditampilkan agar daftar tetap bersih).
- Seluruh item **tidak tercentang secara default** dan wajib menampilkan keterangan konsekuensi: *"Aman dihapus, namun paket perlu diunduh ulang saat instalasi berikutnya."*
- Target deteksi:
  1. **npm Cache:** `%LOCALAPPDATA%\npm-cache` dan `%APPDATA%\npm-cache`.
  2. **pip Cache:** `%LOCALAPPDATA%\pip\cache`.
  3. **Yarn Cache:** `%LOCALAPPDATA%\Yarn\Cache`.
  4. **pnpm Cache:** `%LOCALAPPDATA%\pnpm-cache` (Catatan keamanan: tidak menghapus folder `pnpm-store` mentah secara langsung; jika CLI `pnpm` tersedia, dapat menjalankan `pnpm store prune` sebagai opsi terpisah yang aman).
  5. **Composer Cache:** `%LOCALAPPDATA%\Composer` (hanya subfolder `cache` jika ada).
  6. **Gradle Cache:** `%USERPROFILE%\.gradle\caches`.
  7. **NuGet Cache:** `%LOCALAPPDATA%\NuGet\v3-cache`.
  8. **VS Code Cache:** `%APPDATA%\Code\Cache`, `CachedData`, `CachedExtensionVSIXs`, `GPUCache` (tidak pernah menyentuh `User\settings.json`, `User\globalStorage`, atau folder `.vscode\extensions`).

### 5.5 Pilar 3: Detektif Storage (`detektifStorage`)
Menjawab pertanyaan *"kenapa Drive C terasa penuh terus padahal tidak install apa-apa?"*.
- **Target Drive:** Default `C:\`, dengan dropdown pemilih drive lokal lain yang terpasang (misal `D:\`) `[Keputusan Desain]`.
- **Mesin Pemindai:** Traversal asinkron dengan `fs.promises.opendir` dan batas *concurrency* terkendali (misal 8–16 worker `[Keputusan Desain]`), mendukung progress streaming (folder yang sedang dipindai + ukuran terhitung sementara) dan tombol **Batalkan**.
- **Pencegahan Double-Counting & Loop:** Wajib mengabaikan *symbolic link*, *Windows junction*, dan *reparse point* (`dirent.isSymbolicLink()` + cek atribut reparse point pada directory seperti `C:\Documents and Settings` atau `C:\Users\...\Application Data`).

#### Dua Bagian Tampilan Detektif Storage
1. **Kartu "Biang Kerok Umum" (Ringkasan Cepat & Edukatif):**
   - **File Sistem Besar Windows (Baca-Saja):** `C:\hiberfil.sys` (file hibernasi), `C:\pagefile.sys` (memori virtual), `C:\swapfile.sys`, dan `C:\Windows\WinSxS` (komponen update Windows). Menampilkan ukuran masing-masing + penjelasan singkat mengapa ukurannya besar (tidak ada tombol hapus).
   - **Top 5 Folder Terbesar di AppData:** Menampilkan 5 subfolder terbesar gabungan di `%LOCALAPPDATA%` dan `%APPDATA%` (sumber paling sering storage "menghilang misterius" akibat sisa cache/data aplikasi seperti Docker, Android SDK, emulator, IDE, atau game launcher).
   - **Installer & Arsip Besar di Downloads:** File `.exe`, `.msi`, `.msix`, `.zip`, `.iso` di `%USERPROFILE%\Downloads` yang berukuran **`> 50 MB`** `[Keputusan Desain]`.
2. **Peta Folder Terbesar (Drill-down Explorer):**
   - Daftar folder dan file pada path aktif, diurutkan dari ukuran terbesar ke terkecil, lengkap dengan bar persentase dan breadcrumb navigasi (`C:\ > Users > ...`).
   - Klik folder untuk masuk ke dalamnya; folder yang tidak dapat dibaca karena izin ditolak ditandai jelas dengan ikon gembok **"Akses Ditolak / Perlu Mode Admin"** (tidak pernah ditampilkan seolah-olah berukuran `0 B`).

#### Aturan Aksi Aman di Detektif Storage (NOL Hapus Permanen)
- **Semua item:** hanya menyediakan tombol **"Buka di Explorer"** (`shell.showItemInFolder`).
- **Khusus file non-sistem aman** (contoh: file installer di `Downloads` atau file biasa di luar `C:\Windows`, `C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData`, dan bukan file root sistem seperti `hiberfil.sys`/`pagefile.sys`): boleh menyediakan tombol **"Pindah ke Recycle Bin"** (`shell.trashItem`) yang selalu didahului dialog konfirmasi.

### 5.6 Pilar 4: Monitor RAM & Startup (`monitorRamStartup`)

#### A. Monitor RAM
- Menampilkan total RAM fisik, RAM terpakai, RAM tersedia, dan persentase penggunaan, diperbarui otomatis **setiap 3 detik** hanya saat halaman RAM & Startup sedang aktif dan jendela tidak diminimize `[Keputusan Desain]`.
- **Daftar Aplikasi Pemakai RAM Terbesar:**
  - Data diambil dari Windows (`Get-Process` via `jembatanWindows` beserta `WorkingSet64`, `ProcessName`, `Id`, dan informasi pemilik/jalur executable bila dapat dibaca).
  - **Dikelompokkan per nama aplikasi** `[Keputusan Desain]` (contoh: `Google Chrome (14 proses) — 1.42 GB`) dan dapat di-expand untuk melihat masing-masing PID serta penggunaan memorinya.
  - Secara default menyembunyikan proses inti sistem; tersedia toggle **"Tampilkan proses sistem (baca saja)"**.
- **Proteksi Tutup Aplikasi:**
  - **Blocklist ketat** yang selalu menonaktifkan tombol tutup: `System`, `Idle`, `Registry`, `smss`, `csrss`, `wininit`, `services`, `lsass`, `svchost`, `winlogon`, `dwm`, `explorer`, `Memory Compression`, `SearchHost`, `StartMenuExperienceHost`, `ShellExperienceHost`, `MsMpEng`, `SecurityHealthService`, `audiodg`, `fontdrvhost`, `conhost`, `ctfmon`, serta proses Cleandows/Electron sendiri.
  - Menolak menutup proses yang berjalan di bawah akun `SYSTEM`, `LOCAL SERVICE`, atau `NETWORK SERVICE`.
  - Alur klik **Tutup Aplikasi**: tampil modal konfirmasi (*"Tutup aplikasi ini? Simpan pekerjaanmu dulu agar tidak hilang."*), lalu main process mencoba penutupan halus lewat `CloseMainWindow()` terlebih dahulu; hanya menawarkan opsi **"Tutup Paksa (Force)"** jika aplikasi masih aktif setelah jeda singkat (misal 3 detik) `[Keputusan Desain]`.

#### B. Manajer Startup (100% Reversibel & Sinkron dengan Task Manager)
- **Sumber yang dibaca:**
  - `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
  - Folder Startup User (`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup`)
  - `HKLM\Software\Microsoft\Windows\CurrentVersion\Run` dan `HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run` *(bisa dilihat di Mode Normal dengan label "Perlu Mode Admin", hanya bisa di-toggle di Mode Admin)*
  - Folder Startup All Users (`%ProgramData%\Microsoft\Windows\Start Menu\Programs\Startup`) *(hanya bisa di-toggle di Mode Admin)*
- **Mekanisme Toggle Resmi Windows (`StartupApproved`):**
  - Cleandows **tidak pernah menghapus** entri Startup dari Registry atau menghapus file shortcut dari folder Startup.
  - Status aktif/nonaktif dibaca dan ditulis ke key resmi Windows:
    - `HKCU\...\Explorer\StartupApproved\Run`
    - `HKCU\...\Explorer\StartupApproved\StartupFolder`
    - `HKLM\...\Explorer\StartupApproved\Run`
    - `HKLM\...\Explorer\StartupApproved\Run32`
    - `HKLM\...\Explorer\StartupApproved\StartupFolder`
  - Format nilai biner `REG_BINARY` (12 byte): byte pertama `0x02` (atau `0x06` pada sebagian entri) berarti **Aktif** (`Enabled`), sedangkan byte pertama `0x03` (diikuti 8-byte FILETIME nonaktif atau nol + padding) berarti **Nonaktif** (`Disabled`).
  - Dengan mekanisme ini, perubahan di Cleandows **100% reversibel** dan langsung sinkron dengan tab **Startup apps** di Windows Task Manager.

---

## 6. Sketsa Layout Antarmuka (UI)

```text
+---------------------------------------------------------------------------------+
|  [Cleandows]   Drive C: 182 GB terpakai / 476 GB (62%)    [Mode Normal] [Admin] |
+--------------------+------------------------------------------------------------+
|  NAVIGASI          |  HALAMAN AKTIF (Contoh: Cleaner)                           |
|                    |                                                            |
|  > Cleaner         |  +------------------------------------------------------+  |
|    Detektif Storage|  | Siap memindai sampah aman di laptopmu   [Scan Sampah]|  |
|    RAM & Startup   |  +------------------------------------------------------+  |
|                    |                                                            |
|                    |  SAMPAH AMAN (Tercentang Default)                          |
|                    |  [x] File Sementara User (%TEMP%)               1.24 GB v  |
|                    |  [x] Cache Browser (Chrome, Edge - hanya cache)   890 MB v |
|                    |  [x] Recycle Bin                                  420 MB   |
|                    |  [ ] Cache Windows Update (Perlu Mode Admin)       --      |
|                    |                                                            |
|                    |  DEV CACHE (Opsional - Centang Manual)                     |
|                    |  [ ] npm Cache                                    640 MB v |
|                    |  [ ] pip Cache                                    210 MB v |
|                    |                                                            |
|  ----------------  |  --------------------------------------------------------  |
|  Tema: [Gelap/Trg] |  Terpilih: 2.55 GB                    [Bersihkan Terpilih] |
+--------------------+------------------------------------------------------------+
```

### Halaman Detektif Storage & Halaman RAM & Startup
- **Detektif Storage:** Bagian atas menampilkan kartu ringkas *Biang Kerok Umum* (File Sistem Baca-Saja, Top 5 AppData, Installer di Downloads); bagian bawah menampilkan breadcrumb + daftar Peta Folder Terbesar dengan bar persentase dan tombol `Buka di Explorer` (serta `Pindah ke Recycle Bin` khusus file non-sistem yang aman).
- **RAM & Startup:** Bagian atas menampilkan kartu ringkasan RAM (Total / Terpakai / Tersedia + bar); bagian tengah memiliki dua sub-tab: **Aplikasi Berjalan (RAM)** (daftar terkelompok dengan tombol *Tutup*) dan **Aplikasi Startup** (daftar dengan *Switch* aktif/nonaktif).

---

## 7. Packaging & Cara Menjalankan

- **Mode Pengembangan:** `npm run dev` (menjalankan server Vite untuk UI React + main process Electron secara bersamaan). `[Keputusan Desain]`
- **Build Aplikasi Windows:** Skrip build menggunakan `electron-builder` dengan target **`dir` (unpacked folder `win-unpacked\Cleandows.exe` beserta file runtime-nya)**, bukan `portable` *single-file stub*. Alasannya: target `portable` mengekstrak ~300–450 MB ke folder `%TEMP%` setiap kali dibuka sehingga memperlambat startup, mengotori `%TEMP%`, dan merumitkan relaunch `process.execPath` saat Mode Admin. Folder hasil build `dir` bisa langsung dijalankan atau dibuatkan shortcut di Desktop / Start Menu. `[Keputusan Desain]`
- Catatan khusus Mode Admin di mode dev vs packaged: mekanisme relaunch `Start-Process -Verb RunAs` harus mendeteksi `app.isPackaged`—pada mode packaged (`dir`) langsung meluncurkan `process.execPath` (`Cleandows.exe`), sedangkan pada mode dev meluncurkan `process.execPath` dengan argumen direktori app (`app.getAppPath()`). `[Keputusan Desain]`

---

## 8. Strategi Pengujian & Verifikasi

### Automated Tests (Vitest)
Seluruh unit test wajib dijalankan pada direktori fixture sementara (`os.tmpdir()`), **tidak pernah** menyentuh file asli pengguna atau Registry asli Windows:
- **`penjagaKeamananPath`:** verifikasi penolakan path terlarang (`C:\`, `System32`, `Documents`), penolakan *symlink/junction escape*, dan validasi ID kategori.
- **`scannerSampah` & `pembersihSampah`:** verifikasi grace period 5 menit pada file Temp, penghapusan *isi* folder tanpa menghapus folder induk, perlindungan file cookies/login/history browser di fixture profil Chromium & Firefox, serta pencatatan file terkunci sebagai `dilewati`.
- **`detektifStorage`:** verifikasi akurasi ukuran pohon folder, pengabaian symlink/junction agar tidak *double-count*, deteksi file installer `> 50 MB` di fixture Downloads, dan penolakan hapus permanen.
- **`monitorRamStartup`:** verifikasi pengelompokan proses per aplikasi, blocklist proses kritis Windows, dan encoder/decoder byte `StartupApproved` (`0x02` aktif vs `0x03` nonaktif).

### Checklist Verifikasi Manual di Windows 11
1. Jalankan di **Mode Normal**: scan Cleaner, pastikan kategori sistem terkunci `"Perlu Mode Admin"`, bersihkan cache browser saat browser tertutup & pastikan sesi login akun Google/GitHub tetap utuh.
2. Klik **Aktifkan Mode Admin** lalu **Cancel** di UAC: pastikan aplikasi Mode Normal tetap berjalan mulus dengan notifikasi batal.
3. Klik **Aktifkan Mode Admin** lalu **Yes** di UAC: pastikan instance lama menutup bersih, instance baru berstatus `Mode Admin`, dan kategori sistem (seperti `C:\Windows\Temp` & Windows Update Cache) bisa dipindai dan dibersihkan (serta layanan `wuauserv` kembali berjalan sesudahnya).
4. Uji **Detektif Storage** pada `C:\`: pastikan progress berjalan lancar, tombol Batalkan berfungsi, folder sistem yang terproteksi tampil sebagai `"Akses Ditolak"`, dan hasil di `C:\Users` tidak membengkak palsu karena junction.
5. Uji **Monitor RAM & Startup**: tutup satu aplikasi ringan (misal Notepad) lewat tombol Tutup, dan toggle salah satu entri Startup lalu cek langsung kesinkronannya di **Task Manager → Startup apps** (kemudian kembalikan ke kondisi semula).
6. Tutup jendela Cleandows dan pastikan di Task Manager **0 proses Cleandows** tersisa di background.

---

## 9. Keputusan yang Diserahkan ke Builder

Detail implementasi berikut diserahkan kepada builder saat menyusun rencana kerja (`writing-plans`) dan kode:
- Pemilihan palet warna spesifik, tipografi, dan ikon (`lucide-react`).
- Setup detail tooling proyek (`Vite` + `Electron` + `TypeScript` + `Tailwind CSS` + `Vitest` + `electron-builder`).
- Penyetelan angka batas *concurrency* optimal untuk pemindaian `detektifStorage` serta interval *throttling* event progress IPC agar UI tetap responsif.
- Pemetaan pesan error sistem (`EBUSY`, `EACCES`, error PowerShell) menjadi pesan bahasa Indonesia yang ramah pengguna.

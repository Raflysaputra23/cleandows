# Desain Fitur Multi-Drive Detektif Storage

Tanggal: 2026-12-19
Status: Disetujui oleh pengguna (M. Rafly Saputra)

## Tujuan
Menambahkan dukungan pemilihan satu, beberapa, atau seluruh drive lokal (`Scan All`) menggunakan checkbox pada fitur **Detektif Storage**, dengan tampilan hasil gabungan dalam 1 tampilan (Opsi 1) tanpa mengubah atau merusak alur logika sistem yang sudah berjalan normal.

## Pendekatan yang Dipilih vs Ditinggalkan
- **Dipilih — Orkestrasi di Main Process:** IPC `detektif:scan` menerima `string | string[]`, memvalidasi & menduplikasi-cek seluruh drive root di `registerIpc.ts`, lalu `pindaiMultiDriveStorage` di `electron/main/detektifStorage.ts` memindai drive secara berurutan dalam satu `AbortController`. Pendekatan ini menjamin pembatalan atomik, bobot progress bar gabungan 0-100%, pencegahan *disk thrashing*, dan kemudahan uji otomatis di Vitest.
- **Ditinggalkan — Loop di Frontend:** Memanggil IPC berulang kali dari React lalu menggabungkan state di frontend rentan terhadap *race condition* pembatalan dan sulit diuji pada test suite backend.

## Desain UI Checkbox Multi-Drive & Hasil Gabungan (Opsi 1)
1. **Pemilih Drive:** Dropdown tunggal diganti dengan grid kartu checkbox drive lokal yang menampilkan kapasitas terpakai/total, persentase, dan ruang bebas per drive, dilengkapi tombol cepat **Pilih Semua / Hapus Pilihan** serta tombol **Pindai** berlabel dinamis (`Pindai Drive` / `Pindai X Drive` / `Pindai Semua Drive`).
2. **Eksekusi Berurutan & Progress Gabungan:** Drive terpilih dipindai satu per satu dengan bobot persen proporsional terhadap kapasitas terpakai (lantai minimal 5% per drive, monotonik 0-100%), akumulasi byte berkelanjutan, dan label tahap `[Drive i/N - X:\] ...`.
3. **Single-Drive Compatibility:** Jika hanya 1 drive dipilih, format hasil dan `onProgress` tetap 100% identik dengan implementasi sebelumnya.
4. **Multi-Drive Gabungan (Opsi 1):**
   - **Peta Folder Terbesar:** Root virtual `Semua Drive Terpilih (C:, D:)` berisi anak langsung tiap drive root terurut descending, dapat di-*drill-down* seperti biasa.
   - **Biang Kerok Umum:** File sistem hanya menampilkan item yang tersedia atau terkunci akses; Top 5 AppData dan Installer Downloads (> 50 MB) digabung, dideduplikasi, dan diurutkan descending.

## Aturan Keamanan Lintas-Drive & Pembatalan
- Proteksi lintas-drive tetap ketat: `AppData` dan `Downloads` hanya dipindai apabila drive tempat folder tersebut berada termasuk dalam daftar drive yang dipilih. Jika tidak terpilih, catatan `appDataDiDriveLain` / `downloadsDiDriveLain` ditampilkan.
- Pembatalan (`app:batalkanOperasi('detektif')`) menghentikan pemindaian drive aktif, mencegah pemindaian drive berikutnya, dan mengembalikan hasil parsial dengan `dibatalkan: true`.
- Guard keamanan path `bukaItemDiExplorer` dan `pindahItemKeRecycleBin` tetap berlaku tanpa opsi hapus permanen.

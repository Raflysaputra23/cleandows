# Desain: Pemindai Virus

## Tujuan

Menu baru untuk memindai virus, malware, dan ransomware memakai Microsoft Defender bawaan Windows. Pengguna melihat status perlindungan, menjalankan scan, membatalkannya, dan menangani ancaman setelah konfirmasi.

## Bukan tujuan

Mesin deteksi sendiri, perlindungan real-time, dekripsi file korban ransomware, perubahan pengaturan atau pengecualian Defender, pemulihan karantina, dan penanganan ancaman oleh asisten AI.

## Pendekatan

| Opsi | Keputusan |
|---|---|
| Microsoft Defender | **Dipilih.** Tanpa unduhan tambahan, database dirawat Microsoft, tetap jalan offline. |
| Defender + heuristik kecurigaan | Ditolak untuk sekarang karena bisa salah tuduh. |
| ClamAV dibundel | Ditolak: ukuran aplikasi, perawatan database, dan lisensi GPL. |

## Hasil uji kelayakan (Windows 11, Mode Normal, 24 Des 2026)

- Scan folder lewat `MpCmdRun.exe` berjalan tanpa admin.
- `MpCmdRun -Scan -Cancel` gagal dengan `0x80070005` tanpa admin. Karena itu perintah ini tidak dipakai.
- Menghentikan proses `MpCmdRun` membatalkan scan cepat maupun scan folder. Log Defender mencatat event 1002 dan beban `MsMpEng` kembali ke 0.

## Aturan

- Kode keluar 0 berarti bersih atau sudah ditangani; 2 berarti ancaman tersisa atau scan gagal. Hasil selalu dicocokkan dengan daftar ancaman Defender.
- Status `bersih` hanya diberikan jika kode keluar 0, Defender mencetak tanda selesai (`found no threats.` untuk folder, `Scan finished.` untuk cepat/penuh), daftar ancaman terbaca, tidak ada ancaman aktif, dan tidak ada deteksi baru. Keraguan apa pun menghasilkan `gagal`.
- Ancaman yang diizinkan, gagal ditangani, atau statusnya tidak jelas menghasilkan `perlu-diperiksa` selama filenya belum terbukti hilang.
- Lokasi `MpCmdRun.exe` dibaca dari registry HKLM, bukan variabel lingkungan. PowerShell hanya memuat modul bawaan Windows.
- Pengecualian Defender ditampilkan dalam Mode Admin. Windows menyembunyikannya dalam Mode Normal, jadi halaman hanya memberi peringatan.
- Penghapusan dan karantina hanya dilakukan Defender. `Remove-MpThreat` berlaku untuk semua ancaman aktif, butuh Mode Admin, dan harus dikonfirmasi pengguna. Jika ada ancaman atau lokasi yang belum dilihat pengguna, tidak ada yang ditangani dan konfirmasi diminta ulang.
- Defender tetap boleh mengarantina otomatis sesuai pengaturan Windows. `-DisableRemediation` tidak dipakai agar temuan tetap tercatat di riwayat.
- Folder dipilih lewat dialog di proses utama; renderer tidak mengirim path. Path jaringan (termasuk drive yang dipetakan), symlink, dan junction ditolak.
- Hanya satu operasi virus (scan, perbarui, tangani) yang berjalan pada satu waktu. Operasi kedua ditolak agar scan panjang tidak terputus tanpa sengaja.

## Integrasi asisten AI

- Alat `status_pemindai_virus` (baca-saja) dan `jalankan_scan_virus` (`cepat`, `folder`, `penuh`) memakai kunci dan status operasi yang sama dengan menu Pemindai Virus.
- Scan cepat dan folder ditunggu sampai selesai dan ikut batal bersama chat. Scan penuh berjalan di latar belakang dan dipantau di menu Pemindai Virus.
- Kode hanya mengizinkan scan bila pesan pengguna membahas virus, maksimal satu scan per pesan. Tanpa tool calling, scan hanya berjalan untuk perintah yang jelas, bukan pertanyaan.
- AI tidak dapat menangani ancaman. Lokasi file dan isi daftar pengecualian tidak dikirim ke penyedia AI.
- Kartu hasil di chat memakai data asli Defender dan tetap tampil walau jawaban AI gagal.

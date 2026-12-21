# JagaLamar v1.2.0

Dirilis 21 Desember 2026.

Rilis ini membuat laporan akhir lebih ringkas dan terurut, menampilkan ringkasannya langsung di Ruang Kendali, serta membuka laporan Excel dan Word dari antarmuka. Versi paket naik ke 1.2.0.

## Yang baru ditambahkan

### Laporan ringkas berurutan

- Laporan harian kini disusun menurut prioritas: **Lolos kriteria / terkirim**, **Perlu ditinjau**, lalu **Ditolak berskor cukup tinggi**.
- Setiap kandidat memuat judul lowongan, perusahaan, gaji, status, skor, alasan singkat, dan tautan lowongan.
- Kandidat yang ditolak di bawah ambang `max(minScore, 3)` tidak ditampilkan agar laporan tetap fokus. Maksimal delapan kandidat berstatus ditolak berskor cukup tinggi ditampilkan.
- Ringkasan tersedia sebagai `reports/YYYY-MM-DD.md` dan `reports/summary-YYYY-MM-DD.json`. Rincian lengkap tetap disimpan di `reports/laporan-lengkap-YYYY-MM-DD.md`, Excel, dan Word.

### Tampilan Laporan di Ruang Kendali

- Tab **Laporan** menampilkan kartu ringkasan per tanggal, statistik sesi, dan kandidat sesuai urutan prioritas.
- Tombol **Buka Excel** dan **Buka Word** membuka berkas laporan di aplikasi desktop default melalui layanan Host `desktopFiles.open`.
- Tombol **Lihat teks Markdown** menampilkan versi ringkas teks tanpa menjadikan Markdown mentah sebagai tampilan utama.

### Ringkasan untuk agen

- `jagalamar_reports action=summary` mengembalikan ringkasan terstruktur yang siap disampaikan kepada pengguna.
- Prompt jadwal harian dan panduan Job-Hunting-Agent meminta agen menyampaikan ringkasan singkat setelah proses selesai, bukan log mentah atau laporan panjang.
- README memakai tangkapan layar terbaru untuk Ringkasan, Profil & Surat, Kriteria Lowongan, dan Laporan. Data pribadi pada contoh Profil & Surat disamarkan. Bagian akhir README memuat tautan dukungan Trakteer.

## Bug yang diperbaiki

- **Laporan terlalu panjang dan sulit dipindai.** Sebelumnya laporan Markdown memuat semua kandidat ditolak, rincian berulang, dan data proses yang tidak penting bagi pengguna. Kini laporan utama hanya menampilkan kandidat penting dalam urutan prioritas.
- **Excel dan Word tidak dapat dibuka dari antarmuka.** Sebelumnya tab Laporan hanya menampilkan Markdown dan menyuruh pengguna membuka berkas melalui agen. Kini tombol **Buka Excel** dan **Buka Word** tersedia langsung di tab Laporan.
- **Agen harus membaca laporan panjang untuk menyampaikan hasil.** `jagalamar_reports action=summary` menyediakan ringkasan pendek yang siap dipakai.

## Verifikasi

- 57 tes Python dan 22 tes JavaScript lulus.
- `npm run check` lulus.
- Tombol Buka Excel dan Buka Word sudah diuji pada laporan 21 Desember 2026 dan membuka berkas di aplikasi desktop.
- Ringkasan uji 21 Desember 2026 menyusut dari 42.607 karakter menjadi 4.419 karakter tanpa menghilangkan tautan lowongan.

# JagaLamar v1.1.0

Dirilis 20 Desember 2026. Versi paket tetap 1.1.0.

Rilis ini mengubah cara JagaLamar memilih lowongan. Keputusan diambil setelah halaman detail dibaca, laporan menjelaskan alasan seleksi, dan mode penjalanan dikunci untuk jadwal maupun tombol aksi.

## Yang baru ditambahkan

### Penilaian lowongan dari halaman detail

- JagaLamar membuka halaman detail sebelum memilih kandidat. Deskripsi, judul, kategori, keterampilan profil, dan gaji menjadi bukti.
- Setiap kandidat mendapat keputusan **Direkomendasikan**, **Perlu ditinjau**, atau **Tidak memenuhi syarat** beserta alasan dan kutipan bukti.
- Deskripsi yang kosong, terlalu pendek, atau gagal dibaca masuk **Perlu ditinjau** dan tidak dikirim otomatis.
- Bukti diambil dari isi lowongan. Baris pembuka yang hanya mengulang judul tidak dihitung.
- Detail yang sudah dibaca disimpan di `details/<job_id>.json` untuk laporan.

### Laporan seleksi yang lengkap

- Setiap sesi preview, dry-run, dan apply menulis `runs/<run_id>.json`.
- Laporan harian Markdown, Excel, dan Word kini dibuat juga ketika belum ada lamaran terkirim.
- Laporan memuat jumlah kartu yang dibaca, lowongan unik, duplikat, halaman detail, keputusan, alasan, kriteria yang dipakai, dan sebaran lokasi di luar area.
- Laporan lamaran terkirim memuat data posisi, perusahaan, gaji, alasan seleksi, pertanyaan, jawaban, profil perusahaan, tautan, dan deskripsi lengkap.

### Mode penjalanan terkunci

- Kartu **Mode penjalanan** di Ringkasan memiliki tiga pilihan: **Hanya mencari**, **Minta tinjauan**, dan **Langsung apply**.
- Memilih mode langsung menyimpan dan menguncinya di `run-mode.json`. Mode yang sama dipakai oleh jadwal otomatis dan tombol aksi.
- Sebelum ada mode yang dipilih, proses non-login ditolak. Mode berbeda juga ditolak.
- Peralihan ke **Langsung apply** meminta konfirmasi tambahan. Menjalankan mode terkunci tetap meminta konfirmasi sebelum Chrome dibuka.
- Perubahan mode dari halaman lain ditolak bila mode sudah berubah lebih dulu.
- Agen dapat memeriksa `plugin.runMode` dari `jagalamar_status` dan mengubah mode melalui `jagalamar_control action=mode` dengan `confirm: true`.
- Prompt jadwal harian membaca mode terkunci dari status, bukan selalu memanggil `apply`.

### Kriteria lebih fleksibel, tetap punya bukti

- Lowongan tidak lagi wajib memuat satu frasa persis di deskripsi. Cukup dua sinyal bukti berbeda dari deskripsi, judul, kategori, dan keterampilan profil, atau dua kata kunci peran berbeda di deskripsi.
- Frasa peran seperti `backend developer` mengenali `backend engineer`.
- Pilihan lokasi seperti `Kabupaten Bogor` mengenali label `Bogor, Jawa Barat`. `Kelapa Nunggal` mengenali `Klapanunggal`.
- Pencarian membaca hingga lima halaman per kata kunci selama antrean kandidat belum penuh.

### Ruang Kendali yang lebih ringkas

- Navigasi tab berbentuk pil, kartu lebih lapang, dan aksi utama berada di atas.
- Panduan rinci dilipat di balik baris ringkas; petunjuk singkat tetap tampil di setiap isian.
- Tombol dan dialog mengikuti mode yang terkunci.

## Bug yang diperbaiki

- **Login manual JobStreet diberi waktu cukup.** Jendela Chrome kini terlihat dan menunggu sampai halaman profil terdeteksi, paling lama 10 menit. Sebelumnya jendela hanya diperiksa sekali setelah 4 detik lalu ditutup.
- **Kriteria bukti yang terlalu kaku tidak lagi menolak lowongan relevan.** Sebelumnya satu kata kunci harus muncul persis di deskripsi. Uji preview 20 Des 2026 menunjukkan 5 kandidat direkomendasikan dari 16 halaman detail, naik dari 0 dari 10 halaman detail sebelum perbaikan.
- **Pencocokan wilayah tidak salah menahan lowongan.** Label kota untuk wilayah yang diterima dan variasi ejaan distrik kini dikenali.
- **Pembaca gaji menangani rentang dengan satuan campuran.** Batas bawah yang dipakai, bukan satuan dari angka kedua.
- **Kandidat tidak lagi dibuang oleh `minScore` kartu sebelum halaman detail dibuka.** Kartu hanya menjadi antrean pemeriksaan.
- **Kegagalan login tidak lagi menulis alamat OAuth lengkap ke laporan.**

## Verifikasi

- 56 tes Python dan 21 tes JavaScript lulus.
- `npm run check` lulus.
- Uji preview live: 1.158 kartu, 531 lowongan unik, 16 halaman detail, 5 direkomendasikan, 0 dikirim karena mode preview.

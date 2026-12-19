# Peta pengembangan JagaLamar

Versi plugin dibekukan pada **1.0.0** sampai pemilik meminta perubahannya. Isi peta ini mengikuti keadaan yang diperiksa di repositori dan profil desktop pengembang.

## Selesai pada rilis lokal mandiri

- [x] Mesin pelaksana ada di dalam paket `runtime/engine/`: pencarian lowongan, penilaian kriteria, pengisian formulir, pengiriman dengan batas, ringkasan harian, laporan Excel/Word, pemeriksaan bukti, dan laporan kegagalan.
- [x] Tidak ada ketergantungan kode atau data runtime pada `jobstreet-auto`, berkas statusnya, folder `.blade`, atau jadwal Windows lama. Pemeriksaan itu hanya tersisa di tes mode mesin tiruan lama dan tidak dipakai pemasangan biasa.
- [x] Semua data pengguna berada di folder data plugin. Paket hanya membawa konfigurasi umum, templat generik kosong, dan profil kosong.
- [x] Enam tool lama dipertahankan dan `jagalamar_setup` ditambahkan untuk profil, varian surat, serta aturan judul. Semuanya memakai layanan inti yang sama dengan Ruang Kendali.
- [x] Tab Profil & Surat: sunting profil, isi surat utama dan hingga delapan varian, tambah aturan kata kunci judul, tinjau, simpan atomik dengan cadangan dan riwayat, tolak revisi basi.
- [x] `npm run setup` membuat lingkungan Python terisolasi, memasang Playwright, python-docx, openpyxl, dan Chromium. Login JobStreet tetap manual.
- [x] Jam jalan otomatis harian dapat diatur dari Ringkasan atau `jagalamar_schedule`; jadwal berulang yang ada dibaca dan diperbarui menjadi jadwal harian pilihan pengguna.
- [x] Nilai kecocokan umum 0–10 memakai kata kunci pengguna dan nilai bawaan baru 5; validasi batas minimum/maksimal dan perilaku batas 0 diuji.
- [x] Teks halaman, README, keamanan, arsitektur, dan changelog menjelaskan bahwa Bladebro dan DonSeTch adalah alat MCP opsional di luar mesin.
- [x] Tes JavaScript mencakup status mandiri, pengaturan, validasi dan penyimpanan profil/surat, penolakan tinjauan basi, ketiadaan data pribadi dalam defaults, serta regresi tool, HTTP, dan mesin tiruan.
- [x] Dua puluh satu tes Python mesin asli memakai browser tiruan: gate fail-safe, jeda saat berjalan, batas percobaan uji tanpa kirim, larangan menekan kirim, renderer surat, scoring, laporan Excel/Word, dan verifikasi situs tiruan.
- [x] Diverifikasi langsung di profil desktop DSH: plugin dimuat ulang, `jagalamar_status` melaporkan `embedded: true`, folder data lokal hanya berisi default generik, tidak ada lamaran nyata atau proses browser.

## Pekerjaan berikutnya

- [ ] Uji pemasangan bersih di komputer/profil baru setelah paket dipublikasikan atau disediakan sebagai arsip rilis.
- [ ] Uji browser nyata untuk alur mode pratinjau, uji tanpa kirim, dan pemeriksaan bukti memakai akun JobStreet pemilik setelah izin eksplisit. Ini belum dijalankan pada revisi mandiri.
- [ ] Jalur UI untuk memicu pembacaan model langsung dari tombol atau unggah CV. Saat ini agen membaca CV melalui percakapan DSH lalu menyimpan draf dengan `jagalamar_setup`; halaman menyunting draf tersebut.
- [ ] Dukungan resmi macOS/Linux dan pemilihan browser terkelola bila Chrome sistem tidak tersedia di luar Windows.
- [ ] Filter bentuk pekerjaan, cara kerja, wilayah dikecualikan, beberapa kota, riwayat aktivitas, dan pemulihan pengaturan dari halaman.
- [ ] Publikasi npm/GitHub dan pembaruan versi menunggu persetujuan serta instruksi eksplisit pemilik.

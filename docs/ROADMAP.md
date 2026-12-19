# Peta pengembangan JagaLamar

Peta ini mengikuti rancangan internal versi 1.4 dan whitepaper publik versi 1.2. Isinya hanya keadaan yang sudah diperiksa di repositori dan profil pengembang. Versi plugin dibekukan pada **1.0.0** sampai pemilik meminta perubahannya.

## 0 · Konsep dan nama · selesai

- Plugin: **JagaLamar**. Panduan: **Job-Hunting-Agent** dengan identifier runtime DSH `job-hunting-agent`.
- Aplikasi pelaksana: `jobstreet-auto` yang sudah ada di komputer pemilik.
- Pembagian peran: pemilik memberi izin, panduan menjaga aturan dan bukti, aplikasi menjalankan pekerjaan.
- Rancangan internal dan whitepaper publik disimpan di samping repositori oleh pemilik, bukan di paket npm plugin.

## 1 · Fondasi layanan · selesai

- [x] Plugin dapat dipasang di DeepSeek Harness dengan nama paket `dsh-jagalamar`, metadata berbahasa Indonesia, dan ikon sendiri.
- [x] Panduan didaftarkan sebagai skill runtime dengan identifier `job-hunting-agent` dan nama tampilan Job-Hunting-Agent.
- [x] `jagalamar_status` membaca status pelamaran otomatis, otomasi lama, jadwal Windows, program berjalan, jumlah terkirim hari ini, sisa batas harian, dan laporan terbaru.
- [x] Status plugin yang baru, hilang, atau rusak dianggap dijeda. Tidak ada berkas status yang dibuat diam-diam agar terlihat aktif.
- [x] `jagalamar_control` dapat menjeda langsung. Aktif kembali memerlukan `confirm: true` dan ditolak sampai otomasi lama berhenti sepenuhnya.
- [x] `jagalamar_settings` menyediakan get, plan, dan apply untuk pengaturan yang didukung. Apply memerlukan konfirmasi, menulis atomik, membuat cadangan dan riwayat, serta tidak pernah mengaktifkan pelamaran otomatis.
- [x] `jagalamar_run` menyediakan mode pratinjau kandidat, uji formulir tanpa kirim, dan kirim nyata melalui penghubung Python dengan daftar mode yang diizinkan.
- [x] Batas maksimal dan target minimum mempunyai arti berbeda. Batas maksimal tidak boleh dilewati; target minimum hanya patokan laporan. Batas yang diizinkan plugin saat ini 5 lamaran per hari.
- [x] Otomasi lama tidak diubah plugin dan harus berhenti penuh sebelum proses baru dijalankan.
- [x] Tes memakai aplikasi tiruan, tanpa pengiriman nyata, dengan data identitas sintetis.
- [x] Jadwal otomatis DSH untuk tugas harian pengganti sudah dibuat; jadwal Windows lama tetap dimatikan.

## 2 · Kendali terjaga dan laporan · selesai

- [x] Jeda saat proses berjalan diperiksa di titik aman aplikasi. Penghubung menghentikan proses di titik aman dan melaporkan `stoppedByPause`; bila batas waktu 45 detik habis, program beserta turunannya dihentikan paksa dan dilaporkan `forcedStop` tanpa mengklaim nol lamaran terkirim.
- [x] `jagalamar_reports` mendaftar berkas Markdown, Excel, dan Word lokal berdasarkan tanggal, jenis, dan ukuran, serta membaca ringkasan Markdown terbaru atau bertanggal. Berkas biner dibuka melalui tool present/document.
- [x] `jagalamar_verify` memeriksa bukti di situs tanpa mengirim. Wajib konfirmasi, status aktif, tanpa proses berjalan, dan otomasi lama sudah berhenti.
- [ ] `jagalamar_feedback`: membaca catatan umpan balik dan mengusulkan perubahan kriteria tanpa menerapkannya.
- [ ] Pemulihan pengaturan dari cadangan melalui draf dan tinjauan; tidak pernah memulihkan diam-diam.
- [ ] Pemeriksaan awal jadwal Windows pada salinan data contoh dan diagnostik untuk pemilik.

## 3 · Ruang Kendali 1.0.0 · berjalan secara lokal

- [x] Halaman bawaan DSH di sidebar melalui `main` dan `sidebar.panellist`, memakai token tema dan layanan bahasa DSH. Tidak memakai iframe atau menyalin paket klien Harness.
- [x] Empat tab berurutan: **Ringkasan**, **Kriteria Lowongan**, **Batas Harian**, **Laporan**. Seluruh teks halaman berbahasa Indonesia sehari-hari.
- [x] Ringkasan menampilkan keadaan aktif atau dijeda, alasan, pengiriman hari ini, batas maksimal, target minimum, sisa hari ini, batas tertinggi yang diizinkan, proses berjalan, otomasi lama, jadwal DSH, dan laporan terbaru.
- [x] Kriteria Lowongan dikelompokkan: Lowongan yang dicari (kata kunci, kota awal, lokasi diterima), Gaji (gaji diharapkan, gaji minimum tercantum), dan Penilaian kecocokan (nilai minimum). Setiap isian memiliki label umum, penjelasan, dan contoh.
- [x] Batas Harian menaruh penjelasan “Beda antara batas maksimal dan target minimum” sebelum kedua isian. Tombol − dan + serta ketikan angka memakai rentang yang jelas. Nilai target mengikuti batas maksimal bila batas diturunkan.
- [x] Pilihan kata kunci dan lokasi memakai tombol berlabel dengan tombol hapus bernomor aksesibel, bukan kontrol bergambar tanpa nama.
- [x] Fitur yang belum didukung aplikasi tidak dibuat sebagai tombol. Halaman menyebut batas kemampuan di bawah formulir.
- [x] Perubahan hanya sebagai draf di memori. Tinjau perubahan menampilkan Sebelum dan Sesudah untuk isian yang berubah. Simpan memakai konfirmasi, cadangan, riwayat, dan penulisan atomik. Menyimpan tidak mengaktifkan pelamaran otomatis.
- [x] Ringkasan kesalahan menerima fokus, setiap butir menautkan isian yang salah, pesan dekat isian memakai `aria-invalid`, status memakai teks dan ikon bentuk, tab dan tombol dapat dijangkau keyboard, dialog menjebak fokus, dan CSS menghormati permintaan gerak dikurangi.
- [x] Perlindungan revisi basi: draf mengirim hanya isian berubah beserta revisi pengaturan. Bila pengaturan berubah setelah tinjauan, penyimpanan ditolak dengan `SETTINGS_STALE` tanpa menimpa nilai baru. Draf tetap ada dan data terbaru dimuat ulang.
- [x] Route browser memakai pemeriksaan pemilik DSH, header klien, Origin, metode, batas ukuran badan, konfirmasi, dan revisi. Operasi halaman memanggil fungsi layanan yang sama dengan tool agen.
- [x] Diuji langsung di profil desktop pada tema gelap: muat Ringkasan dan Laporan nyata, ubah draf angka dan label, tinjau dialog, batalkan draf, periksa perpindahan fokus, dan pastikan tidak ada berkas pengaturan atau status nyata yang tersimpan.
- [ ] Riwayat aktivitas rinci per lowongan dan halaman pengaturan lanjutan belum tersedia. Keduanya dicatat sebagai pengembangan berikutnya, bukan kontrol yang berfungsi.
- [ ] Pengujian ulang langsung pada tema terang belum dilakukan setelah perubahan bahasa ini. Halaman tetap memakai token tema DSH; tidak ada warna tetap yang menggantikannya.

## 4 · Kemampuan aplikasi yang masih diminta

Ini membutuhkan perubahan dan pengujian di aplikasi, bukan sekadar tombol baru di halaman:

- [ ] Filter jenis pekerjaan: penuh waktu, kontrak, paruh waktu, magang, lepas.
- [ ] Filter cara kerja: di kantor, campuran, dari rumah, termasuk penanganan lowongan tanpa keterangan.
- [ ] Pencarian beberapa kota secara adil, menggantikan satu kota pertama dan cadangan bawaan.
- [ ] Daftar wilayah yang dikecualikan beserta penggabungan ejaan.
- [ ] Pilihan bidang pekerjaan yang dipetakan ke aturan uji yang sudah ada.
- [ ] Jadwal yang menjalankan target minimum secara bawaan. Status dan laporan sudah dapat menunjukkan kekurangan target, tetapi penjadwal belum menjadikannya target operasional.
- [ ] Validasi langsung yang aman untuk pertanyaan formulir tak dikenal; tidak menebak dan tidak menambah aturan diam-diam.

## 5 · Kesiapan rilis lokal · selesai sejauh dapat diuji

- [x] README, arsitektur, panduan kontribusi, keamanan, formulir masalah, dan changelog menjelaskan batas yang sama.
- [x] Pekerjaan otomatis GitHub untuk `windows-latest` mencakup sintaks, kompilasi Python, pemeriksaan manifes dan isi paket, serta seluruh tes tiruan. Perintah yang sama lulus secara lokal. Pekerjaan jarak jauh menunggu pemilik melakukan push.
- [x] Kompatibilitas diperiksa pada DeepSeek Harness `0.3.0-rc.4` yang terpasang. Rentang manifes tetap untuk kompatibilitas Host, bukan versi plugin.
- [x] Pemindaian privasi lokal tidak menemukan jalur rumah pengguna, data kontak, kredensial, cookie, laporan pribadi, status, log, cadangan, atau cache buatan di berkas terlacak dan paket. Tes memakai identitas sintetis.
- [x] Lisensi MIT, aturan kontribusi, formulir masalah, daftar periksa privasi pull request, changelog, dan skrip pemeriksaan rilis sudah ditinjau.
- [ ] Uji panduan peningkatan saat rilis DSH yang lebih baru dan kompatibel tersedia. Belum ada rilis terpasang lain untuk diuji.
- [x] Uji lepas dan pasang ulang di profil desktop aktif: registrasi plugin, enam tool, dan panduan hilang saat dilepas lalu kembali setelah dipasang. Folder status plugin tetap tidak dibuat sehingga status aman bawaan tetap dijeda.
- [ ] Uji pemasangan pada profil baru yang kosong di komputer lain atau profil sekali pakai. Pemasangan dan pemasangan ulang profil aktif sudah diperiksa.
- [ ] Publikasi ke GitHub, npm, atau tempat lain menunggu persetujuan pemilik. Sampai saat itu tidak ada remote, push, atau publikasi.

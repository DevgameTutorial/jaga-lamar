# Peta pengembangan JagaLamar

Versi plugin saat ini **1.4.0**. Isi peta ini mengikuti keadaan repositori dan pengujian yang tercatat di dokumen ini.

## Selesai pada rilis lokal mandiri

- [x] Mesin pelaksana ada di dalam paket `runtime/engine/`: pencarian lowongan, penilaian kriteria, pengisian formulir, pengiriman dengan batas, ringkasan harian, laporan Excel/Word, pemeriksaan bukti, dan laporan kegagalan.
- [x] Tidak ada ketergantungan kode atau data runtime pada `jobstreet-auto`, berkas statusnya, folder `.blade`, atau jadwal Windows lama. Pemeriksaan itu hanya tersisa di tes mode mesin tiruan lama dan tidak dipakai pemasangan biasa.
- [x] Semua data pengguna berada di folder data plugin. Paket hanya membawa konfigurasi umum, templat generik kosong, dan profil kosong.
- [x] Delapan tool runtime tersedia, termasuk `jagalamar_setup` untuk profil, varian surat, serta aturan judul. Semuanya memakai layanan inti yang sama dengan Ruang Kendali.
- [x] Ruang Kendali punya kartu **Mode penjalanan** dengan pilihan **Hanya mencari**, **Minta tinjauan**, dan **Langsung apply**. Memilih mode langsung menyimpan dan menguncinya untuk jadwal maupun tombol aksi; `runAutomation` menolak mode yang belum dipilih atau berbeda. Halaman meminta konfirmasi sebelum menjalankan mode, tata letak dirapikan, dan panduan rinci dilipat.
- [x] Tab Profil & Surat: sunting profil, isi surat utama dan hingga delapan varian, tambah aturan kata kunci judul, tinjau, simpan atomik dengan cadangan dan riwayat, tolak revisi basi.
- [x] `npm run setup` membuat lingkungan Python terisolasi, memasang Playwright, python-docx, openpyxl, dan Chromium. Login JobStreet tetap manual.
- [x] Jam jalan otomatis harian dapat diatur dari Ringkasan atau `jagalamar_schedule`; jadwal harian 05:00 WIB dibuat saat plugin diaktifkan atau mode dikunci bila belum ada.
- [x] Nilai kecocokan umum 0–10 memakai kata kunci pengguna dan nilai bawaan baru 5; validasi batas minimum/maksimal dan perilaku batas 0 diuji.
- [x] Respons panjang `/jagalamar/api/run` dan `/jagalamar/api/login` mengirim header lebih awal dan denyut berkala, sehingga gateway Desktop DSH yang memakai batas tunggu header 5 menit tidak lagi memunculkan galat jaringan palsu saat proses 10–20 menit masih berjalan.
- [x] Penilaian berbahasa Indonesia dengan AI: Host memakai layanan `llm` DSH untuk memahami kriteria + profil, menyusun kueri pencarian, menilai kartu, lalu menilai deskripsi lengkap dan pertanyaan perusahaan. Hasil AI disimpan bersama rencana pencarian; tidak ada fallback diam-diam ke penilai kata kunci saat AI aktif.
- [x] Pencarian dan seleksi berbasis halaman detail: `job_detail.py` membaca deskripsi dengan kontrak yang sama untuk preview, dry-run, apply, dan laporan; `job_eval.py` menolak judul tanpa dukungan deskripsi, memasukkan halaman tidak terbaca ke tinjauan, memakai keterampilan profil sebagai bukti, dan menghasilkan keputusan beserta kutipan. Preview kini membuka halaman detail tanpa mengirim.
- [x] Aturan bukti fleksibel (sebelum 1.3.0; kini diganti penilaian AI): dua sinyal bukti berbeda dari deskripsi, judul, kategori, dan keterampilan profil; frasa `backend developer` mengenali `backend engineer`; nama kabupaten/kota menerima label kota tanpa awalan; pencarian membaca hingga lima halaman per kueri.
- [x] Laporan sesi lengkap: setiap sesi menulis `runs/<run_id>.json`; laporan harian Markdown, Excel, dan Word memuat jumlah kartu unik, halaman detail diperiksa, keputusan direkomendasikan/tinjau/ditolak, alasan beserta kutipan, kriteria yang dipakai, serta detail lengkap setiap lamaran terkirim. Laporan diperbarui juga setelah preview dan dry-run.
- [x] Laporan ringkas berurutan: **Lolos kriteria / terkirim**, **Perlu ditinjau**, dan **Ditolak berskor cukup tinggi**, masing-masing dengan judul, perusahaan, gaji, alasan, dan tautan lowongan. Tab Laporan menampilkan kartu ringkasan serta tombol **Buka Excel** dan **Buka Word**; rincian lengkap tetap tersedia di `laporan-lengkap-*.md`, Excel, dan Word.
- [x] Antrean apply berikutnya (Tahap 1): tombol **Masukkan ke antrean berikutnya**, aksi massal, konfirmasi lokasi, **Batalkan**, **Urungkan**, banner antrean, dan riwayat hasil di tab Laporan. Item disimpan di `apply-queue.json` lewat API terautentikasi dan diproses lebih dulu saat `apply`; aturan objektif diperiksa ulang, `preview`/`dry_run` tidak mengonsumsi antrean, dan item yang gagal tidak diulang otomatis.
- [x] Audit jadwal otomatis (2 Januari 2027): format `daily.time` DSH diperbaiki menjadi `HH:mm:ss` sehingga pembuatan/perubahan jadwal dari plugin berfungsi; `ensureSchedule` memastikan jadwal harian 05:00 WIB ada saat resume atau mode dikunci; prompt jadwal menegaskan antrean diproses lebih dulu sebelum pencarian, satu kali run, dan pelaporan kegagalan; kartu jadwal dipindah ke dekat mode dengan status, peringatan, dan tombol **Aktifkan jadwal**; kegagalan baca/kunci antrean menghentikan run sebelum pencarian baru. Tes: 38 Node, 75 Python.
- [x] Rekomendasi `pending`/`dry-run` dari run apply/dry-run sebelumnya dibawa otomatis ke run apply berikutnya. Ringkasan terstruktur menyertakan `run_id`, `mode`, `why`, `evaluator`, dan `missing`; tes Node dan Python mencakup antrean dan prioritas proses.
- [x] Teks halaman, README, keamanan, arsitektur, dan changelog menjelaskan bahwa Bladebro dan DonSeTch adalah alat MCP opsional di luar mesin.
- [x] Tes JavaScript mencakup status mandiri, pengaturan, validasi dan penyimpanan profil/surat, penolakan tinjauan basi, ketiadaan data pribadi dalam defaults, serta regresi tool, HTTP, dan mesin tiruan.
- [x] Tes Python mesin asli memakai browser tiruan: gate fail-safe, jeda saat berjalan, batas percobaan uji tanpa kirim, larangan menekan tombol kirim, renderer surat, scoring, jalur AI, laporan ringkas Markdown/Excel/Word, catatan sesi, dan verifikasi situs tiruan.
- [x] Verifikasi integrasi pada DSH: plugin dimuat, `jagalamar_status` melaporkan `embedded: true`, folder data awal hanya berisi default generik, dan pengujian tidak menjalankan lamaran nyata atau proses browser.

## Pekerjaan berikutnya

- [ ] Uji pemasangan bersih di komputer/profil baru setelah paket dipublikasikan atau disediakan sebagai arsip rilis.
- [ ] Uji browser nyata untuk alur mode pratinjau, uji tanpa kirim, dan pemeriksaan bukti memakai akun JobStreet pemilik setelah izin eksplisit. Evaluasi deskripsi sudah diuji dengan browser tiruan dan fixture.
- [ ] Jalur UI untuk memicu pembacaan model langsung dari tombol atau unggah CV. Saat ini agen membaca CV melalui percakapan DSH lalu menyimpan draf dengan `jagalamar_setup`; halaman menyunting draf tersebut.
- [ ] Dukungan resmi macOS/Linux dan pemilihan browser terkelola bila Chrome sistem tidak tersedia di luar Windows.
- [ ] Filter bentuk pekerjaan, cara kerja, wilayah dikecualikan, beberapa kota, riwayat aktivitas, dan pemulihan pengaturan dari halaman.
- [ ] Evaluasi AI nyata pada beberapa sesi dan penyetelan prompt berdasarkan hasil laporan; pertanyaan formulir tetap memakai aturan saat ini sampai alurnya diperbaiki terpisah.
- [ ] Publikasi npm/GitHub dan pembaruan versi menunggu persetujuan serta instruksi eksplisit pemilik.

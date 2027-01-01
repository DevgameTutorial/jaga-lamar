# Catatan perubahan

Semua perubahan penting JagaLamar dicatat di sini. Setelah versi publik ditetapkan, penomoran mengikuti versi rilis.

## 1.4.0 · 2026-12-28

Tab Laporan kini dapat memasukkan lowongan tinjauan ke antrean apply berikutnya. Persetujuan pengguna disimpan, diperiksa ulang, dan diproses sebelum pencarian baru.

### Ditambahkan

- **Antrean apply berikutnya.** Tombol **Masukkan ke antrean berikutnya** per kartu tinjauan, aksi massal **Masukkan semua yang memenuhi syarat**, konfirmasi lokasi untuk item yang alamatnya belum pasti, status **Sudah di antrean**, tombol **Batalkan**, dan pemberitahuan dengan **Urungkan**. Banner antrean menampilkan item aktif dan lima hasil terbaru.
- **API antrean.** `GET /jagalamar/api/queue`, `POST /jagalamar/api/queue/add`, dan `POST /jagalamar/api/queue/remove` memakai autentikasi pemilik, header klien, dan pemeriksaan origin yang sama dengan route Ruang Kendali lain. Kelayakan dihitung di server; permintaan massal tidak pernah menambahkan item yang butuh konfirmasi lokasi.
- **Berkas antrean.** `apply-queue.json` di folder data plugin menyimpan item aktif dan riwayat hasil. Penulisan dari Host dan mesin memakai kunci `apply-queue.lock`, berkas sementara, lalu rename atomik. Item aktif kedaluwarsa setelah 7 hari.
- **Pemrosesan antrean di mesin.** `runtime/engine/apply_queue.py` dipakai `bot.py` untuk memproses item antrean sebelum pencarian baru, lalu membawa rekomendasi `pending`/`dry-run` dari run sebelumnya, baru kandidat baru. Hanya mode `apply` yang mengonsumsi antrean; `preview` dan `dry_run` tidak mengubahnya.
- **Persetujuan terbatas.** Item antrean tidak dinilai ulang oleh AI. Aturan objektif tetap dijalankan dengan data dan kriteria terbaru: pengiklan anonim, gaji tercantum minimum, area, judul terblokir, riwayat lamaran, blokir perusahaan, dan lowongan tutup. Konfirmasi lokasi hanya membuka guard lokasi untuk item tersebut.
- **Hasil antrean.** `sent` mengeluarkan item sebagai terkirim; `dropped` untuk lowongan tutup, sudah dilamar, gagal dibaca, atau tidak lagi memenuhi kriteria; `needs_check` untuk pengiriman yang hasilnya tidak pasti dan tidak diulang otomatis; `expired` untuk item yang melewati masa berlaku.
- **Ringkasan laporan terstruktur** kini menyertakan `run_id`, `mode`, `why`, `evaluator`, dan `missing` pada setiap item agar UI dapat menentukan kelayakan dan menjelaskan alasan tanpa membaca teks bebas. Evaluasi dari semua sesi pada tanggal yang sama digabung dengan evaluasi terbaru per lowongan menang, sehingga item tinjauan pagi tetap tampil setelah sesi sore hanya memproses antrean.

### Diubah

- Tab Laporan menampilkan judul bagian **Perlu keputusan** dan lencana **Belum diantrekan** untuk item tinjauan yang belum dipilih. Judul laporan Markdown, Excel, dan Word tetap memakai **Perlu ditinjau**.
- `src/queue.js` menjadi modul Host untuk membaca/menulis antrean, menghitung kelayakan, dan memvalidasi permintaan tambah/hapus. Tidak ada tool agen baru; pengelolaan antrean dilakukan dari tab Laporan.
- Skrip verifikasi rilis kini memeriksa keberadaan `src/queue.js` dan `runtime/engine/apply_queue.py`.

### Pengujian

- Suite Node: 38 tes lulus, termasuk kelayakan antrean lintas sesi, jadwal harian, validasi API, dan penanda UI.
- Suite mesin Python: 75 tes lulus, termasuk prioritas antrean, kuota, aturan keras, carryover, kedaluwarsa, fail-closed antrean, dan ringkasan harian lintas sesi.
- `npm run check` lulus pada versi 1.4.0.

### Diperbaiki setelah rilis (2 Januari 2027)

- **Pembuatan jadwal dari plugin gagal karena format jam DSH.** Layanan jadwal DSH 0.4.0 mewajibkan `daily.time` berformat `HH:mm:ss`, sedangkan plugin mengirim `HH:mm`, sehingga penyimpanan jadwal ditolak. `src/schedule.js` kini mengirim `HH:mm:00` ke layanan DSH dan menormalkan waktu tersimpan ke `HH:mm` untuk tampilan dan input jam.
- **Jadwal otomatis tidak ada meski plugin aktif.** Bila jadwal JagaLamar belum ada di layanan DSH, tidak ada run terjadwal meski plugin aktif. `ensureSchedule` kini membuat jadwal harian 05:00 WIB bila belum ada dan memperbarui instruksi pada jadwal yang ada. Fungsi ini dipanggil saat plugin diaktifkan (`resume`) atau mode dikunci, lewat tool maupun route HTTP. Jam yang sudah dipilih tidak ditimpa dan jadwal yang sengaja dijeda di DSH tidak diaktifkan diam-diam.
- **Jadwal dijeda dapat diaktifkan lagi dari Ringkasan.** Route `POST /jagalamar/api/schedule/resume` dan tombol **Aktifkan jadwal** memerlukan tindakan eksplisit pemilik.
- **Status dan tampilan jadwal lebih jelas.** `jagalamar_status` memuat `schedule`; `GET /jagalamar/api/status` memuat `ui.scheduleInfo`. Kartu **Jadwal otomatis DSH** dipindah tepat di bawah pemilih mode dan menampilkan status Aktif/Dijeda di DSH/Belum ada jadwal, jam harian, waktu berikutnya (diturunkan ke WIB bila katalog hanya membawa `scheduledAt` UTC), peringatan bila jadwal belum ada/dijeda atau plugin dijeda/mode belum dipilih, serta penjelasan bahwa antrean diproses lebih dulu. Saat jadwal dibuat otomatis, pemberitahuan setelah resume/mode menyebutkannya.
- **Instruksi jadwal diperketat.** `SCHEDULE_PROMPT` meminta agen memanggil `jagalamar_run` satu kali, tidak mengisi limit pada mode apply, berhenti bila kuota efektif nol atau status gagal dibaca, tidak mengulang saat gagal, dan melaporkan sisa antrean yang mungkin belum terproses. Urutan antrean lebih dulu sebelum pemeriksaan lowongan baru ditegaskan.
- **Antrean gagal dibaca kini menghentikan run (fail-closed).** Sebelumnya galat kunci/format antrean dicatat lalu bot tetap masuk pencarian baru, dan `is_active` menelan galat sehingga item bisa dilewati diam-diam. Sekarang `prepare_queue` dan `is_active` meneruskan galat, bot berhenti sebelum carryover dan kandidat baru, dan berkas antrean tidak dihapus. Item `carryover` tidak lagi dicatat `human_approved: true` karena bukan pilihan eksplisit pengguna.

### Belum termasuk

- Auto-antrean opsional (Tahap 2): kandidat `review` yang memenuhi syarat dimasukkan otomatis setelah run. Mekanisme antrean dan kelayakannya sudah tersedia, tetapi opsi ini belum diaktifkan.

## 1.3.0 · 2026-12-27

Pencarian dan seleksi kini memakai AI dari model DeepSeek Harness yang sedang dipilih, bukan skor kemunculan kata kunci.

### Diperbaiki setelah rilis (28 Desember 2026)

- Peringatan palsu **"Proses tidak dapat dijalankan"** dengan pesan Ruang Kendali tidak dapat terhubung ke layanan JagaLamar padahal DeepSeek Harness dan mesin tetap berjalan. Route `POST /jagalamar/api/run` dan `POST /jagalamar/api/login` kini mengirim header respons lebih awal dan denyut spasi JSON setiap 15 detik selama proses panjang. Gateway Desktop DSH 0.4.0 memakai `fetch` Node 24 dengan batas tunggu header 5 menit (`UND_ERR_HEADERS_TIMEOUT`); sebelumnya header baru dikirim setelah proses 10–20 menit selesai, sehingga browser menganggap sambungan putus meski mesin terus bekerja dan tetap mengirim lamaran. Isi JSON akhir serta hasil proses tidak berubah.
- Pesan galat jaringan di Ruang Kendali kini menyatakan sambungan terputus dan proses mungkin masih berjalan. Halaman meminta status terbaru diperiksa sebelum mencoba lagi, bukan menyimpulkan DeepSeek Harness berhenti.
- Tes regresi HTTP menjalankan mesin tiruan panjang melalui klien dengan batas diam 3 detik. Header harus tiba selama bot masih berjalan, denyut harus mengalir sebelum JSON akhir, dan hasil akhir tetap `ok: true`.

### Ditambahkan

- Lapisan `src/ai.js`: menyusun rencana pencarian (4–8 kueri), menilai kartu berdasarkan judul/kategori/cuplikan, lalu menilai deskripsi lengkap dan pertanyaan perusahaan.
- Jembatan HTTP loopback ber-token yang menghubungkan mesin Python ke layanan `llm` Host. Kredensial penyedia tidak masuk ke mesin atau berkas data.
- `runs/<run_id>.ai-plan.json` menyimpan maksud, kueri, model, dan kriteria yang dibaca AI.
- Galat `AI_UNAVAILABLE`: run non-login gagal sebelum Chrome dibuka bila model tidak tersedia. Tidak ada fallback diam-diam ke penilai kata kunci.

### Diubah

- Profil untuk AI hanya memuat fakta karier: ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, dan kota. Nama, email, telepon, dan alamat tidak dikirim.
- `keywords` dibaca sebagai arah peran; AI menyusun kueri pencarian dan memahami padanan peran. `minScore` menjadi ambang skor kecocokan AI 0–10.
- Batas lokasi, gaji tercantum minimum, pengiklan anonim, dan riwayat lamaran tetap diperiksa di luar AI. Batas yang dilanggar tidak dapat diloloskan oleh skor AI.
- UI, panduan Job-Hunting-Agent, README, dan arsitektur menjelaskan peran AI serta pengiriman data profil karier ke penyedia model.
- Kompatibel dengan DeepSeek Harness 0.4.0. Deklarasi `engines.dsh` diperbarui ke `^0.4.0-rc.1` dan skrip verifikasi rilis diselaraskan ke baris 0.4.

## 1.2.0 · 2026-12-21

Laporan akhir kini disusun dari yang paling utama dan dapat dipindai. Rincian panjang dipisahkan dari ringkasan.

### Ditambahkan

- Ringkasan laporan terstruktur `reports/summary-YYYY-MM-DD.json` untuk tampilan **Laporan** dan `jagalamar_reports action=summary`. Isinya berurutan: **Lolos kriteria / terkirim**, **Perlu ditinjau**, lalu **Ditolak berskor cukup tinggi**.
- Setiap kandidat dalam ringkasan memuat judul, perusahaan, gaji, skor, status, alasan singkat, dan tautan lowongan. Kandidat yang ditolak di bawah ambang `max(minScore, 3)` tidak ditampilkan.
- Tombol **Buka Excel** dan **Buka Word** di tab Laporan membuka berkas dengan aplikasi desktop default melalui layanan Host `desktopFiles.open`. Nama berkas divalidasi terhadap daftar laporan agar tidak menerima path sembarang.
- `jagalamar_reports action=summary` untuk agen; prompt jadwal dan panduan Job-Hunting-Agent meminta agen menyampaikan ringkasan ini, bukan log mentah atau laporan panjang.

### Diubah

- `reports/YYYY-MM-DD.md` kini berisi ringkasan berurutan dan pendek. Rincian lama dipindahkan ke `reports/laporan-lengkap-YYYY-MM-DD.md`, sementara Excel dan Word tetap memuat rincian lengkap.
- Tab Laporan menampilkan kartu ringkasan per tanggal, tombol untuk memilih tanggal, tautan lowongan, tombol buka berkas, dan teks Markdown terpisah. Markdown mentah tidak lagi menjadi tampilan utama.
- README memakai tangkapan layar terbaru untuk Ringkasan, Profil & Surat, Kriteria Lowongan, dan Laporan, serta menambahkan tautan dukungan Trakteer.

## 1.1.0 · 2026-12-20

Laporan kini menjelaskan proses seleksi dan hasil akhir. Aturan bukti juga dilonggarkan secara terukur agar lowongan yang relevan tidak habis karena satu frasa persis. Mode penjalanan menjadi pilihan terkunci yang dipakai bersama oleh jadwal dan tombol aksi.

### Ditambahkan

- Setiap sesi preview, dry-run, atau apply menulis catatan terstruktur `runs/<run_id>.json`: mode, waktu, kriteria yang dipakai, jumlah kartu dibaca, kartu unik, kartu dilewati beserta alasannya, halaman detail diperiksa, keputusan, alasan, dan status tiap kandidat.
- Laporan Markdown harian `reports/YYYY-MM-DD.md` kini diperbarui setelah setiap sesi. Isinya mencakup ringkasan jumlah lowongan yang dilihat, halaman detail yang diperiksa, kandidat yang direkomendasikan, perlu ditinjau, dan tidak memenuhi syarat; kriteria yang aktif; alasan lowongan dilewati; serta daftar kandidat dengan alasan dan kutipan bukti.
- Laporan Excel dan Word dibuat juga ketika belum ada lamaran terkirim, agar hasil preview dapat dipakai menyesuaikan kriteria. Workbook mendapat sheet **Ringkasan**, **Hasil Evaluasi** (semua kandidat yang dinilai), dan **Aktivitas Sesi**; panduan skor di dalamnya diperbarui.
- Bagian **Lowongan yang berhasil dilamar** di Markdown, Excel, dan Word memuat judul, perusahaan, lokasi, gaji, tipe pekerjaan, klasifikasi, pengaturan kerja, tanggal/varian lamaran, alasan seleksi, pertanyaan perusahaan, jawaban bot, profil perusahaan, tautan, dan deskripsi lengkap.
- `jagalamar_reports` dan Ruang Kendali dapat membaca laporan Markdown lebih panjang (UI meminta 60.000 karakter; batas tool 250.000) sehingga detail tidak langsung terpotong.
- Riwayat sesi diperluas: batch pencarian menghitung kartu unik, duplikat, kartu yang antre melewati batas, dan setiap kandidat yang dinilai.
- Pencarian membaca hingga lima halaman per kata kunci selama antrean kandidat belum penuh. Laporan menampilkan sebaran lokasi kartu yang di luar area, bukan hanya delapan contoh.
- Kartu **Mode penjalanan** di Ringkasan kini punya tiga mode: **Hanya mencari**, **Minta tinjauan**, dan **Langsung apply**. Memilih mode langsung menyimpan dan menguncinya di `run-mode.json`; mode itu dipakai oleh jadwal harian maupun tombol aksi. Sebelum ada mode dipilih, run non-login ditolak. Mengganti mode lewat `jagalamar_control action=mode` atau `POST /jagalamar/api/mode` memerlukan `confirm: true` dan `expectedUpdatedAt` mencegah perubahan basi.

### Diubah

- `jagalamar_run` meneruskan ID sesi ke mesin melalui environment, sehingga `runs/<run_id>.json` berpasangan dengan log `runs/<run_id>.log`.
- Pesan `preview` dan laporan menegaskan bahwa kandidat yang belum masuk antrean tidak diklaim telah diperiksa.
- Deskripsi UI Laporan menjelaskan bahwa laporan memuat jumlah yang dilihat, alasan keputusan, dan detail lamaran terkirim.
- Aturan bukti tidak lagi mewajibkan satu frasa kunci persis di deskripsi. Lowongan cukup memiliki sedikitnya dua sinyal bukti berbeda dari deskripsi, judul, kategori, dan keterampilan profil, atau dua kata kunci peran berbeda di deskripsi. Judul saja tetap tidak cukup.
- Frasa peran seperti `backend developer` juga mengenali `backend engineer`. Pilihan lokasi seperti `Kabupaten Bogor` mengenali label `Bogor, Jawa Barat`, sehingga lowongan tidak lagi tertahan sebagai tinjauan hanya karena tingkat geografisnya berbeda.
- Tampilan Ruang Kendali dirapikan: navigasi tab berbentuk pil, kartu lebih lapang, aksi utama ditempatkan di atas, dan panduan panjang dilipat di balik baris ringkas. Petunjuk singkat tetap tampil di setiap isian.
- Route `POST /jagalamar/api/mode` ditambahkan untuk pemilih mode di halaman; peralihan ke **Langsung apply** meminta konfirmasi tambahan. Route `POST /jagalamar/api/run` mewajibkan mode yang sama dengan mode terkunci, konfirmasi, dan pelamaran aktif; `preview` memakai batas 10, `dry_run` 3, dan `apply` sisa kuota. Prompt jadwal harian membaca mode terkunci dari `jagalamar_status`, bukan selalu memanggil `apply`.

### Penilaian lowongan berbasis detail

Seleksi lowongan kini memakai bukti dari halaman detail. Kartu hasil pencarian hanya menentukan urutan yang dibuka; keputusan akhir diambil setelah deskripsi lowongan dibaca.

#### Ditambahkan

- Modul `job_detail.py` membaca halaman detail dengan kontrak yang sama untuk preview, dry-run, apply, dan cache laporan: deskripsi penuh, gaji, lokasi, tipe kerja, klasifikasi, pertanyaan, tanggal, dan penanda lowongan tidak tersedia.
- Modul murni `job_eval.py` menilai lowongan setelah detail terbaca. Bukti relevansi berasal dari deskripsi, judul, kategori, dan keterampilan profil yang disetujui; judul saja tidak cukup. Hasilnya membawa `recommended`, `review`, atau `rejected` beserta kutipan.
- Lowongan dengan deskripsi kosong, terlalu pendek, atau halaman yang gagal dibaca ditandai **Perlu ditinjau** dan tidak dikirim otomatis.
- Preview kini membuka halaman detail dan menampilkan keputusan, bukti, serta peringatan. Tidak ada lamaran yang dikirim pada mode ini.
- Evaluasi per kandidat memakai saldo dan urutan bukti yang transparan; detail yang sudah dibaca disimpan di `details/<job_id>.json` untuk laporan.
- Baris pembuka deskripsi yang hanya mengulang judul tidak dihitung sebagai bukti peran atau keterampilan. Bukti harus datang dari isi lowongan.
- Lokasi kartu tingkat kota dapat membuka pemeriksaan detail melalui peta wilayah induk. Bila detail tetap tidak menyebut kecamatan yang diterima, lowongan masuk **Perlu ditinjau** alih-alih lolos otomatis.
- Judul dan perusahaan dari halaman detail diperiksa ulang terhadap riwayat lamaran. Setelah pengiriman berhasil, perusahaan itu diblokir untuk sisa proses yang sama.

#### Diubah

- Skor 0–10 sekarang dihitung dari bukti halaman detail: deskripsi lebih kuat daripada judul, ditambah kategori, keterampilan profil, dan gaji. `minScore` 0 mematikan ambang angka, tetapi syarat cukup bukti tetap berlaku.
- Kandidat tidak lagi dibuang oleh `minScore` kartu sebelum halaman detail dibuka. Kartu hanya diurutkan dan dibatasi sebagai antrean pemeriksaan.
- Pembaca gaji menangani rentang seperti `Rp 4-6 juta` dari batas bawah, desimal Indonesia dan Inggris, gaji tahunan, serta gaji kosong. Ejaan URL pencarian sekarang di-encode dengan benar.
- Rentang dengan satuan campuran seperti `Rp 5.000.000 - Rp 7 juta` kini memakai batas bawah, bukan satuan dari angka kedua.
- Teks Ruang Kendali, tool `jagalamar_settings`/`jagalamar_run`, panduan Job-Hunting-Agent, dan README menjelaskan penilaian berbasis deskripsi.

#### Diperbaiki

- **Login manual JobStreet punya waktu yang cukup.** `jagalamar_run` mode `login` dan tombol **Masuk ke JobStreet** di Ringkasan membuka jendela Chrome yang terlihat (tanpa `--start-minimized`) lalu menunggu sampai halaman profil terdeteksi, paling lama 10 menit. Mode ini boleh dijalankan saat pelamaran dijeda, tidak memakai kuota, tidak menulis lamaran, dan menutup jendela setelah berhasil atau waktu habis. Sebelumnya jendela hanya diperiksa sekali setelah 4 detik lalu ditutup sehingga pengguna tidak sempat masuk.
- Kegagalan login pada mode `preview`, `dry_run`, dan `apply` kini memberi pesan singkat yang mengarah ke mode login, tanpa menulis alamat OAuth lengkap ke laporan.

## 1.0.0 · 2026-12-19

Versi rilis lokal dengan antarmuka berbahasa Indonesia. Angka versi ditetapkan atas keputusan pemilik dan dibekukan sampai ada instruksi eksplisit untuk mengubahnya.

### Ditambahkan

- Halaman **Ruang Kendali** di jendela DeepSeek Harness dengan entri sidebar dan empat tab: **Ringkasan**, **Kriteria Lowongan**, **Batas Harian**, dan **Laporan**.
- Kriteria Lowongan disusun menjadi tiga kelompok berurutan: lowongan yang dicari, gaji, lalu penilaian kecocokan. Setiap isian memiliki penjelasan dan contoh.
- Batas Harian menjelaskan perbedaan batas maksimal dan target minimum sebelum angka diubah. Batas maksimal tidak boleh dilewati; target minimum hanya dicatat dan dilaporkan. Contoh perhitungan ditampilkan di halaman.
- Draf pengaturan bersama untuk beberapa tab, pemeriksaan di browser dan di layanan aplikasi, ringkasan kesalahan yang menerima fokus, keterangan kesalahan di dekat isian, tombol batalkan, serta tinjauan sebelum dan sesudah sebelum penyimpanan atomik.
- Dialog konfirmasi untuk mengaktifkan kembali pelamaran otomatis, tombol jeda langsung yang melindungi akun, tampilan proses yang sedang berjalan, kemajuan pengiriman terhadap target minimum dan batas maksimal, keadaan otomasi lama, serta jadwal otomatis DSH.
- Pratinjau laporan Markdown dan daftar laporan lokal dari folder laporan aplikasi.
- Route `/jagalamar/api/` yang memerlukan izin, memanggil fungsi layanan yang sama dengan tool. Pemeriksaan pemilik, header klien, Origin atau metadata situs, metode, ukuran badan permintaan, konfirmasi, dan revisi tinjauan dicakup tes.
- Manifes bagian halaman, kamus bahasa Indonesia melalui layanan bahasa DSH, dan CSS dengan token tema DeepSeek Harness serta pengurangan gerak.
- Pemeriksaan rilis `npm run check` tanpa dependensi, alur GitHub Actions untuk `windows-latest`, aturan kontribusi, formulir laporan masalah, daftar periksa privasi pull request, dan catatan arsitektur.
- **Mesin mandiri di dalam paket:** `runtime/engine/` kini membawa pencarian lowongan, penilaian, pengisian formulir, pengiriman, laporan Excel/Word, dan pemeriksaan bukti. Tidak ada pembacaan kode, konfigurasi, state, profil browser, atau jadwal Windows dari `jobstreet-auto`.
- **Profil dan surat milik pengguna:** `jagalamar_setup` dan tab **Profil & Surat** menyediakan `get`, `plan`, `apply`, isian profil yang dapat disunting, surat utama, hingga delapan varian, aturan pemilihan berdasarkan judul, validasi tempat isian, cadangan, riwayat, dan perlindungan revisi. Agen dapat membaca CV melalui koneksi DSH lalu mengisi draf; pengiriman merender templat tersimpan tanpa memanggil model per lowongan.
- **Pemasang satu perintah:** `npm run setup` menyiapkan lingkungan Python terisolasi, Playwright, python-docx, openpyxl, dan Chromium. Chrome sistem dipakai lebih dulu; login JobStreet tetap manual. Bladebro dan DonSeTch didokumentasikan sebagai alat MCP opsional, bukan ketergantungan mesin.
- **Data terpisah per pengguna:** keadaan, kriteria, profil, surat, log, laporan, dan riwayat berada di `~/.jagalamar` atau `stateDir` pilihan. Paket hanya memuat konfigurasi dan templat generik tanpa identitas pribadi.
- **Jam jalan fleksibel:** tool `jagalamar_schedule` dan kartu jadwal di Ringkasan dapat membaca, meninjau, lalu menyimpan jam harian 24 jam WIB. Jadwal JagaLamar yang ada di DSH diperbarui untuk kemunculan berikutnya; bila belum ada, dibuat jadwal harian baru dengan instruksi aman. Perubahan waktu memakai konfirmasi dan penjaga `updatedAt`, serta tidak mengubah status jeda atau aktif. Jadwal lama berbentuk aturan berulang tetap terbaca dan dapat diubah menjadi jadwal harian.
- **Ringkasan mengikuti batas tersimpan:** angka terkirim, satuan batas maksimal, sisa, status target, dan keterangan batas disusun dari data pengaturan dan pemakaian hari itu. Batas maksimal 0 menampilkan pengiriman dihentikan, bukan sisa yang menyesatkan.
- **Nilai kecocokan lintas profesi:** mesin mandiri umumnya memakai kata kunci pencarian pengguna, bukan daftar bidang teknis pribadi pembuat plugin. Skor 0–10 memberi bobot pada judul, bidang, isi lowongan, serta gaji terhadap harapan. Nilai bawaan instalasi baru 5, dan panduan halaman menjelaskan arti 0, 5, serta 10. Konfigurasi lama yang masih memiliki daftar bidang kustom tetap memakai penilaian lamanya.
- **Validasi batas lebih tegas:** target minimum tidak boleh negatif, pecahan, atau melebihi batas maksimal. Menurunkan batas maksimal saja sampai di bawah target tersimpan ditolak. Batas maksimal 0 menolak pengiriman sebelum browser dibuka. Target minimum 0 berarti tanpa patokan dan tidak memaksa pengiriman bila tidak ada lowongan yang cocok.

### Diperbaiki setelah tinjauan UI/UX independen

- Tinjauan hanya mengirim isian yang berubah beserta revisi pengaturan yang diperiksa. Perubahan bersamaan ditolak dengan `SETTINGS_STALE` sebelum ada penulisan. Draf tetap tersimpan, data terbaru dimuat ulang, dan pengguna diminta meninjau lagi.
- Tab Kriteria Lowongan dan Batas Harian memakai ID dan label panel tab yang sesuai. Tombol Batalkan memindahkan fokus ke judul formulir. Penyimpanan dan perubahan status yang berhasil memindahkan fokus ke pemberitahuan. Tombol pembuka dialog yang sudah tidak tersedia tidak lagi menelan fokus.
- Kegagalan mengubah status memakai judul khusus. Kode kesalahan yang dikenal, kegagalan laporan atau kesalahan internal, dan kesalahan isian dipetakan ke pesan berbahasa Indonesia. Panjang daftar kata kunci atau lokasi diperiksa sebelum memanggil layanan aplikasi.
- Tombol Coba lagi memuat ulang data di dalam halaman tanpa memuat ulang jendela DSH. Kegagalan memuat data terbaru setelah tinjauan basi dilaporkan, tidak diklaim berhasil.
- Kaki halaman tidak menampilkan versi selama data belum siap, dan kegagalan aplikasi memakai pesan berbahasa Indonesia.
- Seluruh teks halaman memakai bahasa Indonesia sehari-hari. Istilah teknis asing yang kurang dikenal tidak lagi muncul di antarmuka, teks tool, atau panduan agen. Halaman memakai satu salinan bahasa Indonesia untuk semua locale DSH karena DSH versi ini belum memiliki pilihan bahasa Indonesia.

### Diverifikasi

- Terpasang dan dimuat di profil desktop DeepSeek Harness 0.3.0-rc.4.
- Halaman diuji melalui Windows UI Automation dalam tema gelap dan terang. Laporan nyata dimuat dan pratinjaunya dibaca. Penambahan draf, dialog tinjauan, pembatalan, pengembalian draf, ringkasan galat yang menerima fokus, dan pembatalan dialog aktivasi bekerja. Status tetap dijeda dan tidak ada pengaturan nyata yang disimpan pada pengujian itu.
- Tes mencakup penolakan tinjauan basi pada fungsi layanan maupun route HTTP, dan memastikan nilai yang diubah dari luar tidak tertimpa.
- Paket dicopot dan dipasang ulang di profil desktop aktif. Pencopotan mengeluarkan enam tool dan panduan dari katalog; pemasangan ulang mengembalikan `application: applied`, dan tool, panduan, serta Ruang Kendali kembali tersedia dengan status masih dijeda.

## 0.2.0 · 2026-12-19

### Ditambahkan

- Enam tool, termasuk `jagalamar_reports` untuk membaca daftar laporan lokal dan ringkasan Markdown, serta `jagalamar_verify` untuk menjalankan `verify.py` hanya-baca dengan konfirmasi dan log lokal.
- Jeda saat proses berjalan untuk `jagalamar_run`: penghubung Python membaca status jeda plugin pada titik aman aplikasi, memunculkan pengecualian jeda bawaan aplikasi, lalu melaporkan `stoppedByPause`, `forcedStop`, dan `completed`.
- Batas waktu jeda yang dapat diatur, bawaan 45 detik, dengan penghentian paksa seluruh program bila batas terlampaui.
- Tes untuk jeda saat proses berjalan, daftar dan pembacaan laporan, serta izin pemeriksaan situs yang tidak mengirim lamaran.

### Diubah

- Hasil proses membedakan jeda terkendali, penghentian paksa, batas waktu, dan proses selesai. Jeda saja tidak lagi berarti tidak ada lamaran baru yang terkirim.

## 0.1.0 · 2026-12-19

### Ditambahkan

- Paket DeepSeek Harness `dsh-jagalamar` yang dapat dipasang.
- Panduan **Job-Hunting-Agent** dengan identifier DSH `job-hunting-agent`.
- `jagalamar_status` hanya-baca untuk status pelamaran otomatis, keadaan otomasi lama, jadwal Windows, batas harian, target, pengaturan tanpa data pribadi, dan laporan terbaru.
- `jagalamar_control` untuk jeda dan aktif kembali, wajib konfirmasi saat aktif kembali, dan menolak bila otomasi lama belum berhenti sepenuhnya.
- `jagalamar_settings` untuk membaca, meninjau, dan menyimpan pengaturan yang didukung secara atomik dengan cadangan dan riwayat, tanpa mengaktifkan pelamaran otomatis.
- `jagalamar_run` mode `preview`, `dry_run`, dan `apply` melalui penghubung Python yang diizinkan, dengan penguncian proses, batas harian, log, serta jumlah terkirim sebelum dan sesudah.
- Tes dengan aplikasi tiruan untuk pendaftaran, status aman, izin konfirmasi, penolakan saat otomasi lama belum berhenti, pengaturan tervalidasi, simulasi tanpa pengiriman, batas harian, dan log.

### Batas yang diketahui saat itu

- Halaman Ruang Kendali belum tersedia.
- Pilihan bentuk pekerjaan, cara kerja, wilayah yang dikecualikan, dan beberapa kota pencarian belum tersedia.
- `minPerDay` disimpan dan dilaporkan; aplikasi tetap berhenti di batas maksimal atau saat kandidat layak habis.
- Proses yang sedang berjalan belum dihentikan oleh perintah jeda pada versi itu.

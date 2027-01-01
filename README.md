# JagaLamar

![JagaLamar, plugin otomatisasi pelamaran kerja JobStreet Indonesia untuk DeepSeek Harness](docs/images/jagalamar-banner.png)

JagaLamar membantu Anda melamar kerja di JobStreet melalui DeepSeek Harness. Ia membaca CV, menyiapkan profil dan surat lamaran, mencari lowongan sesuai kriteria, lalu mengirim dalam batas harian yang Anda tentukan.

Data disimpan di komputer Anda. Saat mencari, profil karier dan teks lowongan diproses model DeepSeek Harness yang Anda pilih; rinciannya ada di bagian **Keamanan data**. Pelamaran mulai dalam keadaan dijeda dan baru berjalan setelah Anda mengaktifkannya.

## Pasang

Proses pemasangan menambahkan plugin DeepSeek Harness dari GitHub, lalu menyiapkan komponen pendukung di komputer lewat PowerShell.

**1. Tambahkan plugin di DeepSeek Harness**

Buka **Plugins** di sidebar DeepSeek Harness, klik **Add plugin**, lalu masukkan alamat repositori ini:

```text
https://github.com/DevgameTutorial/jaga-lamar.git
```

Klik **Install**. Setelah selesai, pilih **Enable now** agar plugin aktif. Bila dialog ditutup sebelum mengaktifkan, nyalakan sakelar JagaLamar di halaman **Plugins**.

Anda juga dapat meminta agen di percakapan:

> Pasang plugin JagaLamar dari https://github.com/DevgameTutorial/jaga-lamar.git lalu aktifkan.

**2. Siapkan komponen pendukung di komputer**

Buka PowerShell, lalu jalankan:

```powershell
git clone https://github.com/DevgameTutorial/jaga-lamar.git
cd jaga-lamar
npm run setup
```

Jalankan sekali saat pemasangan, dan jalankan ulang setelah pembaruan bila daftar dependensi berubah. Perintah ini membuat lingkungan Python khusus serta memasang pustaka laporan di `~\.jagalamar`, lalu mengunduh Chromium untuk Playwright. Tidak perlu `npm install`. Prosesnya membutuhkan koneksi internet dan tidak mengirim lamaran atau meminta akun JobStreet. Chromium disimpan di cache Playwright pengguna, di luar folder paket.

**3. Muat ulang DeepSeek Harness, lalu buka JagaLamar**

Tutup lalu buka kembali DeepSeek Harness agar kode Host dan tampilan terbaru dimuat. Klik **JagaLamar** di sidebar DeepSeek Harness. Bila belum terlihat, minta agen: “Periksa status JagaLamar.” Pemasangan yang siap akan menunjukkan versi 1.4.0 dan status **Dijeda**.

**4. Masuk ke JobStreet sekali**

Buka **Ringkasan** di Ruang Kendali lalu klik **Masuk ke JobStreet**. JagaLamar membuka jendela Chrome dengan profil browser plugin dan menunggu sampai login terdeteksi, paling lama sekitar 10 menit. Masuk secara manual di jendela itu. Sesi tersimpan di profil browser plugin, bukan di repositori. JagaLamar tidak meminta password atau OTP Anda. Bila jendela tertutup sebelum selesai, ulangi dengan tombol yang sama. Dari percakapan, minta agen menjalankan `jagalamar_run` mode `login`.

### Mengapa perlu `git clone`?

DeepSeek Harness mengambil kode plugin langsung dari alamat GitHub pada langkah 1. `git clone` bukan cara memasang plugin. Salinan repositori hanya dipakai untuk menjalankan `npm run setup`, karena DeepSeek Harness belum menyiapkan kebutuhan Python dan browser secara otomatis saat plugin ditambahkan.

Jadi, plugin dipasang dari halaman Plugins. Terminal hanya dipakai untuk menyiapkan komponen pendukungnya.

Untuk memperbarui plugin, buka halaman **Plugins**. Bila halaman itu tidak menawarkan pembaruan untuk plugin dari GitHub, copot lalu pasang ulang dari alamat yang sama, kemudian pilih **Enable now**. Setelah memasang atau memperbarui plugin, tutup lalu buka kembali DeepSeek Harness. Data pengguna di `~\.jagalamar` tetap terpisah dari paket plugin.

### Alternatif: pasang dari salinan lokal

Salinan hasil `git clone` pada langkah 2 juga dapat dipasang langsung. Dari folder `jaga-lamar` di PowerShell, salin path absolutnya:

```powershell
(Get-Location).Path
```

Buka **Plugins**, klik **Add plugin**, tempel path tersebut, lalu klik **Install** dan pilih **Enable now**. Setelah itu, buka kembali DeepSeek Harness seperti pada langkah 3. Opsi ini tetap memerlukan `npm run setup` agar komponen Python dan browser tersedia.

## Yang perlu tersedia

- Windows. Rilis ini diuji di Windows; macOS dan Linux belum diuji.
- DeepSeek Harness desktop versi `0.4.0` atau yang kompatibel, dengan koneksi model aktif.
- Git, Node.js 20 atau lebih baru, dan Python 3.11 atau lebih baru. Periksa dengan `git --version`, `node --version`, dan `python --version`.
- Chrome untuk membuka JobStreet. `npm run setup` juga mengunduh Chromium sebagai browser cadangan.
- Koneksi internet dan akun JobStreet Indonesia.

Tidak perlu memasang `jobstreet-auto`, database, atau server. Bladebro dan DonSeTch juga bukan kebutuhan wajib; lihat bagian [alat tambahan](#alat-tambahan-opsional).

## Setelah terpasang

Buka **JagaLamar** di sidebar. Panel mengikuti tema terang atau gelap DeepSeek Harness. Di **Ringkasan** Anda bisa melihat status, memilih jenis penjalanan, mengatur jadwal, dan membuka laporan terbaru.

![Tab Ringkasan JagaLamar menampilkan status aktif, tiga pilihan jenis penjalanan, dan pengiriman hari ini](docs/images/ringkasan.png)

*Contoh tab **Ringkasan** dengan kartu **Mode penjalanan**. Pada contoh ini mode **Langsung apply** terkunci dan kuota hari itu sudah penuh.*

Ruang Kendali memiliki lima tab:

| Tab | Gunanya |
|---|---|
| **Ringkasan** | Melihat status dan jumlah terkirim hari ini, memilih jenis penjalanan, mengatur jam otomatis, serta membuka laporan terbaru. |
| **Profil & Surat** | Mengisi profil dan surat lamaran. Anda dapat mengetik sendiri atau meminta agen membaca CV lalu mengisi drafnya. |
| **Kriteria Lowongan** | Mengatur jenis pekerjaan, lokasi, gaji, dan nilai kecocokan. |
| **Batas Harian** | Mengatur batas maksimal dan target minimum lamaran. |
| **Laporan** | Melihat jumlah lowongan yang diperiksa, alasan seleksi, dan detail lengkap lamaran yang terkirim. |

### Memilih jenis penjalanan

Kartu **Mode penjalanan** di tab Ringkasan meminta Anda memilih satu dari tiga mode:

| Mode | Yang dilakukan |
|---|---|
| **Hanya mencari** | Mencari lowongan, membuka halaman detail, dan menilai kecocokan. Tidak mengisi formulir dan tidak mengirim lamaran. |
| **Minta tinjauan** | Mencari dan menilai, lalu mencoba mengisi formulir untuk hingga 3 kandidat yang direkomendasikan sampai halaman tinjauan. Program tidak menekan tombol kirim. |
| **Langsung apply** | Mencari, menilai, lalu mengirim lamaran hanya untuk kandidat yang direkomendasikan, maksimal sisa batas harian. Mode ini mengirim lamaran nyata. |

Klik salah satu mode untuk langsung menguncinya. Pilihan tersimpan sebagai mode terkunci yang dipakai oleh jadwal otomatis maupun tombol aksi, termasuk saat menunggu jam yang ditetapkan. Sebelum ada mode yang dipilih, tombol untuk menjalankan nonaktif dan jadwal tidak menjalankan apa pun.

Peralihan ke **Langsung apply** meminta konfirmasi tambahan. Mode lain langsung aktif saat dipilih. Anda bisa mengganti mode selama tidak ada proses berjalan; perubahan oleh halaman lain ditolak bila mode sudah berubah lebih dulu.

Tombol untuk menjalankan mode terkunci tetap membuka Chrome dan meminta konfirmasi. Semua mode memerlukan pelamaran aktif. Jika pelamaran dijeda, mode tetap tersimpan tetapi proses tidak berjalan. Anda dapat menekan **Jeda sekarang** selama proses berlangsung; program berhenti di titik aman berikutnya.

### Mengisi profil dan surat dengan AI

Di percakapan DeepSeek Harness, tunjukkan lokasi CV Anda. Contoh:

> Baca CV saya di `Dokumen\CV-saya.pdf`. Buatkan profil JagaLamar dan surat utama untuk bidang keperawatan. Tampilkan dulu, jangan simpan sebelum saya setuju.

Agen memakai koneksi model DeepSeek Harness yang sudah aktif, tanpa kunci API baru. Fakta yang tidak ada di CV akan dikosongkan. Anda memeriksa lalu menyunting hasilnya di tab **Profil & Surat** sebelum menyimpan.

Anda juga dapat mengabaikan AI dan mengisi profil surat sendiri. Satu surat utama bisa ditambah sampai delapan varian untuk bidang berbeda. Setiap varian dapat dipilih lewat kata kunci pada judul lowongan. Bila tidak ada yang cocok, surat utama yang dipakai.

![Tab Profil & Surat JagaLamar dengan penjelasan penggunaan AI, pemberitahuan privasi, dan isian profil](docs/images/profil-surat.png)

*Contoh tab **Profil & Surat** dengan panduan **Dibantu AI** dilipat. Data pribadi pada gambar disamarkan; semua isian dapat diubah sebelum disimpan.*

### Mengatur kriteria dan batas

Pencarian memakai model AI dari koneksi DeepSeek Harness yang sedang dipilih, bukan aturan poin kata kunci. AI membaca arah karier dari daftar kata kunci bersama profil, lalu menyusun **4–8 kueri pencarian** yang saling melengkapi. Kartu hasil pencarian dinilai dari judul, lokasi, gaji, kategori, dan cuplikan sebelum antrean detail dipilih. Deskripsi lengkap dan pertanyaan perusahaan kemudian dinilai terhadap tugas, senioritas, keterampilan, pengalaman, dan harapan gaji.

- Kata kunci dipahami sebagai maksud: padanan peran seperti *Web Developer* dan *Software Engineer* dapat dinilai cocok bila tugasnya sejalan. AI tidak wajib menemukan tulisan yang sama.
- Profil adalah sumber fakta. AI tidak boleh mengarang pengalaman, pendidikan, atau sertifikat.
- Batas **lokasi**, **gaji tercantum minimum**, dan **pengiklan anonim** tetap diperiksa oleh aturan terpisah. AI tidak dapat meloloskan lowongan yang melanggar batas itu.
- Nilai **0** mematikan ambang angka. Nilai **10** paling ketat. Nilai kecocokan adalah penilaian bukti, bukan peluang diterima kerja.

Pada menu **Kriteria Lowongan**, `minScore` sekarang berarti ambang skor AI 0–10. Seluruh 24 kata kunci tidak lagi dijalankan sebagai 24 kueri terpisah. Pengaturan lain seperti batas harian, profil, dan surat tetap sama.

![Tab Kriteria Lowongan berisi pilihan kata kunci pekerjaan, kota awal Bogor, dan lokasi yang diterima](docs/images/kriteria-lowongan.png)

*Tab **Kriteria Lowongan** memakai bahasa sehari-hari. Panduan rinci dilipat agar formulir tetap lapang; klik barisnya untuk membuka. Contoh di atas memakai data contoh.*

Mode **Hanya mencari** membuka halaman detail kandidat yang dipilih AI dan menampilkan keputusan **Direkomendasikan**, **Perlu ditinjau**, atau **Tidak memenuhi syarat** beserta alasannya. Halaman yang gagal dibaca atau deskripsinya kosong masuk **Perlu ditinjau** dan tidak dikirim otomatis. Bila model AI tidak tersedia, mode non-login berhenti sebelum Chrome dibuka.

JobStreet sering hanya menulis kota atau kabupaten induk, misalnya **Bogor, Jawa Barat**, padahal lokasi yang Anda terima berupa kecamatan. Lowongan seperti itu tetap diperiksa di halaman detail. Bila detailnya juga tidak menyebut kecamatan yang diterima, lowongan masuk **Perlu ditinjau**. Untuk menerima seluruh kota atau kabupaten, tambahkan nama kota itu ke **Lokasi yang diterima**. Pilihan seperti **Kabupaten Bogor** atau **Depok** juga mengenali label kota tanpa awalan seperti **Bogor, Jawa Barat**.

Pada batas harian, **batas maksimal** adalah batas keras. Bila diisi 0, tidak ada lamaran baru yang dikirim meskipun ada lowongan yang cocok. **Target minimum** hanya menjadi patokan laporan; nilai 0 berarti tanpa target. Sistem tetap dapat mengirim lowongan yang benar-benar cocok sampai batas maksimal, dan tidak akan mengirim lowongan yang tidak cocok untuk mengejar target.

![Tab Batas Harian menjelaskan perbedaan batas maksimal dan target minimum sebelum dua isian angka](docs/images/batas-harian.png)

*Tab **Batas Harian** menjelaskan kedua angka lewat panduan yang bisa dibuka. Pada contoh ini batas maksimal 3 dan target minimum 0.*

### Membaca laporan

Setiap sesi preview, dry-run, atau apply memperbarui laporan harian. Ringkasan menggabungkan evaluasi semua sesi pada tanggal yang sama dan memakai evaluasi terbaru per lowongan, sehingga item tinjauan dari sesi pagi tetap tampil setelah sesi sore memproses antrean. Laporan tetap dibuat meskipun belum ada lamaran terkirim, sehingga hasil pratinjau bisa dipakai untuk menyesuaikan kriteria.

Tab **Laporan** di Ruang Kendali menampilkan ringkasan harian yang tersusun dari yang paling utama:

1. **Lolos kriteria / terkirim** — kandidat yang direkomendasikan atau berhasil dikirim.
2. **Perlu keputusan** — kandidat yang lolos sebagian pemeriksaan dan menunggu keputusan Anda. Di laporan Markdown, Excel, dan Word kelompok ini masih ditulis **Perlu ditinjau**.
3. **Ditolak berskor cukup tinggi** — kandidat yang ditolak tetapi skornya masih dekat dengan ambang.

Setiap kandidat memuat judul, perusahaan, gaji, status, skor, alasan singkat, dan tautan lowongan. Kandidat yang ditolak jauh di bawah kriteria tidak ditampilkan. Kartu ringkasan menampilkan jumlah terkirim, lolos kriteria, perlu keputusan, ditolak, lowongan unik, dan detail yang diperiksa.

Di bagian **Perlu keputusan**, kartu yang memenuhi syarat memiliki tombol **Masukkan ke antrean berikutnya**. Tombol **Masukkan semua yang memenuhi syarat** menambahkan seluruh kandidat yang layak tanpa membuka dialog, lalu menampilkan pemberitahuan dengan **Urungkan**. Lowongan yang lokasinya belum menyebut kecamatan diminta dikonfirmasi satu per satu dan tidak ikut aksi massal. Kandidat dengan skor di bawah ambang, lowongan tutup, riwayat yang sudah pernah dilamar, atau kegagalan yang tidak pasti tidak diberi tombol antrean.

**Antrean apply berikutnya** tampil sebagai banner di atas daftar laporan. Isinya disimpan di `~\.jagalamar\apply-queue.json` dan diproses lebih dulu pada run **Langsung apply** berikutnya, sebelum rekomendasi yang belum sempat dikirim dan pencarian baru. Menekan tombol antrean tidak membuka browser dan tidak mengirim lamaran sekarang. Saat run berjalan, mesin membaca ulang halaman lowongan dan memeriksa batas gaji, area, riwayat lamaran, blokir perusahaan, serta status lowongan. Persetujuan Anda hanya menggantikan penilaian AI. Item yang terkirim keluar dari antrean; item yang kedaluwarsa setelah 7 hari atau gagal saat dicek ulang dicatat alasannya di **Hasil terbaru**.

Tombol **Buka Excel** dan **Buka Word** membuka laporan di aplikasi desktop default. Tombol **Lihat teks Markdown** menampilkan versi ringkas teks. Rincian lengkap tetap tersedia di `laporan-lengkap-YYYY-MM-DD.md`, Excel, dan Word. Workbook Excel memiliki sheet **Ringkasan**, **Daftar Lamaran**, **Detail Lengkap**, **Hasil Evaluasi**, **Aktivitas Sesi**, dan **Panduan**.

![Tab Laporan JagaLamar menampilkan kartu statistik dan kandidat terkirim berurutan](docs/images/laporan.png)

*Contoh tab **Laporan**: ringkasan per tanggal, kartu statistik, kandidat **Lolos kriteria / terkirim** di urutan atas, dan tautan lowongan.*

![Bagian bawah tab Laporan menampilkan kandidat ditolak berskor cukup tinggi serta tombol buka Excel, Word, dan teks Markdown](docs/images/laporan-berkas.png)

*Bagian bawah tab **Laporan**: kandidat **Ditolak berskor cukup tinggi**, tombol **Buka Excel**, **Buka Word**, dan **Lihat teks Markdown**.*

### Mengatur jam otomatis

JagaLamar memakai jadwal harian DeepSeek Harness (DSH). Saat Anda mengaktifkan plugin atau mengunci mode penjalanan dan jadwal JagaLamar belum ada, plugin membuat jadwal harian pukul **05:00 WIB**. Jam dapat diubah di kartu **Jadwal otomatis DSH** pada tab **Ringkasan**: pilih jam, tekan **Tinjau jam baru**, lalu simpan.

Jadwal hanya berjalan selama DeepSeek Harness terbuka. Saat waktunya tiba, agen memeriksa status plugin: bila plugin sedang dijeda, ada proses berjalan, mode penjalanan belum dikunci, sisa kuota efektif nol, atau status gagal dibaca, tidak ada lamaran yang dijalankan. Bila plugin aktif dan mode terkunci, agen menjalankan `jagalamar_run` satu kali dengan mode yang sama. Pada mode **Langsung apply**, mesin memproses **Antrean apply berikutnya** lebih dulu, lalu rekomendasi yang belum sempat dikirim, baru mencari lowongan baru. Bila antrean tidak dapat dibaca atau sedang dikunci proses lain, run berhenti tanpa mencari lowongan baru dan berkas antrean tidak dihapus.

Kartu jadwal berada tepat di bawah pemilih mode dan menampilkan status **Aktif**, **Dijeda di DSH**, atau **Belum ada jadwal**, jam harian, dan waktu jalan berikutnya. Bila jadwal belum ada, kartu menampilkan peringatan dan tombol **Buat jadwal harian**. Bila jadwal dijeda di DSH, gunakan tombol **Aktifkan jadwal**; plugin tidak mengaktifkannya diam-diam. Bila plugin dijeda, jadwal tidak akan mengirim lamaran sampai plugin diaktifkan kembali. Mengubah jam atau status jadwal tidak mengaktifkan plugin dan tidak mengirim lamaran.

Jadwal DSH tetap tersimpan setelah restart atau saat DeepSeek Harness dibuka kembali. Bila DeepSeek Harness tertutup pada jam jadwal, tugas terbaru yang terlewat dijalankan sekali saat aplikasi dibuka; tidak ada eksekusi selama aplikasi tertutup.

### Mengaktifkan dan menghentikan

Setelah profil, surat, kriteria, dan batas Anda periksa, aktifkan pelamaran lewat **Aktifkan kembali…** atau minta agen. Di kartu **Mode penjalanan**, pilih **Hanya mencari** atau **Minta tinjauan**, lalu tekan tombol jalankan yang sesuai. Untuk mengirim, ganti ke **Langsung apply**, lalu tekan **Kirim lamaran**.

Untuk berhenti, tekan **Jeda sekarang**. Proses yang sedang berjalan berhenti di titik aman berikutnya. Bila belum berhenti dalam 45 detik, proses dihentikan paksa dan hasilnya dilaporkan apa adanya.

## Yang bisa dikerjakan

- **Profil dari CV.** Nama, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, kota, email, dan telepon masuk sebagai draf yang dapat disunting.
- **Surat sesuai pengalaman Anda.** Isi surat disusun dari profil milik Anda dan dapat disunting kapan pun. Saat melamar, nama posisi dan perusahaan diisi otomatis. Surat tetap dirender dari templat tersimpan.
- **Pencarian dan penyaringan dengan AI.** AI memahami kriteria bersama profil, menyusun kueri, menilai judul dan kartu, lalu membaca deskripsi lengkap sebelum memilih kandidat. Batas lokasi, gaji, dan riwayat lamaran tetap diperiksa terpisah. Lowongan atau perusahaan yang sudah pernah dilamar dilewati.
- **Kendali dan bukti.** Setiap sesi mencatat ringkasan Markdown, laporan Excel, laporan Word, catatan sesi, dan log lokal. Ringkasan akhir disusun berurutan dan setiap kandidat memuat tautan lowongan; rincian lengkap tetap tersedia di Excel, Word, dan `laporan-lengkap-*.md`. Pemeriksaan bukti mencocokkan lamaran terkirim hari ini dengan riwayat JobStreet tanpa mengirim lagi.

## Keamanan data

- Profil, surat, pengaturan, riwayat, laporan, cadangan, dan sesi browser berada di `~\.jagalamar`.
- Repositori hanya memuat kode dan contoh kosong. CV, identitas, surat pribadi, log nyata, dan cookie tidak ikut disimpan di GitHub.
- Ketika Anda meminta agen membaca CV, isinya diproses penyedia model melalui koneksi DeepSeek Harness yang Anda pakai. Saat mencari lowongan, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, dan kota dikirim ke penyedia model yang sama untuk menilai kecocokan. Nama, email, telepon, dan alamat tidak ikut dikirim. Tidak ada server atau telemetri milik JagaLamar.
- Semua mode browser, pengaktifan, dan penyimpanan pengaturan memerlukan persetujuan. Memilih mode di Ruang Kendali langsung menguncinya untuk jadwal dan tombol aksi; peralihan ke **Langsung apply** meminta konfirmasi tambahan. Menjalankan mode terkunci tetap meminta konfirmasi sebelum Chrome dibuka. Hanya **Langsung apply** yang mengirim lamaran, dibatasi sisa kuota harian. Tombol **Masuk ke JobStreet** hanya membuka jendela login.
- JagaLamar tidak menjamin wawancara atau tawaran kerja. Hasilnya tetap dibaca dari log dan situs.

## Alat tambahan opsional

Bladebro dan DonSeTch dapat dipasang terpisah di DeepSeek Harness bila Anda membutuhkan bantuan penelusuran browser atau pembacaan halaman web oleh agen. Keduanya bukan syarat untuk memasang atau memakai JagaLamar. Ikuti panduan pemasangan masing-masing.

## Catatan

JagaLamar khusus untuk JobStreet Indonesia dan saat ini hanya diuji di Windows. Login, OTP, dan verifikasi keamanan tetap Anda lakukan sendiri di browser. Pencarian memakai satu kota awal dan kriteria yang tersedia di halaman. Bila tampilan JobStreet berubah, sebagian lowongan dapat dilewati atau gagal; halaman detail yang gagal dibaca ditandai perlu ditinjau dan tidak dikirim otomatis. Pertanyaan formulir yang tidak dikenali tidak dijawab dengan tebakan.

## Bantuan singkat

- **Perintah tidak dikenali:** pasang Git atau Node.js 20+, lalu buka PowerShell baru. Untuk Python, pasang versi 3.11+.
- **Setup terputus:** periksa koneksi internet, lalu jalankan ulang `npm run setup`.
- **Plugin belum tampil:** pastikan JagaLamar sudah aktif di halaman Plugins, lalu tutup dan buka kembali DeepSeek Harness. Bila tetap tidak muncul, pasang kembali dari alamat GitHub dan baca pesan yang ditampilkan DeepSeek Harness.
- **Belum dikenali JobStreet:** buka Ringkasan lalu klik **Masuk ke JobStreet**, selesaikan login di jendela Chrome yang menunggu sampai selesai (paling lama sekitar 10 menit), lalu jalankan kembali. Dari percakapan, minta agen menjalankan `jagalamar_run` mode `login`.
- **Sambungan Ruang Kendali terputus saat proses berjalan:** mesin di komputer mungkin masih bekerja. Periksa status di Ringkasan dan log di `~\.jagalamar\runs`; jangan tekan tombol proses lagi sampai status menunjukkan tidak ada proses aktif. Versi 1.4.0 mengirim denyut berkala agar respons panjang tidak diputus batas tunggu gateway Desktop.
- **Masih berstatus Dijeda:** itu keadaan awal. Tinjau profil, surat, kriteria, dan batas, lalu aktifkan.

## Dukungan

Jika Anda ingin menyampaikan terima kasih atau mendukung pengembangan JagaLamar, Anda dapat mengirim dukungan melalui [Trakteer](https://trakteer.id/devgametutorial/gift).

Lisensi MIT.

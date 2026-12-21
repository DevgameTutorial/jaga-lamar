# JagaLamar

![JagaLamar, plugin otomatisasi pelamaran kerja JobStreet Indonesia untuk DeepSeek Harness](docs/images/jagalamar-banner.png)

JagaLamar membantu Anda melamar kerja di JobStreet melalui DeepSeek Harness. Ia membaca CV, menyiapkan profil dan surat lamaran, mencari lowongan sesuai kriteria, lalu mengirim dalam batas harian yang Anda tentukan.

Semua data tersimpan di komputer Anda. Pelamaran mulai dalam keadaan dijeda dan baru berjalan setelah Anda mengaktifkannya.

## Pasang

Pemasangan terdiri dari dua bagian. Plugin dipasang langsung dari GitHub melalui DeepSeek Harness. Komponen pendukung di komputer disiapkan sekali lewat PowerShell.

**1. Tambahkan plugin di DeepSeek Harness**

Buka halaman **Plugins**, lalu masukkan alamat repositori ini:

```text
https://github.com/DevgameTutorial/jaga-lamar.git
```

Anda juga dapat meminta agen di percakapan:

> Pasang plugin JagaLamar dari https://github.com/DevgameTutorial/jaga-lamar.git lalu aktifkan.

**2. Siapkan komponen pendukung di komputer**

Buka PowerShell, lalu jalankan:

```powershell
git clone https://github.com/DevgameTutorial/jaga-lamar.git
cd jaga-lamar
npm run setup
```

`npm run setup` hanya perlu dijalankan sekali. Perintah ini menyiapkan lingkungan Python khusus, pustaka pembuat laporan, dan browser cadangan di folder `~\.jagalamar`. Prosesnya membutuhkan koneksi internet dan tidak mengirim lamaran atau meminta akun JobStreet.

**3. Buka JagaLamar dan periksa keadaan**

Klik **JagaLamar** di sidebar DeepSeek Harness. Bila belum terlihat, minta agen: “Periksa status JagaLamar.” Pemasangan yang siap akan menunjukkan versi 1.1.0 dan status **Dijeda**.

**4. Masuk ke JobStreet sekali**

Buka **Ringkasan** di Ruang Kendali lalu klik **Masuk ke JobStreet**. JagaLamar membuka jendela Chrome dengan profil browser plugin dan menunggu sampai login terdeteksi, paling lama sekitar 10 menit. Masuk secara manual di jendela itu. Sesi tersimpan di profil browser plugin, bukan di repositori. JagaLamar tidak meminta password atau OTP Anda. Bila jendela tertutup sebelum selesai, ulangi dengan tombol yang sama. Dari percakapan, minta agen menjalankan `jagalamar_run` mode `login`.

### Mengapa perlu `git clone`?

DeepSeek Harness mengambil kode plugin langsung dari alamat GitHub pada langkah 1. `git clone` bukan cara memasang plugin. Salinan repositori hanya dipakai untuk menjalankan `npm run setup`, karena DeepSeek Harness belum menyiapkan kebutuhan Python dan browser secara otomatis saat plugin ditambahkan.

Jadi, plugin dipasang dari halaman Plugins. Terminal hanya dipakai untuk menyiapkan komponen pendukungnya.

## Yang perlu tersedia

- Windows. Rilis ini diuji di Windows; macOS dan Linux belum diuji.
- DeepSeek Harness desktop versi `0.3.0-rc.4` atau yang kompatibel, dengan koneksi model aktif.
- Git, Node.js 20 atau lebih baru, dan Python 3.11 atau lebih baru. Periksa dengan `git --version`, `node --version`, dan `python --version`.
- Chrome. Bila tidak terpasang, browser cadangan diunduh otomatis saat setup.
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

Mulai dari nilai kecocokan **5**. Sebelum memilih kandidat, JagaLamar membuka halaman detail dan membaca deskripsi lowongan. Lowongan membutuhkan sedikitnya **dua sinyal bukti berbeda** dari deskripsi, judul, kategori, atau keterampilan profil; alternatifnya, dua kata kunci peran berbeda muncul di deskripsi. Judul saja tidak cukup. Frasa peran seperti `backend developer` juga mengenali `backend engineer`.

- Skor bukti 0–10 memberi 5 poin untuk kata kunci peran di deskripsi (6 bila dua kata kunci berbeda), 2 untuk judul (3 bila dua), 1 untuk kategori, maksimal 2 untuk keterampilan profil yang disebut lowongan, dan 1 untuk gaji yang memenuhi harapan.
- Nilai **0** mematikan ambang angka, tetapi lowongan tetap harus melewati syarat wajib dan syarat bukti di atas.
- Nilai **10** paling ketat. Hanya lowongan dengan bukti kuat di beberapa tanda yang lolos. Banyak lowongan layak bisa tersaring.
- Nilai kecocokan bukan peluang diterima kerja.

![Tab Kriteria Lowongan berisi pilihan kata kunci pekerjaan, kota awal Bogor, dan lokasi yang diterima](docs/images/kriteria-lowongan.png)

*Tab **Kriteria Lowongan** memakai bahasa sehari-hari. Panduan rinci dilipat agar formulir tetap lapang; klik barisnya untuk membuka. Contoh di atas memakai pengaturan milik pengembang.*

Mode **Hanya mencari** membuka halaman detail setiap kandidat dan menampilkan keputusan **Direkomendasikan**, **Perlu ditinjau**, atau **Tidak memenuhi syarat** beserta kutipan buktinya. Halaman yang gagal dibaca atau deskripsinya terlalu pendek masuk **Perlu ditinjau** dan tidak dikirim otomatis.

JobStreet sering hanya menulis kota atau kabupaten induk, misalnya **Bogor, Jawa Barat**, padahal lokasi yang Anda terima berupa kecamatan. Lowongan seperti itu tetap diperiksa di halaman detail. Bila detailnya juga tidak menyebut kecamatan yang diterima, lowongan masuk **Perlu ditinjau**. Untuk menerima seluruh kota atau kabupaten, tambahkan nama kota itu ke **Lokasi yang diterima**. Pilihan seperti **Kabupaten Bogor** atau **Depok** juga mengenali label kota tanpa awalan seperti **Bogor, Jawa Barat**.

Pada batas harian, **batas maksimal** adalah batas keras. Bila diisi 0, tidak ada lamaran baru yang dikirim meskipun ada lowongan yang cocok. **Target minimum** hanya menjadi patokan laporan; nilai 0 berarti tanpa target. Sistem tetap dapat mengirim lowongan yang benar-benar cocok sampai batas maksimal, dan tidak akan mengirim lowongan yang tidak cocok untuk mengejar target.

![Tab Batas Harian menjelaskan perbedaan batas maksimal dan target minimum sebelum dua isian angka](docs/images/batas-harian.png)

*Tab **Batas Harian** menjelaskan kedua angka lewat panduan yang bisa dibuka. Pada contoh ini batas maksimal 3 dan target minimum 0.*

### Membaca laporan

Setiap sesi preview, dry-run, atau apply memperbarui laporan harian. Laporan tetap dibuat meskipun belum ada lamaran terkirim, sehingga hasil pratinjau bisa dipakai untuk menyesuaikan kriteria.

Tab **Laporan** di Ruang Kendali menampilkan ringkasan harian yang tersusun dari yang paling utama:

1. **Lolos kriteria / terkirim** — kandidat yang direkomendasikan atau berhasil dikirim.
2. **Perlu ditinjau** — kandidat yang lolos sebagian pemeriksaan dan perlu dibaca manusia.
3. **Ditolak berskor cukup tinggi** — kandidat yang ditolak tetapi skornya masih dekat dengan ambang.

Setiap kandidat memuat judul, perusahaan, gaji, status, skor, alasan singkat, dan tautan lowongan. Kandidat yang ditolak jauh di bawah kriteria tidak ditampilkan. Kartu ringkasan menampilkan jumlah terkirim, lolos kriteria, perlu ditinjau, ditolak, lowongan unik, dan detail yang diperiksa.

Tombol **Buka Excel** dan **Buka Word** membuka laporan di aplikasi desktop default. Tombol **Lihat teks Markdown** menampilkan versi ringkas teks. Rincian lengkap tetap tersedia di `laporan-lengkap-YYYY-MM-DD.md`, Excel, dan Word. Workbook Excel memiliki sheet **Ringkasan**, **Daftar Lamaran**, **Detail Lengkap**, **Hasil Evaluasi**, **Aktivitas Sesi**, dan **Panduan**.

![Tab Laporan JagaLamar menampilkan kartu statistik dan kandidat terkirim berurutan](docs/images/laporan.png)

*Contoh tab **Laporan**: ringkasan per tanggal, kartu statistik, kandidat **Lolos kriteria / terkirim** di urutan atas, dan tautan lowongan.*

![Bagian bawah tab Laporan menampilkan kandidat ditolak berskor cukup tinggi serta tombol buka Excel, Word, dan teks Markdown](docs/images/laporan-berkas.png)

*Bagian bawah tab **Laporan**: kandidat **Ditolak berskor cukup tinggi**, tombol **Buka Excel**, **Buka Word**, dan **Lihat teks Markdown**.*

### Mengatur jam otomatis

Pada kartu jadwal di **Ringkasan**, pilih jam berjalan dalam WIB, tekan **Tinjau jam baru**, lalu simpan. Bila jadwal belum ada, JagaLamar membuat jadwal harian baru. Mengubah jam tidak mengaktifkan pelamaran dan tidak mengirim lamaran.

### Mengaktifkan dan menghentikan

Setelah profil, surat, kriteria, dan batas Anda periksa, aktifkan pelamaran lewat **Aktifkan kembali…** atau minta agen. Di kartu **Mode penjalanan**, pilih **Hanya mencari** atau **Minta tinjauan**, lalu tekan tombol jalankan yang sesuai. Untuk mengirim, ganti ke **Langsung apply**, lalu tekan **Kirim lamaran**.

Untuk berhenti, tekan **Jeda sekarang**. Proses yang sedang berjalan berhenti di titik aman berikutnya. Bila belum berhenti dalam 45 detik, proses dihentikan paksa dan hasilnya dilaporkan apa adanya.

## Yang bisa dikerjakan

- **Profil dari CV.** Nama, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, kota, email, dan telepon masuk sebagai draf yang dapat disunting.
- **Surat sesuai pengalaman Anda.** Isi surat disusun dari profil milik Anda dan dapat disunting kapan pun. Saat melamar, nama posisi dan perusahaan diisi otomatis. AI tidak dipanggil lagi per lamaran.
- **Pencarian dan penyaringan berbasis deskripsi.** Mesin membuka halaman detail sebelum memilih kandidat. Kata kunci peran di deskripsi, judul, kategori, keterampilan profil, dan gaji menjadi bukti. Keterampilan berasal dari profil yang disetujui. Lowongan tanpa deskripsi terbaca masuk **Perlu ditinjau**. Lowongan atau perusahaan yang sudah pernah dilamar dilewati.
- **Kendali dan bukti.** Setiap sesi mencatat ringkasan Markdown, laporan Excel, laporan Word, catatan sesi, dan log lokal. Ringkasan akhir disusun berurutan dan setiap kandidat memuat tautan lowongan; rincian lengkap tetap tersedia di Excel, Word, dan `laporan-lengkap-*.md`. Pemeriksaan bukti mencocokkan lamaran terkirim hari ini dengan riwayat JobStreet tanpa mengirim lagi.

## Keamanan data

- Profil, surat, pengaturan, riwayat, laporan, cadangan, dan sesi browser berada di `~\.jagalamar`.
- Repositori hanya memuat kode dan contoh kosong. CV, identitas, surat pribadi, log nyata, dan cookie tidak ikut disimpan di GitHub.
- Ketika Anda meminta agen membaca CV, isinya diproses penyedia model melalui koneksi DeepSeek Harness yang Anda pakai. Tidak ada server atau telemetri milik JagaLamar.
- Semua mode browser, pengaktifan, dan penyimpanan pengaturan memerlukan persetujuan. Memilih mode di Ruang Kendali langsung menguncinya untuk jadwal dan tombol aksi; peralihan ke **Langsung apply** meminta konfirmasi tambahan. Menjalankan mode terkunci tetap meminta konfirmasi sebelum Chrome dibuka. Hanya **Langsung apply** yang mengirim lamaran, dibatasi sisa kuota harian. Tombol **Masuk ke JobStreet** hanya membuka jendela login.
- JagaLamar tidak menjamin wawancara atau tawaran kerja. Hasilnya tetap dibaca dari log dan situs.

## Alat tambahan opsional

Bladebro dan DonSeTch dapat dipasang terpisah di DeepSeek Harness bila Anda membutuhkan bantuan penelusuran browser atau pembacaan halaman web oleh agen. Keduanya bukan syarat untuk memasang atau memakai JagaLamar. Ikuti panduan pemasangan masing-masing.

## Catatan

JagaLamar khusus untuk JobStreet Indonesia dan saat ini hanya diuji di Windows. Login, OTP, dan verifikasi keamanan tetap Anda lakukan sendiri di browser. Pencarian memakai satu kota awal dan kriteria yang tersedia di halaman. Bila tampilan JobStreet berubah, sebagian lowongan dapat dilewati atau gagal; halaman detail yang gagal dibaca ditandai perlu ditinjau dan tidak dikirim otomatis. Pertanyaan formulir yang tidak dikenali tidak dijawab dengan tebakan.

## Bantuan singkat

- **Perintah tidak dikenali:** pasang Git atau Node.js 20+, lalu buka PowerShell baru. Untuk Python, pasang versi 3.11+.
- **Setup terputus:** periksa koneksi internet, lalu jalankan ulang `npm run setup`.
- **Plugin belum tampil:** periksa entri JagaLamar di halaman Plugins, lalu muat ulang atau aktifkan. Bila tetap tidak muncul, pasang kembali dari alamat GitHub dan baca pesan yang ditampilkan DeepSeek Harness.
- **Belum dikenali JobStreet:** buka Ringkasan lalu klik **Masuk ke JobStreet**, selesaikan login di jendela Chrome yang menunggu sampai selesai (paling lama sekitar 10 menit), lalu jalankan kembali. Dari percakapan, minta agen menjalankan `jagalamar_run` mode `login`.
- **Masih berstatus Dijeda:** itu keadaan awal. Tinjau profil, surat, kriteria, dan batas, lalu aktifkan.

## Dukungan

Jika Anda ingin menyampaikan terima kasih atau mendukung pengembangan JagaLamar, Anda dapat mengirim dukungan melalui [Trakteer](https://trakteer.id/devgametutorial/gift).

Lisensi MIT.

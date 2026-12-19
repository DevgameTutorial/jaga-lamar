# JagaLamar

JagaLamar adalah plugin DeepSeek Harness untuk melamar kerja di JobStreet. Plugin membaca CV Anda, membantu menyiapkan profil dan surat lamaran, mencari lowongan yang cocok, lalu mengirimkannya dalam batas harian yang Anda tentukan.

Pelamaran selalu mulai dalam keadaan dijeda. Tidak ada lamaran yang dikirim sampai Anda mengaktifkannya dan memberikan izin untuk proses tersebut.

## Pasang

Plugin ini diambil langsung dari GitHub. Anda tidak perlu menempelkan folder plugin ke dalam DeepSeek Harness.

1. Buka halaman **Plugins** di DeepSeek Harness, lalu tambahkan alamat repositori berikut:

   ```text
   https://github.com/DevgameTutorial/jaga-lamar.git
   ```

   Anda juga bisa meminta langsung kepada agen:

   > Pasang plugin JagaLamar dari https://github.com/DevgameTutorial/jaga-lamar.git lalu aktifkan.

2. Buka PowerShell di komputer yang sama, lalu siapkan kebutuhan mesinnya satu kali:

   ```powershell
   git clone https://github.com/DevgameTutorial/jaga-lamar.git
   cd jaga-lamar
   npm run setup
   ```

   Perintah terakhir membuat lingkungan Python khusus di `~\.jagalamar\venv`, memasang Playwright, python-docx, openpyxl, lalu mengunduh Chromium. Chrome yang sudah ada di komputer tetap dicoba lebih dulu. Bagian ini tidak mengirim lamaran dan tidak meminta akun JobStreet.

3. Setelah pemasangan selesai, buka **JagaLamar** di sidebar DeepSeek Harness. Minta agen memeriksa status bila sidebar belum menampilkannya:

   > Periksa status JagaLamar.

   Pemasangan baru yang benar akan menunjukkan versi 1.0.0, mesin siap, dan status **Dijeda**.

4. Saat pertama memakai mode yang membuka browser, masuk ke JobStreet secara manual di jendela yang dibuka JagaLamar. Sesi login tersimpan di profil browser plugin. JagaLamar tidak meminta password atau OTP Anda.

### Kenapa masih ada `git clone` dan `npm run setup`?

`git clone` di atas hanya dipakai untuk menjalankan pemasang kebutuhan mesin. Plugin sendiri sudah dipasang DeepSeek Harness dari alamat GitHub pada langkah 1.

Saat ini DeepSeek Harness bisa mengambil kode plugin dari GitHub, tetapi belum menjalankan persiapan Python dan browser secara otomatis. Karena itu mesin perlu disiapkan sekali lewat terminal. Belum ada cara memasang dan langsung memakai seluruh fitur hanya dari tombol tambah plugin tanpa menyiapkan kebutuhan tersebut.

Bila pemasangan terputus, jalankan ulang `npm run setup`. Untuk memeriksa prasyarat tanpa memasang apa pun, gunakan `npm run setup -- --check`.

## Yang perlu ada sebelum mulai

Pastikan komputer memenuhi daftar ini sebelum memasang:

- **Windows.** Rilis ini diuji di Windows. macOS dan Linux belum diuji.
- **DeepSeek Harness desktop** versi `0.3.0-rc.4` atau yang kompatibel, dengan koneksi model yang sudah aktif.
- **Git, Node.js 20+, dan Python 3.11+.** Periksa dengan `git --version`, `node --version`, dan `python --version`.
- **Chrome.** Disarankan sudah terpasang. Jika tidak ada, Chromium dari Playwright dipakai sebagai cadangan.
- **Internet dan akun JobStreet Indonesia.** Dibutuhkan untuk mengunduh kebutuhan, membaca CV dengan model, dan login sekali di browser.

Anda tidak perlu memasang `jobstreet-auto`, database, atau server. Bladebro dan DonSeTch juga tidak wajib; keduanya alat MCP opsional yang dibahas di bagian akhir.

## Cara memakai

1. Buka **JagaLamar → Profil & Surat**. Anda dapat mengisi sendiri atau meminta agen membaca CV Anda:

   > Baca CV saya di `Dokumen\CV-saya.pdf`. Buat draf profil, usulkan kriteria yang sesuai, dan tulis surat utama untuk bidang keperawatan. Tampilkan dulu, jangan simpan sebelum saya setuju.

   Agen memakai koneksi DeepSeek Harness yang sudah aktif, jadi tidak perlu kunci API tambahan. Fakta yang tidak ada di CV dibiarkan kosong. Periksa dan sunting hasilnya, lalu tinjau sebelum menyimpan.

2. Buka **Kriteria Lowongan** untuk mengatur pekerjaan yang dicari, satu kota awal, lokasi yang diterima, gaji, dan nilai kecocokan. Nilai 5 adalah titik seimbang untuk mulai. Nilai 0 berarti tanpa saringan skor, sedangkan nilai 10 paling ketat dan dapat melewati banyak lowongan yang belum tentu buruk.

3. Buka **Batas Harian** dan atur jumlah lamaran yang boleh dikirim. Batas maksimal adalah aturan keras dari 0 sampai 5. Bila diisi 0, tidak ada lamaran baru yang dikirim meskipun ada lowongan cocok. Target minimum hanya menjadi patokan laporan; nilai 0 berarti tanpa target, dan sistem tetap dapat mengirim lowongan yang benar-benar cocok sampai batas maksimal.

4. Atur jam jalan otomatis di kartu jadwal pada **Ringkasan**. Pilih jam 24 jam WIB, tekan **Tinjau jam baru**, lalu simpan. Bila jadwal belum ada, plugin membuatnya sekali. Mengubah jam tidak mengaktifkan pelamaran.

5. Setelah semuanya Anda periksa, aktifkan pelamaran lewat **Aktifkan kembali…** atau minta agen mengaktifkannya. Sebelum mengirim beneran, minta agen menampilkan pratinjau kandidat dan mencoba formulir tanpa mengirim. Bila sudah yakin, berikan perintah yang jelas beserta batasnya.

Untuk berhenti, tekan **Jeda sekarang**. Jeda langsung berlaku dan bersifat melindungi. Proses yang sedang berjalan diminta berhenti di titik aman berikutnya. Jika belum berhenti dalam 45 detik, proses dihentikan paksa dan hasilnya dilaporkan apa adanya.

## Yang bisa dikerjakan

- **Membaca CV menjadi profil terpakai.** Nama, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, kota, email, dan telepon disimpan sebagai teks yang dapat Anda sunting.
- **Menyusun surat yang sesuai dengan Anda.** Buat satu surat utama dan sampai delapan varian. Atur kata kunci judul lowongan untuk memilih varian yang dipakai. Semua teks berasal dari profil dan katalog milik pengguna, bukan templat pribadi yang ditanam di kode.
- **Mengirim tanpa memanggil AI lagi.** Saat melamar, mesin mengisi tempat seperti `{{nama_posisi}}`, `{{nama_perusahaan}}`, `{{nama}}`, dan `{{pengalaman}}` dari data tersimpan. Tidak ada biaya model tambahan per lamaran.
- **Menghindari pengiriman ganda dan tidak relevan.** Lowongan atau perusahaan yang sudah pernah dilamar dilewati. Lokasi, kata kunci, gaji tercantum minimum, nilai kecocokan, dan batas harian diperiksa sebelum mengirim.
- **Memberi laporan.** Setiap proses menulis ringkasan Markdown, laporan Excel dan Word, serta log lokal. Pemeriksaan bukti mencocokkan daftar terkirim hari ini dengan riwayat JobStreet tanpa mengirim lamaran.

Ruang Kendali memiliki lima tab: **Ringkasan**, **Profil & Surat**, **Kriteria Lowongan**, **Batas Harian**, dan **Laporan**. Semua teks berbahasa Indonesia, mengikuti tema terang atau gelap DSH, dan halaman tidak memiliki tombol menjalankan atau mengirim lamaran.

## Data dan keamanan

- Folder data bawaan adalah `~\.jagalamar`. Isinya mencakup profil, surat, pengaturan, status, riwayat, laporan, cadangan, dan profil browser.
- Paket di GitHub hanya berisi kode serta contoh kosong. CV, identitas, surat pribadi, log nyata, dan cookie tidak pernah masuk repositori.
- Tidak ada server atau telemetri milik JagaLamar. Saat Anda meminta agen membaca CV, isinya dikirim melalui koneksi penyedia model DeepSeek Harness yang sudah Anda pakai.
- Status yang hilang atau rusak selalu dianggap dijeda. Semua mode browser, pengaktifan, penyimpanan kriteria, profil, surat, dan perubahan jadwal memerlukan persetujuan.
- JagaLamar tidak menjamin wawancara atau pekerjaan. AI membantu penyiapan; bukti hasil tetap dibaca dari log dan situs.

## Alat tambahan opsional

Bladebro dan DonSeTch adalah alat MCP di DeepSeek Harness. Keduanya tidak diperlukan untuk memasang atau menjalankan mesin JagaLamar. Mesin tidak memanggil Bladebro, tidak memakai folder profilnya, dan tidak bergantung pada DonSeTch.

Anda boleh memasangnya terpisah bila membutuhkan bantuan penelusuran browser atau pembacaan halaman web oleh agen. Ikuti petunjuk pemasangan masing-masing di DSH.

## Batas versi 1.0.0

- Pencarian baru memakai satu kota awal. Filter bentuk pekerjaan, cara kerja, wilayah dikecualikan, dan beberapa kota sekaligus belum ada.
- Unggah CV dan pemanggilan AI belum berupa satu tombol di halaman. Saat ini agen membaca CV di percakapan lalu menyimpan draf yang Anda sunting di Profil & Surat.
- Login, OTP, dan verifikasi keamanan JobStreet tidak diotomatiskan.
- Perubahan tampilan JobStreet dapat membuat sebagian lowongan dilewati atau gagal. Pertanyaan formulir yang tidak dikenali tidak dijawab dengan tebakan.
- macOS, Linux, banyak akun dalam satu profil, dan pemulihan pengaturan langsung dari halaman belum diuji atau belum tersedia.

## Jika ada masalah

- `git`, `node`, atau `npm` tidak dikenali: pasang Git untuk Windows atau Node.js 20+, lalu buka PowerShell baru.
- `python` tidak ditemukan saat setup: pasang Python 3.11+, atau sebut lokasinya melalui variabel `JAGALAMAR_PYTHON` sebelum menjalankan `npm run setup`.
- Unduhan terhenti: jalankan ulang `npm run setup`. Bila Chrome sudah terpasang dan Anda ingin melewati unduhan Chromium, pakai `npm run setup -- --skip-browser`.
- Plugin belum terlihat: periksa entri JagaLamar di halaman Plugins, lalu muat ulang atau aktifkan. Jika masih belum ada, ulangi pemasangan dari alamat GitHub dan periksa pesan dari DSH.
- Belum dikenali akun JobStreet: login manual di jendela Chrome yang dibuka JagaLamar, lalu jalankan kembali dengan izin.
- Status masih Dijeda: itu memang keadaan awal yang aman. Tinjau profil, surat, kriteria, batas, lalu aktifkan secara terpisah.

## Kontribusi

```powershell
npm run check
npm test
python -B -m unittest discover -s test -p "engine*.py" -v
```

Tes JavaScript memeriksa layanan, delapan tool, route halaman, dan masukan pengguna dengan mesin tiruan. Tes Python menjalankan mesin asli dengan browser tiruan untuk memeriksa batas, jeda, larangan kirim saat uji, penilaian kecocokan, laporan, dan surat. Tidak ada tes yang mengirim lamaran nyata.

Baca [arsitektur](docs/ARCHITECTURE.md), [peta pengembangan](docs/ROADMAP.md), [keamanan](SECURITY.md), [panduan kontribusi](CONTRIBUTING.md), dan [catatan perubahan](CHANGELOG.md). Versi dibekukan pada **1.0.0** sampai pemilik meminta perubahan. Lisensi MIT.

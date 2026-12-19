# JagaLamar

**Pelamaran kerja JobStreet yang berjalan dengan aturan Anda, berhenti saat Anda minta, dan menyimpan bukti.**

JagaLamar adalah plugin mandiri untuk DeepSeek Harness. Ia membaca CV untuk menyiapkan profil dan surat lamaran, mencari lowongan sesuai kriteria, menilai kecocokan, lalu mengirim lamaran dalam batas harian yang Anda tetapkan. Semua tindakan yang menyentuh akun JobStreet memerlukan persetujuan Anda.

Rilis **1.0.0** · [Pasang dari GitHub](#pasang-dari-github) · [Mulai memakai](#mulai-memakai)

## Yang dapat dilakukan

| Kebutuhan Anda | JagaLamar membantu dengan cara |
|---|---|
| Bersiap melamar kerja | Agen membaca CV melalui koneksi DeepSeek Harness, lalu membuat draf profil, kriteria, surat utama, dan varian surat untuk bidang yang Anda kuasai. |
| Mencari peluang | Mencari lowongan berdasarkan kata kunci, kota awal, lokasi yang diterima, gaji, dan nilai kecocokan Anda. |
| Mencoba sebelum mengirim | Mode pratinjau menampilkan kandidat beserta nilainya. Mode uji formulir mengisi formulir nyata sampai halaman tinjauan tanpa menekan tombol kirim. |
| Mengirim dengan kendali | Mengirim memakai profil dan surat tersimpan, berhenti pada batas maksimal harian, dan melewati lowongan atau perusahaan yang sudah pernah dilamar. |
| Mengatur waktunya sendiri | Memilih jam jalan otomatis harian dalam WIB melalui Ringkasan atau agen. |
| Melihat hasil | Menyusun ringkasan Markdown, laporan Excel, dan dokumen Word. Pemeriksaan bukti membandingkan lamaran terkirim hari ini dengan riwayat JobStreet. |
| Mengambil alih kapan pun | **Jeda sekarang** menutup status aktif. Proses yang sedang berjalan berhenti di titik aman berikutnya; setelah batas waktu 45 detik, proses dihentikan paksa dan hal itu dilaporkan. |

## Kelebihan

**Mandiri dalam satu paket.** Mesin pencarian, formulir, pengiriman, surat, dan laporan sudah berada di dalam plugin. Anda tidak perlu memasang aplikasi pendamping atau mengatur repositori mesin terpisah.

**Surat ditulis dari pengalaman Anda sendiri.** Agen membantu menyusun profil dan beberapa draf surat dari CV. Semua teks dapat disunting di Ruang Kendali: tambah varian untuk bidang lain, pilih surat utama, dan atur kata kunci judul yang menentukan varian terpakai. Paket tidak membawa identitas atau templat pribadi siapa pun.

**AI membantu saat menyiapkan, bukan menulis ulang setiap lamaran.** Setelah profil dan surat disimpan, pengiriman merender templat yang sudah Anda setujui. Tidak ada panggilan model per lowongan, sehingga biaya dan hasilnya lebih dapat diulang.

**Batas maksimal tidak bias oleh target.** Target minimum hanya dicatat dan dilaporkan. Bila lowongan yang benar-benar cocok sedikit atau tidak ada, sistem berhenti di bawah target dan melaporkan kekurangannya. Ia tidak melonggarkan kriteria, mengarang jawaban formulir, atau melewati batas maksimal.

**Data milik Anda tetap di komputer Anda.** Profil, surat, kriteria, riwayat, laporan, cadangan, dan sesi browser tersimpan di folder data plugin. Log tidak dikirim ke server JagaLamar dan paket tidak memuat telemetri.

## Alur kerja

```text
CV Anda → profil dan surat yang Anda tinjau → kriteria dan batas harian
        → pratinjau kandidat → uji formulir tanpa kirim → pengiriman berizin
        → ringkasan, laporan, dan pemeriksaan bukti
```

AI dipakai pada tahap penyiapan. Anda dapat mengisi semuanya secara manual bila tidak ingin memakai bantuan AI.

## Yang perlu disiapkan

| Kebutuhan | Keterangan |
|---|---|
| Windows | Lingkungan yang diuji untuk rilis ini. macOS dan Linux belum diuji. |
| DeepSeek Harness desktop | Versi yang diuji: `0.3.0-rc.4`. Pastikan agen dan Plugin Manager berjalan. |
| Koneksi model aktif | Untuk agen membaca CV dan membantu penyiapan. Pengiriman memakai templat tersimpan tidak memerlukan panggilan model. |
| Git | Diperlukan DeepSeek Harness untuk mengambil plugin dari alamat GitHub. |
| Node.js 20 atau lebih baru | Menjalankan plugin dan perintah `npm run setup`. |
| Python 3.11 atau lebih baru | Menjalankan mesin dan lingkungan pustaka terisolasi. |
| Chrome | Cara terbaik untuk sesi JobStreet. Bila tidak terpasang, pemasang menyediakan Chromium cadangan. |
| Internet dan akun JobStreet Indonesia | Untuk mengunduh kebutuhan, memproses CV oleh model, dan login manual sekali di browser plugin. |

Tidak perlu database, server, akun cloud JagaLamar, kunci API tambahan, atau `jobstreet-auto`. **Bladebro dan DonSeTch juga tidak wajib.** Keduanya alat MCP opsional di luar mesin inti.

## Pasang dari GitHub

### 1. Siapkan mesin di komputer

Unduh salinan repositori sekali, lalu jalankan pemasang dari folder itu:

```powershell
git clone https://github.com/DevgameTutorial/jaga-lamar.git
cd jaga-lamar
npm run setup
```

Perintah `npm run setup` membuat lingkungan Python terisolasi di `~/.jagalamar/venv`, memasang Playwright, `python-docx`, dan `openpyxl`, kemudian mengunduh Chromium. Chrome yang sudah terpasang di komputer tetap dicoba lebih dulu. Login tidak dilakukan di tahap ini dan tidak ada lamaran yang dikirim.

Untuk memeriksa kesiapan tanpa memasang pustaka, gunakan `npm run setup -- --check`. Bila yakin Chrome sudah terpasang dan tidak ingin mengunduh Chromium, gunakan `npm run setup -- --skip-browser`. Bila unduhan terhenti, ulangi perintah yang sama; lingkungan yang sudah selesai tidak dibuat ulang.

### 2. Pasang plugin di DeepSeek Harness

Buka **Plugins** di sidebar DeepSeek Harness, lalu masukkan alamat repositori:

```text
https://github.com/DevgameTutorial/jaga-lamar.git
```

Alternatifnya, minta langsung kepada agen di percakapan:

> Pasang plugin JagaLamar dari https://github.com/DevgameTutorial/jaga-lamar.git lalu aktifkan.

DeepSeek Harness mengambil paket `dsh-jagalamar` dari repositori itu, mendaftarkan plugin, tool agen, panduan **Job-Hunting-Agent**, serta halaman **Ruang Kendali** di sidebar. Setelah berhasil, entri JagaLamar akan tersedia tanpa perlu menyalin berkas ke folder profil dengan tangan. Bila DSH meminta persetujuan atau menerima hasil pemasangan, ikuti petunjuknya.

### 3. Periksa dan login sekali

Buka sidebar **JagaLamar**, atau minta agen: “Periksa status JagaLamar.” Keadaan yang benar untuk pemasangan baru adalah versi **1.0.0**, mesin siap, dan status **Dijeda**.

Saat pertama kali menjalankan mode yang membuka browser, masuk ke JobStreet secara manual di jendela Chrome yang dibuka JagaLamar. Sesi tersimpan di profil browser plugin. JagaLamar tidak meminta password atau OTP.

## Mulai memakai

1. **Buka Profil & Surat.** Isi sendiri atau minta agen di percakapan:

   > Baca CV saya di `Dokumen\CV-saya.pdf`. Buat draf profil JagaLamar, usulkan kriteria yang sesuai, dan tulis surat utama untuk bidang [bidang Anda]. Tampilkan dulu hasilnya, jangan simpan sebelum saya setuju.

   Agen membaca CV melalui koneksi API DeepSeek Harness yang sudah aktif. Fakta yang tidak ada di CV dibiarkan kosong. Gaji yang diharapkan, lokasi, dan kesediaan shift merupakan keputusan Anda. Setelah puas, tinjau dan simpan di Ruang Kendali.

2. **Atur Kriteria Lowongan.** Pilih kata kunci pekerjaan, satu kota awal, lokasi yang diterima, gaji yang diharapkan, gaji minimum yang tercantum, dan nilai kecocokan minimum. Panduan di halaman menjelaskan arti nilai 0, 5, dan 10.

3. **Atur Batas Harian.** Tentukan batas maksimal dan target minimum. Pilih jam jalan otomatis dalam WIB pada kartu jadwal di Ringkasan, lalu tinjau dan simpan.

4. **Tinjau sebelum mengirim.** Minta agen menampilkan pratinjau kandidat. Setelah yakin, coba satu formulir tanpa mengirim. Bila sudah siap, aktifkan pelamaran secara terpisah lalu berikan perintah kirim dengan batas yang jelas, misalnya: “Kirim paling banyak 1 lamaran hari ini.”

Semua tindakan berisiko memerlukan persetujuan. Menyimpan profil, surat, pengaturan, atau jam jadwal tidak pernah mengaktifkan pelamaran.

## Ruang Kendali

| Tab | Isi |
|---|---|
| **Ringkasan** | Status dijeda atau aktif, pengiriman hari ini terhadap batas tersimpan dan berlaku, sisa sampai batas, target minimum, proses berjalan, pengatur jam jadwal harian, laporan terbaru. |
| **Profil & Surat** | Profil untuk mengisi templat, surat utama, hingga delapan varian, aturan pemilihan varian berdasarkan judul, tinjau, simpan, dan batalkan. |
| **Kriteria Lowongan** | Lowongan yang dicari, gaji, dan nilai kecocokan beserta panduan tingkat ketatnya. |
| **Batas Harian** | Perbedaan batas maksimal dan target minimum, isian angka dengan penjelasan, contoh perhitungan, dan catatan cadangan. |
| **Laporan** | Daftar laporan lokal dan pembaca ringkasan Markdown. Berkas Excel dan Word dibuka melalui agen sebagai kartu berkas. |

## Surat yang fleksibel

Isi surat berasal dari profil dan katalog milik pengguna, bukan dari teks pribadi yang tertanam di kode. Tempat isian yang dikenali:

```text
{{nama}} {{kota}} {{email}} {{telepon}} {{ringkasan}} {{pendidikan}}
{{pengalaman}} {{keterampilan}} {{sertifikasi}} {{portofolio}}
{{ketersediaan}} {{nama_posisi}} {{nama_perusahaan}}
```

Setiap varian memiliki nama dan isi. Aturan pemilihan berisi kata kunci judul dan varian yang dipakai, diperiksa dari atas ke bawah. Bila tidak ada judul yang cocok, surat utama digunakan. Nama posisi dan perusahaan diisi dari lowongan saat melamar. Isian tidak dikenal atau tanda tempat isian yang rusak ditolak saat tinjauan, sebelum berkas berubah.

## Batas harian dan nilai kecocokan

**Batas maksimal** adalah aturan keras dari 0 sampai 5 lamaran per hari. Nilai 0 menghentikan seluruh pengiriman baru meskipun ada lowongan yang cocok. **Target minimum** adalah patokan laporan dari 0 sampai batas maksimal; nilai 0 berarti tanpa target minimum. Sistem tetap dapat mengirim lowongan yang benar-benar cocok sampai batas maksimal, tetapi tidak pernah mengirim lowongan yang tidak cocok untuk mengejar target.

Validasi menolak angka negatif, pecahan, batas maksimal di atas batas plugin, target di atas batas maksimal, dan penurunan batas maksimal di bawah target tersimpan. Halaman menurunkan target mengikuti batas saat Anda menurunkan batas maksimal dalam draf yang sama.

**Nilai kecocokan** adalah saringan tambahan setelah syarat wajib lokasi, kata kunci, dan gaji. Skornya 0 sampai 10, dihitung dari kata kunci pencarian serta gaji yang diharapkan. Kecocokan judul memberi nilai terbesar, lalu kecocokan bidang, isi lowongan, dan gaji menambah nilai.

- **0** menghapus saringan skor. Lowongan yang lolos syarat wajib dapat diproses meski nilainya rendah.
- **5** adalah titik seimbang yang disarankan untuk mulai. Umumnya kata kunci perlu muncul di judul.
- **10** paling ketat. Hanya bukti kecocokan kuat di beberapa tanda yang lolos; banyak lowongan layak dapat dilewati.

Nilai kecocokan bukan peluang diterima kerja. Nilai bawaan instalasi baru adalah 5.

## Keamanan dan privasi

- Status baru, hilang, atau rusak selalu dianggap **dijeda**. Pengaktifan kembali memerlukan permintaan eksplisit.
- Semua mode browser, pengaktifan, penyimpanan kriteria, dan penyimpanan profil atau surat memerlukan persetujuan. Halaman tidak memiliki tombol menjalankan atau mengirim.
- Perubahan pengaturan, profil, surat, dan jam jadwal memakai tinjauan sebelum berlaku. Pengaturan dan profil memakai cadangan dan penjaga revisi agar perubahan bersamaan tidak tertimpa.
- Mesin memeriksa status jeda di setiap titik aman. Penghentian paksa dilaporkan terpisah dan tidak pernah diklaim sebagai nol lamaran terkirim.
- CV dan profil hanya dikirim ke penyedia model melalui koneksi DeepSeek Harness ketika Anda meminta agen membacanya. Jangan menaruh password, OTP, cookie, atau data orang lain di CV maupun repositori.
- Folder data bawaan `~/.jagalamar` dapat dipindahkan lewat pengaturan `stateDir` atau `JAGALAMAR_HOME` untuk pemasang. Paket hanya memuat templat kosong, tanpa CV, identitas, surat, laporan, atau sesi JobStreet.

## Alat opsional: Bladebro dan DonSeTch

Keduanya alat MCP DeepSeek Harness, bukan bagian mesin JagaLamar. Mesin tidak memanggil tool Bladebro dan tidak memakai folder profilnya; mesin juga tidak bergantung pada DonSeTch.

- **Bladebro** dapat dipasang terpisah untuk bantuan penelusuran browser oleh agen.
- **DonSeTch** dapat dipasang terpisah untuk membaca halaman atau keterangan web melalui agen.

Mulailah tanpa keduanya. Tambahkan hanya bila Anda memahami kegunaannya dan sudah mengatur MCP-nya.

## Batas kemampuan versi 1.0.0

- Pencarian memakai satu kota awal. Filter bentuk pekerjaan, cara kerja, wilayah dikecualikan, dan beberapa kota sekaligus belum tersedia.
- Halaman belum memiliki tombol unggah CV yang langsung memanggil AI. Agen membaca CV melalui percakapan DSH lalu menyimpan draf dengan `jagalamar_setup`; Anda menyuntingnya di Profil & Surat.
- Login, OTP, dan tantangan keamanan JobStreet tidak diotomatiskan.
- Tampilan JobStreet dapat berubah. Perubahan tombol, kartu, atau pertanyaan formulir dapat membuat sebagian lowongan dilewati atau gagal. Pertanyaan tak dikenal tidak dijawab dengan tebakan.
- Jadwal otomatis diatur dari Ringkasan dan tidak dibuat tanpa persetujuan. Dukungan macOS, Linux, dan banyak akun sekaligus pada satu profil belum diuji.
- Pemulihan pengaturan otomatis dari halaman dan riwayat rinci per lowongan belum tersedia.

## Jika mengalami kendala

| Gejala | Tindakan |
|---|---|
| `node`, `npm`, atau `git` tidak dikenali | Pasang Node.js 20+ atau Git, lalu buka terminal baru. |
| `npm run setup` gagal di Python | Pastikan `python --version` berjalan. Bila lokasi Python khusus, atur `JAGALAMAR_PYTHON` lalu ulangi. |
| Unduhan pustaka atau browser terhenti | Periksa koneksi dan ulangi `npm run setup`. Bila Chrome sudah terpasang, opsi `-- --skip-browser` dapat dipakai. |
| Plugin belum muncul di sidebar | Periksa entri JagaLamar di Plugins, pastikan pemasangan selesai, lalu muat ulang atau aktifkan plugin. |
| Mode browser berhenti karena belum masuk akun | Login manual di jendela Chrome yang dibuka JagaLamar lalu jalankan kembali dengan izin. |
| Status masih **Dijeda** | Itu keadaan aman awal. Tinjau profil, surat, kriteria, batas, lalu aktifkan secara sadar. |

## Untuk kontributor

```powershell
cd jaga-lamar
npm run check
npm test
python -B -m unittest discover -s test -p "engine*.py" -v
```

Tes JavaScript memeriksa layanan, delapan tool, route halaman, dan masukan pengguna dengan mesin tiruan. Tes Python menjalankan mesin asli terhadap browser tiruan untuk memeriksa batas percobaan, jeda, larangan kirim saat uji, penilaian kecocokan, laporan, dan templat surat. Tidak ada tes yang membuka akun JobStreet atau mengirim lamaran nyata.

Dokumentasi: [arsitektur](docs/ARCHITECTURE.md) · [peta pengembangan](docs/ROADMAP.md) · [keamanan](SECURITY.md) · [kontribusi](CONTRIBUTING.md) · [catatan perubahan](CHANGELOG.md).

Versi plugin dibekukan pada **1.0.0** sampai pemilik meminta perubahannya. Lisensi MIT.

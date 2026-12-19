# JagaLamar

**Pembantu pelamaran kerja JobStreet untuk DeepSeek Harness yang meminta izin sebelum bertindak.**

JagaLamar mencari lowongan berdasarkan kriteria Anda, menilai kecocokannya, menyiapkan surat lamaran, lalu mengirim dalam batas yang Anda tetapkan. Semua tindakan berisiko memerlukan persetujuan. Anda bisa menghentikannya kapan pun dan memeriksa bukti lamaran yang sudah dikirim.

Versi **1.0.0** adalah rilis lokal yang sudah berjalan sebagai satu plugin mandiri. Mesin pencarian, pengisian formulir, pengiriman, dan laporan sudah ada di dalam paket plugin. Anda tidak perlu memasang aplikasi lain sebagai mesin pendamping.

> Status rilis: paket masih privat dan belum dipublikasikan ke npm atau GitHub. Pemasangan saat ini memakai salinan folder plugin ini melalui Plugin Manager DeepSeek Harness.

## Apa yang bisa dilakukan JagaLamar

| Kebutuhan Anda | Layanan di JagaLamar |
|---|---|
| Tahu keadaan hari ini | Menampilkan status dijeda atau aktif, proses yang berjalan, jumlah lamaran terkirim hari ini, sisa batas, dan laporan terbaru. |
| Mencari lowongan | Mencari berdasarkan kata kunci, kota awal, lokasi diterima, gaji, dan nilai kecocokan. Kandidat diperiksa sebelum ada pengiriman. |
| Melihat peluang tanpa mengirim | Mode pratinjau menampilkan kandidat beserta nilainya. Mode uji formulir membuka browser dan berhenti di halaman tinjauan tanpa menekan kirim. |
| Menyiapkan surat untuk bidang Anda | Agen membaca CV melalui koneksi DeepSeek Harness, mengisi draf profil, lalu membuat surat utama dan varian tambahan. Semua teks dapat disunting di Ruang Kendali. |
| Mengirim dengan batas jelas | Mode pengiriman memakai profil dan surat tersimpan, dibatasi jumlah terkirim hari ini, dan dicegah melamar lowongan atau perusahaan yang sudah pernah dilamar. |
| Menilai hasil | Membuat ringkasan Markdown, laporan Excel, dan dokumen Word. Pemeriksaan bukti membandingkan daftar terkirim hari ini dengan riwayat situs. |
| Berhenti segera | Tombol **Jeda sekarang** langsung menutup status aktif. Jika proses sedang berjalan, mesin diminta berhenti di titik aman berikutnya. |

## Kelebihan JagaLamar

**Satu paket, satu perintah persiapan.** Mesin sudah ikut di dalam plugin. `npm run setup` menyiapkan pustaka Python dan browser yang dibutuhkan. Anda tidak perlu mengunduh atau mengonfigurasi repositori mesin lain.

**Surat mengikuti pengalaman Anda sendiri.** Templat tidak ditanam di dalam kode. Isi surat dibaca dari profil dan katalog milik pengguna, sehingga bisa dipakai oleh perawat, akuntan, teknisi, developer, atau bidang lain. Anda dapat membuat hingga delapan varian dan memilih varian berdasarkan kata kunci judul lowongan.

**AI membantu saat penyiapan.** Agen dapat membaca CV lalu mengisi draf profil, mengusulkan kriteria, dan menulis draf surat melalui koneksi API DeepSeek Harness yang sedang aktif. Tidak ada kunci API tambahan khusus JagaLamar. Fakta yang tidak ada di CV dibiarkan kosong. Anda tetap memeriksa, menyunting, dan menyetujui sebelum disimpan.

**Pengiriman tidak bergantung pada AI.** Saat melamar, mesin memakai templat yang sudah Anda setujui dan mengganti tempat isian seperti nama posisi serta perusahaan. Tidak ada panggilan model per lowongan, tidak ada biaya AI tambahan saat kirim, dan hasilnya dapat diuji ulang.

**Batas maksimal tidak bisa dilonggarkan oleh target.** Target minimum hanya menjadi patokan laporan. Jika lowongan yang layak kurang, laporan menyebut kekurangannya. Mesin tidak melamar di luar kriteria atau melewati batas maksimal demi mengejar target.

**Data pengguna terpisah dan lokal.** Profil, surat, kriteria, riwayat, laporan, dan sesi browser tersimpan di folder data pengguna. Paket yang dibagikan hanya berisi kode dan contoh kosong, bukan CV, identitas, surat, atau riwayat lamaran milik pembuatnya.

**Jam jalan dapat disesuaikan.** Setiap pengguna dapat memilih jam otomatis harian dalam WIB melalui Ringkasan atau tool `jagalamar_schedule`. Jadwal yang ada diperbarui untuk kemunculan berikutnya, atau jadwal harian baru dibuat bila belum ada. Mengubah jam tidak mengaktifkan pelamaran dan tidak mengirim lamaran.

## Apa yang harus disiapkan sebelum memasang

Periksa daftar ini lebih dulu agar pemasangan tidak terhenti di tengah jalan.

| Kesiapan | Mengapa diperlukan | Cara memeriksa |
|---|---|---|
| Windows | Lingkungan yang diuji saat ini. macOS dan Linux belum diuji. | Gunakan komputer Windows. |
| DeepSeek Harness desktop | Host halaman Ruang Kendali, tool agen, dan koneksi model. Versi yang diuji: `0.3.0-rc.4`. | Pastikan aplikasi dapat dibuka dan agen dapat menjawab. |
| Koneksi model aktif | Diperlukan agen untuk membaca CV dan membantu pengisian awal. Pengiriman setelah templat tersimpan tidak memanggil model. | Pastikan akun/penyedia model DSH sudah dapat dipakai. |
| Node.js 20 atau lebih baru | Menjalankan plugin dan pemasang `npm run setup`. | Jalankan `node --version`. |
| Python 3.11 atau lebih baru | Menjalankan mesin dan membuat lingkungan pustaka terisolasi. | Jalankan `python --version` di PowerShell. |
| Chrome | Browser sebaiknya terpasang. Bila tidak ada, pemasang mengunduh Chromium cadangan. | Cek apakah Chrome dapat dibuka. |
| Koneksi internet | Mengunduh Playwright, pustaka laporan, Chromium, dan memproses CV oleh model. | Siapkan koneksi selama pemasangan. |
| Akun JobStreet Indonesia | Tempat lamaran dikirim. Gunakan akun milik Anda sendiri. | Siapkan login manual di browser. |

**Tidak perlu menyiapkan:** database, server, akun cloud JagaLamar, kunci API baru, atau `jobstreet-auto`. **Bladebro dan DonSeTch juga tidak wajib** untuk mulai memakai fitur inti; lihat bagian bawah untuk peran opsionalnya.

## Langkah memasang

1. **Dapatkan folder plugin lengkap** yang berisi `jagalamar-plugin`. Jangan hanya menyalin sebagian berkas dari folder terpasang.
2. **Buka PowerShell di folder plugin**, lalu jalankan pemeriksaan atau langsung pemasangan:

   ```powershell
   cd jagalamar-plugin
   npm run setup -- --check
   npm run setup
   ```

   Mode `--check` hanya memeriksa Node dan Python dasar. `npm run setup` membuat lingkungan Python terisolasi di `~/.jagalamar/venv`, memasang `playwright`, `python-docx`, `openpyxl`, lalu mengunduh Chromium. Chrome sistem tetap dicoba lebih dulu. Tambahkan `-- --skip-browser` hanya bila Anda yakin Chrome sudah tersedia dan tidak ingin mengunduh Chromium.

3. **Daftarkan plugin di DeepSeek Harness** melalui Plugin Manager, memakai folder `jagalamar-plugin` sebagai sumber bundle. Pastikan status pemasangan berhasil dan aplikasi dimuat ulang. Bila plugin sebelumnya sudah terpasang dari folder yang sama, minta DSH memuat ulang atau aktifkan kembali baris JagaLamar agar kode terbaru dipakai.
4. **Periksa kesiapan tanpa membuka browser.** Buka sidebar **JagaLamar**, atau minta agen: “Periksa status JagaLamar.” Hasil yang diharapkan: versi `1.0.0`, mesin `embedded: true`, dan status **Dijeda**. Folder `~/.jagalamar` sekarang berisi pengaturan umum dan profil kosong.
5. **Masuk ke JobStreet sekali secara manual** saat pertama kali menjalankan mode yang membuka browser. Login dilakukan di jendela Chrome yang dibuka JagaLamar, lalu simpan sesi di profil browser plugin. JagaLamar tidak meminta password atau OTP dan tidak memasukkan kredensial ke repositori.

Pemasangan tidak langsung mengaktifkan pelamaran. Jika mengunduh browser terhenti karena jaringan, ulangi `npm run setup`; lingkungan yang sudah dibuat akan dipakai kembali.

## Mengisi profil, kriteria, dan surat

Bagian ini tidak memerlukan browser atau pengiriman nyata. Buka tab **Profil & Surat** di sidebar.

### Dengan bantuan AI

Di percakapan DeepSeek Harness, berikan lokasi CV PDF, DOCX, atau teks. Contoh permintaan yang jelas:

> Baca CV saya di `Dokumen\CV-saya.pdf`. Buat draf profil JagaLamar, usulkan kriteria pencarian yang sesuai, dan tulis surat utama untuk bidang keperawatan. Tampilkan dulu hasilnya, jangan simpan sebelum saya setuju.

Agen memakai koneksi model DSH yang aktif. Ia boleh mengisi 11 isian profil berikut: nama, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, kota, email, dan telepon. Fakta yang tidak tercantum di CV harus dibiarkan kosong. Gaji yang diharapkan, kesediaan shift, dan lokasi yang disukai merupakan keputusan pribadi, jadi agen hanya mengusulkannya.

Setelah membaca hasil, Anda dapat menyunting teks di **Profil & Surat**. Tombol **Tinjau perubahan** menampilkan ringkasan isian yang berubah. Tombol **Simpan perubahan** hanya ada di dialog tinjauan dan selalu membuat cadangan lebih dulu. Bila Anda tidak menyukai buatan agen, ubah langsung di kotak isian atau minta agen merevisinya. Suntingan Anda tidak ditimpa tanpa persetujuan.

### Dengan mengisi sendiri

Anda juga dapat mengabaikan AI dan menulis semua isian sendiri. Susun surat utama, lalu tambahkan varian untuk bidang yang memang Anda kuasai. Setiap varian memiliki nama dan isi surat. Aturan pemilihan berisi kata kunci judul lowongan dan varian yang dipakai. Aturan diperiksa dari atas ke bawah; bila tidak ada judul yang cocok, surat utama digunakan.

Tempat isian yang dikenali di badan surat:

```text
{{nama}} {{kota}} {{email}} {{telepon}} {{ringkasan}} {{pendidikan}}
{{pengalaman}} {{keterampilan}} {{sertifikasi}} {{portofolio}}
{{ketersediaan}} {{nama_posisi}} {{nama_perusahaan}}
```

Isi surat boleh memiliki hingga delapan varian. Setiap isian wajib memakai nama tempat isian yang dikenali. Teks dengan tanda kurung tidak lengkap atau nama tempat isian asing ditolak saat tinjauan, sebelum berkas berubah.

### Mengatur kriteria dan batas harian

Tab **Kriteria Lowongan** menyusun pertanyaan sesuai cara berpikir pencari kerja: lowongan apa dan di mana, berapa gaji yang diharapkan, lalu seberapa ketat kecocokannya. Isian yang didukung:

- Kata kunci pekerjaan, kota awal pencarian, dan lokasi yang diterima.
- Gaji bulanan yang diharapkan dan gaji minimum yang tercantum di lowongan.
- Nilai kecocokan minimum dari 0 sampai 10.

Tab **Batas Harian** menjelaskan dua angka sebelum Anda mengubahnya. **Batas maksimal** adalah aturan keras dari 0 sampai batas plugin (bawaan 5) yang tidak boleh dilewati. Angka **0 berarti seluruh pengiriman baru dihentikan**, meskipun ada lowongan yang cocok. **Target minimum** adalah patokan laporan dari 0 sampai batas maksimal. Nilai target **0 berarti tanpa target minimum**: sistem tetap dapat mengirim lowongan yang benar-benar cocok sampai batas maksimal. Bila tidak ada lowongan yang cocok, tidak ada yang dikirim walaupun target lebih dari 0. Target tidak pernah memaksa pengiriman lowongan di luar kriteria.

Contoh: batas maksimal 5 dan target minimum 3. Hari ini baru 2 lamaran terkirim, jadi Ringkasan menyebut kekurangan 1 dari target. Sisa sampai batas maksimal masih 3. Bila lowongan layak habis sebelum target tercapai, laporan menyebut kekurangannya dan tidak ada lamaran di luar kriteria yang dikirim untuk menutup angka.

Semua perubahan di kedua tab masih berupa draf. Hanya isian yang berubah dikirim untuk ditinjau. Bila pengaturan berubah dari pihak lain setelah tinjauan dimulai, penyimpanan ditolak agar nilai baru tidak tertimpa.

Validasi menolak angka negatif, pecahan, batas maksimal di atas batas plugin, target yang melebihi batas maksimal, dan penurunan batas maksimal yang menyisakan target lebih besar darinya. Draf halaman menurunkan target mengikuti batas maksimal saat Anda menurunkan batas tersebut.

Tab Kriteria Lowongan juga memuat panduan tiga titik nilai kecocokan. **0** berarti tanpa saringan skor: lowongan yang lolos syarat wajib tetap boleh diproses meski skornya rendah. **5** adalah titik seimbang yang disarankan: umumnya kata kunci perlu muncul di judul, lalu kecocokan bidang, isi lowongan, atau gaji menambah nilai. **10** adalah saringan paling ketat: hanya lowongan dengan bukti kecocokan kuat di beberapa tanda yang lolos, sehingga banyak lowongan layak dapat dilewati. Nilai kecocokan bukan peluang diterima kerja. Skor dihitung dari kata kunci pencarian dan gaji yang Anda atur, dengan kecocokan judul sebagai bukti terbesar.

## Mengaktifkan dan mencoba tanpa mengirim

Pemasangan baru selalu **dijeda**. Setelah profil, surat, kriteria, dan batas harian Anda tinjau, aktifkan secara sadar lewat tombol **Aktifkan kembali…** di Ringkasan atau minta agen melakukannya secara eksplisit. Pengaktifan tidak mengirim lamaran dengan sendirinya.

Untuk uji pertama, minta agen dengan kalimat konkret, misalnya: “Tampilkan pratinjau 5 kandidat lowongan. Jangan kirim lamaran.” Setelah Anda menilai hasilnya, Anda dapat meminta “Coba satu formulir tanpa mengirim.” Mode ini tetap membuka JobStreet dan mengisi formulir nyata sampai halaman tinjauan, tetapi tidak menekan tombol kirim. Semua mode browser memerlukan persetujuan eksplisit dan status plugin aktif.

Setelah Anda yakin, pengiriman dilakukan dengan perintah jelas yang menyebut batasnya, misalnya: “Kirim paling banyak 1 lamaran hari ini.” Mesin memakai sisa batas maksimal, mencegah duplikat, dan melaporkan jumlah terkirim sebelum serta sesudah proses. Untuk keputusan yang lebih lebar, berikan izin sesuai lingkup yang Anda inginkan; JagaLamar tidak menganggap satu persetujuan percobaan sebagai izin permanen untuk semua tindakan.

**Mengatur jam jalan.** Di kartu jadwal pada Ringkasan, pilih jam 24 jam WIB lalu tekan **Tinjau jam baru** atau **Buat jadwal harian**. Dialog menunjukkan perubahan jam sebelum disimpan. Bila jadwal JagaLamar belum ada, plugin membuat jadwal harian di DSH dengan instruksi yang tetap menghormati status jeda. Bila jadwal sudah ada, waktunya diperbarui untuk kemunculan berikutnya. Anda juga dapat meminta agen: “Ubah jam otomatis JagaLamar menjadi 19.30 WIB” atau memakai tool `jagalamar_schedule`.

Mau berhenti? Tekan **Jeda sekarang** atau minta agen “Jeda pelamaran JagaLamar sekarang.” Jeda bersifat melindungi. Bila mesin sedang di tengah pengiriman, ia berhenti di titik aman berikutnya. Jika tidak selesai dalam batas waktu bawaan 45 detik, proses dihentikan paksa dan hasilnya dilaporkan jujur. Lamaran yang sudah masuk tahap kirim terakhir mungkin sudah selesai, jadi periksa bukti daripada menganggap semuanya belum terkirim.

## Isi Ruang Kendali

| Tab | Gunanya |
|---|---|
| **Ringkasan** | Status dijeda atau aktif, alasan, pengiriman hari ini terhadap batas maksimal yang tersimpan dan berlaku, sisa sampai batas, target minimum, proses berjalan, pengatur jam jadwal DSH, laporan terbaru. Tombol jeda dan aktif kembali ada di sini. |
| **Profil & Surat** | Panduan penggunaan AI, sunting profil, surat utama, hingga delapan varian, aturan judul, serta tinjau dan simpan. |
| **Kriteria Lowongan** | Tiga kelompok pengaturan: lowongan yang dicari, gaji, dan penilaian kecocokan. Panduan nilai kecocokan menjelaskan arti 0, 5, dan 10. Setiap isian memiliki penjelasan dan contoh. |
| **Batas Harian** | Perbedaan batas maksimal dan target minimum, dua isian angka dengan tombol naik-turun, contoh perhitungan, dan catatan cadangan. |
| **Laporan** | Daftar laporan lokal. Ringkasan Markdown dapat dibaca di halaman; berkas Excel dan Word dibuka melalui agen sebagai kartu berkas. |

Halaman berbahasa Indonesia sehari-hari, memakai tema terang atau gelap DSH, dapat dioperasikan dengan keyboard, dan tidak menyediakan tombol untuk menjalankan atau mengirim lamaran. Pengiriman hanya melalui tool agen dengan permintaan yang jelas.

## Bladebro dan DonSeTch: alat tambahan opsional

Keduanya adalah alat MCP di DeepSeek Harness, bukan bagian dari mesin JagaLamar. **Anda tidak perlu memasangnya untuk mencari lowongan, menguji formulir, mengirim lamaran, atau membuat laporan.** Mesin tidak memanggil tool Bladebro dan tidak memakai folder profilnya. Mesin juga tidak bergantung pada DonSeTch.

- **Bladebro opsional** dapat dipasang terpisah bila Anda ingin bantuan penjelajahan browser melalui agen. Ikuti petunjuk pemasangan MCP masing-masing alat di DSH.
- **DonSeTch opsional** berguna untuk membaca halaman atau mendapatkan keterangan web melalui agen. Pengisian formulir tetap dikerjakan mesin JagaLamar sendiri.

Mulailah tanpa keduanya. Tambahkan hanya jika Anda memahami kegunaannya dan sudah menyiapkan konfigurasi MCP-nya sendiri.

## Keamanan dan privasi

- Status yang hilang, rusak, atau belum ada dianggap **dijeda**. Tidak ada berkas status yang dibuat diam-diam menjadi aktif.
- Setiap mode browser, pengaktifan kembali, penyimpanan kriteria, dan penyimpanan profil atau surat memerlukan persetujuan pengguna. Menyimpan apa pun tidak mengaktifkan pelamaran.
- Profil, surat, kriteria, riwayat, laporan, cadangan, dan sesi browser berada di `~/.jagalamar`, atau folder lain yang Anda atur lewat `stateDir`/`JAGALAMAR_HOME`. Tidak ada telemetri atau layanan awan milik plugin.
- CV dan profil dapat memuat data pribadi. Saat Anda meminta agen membacanya, isi CV diproses penyedia model melalui koneksi DeepSeek Harness yang sudah aktif. Jangan menaruh password, OTP, cookie, data orang lain, atau berkas pribadi nyata ke dalam repositori dan laporan masalah.
- Tempat isian surat hanya diganti teks biasa. Isi surat tidak dieksekusi sebagai kode. AI membuat draf, sedangkan templat yang sudah disimpan yang dipakai mengirim.
- JagaLamar tidak menjanjikan wawancara, tawaran kerja, atau diterima bekerja. Laporan dan pemeriksaan bukti hanya menjelaskan apa yang tercatat.

## Batas kemampuan versi 1.0.0

Beberapa hal sengaja belum diklaim sebagai fitur:

- Pencarian hanya memakai satu kota awal. Filter bentuk pekerjaan, cara kerja, wilayah yang dikecualikan, dan beberapa kota sekaligus belum tersedia di mesin maupun halaman.
- Halaman belum memiliki tombol unggah CV yang langsung memanggil AI. Jalur yang sudah berjalan adalah agen membaca CV melalui percakapan DSH lalu menyimpan draf dengan `jagalamar_setup`; Anda menyuntingnya di Profil & Surat.
- Login, OTP, dan tantangan keamanan JobStreet tidak diotomatiskan. Pengguna harus masuk sekali secara manual.
- Halaman JobStreet dapat berubah. Bila tombol, kartu lowongan, atau pertanyaan formulir berubah, sebagian lowongan bisa dilewati atau gagal. Pertanyaan tak dikenal tidak dijawab dengan tebakan.
- Jam jadwal harian diatur dari Ringkasan atau tool jadwal. Plugin tidak membuat atau memindahkan jadwal tanpa tinjauan dan konfirmasi pengguna. Penggunaan di luar Windows dan penggunaan oleh banyak akun sekaligus pada satu profil belum diuji.
- Pemulihan pengaturan otomatis dari halaman dan riwayat rinci per lowongan belum tersedia.

## Jika mengalami kendala

| Gejala | Yang perlu diperiksa |
|---|---|
| `npm` atau `node` tidak dikenali | Node.js belum terpasang atau belum masuk PATH. Pasang Node.js 20+ lalu buka terminal baru. |
| `npm run setup` gagal saat Python | Pastikan `python --version` berjalan. Bila lokasi Python khusus, atur `JAGALAMAR_PYTHON` ke lokasi tersebut lalu ulangi. |
| Unduhan pustaka atau browser terhenti | Periksa koneksi, lalu ulangi `npm run setup`. Lingkungan yang sudah selesai tidak dibuat ulang. Bila Chrome sudah yakin terpasang, Anda bisa memakai `npm run setup -- --skip-browser`. |
| Plugin belum muncul di sidebar | Periksa baris JagaLamar di Plugin Manager dan muat ulang atau aktifkan kembali plugin dari folder yang benar. |
| Mode browser berhenti karena belum masuk akun | Login manual di jendela Chrome yang dibuka JagaLamar, selesaikan verifikasi bila ada, lalu jalankan kembali dengan izin. |
| Status **Dijeda** padahal sudah memasang | Itu keadaan aman awal. Tinjau profil, surat, kriteria, dan batas lebih dulu, baru aktifkan secara sadar. |
| Belum ada laporan | Laporan baru dibuat setelah ada proses yang berjalan. Pratinjau kandidat tidak mengirim dan tidak menambah lamaran terkirim. |

## Untuk pengembang

```powershell
cd jagalamar-plugin
npm run check
npm test
python -B -m unittest discover -s test -p "engine*.py" -v
```

`npm run check` memeriksa sintaks JavaScript, mengompilasi Python mesin, dan memvalidasi daftar berkas paket. Tes JavaScript memakai Node test runner; tes Python memakai mesin asli dengan browser tiruan dan data sintetis. Tidak ada tes yang mengirim lamaran nyata. Arsitektur lengkap ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), rencana pengembangan di [docs/ROADMAP.md](docs/ROADMAP.md), aturan kontribusi di [CONTRIBUTING.md](CONTRIBUTING.md), keamanan di [SECURITY.md](SECURITY.md), dan riwayat perubahan di [CHANGELOG.md](CHANGELOG.md).

Angka versi **1.0.0** dibekukan sampai pemilik meminta perubahannya. Tidak ada remote, push, publikasi npm, atau CI GitHub yang dijalankan untuk rilis ini.

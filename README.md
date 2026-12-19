# JagaLamar

**Bantuan pelamaran kerja JobStreet untuk DeepSeek Harness yang meminta izin sebelum melangkah.**

JagaLamar adalah plugin DeepSeek Harness dengan dua bagian: layanan di aplikasi dan halaman **Ruang Kendali** di jendela DeepSeek Harness. Plugin mendaftarkan panduan **Job-Hunting-Agent**, enam tool, dan halaman kendali untuk aplikasi lokal [`jobstreet-auto`](../jobstreet-auto). Melalui tool, agen dapat memeriksa keadaan, meninjau kandidat, mencoba formulir tanpa mengirim, mengubah pengaturan yang didukung, membaca laporan, dan menjalankan pelamaran hanya setelah Anda setujui.

Versi **1.0.0** adalah versi rilis lokal dengan antarmuka berbahasa Indonesia. Angka versi ini ditetapkan atas keputusan pemilik dan tidak diubah tanpa instruksi eksplisit. Fokus saat ini hanya wilayah Indonesia; rancangan bahasa lain belum dibuat.

## Nama dan perannya

| Bagian | Nama | Peran |
|---|---|---|
| Plugin | **JagaLamar** | Payung identitas, halaman Ruang Kendali, panduan, tool agen, pengaturan, dan pencatatan. |
| Panduan agen | **Job-Hunting-Agent** | Panduan di dalam JagaLamar yang menentukan kapan agen membaca keadaan, meminta izin, dan melaporkan bukti. Identifier DSH: `job-hunting-agent`, huruf kecil dan bertanda hubung karena aturan nama panduan DSH. |
| Aplikasi | `jobstreet-auto` | Program lokal yang sudah ada untuk mencari lowongan, menilai kecocokan, menulis surat, mengisi formulir, mengirim, dan membuat laporan. Tidak disertakan di repositori ini. |

Nama tampilan tetap **Job-Hunting-Agent**. Panggil tool `skill` dengan `name: "job-hunting-agent"`.

## Yang dipasang versi 1.0.0

Paket `dsh-jagalamar` memasang satu baris plugin `jagalamar`, memuat bagian halaman di tampilan DSH, lalu mendaftarkan:

| Tool | Kegunaan |
|---|---|
| `jagalamar_status` | Membaca keadaan tanpa membuka browser: status pelamaran otomatis, kondisi otomasi lama, jadwal Windows, program yang berjalan, jumlah terkirim hari ini, sisa batas harian, target minimum, dan laporan terbaru. |
| `jagalamar_control` | `pause` menjeda pelamaran otomatis dan melindungi akun. `resume` mengaktifkannya kembali untuk proses berikutnya yang sudah dikonfirmasi, wajib `confirm: true`, dan menolak bila otomasi lama belum berhenti sepenuhnya. |
| `jagalamar_settings` | `get`, `plan`, atau `apply` untuk pengaturan yang didukung. `apply` wajib `confirm: true`, membuat cadangan dan riwayat, menulis pengaturan secara atomik, lalu tidak mengaktifkan pelamaran otomatis. |
| `jagalamar_run` | Mode `preview`, `dry_run`, atau `apply` melalui `jobstreet-auto`. Semua mode menyentuh browser nyata, wajib `confirm: true`, pelamaran otomatis harus aktif, dan otomasi lama harus sudah berhenti sepenuhnya. |
| `jagalamar_reports` | Membaca daftar laporan Markdown, Excel, dan Word di folder lokal aplikasi serta membaca ringkasan Markdown. Berkas Excel dan Word tetap ditampilkan melalui tool present/document. |
| `jagalamar_verify` | Menjalankan `verify.py` hanya untuk membaca dan membandingkan bukti di situs. Perlu konfirmasi, status aktif, dan tidak ada proses lain. Tidak pernah menambah jumlah lamaran terkirim. |

## Ruang Kendali

Pilih **JagaLamar** di sidebar DeepSeek Harness. Halaman ini memakai komponen bawaan DSH, mengikuti tema terang dan gelap, serta memakai layanan bahasa DSH. Karena DSH 0.3 belum menyediakan pilihan bahasa Indonesia, semua teks halaman memakai satu salinan bahasa Indonesia yang sama.

| Tab | Isi dan kegunaan |
|---|---|
| **Ringkasan** | Menampilkan apakah pelamaran otomatis sedang dijeda atau aktif, jumlah lamaran terkirim hari ini dibanding batas maksimal dan target minimum, keadaan otomasi lama, jadwal otomatis DSH, dan tanggal laporan terbaru. |
| **Kriteria Lowongan** | Mengatur lowongan yang dicari dalam tiga kelompok berurutan: lowongan yang dicari, gaji, lalu penilaian kecocokan. Setiap isian memiliki contoh dan penjelasan. |
| **Batas Harian** | Menjelaskan lebih dulu perbedaan batas maksimal dan target minimum sebelum pengguna mengubah angkanya. Batas maksimal tidak boleh dilewati; target minimum hanya dicatat dan dilaporkan. |
| **Laporan** | Menampilkan daftar laporan lokal. Ringkasan Markdown dapat dibaca langsung di halaman; berkas Excel dan Word dibuka melalui agen sebagai kartu berkas. |

Urutan isian **Kriteria Lowongan**:

1. Lowongan yang dicari: kata kunci pekerjaan, kota awal pencarian, lalu lokasi yang diterima.
2. Gaji: gaji bulanan yang diharapkan, lalu gaji minimum yang tercantum di lowongan.
3. Penilaian kecocokan: nilai kecocokan minimum dari 0 sampai 10.

Kriteria Lowongan dan Batas Harian berbagi satu draf. Tombol **Tinjau perubahan** memeriksa isian di browser, mengirim hanya isian yang berubah beserta revisi pengaturan, lalu menampilkan nilai sebelum dan sesudah. Tombol **Simpan perubahan** hanya muncul di dialog tinjauan dan mengirim `confirm: true`. Penyimpanan membuat cadangan lalu mengganti `config.json` secara atomik. Tombol **Batalkan perubahan** mengembalikan isian ke kondisi awal dan memindahkan fokus ke judul formulir.

Bila pengaturan berubah di tempat lain setelah tinjauan dimulai, penyimpanan ditolak dengan `SETTINGS_STALE`. Draf pengguna tetap disimpan, data terbaru dimuat ulang, dan pengguna diminta meninjau kembali. Pesan ini muncul bila data terbaru juga gagal dimuat ulang.

Tombol **Jeda sekarang** tersedia ketika pelamaran otomatis aktif dan langsung menjeda tanpa dialog karena sifatnya melindungi. Tombol **Aktifkan kembali…** membuka dialog yang menjelaskan akibatnya. Pengaktifan ditolak bila otomasi lama belum berhenti sepenuhnya atau masih ada proses berjalan. Tombol ini tidak mengirim lamaran. Halaman tidak menyediakan tombol untuk menjalankan pengiriman; pengiriman tetap melalui tool agen dengan izin eksplisit.

Halaman memakai peran dan atribut akses: tab dapat dioperasikan dengan keyboard, isian memiliki label dan petunjuk, kesalahan tampil di ringkasan yang menerima fokus beserta tautan ke isian bermasalah, status memakai teks dan ikon selain warna, dialog menjebak fokus dan dapat ditutup dengan Escape atau tombol Batal, serta gerak dikurangi saat `prefers-reduced-motion` aktif.

Permintaan halaman menuju `/jagalamar/api/` dan wajib melewati pemeriksaan pemilik DSH, header `x-jagalamar-client`, Origin atau metadata permintaan satu situs, metode yang diizinkan, batas ukuran badan, dan konfirmasi. Semua route memanggil fungsi yang sama dengan tool.

## Pengaman dan izin

- **Bawaan aman.** Status yang hilang, tidak terbaca, atau tidak valid dianggap dijeda. Pemasangan baru tetap dijeda sampai Anda mengaktifkannya kembali.
- **Otomasi lama tidak diubah.** Jadwal Windows lama dan berkas status otomasinya tidak pernah diaktifkan atau disunting plugin. Proses baru dan pengaktifan ditolak sampai otomasi lama dijeda, jadwalnya dimatikan, dan tidak ada program lama berjalan.
- **Penghubung Python.** Hanya proses penghubung yang mengganti pembacaan status jeda di dalam memori setelah memastikan otomasi lama sudah berhenti sepenuhnya. Berkas status lama dan jadwal Windows tidak disentuh.
- **Izin pada tindakan berdampak.** `preview`, `dry_run`, dan `apply` membuka browser nyata sehingga semuanya wajib `confirm: true`. Tool menolak tanpa konfirmasi. Halaman hanya mengonfirmasi pengaktifan dan penyimpanan pengaturan, tidak pernah memanggil mode proses.
- **Batas maksimal harian.** Untuk `apply`, batas yang dikirim adalah `min(permintaan, batasEfektif - terkirimHariIni)`. Batas efektif adalah nilai terkecil antara `config.max_per_day` dan `policyMaxPerDay`, dengan bawaan 5 lamaran per hari. Bila penuh, tool mengembalikan `QUOTA_FULL`.
- **Target bukan jaminan.** `min_per_day` hanya target dan pelaporan kekurangan. Angka ini tidak melonggarkan kriteria dan tidak pernah mengizinkan lamaran melebihi batas maksimal.
- **Pengaturan atomik.** `settings apply` memeriksa dahulu, menyalin cadangan di folder data plugin, mengganti `config.json` secara atomik, lalu menambah catatan riwayat. Kegagalan tidak mengubah pengaturan lama. Penyimpanan tidak pernah mengaktifkan pelamaran otomatis.
- **Jejak proses.** Setiap proses menulis keluaran standar dan galat ke `<stateDir>/runs/<waktu>-<mode>.log` serta mengembalikan jumlah terkirim sebelum dan sesudah dari pembacaan status berikutnya.
- **Data lokal.** Tidak ada telemetri, layanan awan, atau pembacaan kredensial. Data identitas dan kontak dari `config.json` tidak dikembalikan oleh tool maupun halaman.
- **Jeda saat berjalan.** `Jeda sekarang` menutup status aktif dan meminta proses berjalan berhenti di titik aman berikutnya. Aplikasi memeriksa status jeda ini pada titik aman sebelum pencarian atau pengiriman berikutnya. Penghubung melaporkan `stoppedByPause: true`. Bila proses tidak sampai ke titik aman dalam `pauseGraceMs` (bawaan 45 detik), plugin menghentikan paksa program beserta turunannya dan melaporkan `forcedStop: true`. Lamaran yang sudah masuk tahap kirim terakhir mungkin sudah selesai; periksa bukti, jangan menganggap jumlah terkirim nol.

Versi 1.0.0 membahas jeda pada proses `jagalamar_run`. Program `verify.py` hanya membuka browser tanpa titik aman internal; menjeda saat pemeriksaan menutup status untuk proses baru dan memakai penghentian paksa setelah batas waktu yang sama.

## Prasyarat

- DeepSeek Harness `0.3.0-rc.4` yang kompatibel (`engines.dsh: ^0.3.0-rc.4`), profil desktop.
- Windows dengan `python` di PATH (diuji dengan Python 3.14), Playwright, dan profil Chrome JobStreet yang sudah masuk seperti yang disyaratkan aplikasi.
- Salinan lokal `jobstreet-auto` yang kompatibel. Repositori ini sengaja tidak menyertakan konfigurasi pribadi, cookie, riwayat lamaran, laporan, atau kredensial.

Urutan pencarian folder aplikasi:

1. `config.engineDir` pada baris plugin.
2. Variabel lingkungan `JAGALAMAR_ENGINE_DIR` atau `JOBSTREET_AUTO_DIR`.
3. `~/Documents/deepseek-harness/default-workspace/jobstreet-auto` dan folder kerabat `../jobstreet-auto` dari salinan ini.
4. `./jobstreet-auto` di bawah direktori kerja proses atau direktori kerja itu sendiri.

Ubah melalui baris patch profil bila aplikasi berada di tempat lain:

```yaml
- id: jagalamar
  name: dsh-jagalamar
  config:
    engineDir: C:/path/to/jobstreet-auto
    policyMaxPerDay: 5
```

Kunci konfigurasi pilihan lain: `pythonExecutable` (bawaan `python`), `stateDir` (bawaan `~/.jagalamar`), `statusTimeoutMs` (bawaan 20000), `runTimeoutMs` (bawaan 3600000), `verifyTimeoutMs` (bawaan 180000), `pauseGraceMs` (bawaan 45000), `maxOutputChars` (bawaan 12000).

## Memasang untuk pengembangan atau pemakaian lokal

Dari sesi DSH dengan tool `plugin_manager`:

1. Simpan aplikasi pendamping di folder sendiri. Pastikan otomasi lamanya dijeda dan jadwal Windows-nya dimatikan.
2. Pasang folder paket ini sebagai bundle DSH, memakai path absolut salinan ini sebagai `target` untuk `install_bundle`.
3. Pastikan `application` bernilai `applied`, lalu periksa baris **JagaLamar** dan ikonnya.
4. Di sesi baru atau setelah katalog berubah, panggil tool `skill` dengan `job-hunting-agent` atau panggil `jagalamar_status`.

Baris plugin ada di `cordis.patch.yml`. Jangan menyunting `package.json` atau `cordis.patch.yml` profil dengan tangan; biarkan DSH memasang dan mengubah status bundle.

## Menggunakan Job-Hunting-Agent

Contoh permintaan hanya-baca:

> Periksa keadaan JagaLamar. Berapa sisa batas lamaran hari ini?

Agen memuat `job-hunting-agent`, memanggil `jagalamar_status`, lalu menjawab dari data terstruktur. Agen tidak perlu membuka browser.

Pengaturan yang dapat diubah:

| Nama di halaman | Isian tool | Arti |
|---|---|---|
| Kata kunci pekerjaan | `keywords` | Nama posisi, keahlian, atau jenis pekerjaan; sedikitnya satu. |
| Lokasi yang diterima | `areas` | Kota atau kecamatan yang diterima; sedikitnya satu. |
| Kota awal pencarian | `areaSearchCenters` | Tepat satu kota pada versi ini. |
| Gaji bulanan yang diharapkan (Rp) | `expectedSalary` | Gaji yang diharapkan per bulan dalam rupiah. |
| Gaji minimum yang tercantum (Rp) | `minListedSalary` | Gaji terendah di iklan lowongan; di bawah angka ini lowongan dilewati. |
| Nilai kecocokan minimum | `minScore` | Nilai 0 sampai 10; semakin tinggi semakin ketat. |
| Batas maksimal lamaran per hari | `maxPerDay` | 0 sampai 5. Tidak boleh dilewati. |
| Target minimum lamaran per hari | `minPerDay` | 0 sampai `maxPerDay`. Hanya patokan laporan. |

Pilihan bentuk pekerjaan, cara kerja, wilayah yang dikecualikan, beberapa kota pencarian sekaligus, dan halaman pengaturan lanjutan belum tersedia. Halaman Kriteria Lowongan menyebutkan batas ini di dekat isian yang tersedia.

## Mengganti tugas otomatis harian

Plugin tidak membuat jadwal secara diam-diam saat dipasang. Untuk mengganti tugas Windows lama, buat tugas otomatis DSH yang membuka sesi standar baru pada waktu yang dipilih lalu mengirim pesan seperti:

```text
Jalankan tugas harian pelamaran kerja JobStreet melalui plugin JagaLamar.
Muat panduan job-hunting-agent lalu ikuti seluruh isinya.
1. Panggil jagalamar_status dan periksa apakah pelamaran otomatis dijeda, apakah ada proses berjalan, apakah otomasi lama sudah berhenti sepenuhnya, serta berapa sisa batas harian.
2. Jika pelamaran otomatis dijeda, otomasi lama belum berhenti, ada proses berjalan, atau batas harian sudah penuh, laporkan keadaannya dan berhenti. Jangan memanggil resume atau mengubah pengaturan.
3. Jika pelamaran otomatis aktif dan batas harian masih tersedia, panggil jagalamar_run dengan mode "apply" dan confirm true tanpa limit agar batasnya memakai sisa batas harian yang sudah dijaga.
4. Panggil jagalamar_status lagi setelah selesai. Laporkan jumlah terkirim sebelum dan sesudah, jumlah baru terkirim, exitCode, kekurangan target minimum bila ada, dan nama berkas laporan terbaru. Tampilkan laporan Markdown, Excel, atau Word sebagai tautan atau kartu berkas bila tersedia. Jangan mengklaim wawancara atau tawaran kerja.
5. Jangan menaikkan batas, melonggarkan kriteria, mengubah pengaturan, atau mengaktifkan otomasi lama. Gunakan hanya tool plugin JagaLamar; bila tool tidak tersedia, laporkan dan berhenti tanpa menjalankan bot.py langsung.
```

Pesan ini menjadi izin tetap dari pemilik untuk proses terjadwal. Proses percakapan biasa tetap memerlukan izin eksplisit untuk setiap lingkup. Biarkan jadwal Windows lama tetap dimatikan dan jadwal laporan DSH lama tetap dijeda; tugas baru ini menjadi jalur penggantinya.

## Memeriksa sendiri

Dari akar repositori:

```powershell
npm run check
npm test
```

`npm run check` memeriksa sintaks JavaScript, kompilasi Python, isi manifes dan kesesuaian versi, ketentuan ikon, serta daftar berkas dari `npm pack --dry-run`. `npm test` memakai aplikasi tiruan dan tidak pernah membuka JobStreet atau mengirim lamaran nyata. Tes mencakup tool, penghubung Python, route Ruang Kendali yang memerlukan izin, penolakan tinjauan basi, dan penegakan batas harian. `jagalamar_status` juga dapat dicoba terhadap aplikasi nyata tanpa membuka browser.

Alur GitHub Actions di [.github/workflows/ci.yml](.github/workflows/ci.yml) menjalankan pemeriksaan yang sama di `windows-latest` dengan Node.js 24 dan Python 3.13. Alur ini belum berjalan di GitHub karena salinan ini belum memiliki remote dan belum didorong. Lihat [CONTRIBUTING.md](CONTRIBUTING.md) untuk aturan perubahan dan [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) untuk batas kepercayaan dan alur.

## Privasi

Repositori tidak menyertakan `.env`, kredensial, cookie, profil browser, konfigurasi pribadi, log, laporan, status proses, maupun cadangan melalui `.gitignore`. Data nyata berada di luar kontrol versi, secara bawaan di `~/.jagalamar`. Jangan menyimpan `config.json` nyata yang memuat identitas atau kontak ke repositori.

## Status dan distribusi

Versi **1.0.0** adalah rilis lokal dengan halaman Ruang Kendali berbahasa Indonesia yang sudah diperiksa. Angka versi dibekukan sampai pemilik meminta perubahannya. Paket ditandai privat untuk mencegah publikasi npm yang tidak disengaja. Belum ada remote, publikasi npm, dorongan ke GitHub, atau proses CI di GitHub. Persetujuan pemilik tetap menjadi syarat sebelum publikasi. Pekerjaan kemampuan lanjutan dicatat terpisah dari versi rilis lokal ini di [docs/ROADMAP.md](docs/ROADMAP.md).

## Lisensi

[MIT](LICENSE)

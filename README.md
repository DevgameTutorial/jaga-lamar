# JagaLamar

**Plugin pelamaran kerja mandiri untuk DeepSeek Harness yang meminta izin sebelum bertindak.**

JagaLamar versi **1.0.0** kini membawa mesinnya sendiri. Pengguna tidak perlu memasang atau mengatur `jobstreet-auto` secara terpisah. Satu paket berisi halaman **Ruang Kendali**, panduan **Job-Hunting-Agent**, tool agen, dan mesin Python untuk mencari lowongan, menilai kecocokan, mengisi formulir, mengirim lamaran, serta membuat laporan. Semua data pengguna tetap lokal di komputer atau profil masing-masing.

Angka versi dibekukan pada **1.0.0** sampai pemilik meminta perubahannya.

## Pemasangan satu perintah

Prasyarat pada komputer pengguna: Windows, DeepSeek Harness yang kompatibel (`^0.3.0-rc.4`), Node.js 20 atau lebih baru, Python 3.11 atau lebih baru, dan Chrome bila tersedia. Pengguna cukup memasang paket plugin ini di DeepSeek Harness, lalu menjalankan sekali dari folder plugin:

```powershell
npm run setup
```

Perintah tersebut membuat lingkungan Python terisolasi di folder data pengguna, memasang Playwright, `python-docx`, dan `openpyxl`, lalu mengunduh Chromium. Tidak ada login otomatis, tidak ada kode rahasia yang diminta, dan tidak ada lamaran yang dikirim. Proses mengunduh browser dapat memerlukan koneksi internet dan waktu beberapa menit. Untuk memeriksa kesiapan tanpa memasang apa pun, jalankan `npm run setup -- --check`.

Saat pertama kali menjalankan mode yang membuka browser, pengguna perlu masuk sekali ke JobStreet di jendela Chrome yang dibuka JagaLamar. Profil browser disimpan di `<folder data>/browser-profile`. JagaLamar tidak meminta atau menyimpan password, OTP, atau cookie di repositori.

Untuk saat ini paket masih ditandai privat dan belum dipublikasikan ke npm atau GitHub. Pemasangan lokal memakai folder ini melalui Plugin Manager DeepSeek Harness; publikasi menunggu persetujuan pemilik.

## Bladebro, DonSeTch, dan kebutuhan opsional

**Bladebro dan DonSeTch tidak diperlukan untuk mengirim lamaran.** Keduanya adalah alat MCP DeepSeek Harness, bukan bagian mesin plugin. Jangan memasang kunci API atau data sesi mereka ke dalam paket ini.

- **Bladebro opsional:** dapat dipasang terpisah bila ingin memakai kemampuan penelusuran browser berbasis agen. Mesin JagaLamar tidak memanggil tool Bladebro dan tidak memakai folder profilnya.
- **DonSeTch opsional:** dapat dipasang terpisah untuk kebutuhan membaca halaman web melalui agen. Mesin pengisi formulir tidak bergantung padanya.
- Kebutuhan wajib mesin disiapkan oleh `npm run setup`. Login JobStreet tetap manual milik pengguna.

## Tujuh tool agen

| Tool | Kegunaan |
|---|---|
| `jagalamar_status` | Membaca status pelamaran otomatis, proses berjalan, jumlah terkirim hari ini, sisa batas harian, target minimum, dan laporan terbaru. Tidak membuka browser. |
| `jagalamar_control` | `pause` melindungi akun dengan segera menjeda. `resume` wajib `confirm: true` dan tidak mengirim lamaran. |
| `jagalamar_settings` | `get`, `plan`, `apply` untuk kata kunci, lokasi, kota awal, gaji, nilai kecocokan, batas maksimal, dan target minimum. `apply` wajib konfirmasi, membuat cadangan, menulis atomik, dan tidak mengaktifkan pelamaran. |
| `jagalamar_setup` | `get`, `plan`, `apply` untuk profil surat, varian surat, dan aturan pemilihan varian. Dipakai agen untuk menyimpan hasil bacaan CV setelah pemilik setuju. Tidak mengaktifkan pelamaran. |
| `jagalamar_run` | `preview` melihat kandidat; `dry_run` mengisi formulir sampai halaman tinjauan tanpa mengirim; `apply` mengirim dalam batas maksimal harian. Semua membuka browser nyata dan wajib `confirm: true`. |
| `jagalamar_reports` | Mendaftar maupun membaca ringkasan Markdown lokal. Berkas Excel dan Word dibuka melalui alat present/document. |
| `jagalamar_verify` | Membandingkan lamaran terkirim hari ini dengan riwayat situs. Wajib konfirmasi, tidak mengirim, dan tidak menulis baris terkirim. |

## AI membaca CV dan menyiapkan kriteria, profil, serta surat

Koneksi API DeepSeek Harness yang sudah aktif dipakai agen untuk membaca CV. Plugin tidak meminta kunci API tambahan.

1. **Baca CV melalui percakapan.** Contoh permintaan: “Baca CV saya di…, lalu isi profil JagaLamar dan buatkan surat utama untuk perawat serta varian untuk rawat inap. Tampilkan drafnya dulu.”
2. **Agen mengekstrak fakta.** Hasilnya profil teks: nama, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, kota, email, dan telepon. Fakta yang tidak ada di CV dibiarkan kosong. Agen memanggil `jagalamar_setup` dengan `action: "plan"` untuk memeriksa usulan tanpa menulis.
3. **Agen mengusulkan kriteria.** Kata kunci, lokasi, kota awal, gaji, dan nilai kecocokan diusulkan melalui `jagalamar_settings` dengan `action: "plan"`. Gaji, ketersediaan shift, dan lokasi yang disukai adalah keputusan pemilik; AI tidak boleh mengarang.
4. **Pemilik meninjau di Ruang Kendali.** Buka tab **Profil & Surat**. Semua profil dan isi surat dapat disunting langsung. Pengguna juga dapat menambah varian, memilih surat utama, dan menambah aturan kata kunci judul. Tidak ada perubahan pengguna yang ditimpa AI tanpa persetujuan.
5. **Simpan setelah setuju.** Dialog tinjauan menjelaskan akibatnya. Penyimpanan membuat cadangan dan riwayat di folder data plugin. Semua teks berasal dari pemilik dan disimpan lokal.

Saat mengirim, **AI tidak lagi dipanggil per lowongan**. Mesin memilih varian memakai aturan kata kunci pada judul. Bila tidak ada yang cocok, surat utama dipakai. Tempat isian yang dikenali:

`{{nama}}`, `{{kota}}`, `{{email}}`, `{{telepon}}`, `{{ringkasan}}`, `{{pendidikan}}`, `{{pengalaman}}`, `{{keterampilan}}`, `{{sertifikasi}}`, `{{portofolio}}`, `{{ketersediaan}}`, `{{nama_posisi}}`, `{{nama_perusahaan}}`.

Surat baru dan profil baru disimpan di `<folder data>/profile.json` dan `<folder data>/letters.json`. Paket hanya membawa templat generik kosong; tidak ada identitas, CV, atau surat pribadi pemilik sebelumnya di dalam paket.

## Ruang Kendali

Tab berurutan:

- **Ringkasan:** keadaan dijeda atau aktif, pengiriman hari ini, batas maksimal, target minimum, jadwal DSH, dan laporan terbaru.
- **Profil & Surat:** panduan penggunaan AI, isian profil, surat utama, varian tambahan, aturan judul, peninjauan, simpan, dan batalkan.
- **Kriteria Lowongan:** kata kunci, kota awal, lokasi diterima; gaji diharapkan dan gaji tercantum; nilai kecocokan.
- **Batas Harian:** penjelasan perbedaan batas maksimal dan target minimum sebelum kedua angka.
- **Laporan:** daftar laporan lokal dan pratinjau Markdown.

Semua halaman berbahasa Indonesia sehari-hari, memakai komponen bawaan DSH, mendukung keyboard serta pembaca layar, dan tidak memiliki tombol menjalankan atau mengirim lamaran.

## Keamanan dan data lokal

- Pemasangan baru atau status rusak selalu dianggap **dijeda**.
- `apply`, `dry_run`, `preview`, `resume`, `settings apply`, `setup apply`, dan `verify` mewajibkan konfirmasi sesuai tingkatnya.
- Batas maksimal keras adalah angka terkecil antara pengaturan pengguna dan batas plugin (bawaan 5 per hari). Target minimum hanya patokan laporan dan tidak melonggarkan kriteria.
- Folder data bawaan: `~/.jagalamar` (dapat diubah lewat `stateDir`, atau untuk pemasang `JAGALAMAR_HOME`). Isinya antara lain `config.json`, `state.json`, `profile.json`, `letters.json`, `browser-profile/`, `applied-log.csv`, `reports/`, `details/`, `backups/`, `runs/`, dan riwayat perubahan.
- Mesin membaca status jeda plugin di setiap titik aman. Jeda saat proses berjalan meminta berhenti kooperatif; batas waktu bawaan 45 detik kemudian menghentikan paksa dan melaporkannya jujur.
- Tidak ada telemetri atau layanan awan milik plugin. CV hanya dikirim ke penyedia model melalui koneksi DeepSeek Harness ketika pengguna meminta agen membacanya.

## Kompatibilitas dan batas versi ini

Mesin berjalan di Windows dengan Python. Dukungan macOS/Linux belum diuji. Selector JobStreet dan penjawab pertanyaan formulir mewarisi perilaku mesin sebelumnya: perubahan situs dapat membuat lowongan dilewati atau gagal, dan pertanyaan tak dikenal tidak dijawab dengan tebakan. Fitur bentuk pekerjaan, cara kerja, wilayah dikecualikan, beberapa kota sekaligus, dan pemulihan pengaturan dari halaman belum tersedia. Lihat [docs/ROADMAP.md](docs/ROADMAP.md) dan [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Pengembangan dan pengujian

```powershell
cd jagalamar-plugin
npm run check
npm test
python -B -m unittest discover -s test -p "engine*.py" -v
```

Tes JavaScript memakai Node test runner. Tes Python memakai mesin asli dengan halaman browser tiruan untuk memeriksa batas percobaan `dry_run`, pause sebelum langkah aman, larangan klik kirim saat uji, renderer surat, gate, dan laporan. Tidak ada tes yang mengirim lamaran nyata atau membuka akun JobStreet. Lihat [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), dan [CHANGELOG.md](CHANGELOG.md).

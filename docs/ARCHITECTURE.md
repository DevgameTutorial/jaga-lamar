# Arsitektur JagaLamar mandiri

JagaLamar adalah satu paket plugin DeepSeek Harness dengan mesin pelaksana sendiri di `runtime/engine/`. Pemasangan tidak lagi membaca kode, konfigurasi, atau status dari `jobstreet-auto`. Data pengguna berada di folder data plugin (`~/.jagalamar` secara bawaan), bukan di folder paket.

| Bagian | Lokasi | Tanggung jawab |
|---|---|---|
| Plugin Host | `index.js` | Mendaftarkan delapan tool, panduan runtime, jadwal DSH bila tersedia, dan route halaman terautentikasi. |
| Jadwal | `src/schedule.js` | Membaca, meninjau, dan mengubah jam jadwal harian JagaLamar melalui layanan jadwal DSH. Jam disimpan WIB; perubahan tidak mengubah status jeda. |
| Layanan inti | `src/core.js` | Status jeda, pengaturan atomik, profil dan surat, batas pengiriman, kunci proses, log, laporan, pemeriksaan, dan pemanggilan mesin. |
| Route halaman | `src/ui-api.js` | GET/POST terbatas untuk Ruang Kendali; memanggil fungsi yang sama dengan tool. |
| Halaman | `client.js` | Lima tab: Ringkasan, Profil & Surat, Kriteria Lowongan, Batas Harian, Laporan. |
| Panduan | `skills/job-hunting-agent/SKILL.md` | Mengatur alur agen, termasuk membaca CV menjadi draf terverifikasi. |
| Mesin Python | `runtime/engine/bot.py` | Mencari lowongan, mengurutkan antrean kartu, memanggil pembacaan halaman detail, memakai keputusan penilai, mengisi formulir, mengirim sesuai batas, mencatat log dan ringkasan; mode `--login` membuka jendela Chrome terlihat dan menunggu pengguna masuk sendiri tanpa mengirim. |
| Halaman detail | `runtime/engine/job_detail.py` | Membaca satu halaman lowongan dengan kontrak yang sama untuk preview, dry-run, apply, dan laporan. Menyimpan observasi ke `details/<job_id>.json` beserta waktu ambil dan hash isi. |
| Penilai lowongan | `runtime/engine/job_eval.py` | Modul murni tanpa browser atau model. Menilai deskripsi lowongan, kata kunci peran, judul, kategori, keterampilan profil yang disetujui, dan gaji menjadi keputusan `recommended`, `review`, atau `rejected` beserta kutipan bukti. |
| Surat | `runtime/engine/letters.py` | Merender `letters.json` dengan nilai `profile.json` dan nama posisi/perusahaan. Tidak memuat identitas pribadi. |
| Laporan | `runtime/engine/report.py` | Membuat Markdown ringkas, Excel, Word, catatan rinci `laporan-lengkap-*.md`, dan `summary-*.json` dari catatan sesi `runs/<run_id>.json`, log terkirim, dan cache detail. Ringkasan disusun menurut prioritas pengguna. |
| Pemeriksaan | `runtime/engine/verify.py` | Membaca riwayat situs untuk membandingkan judul terkirim hari ini tanpa mengirim. |
| Pemasang | `scripts/setup.mjs` | Satu perintah yang membuat lingkungan Python terisolasi dan memasang kebutuhan mesin. |

## Berkas data pengguna

Di `stateDir` (bawaan `~/.jagalamar`): `config.json` kriteria nonidentitas, `profile.json` fakta yang disetujui pemilik, `letters.json` varian dan aturan judul, `state.json` status jeda, `run.lock`, `browser-profile/`, `applied-log.csv`, `details/`, `reports/`, `backups/`, `runs/` (log `.log` dan catatan sesi `.json`), `settings-history.jsonl`, dan `setup-history.jsonl`. Paket hanya mengirim cadangan awal umum di `runtime/engine/defaults/`; tidak ada CV, surat, laporan, cookie, atau riwayat milik pemilik sebelumnya.

Setiap sesi preview, dry-run, atau apply menulis `runs/<run_id>.json`. Laporan harian membaca catatan sesi dan log `sent`, lalu menulis ulang `reports/YYYY-MM-DD.md` (ringkasan), `summary-YYYY-MM-DD.json`, `laporan-lamaran-YYYY-MM-DD.xlsx`, `.docx`, dan `laporan-lengkap-YYYY-MM-DD.md` (rincian). Ringkasan memuat **Lolos kriteria / terkirim**, **Perlu ditinjau**, dan **Ditolak berskor cukup tinggi** (ambang minimal `max(minScore, 3)`), dengan judul, perusahaan, gaji, alasan, status, skor, serta tautan lowongan di setiap kandidat. Laporan tetap dibuat saat belum ada lamaran terkirim. `applied-log.csv` tidak diubah strukturnya.

Tab **Laporan** mengambil `reports/summary-YYYY-MM-DD.json` lewat `GET /jagalamar/api/reports/summary` dan menampilkannya sebagai kartu, bukan Markdown mentah. Tombol **Buka Excel** dan **Buka Word** memakai `POST /jagalamar/api/reports/open`; route itu memvalidasi nama berkas dari daftar laporan lalu memanggil layanan Host `desktopFiles.open`. Teks Markdown ringkas tetap tersedia lewat tombol terpisah.

## Pemisahan AI dan mesin

Agen dengan koneksi model DSH membaca CV dan membuat usulan teks melalui `jagalamar_setup plan`. Belum ada berkas yang ditulis. Setelah pemilik meninjau atau menyunting di UI, `apply` dengan `confirm: true` dan `expectedRevision` menyalin cadangan lalu menulis secara atomik. Kriteria memakai jalur serupa dengan `jagalamar_settings`. Saat mencari dan mengirim, tidak ada panggilan model: mesin menilai bukti teks secara deterministik, merender templat tersimpan, dan memilih varian dengan aturan judul yang dikonfirmasi.

## Penilaian berbasis deskripsi

Kartu pencarian hanya dipakai untuk menentukan urutan halaman yang dibuka dan menyaring syarat kasar. Semua kandidat yang akan diproses dibuka halaman detailnya. `job_eval.evaluate_job` lalu memeriksa:

1. Syarat objektif: lokasi, gaji tercantum minimum, daftar blokir, dan pengiklan anonim bila dikecualikan. Kartu boleh cocok ke wilayah induk agar halaman detail dibuka. Bila pengguna menerima nama kabupaten/kota seperti `Kabupaten Bogor`, label `Bogor, Jawa Barat` juga cocok. Bila daftar hanya berisi kecamatan dan detail hanya menyebut kota induk, hasilnya `review`.
2. Keterbacaan deskripsi: deskripsi kosong, terlalu pendek, atau halaman gagal dibaca menghasilkan `review`, bukan lolos.
3. Cukup bukti: sedikitnya dua kelompok bukti berbeda dari deskripsi, judul, kategori, atau keterampilan profil yang disetujui; alternatifnya dua kata kunci peran berbeda di deskripsi. Judul saja tidak cukup. Frasa peran seperti `backend developer` mengenali `backend engineer`.
4. Skor bukti 0–10: kata kunci di deskripsi, judul, kategori, keterampilan di profil yang disetujui, dan gaji yang memenuhi harapan. Ambangnya `selection.min_score`.

Pencarian membaca hingga lima halaman per kata kunci (`selection.max_pages`) selama antrean kandidat belum penuh. Setiap sesi menyimpan sebaran lokasi kartu yang ditolak karena di luar area, sehingga pengguna bisa melihat apakah pusat pencarian terlalu jauh atau area yang diterima perlu diubah.

Hanya keputusan `recommended` yang masuk antrean `dry_run` atau `apply`. `review` dan `rejected` dicatat sebagai lewatan; `review` juga ditampilkan di preview. Tidak ada skor yang ditafsirkan sebagai peluang diterima kerja.

## Keselamatan

Status yang hilang atau rusak selalu dijeda. Tool berisiko mewajibkan konfirmasi sesuai tingkatnya. Batas maksimal efektif adalah nilai terkecil antara pengaturan dan batas plugin; target minimum hanya untuk laporan. Mesin membaca `state.json` di setiap titik aman. Jeda kooperatif dapat berakhir penghentian paksa setelah batas waktu dan dilaporkan sebagai `forcedStop`. Menyimpan profil, surat, atau pengaturan tidak pernah mengaktifkan pelamaran.

Mode `login` pada `jagalamar_run` (dan tombol **Masuk ke JobStreet** di Ringkasan) adalah satu-satunya mode yang boleh berjalan saat pelamaran dijeda. Jendela Chrome dibuka tanpa `--start-minimized`, lalu ditunggu sampai halaman profil JobStreet terdeteksi atau batas 600 detik habis. Mode ini tidak memakai kuota, tidak menulis log lamaran, dan tidak membuat laporan pengiriman. Sesi tersimpan di `browser-profile` milik plugin.

Mode penjalanan disimpan di `run-mode.json` dan dibaca oleh `runAutomation`. Sebelum pemilik memilih, mode kosong; run non-login ditolak dengan `MODE_REQUIRED`. Setelah dipilih, mode terkunci dan run dengan mode lain ditolak dengan `MODE_LOCKED`. `control` action `mode` dan `POST /jagalamar/api/mode` mengubah mode secara langsung dengan `confirm: true`; `expectedUpdatedAt` menolak perubahan basi dengan `MODE_STALE`. Jeda tidak menghapus mode, dan pergantian mode tidak membuka browser.

Ruang Kendali menampilkan tiga pilihan di kartu **Mode penjalanan**: `preview` untuk **Hanya mencari**, `dry_run` untuk **Minta tinjauan** (maksimal 3 kandidat), dan `apply` untuk **Langsung apply** (memakai sisa kuota). Memilih mode langsung menyimpan dan menguncinya; peralihan ke **Langsung apply** meminta konfirmasi tambahan. `POST /jagalamar/api/run` menerima mode yang sama dengan mode terkunci, memakai pemeriksaan owner, header klien, Origin, dan `confirm: true`, lalu memanggil `runAutomation`. Halaman tetap meminta konfirmasi sebelum menjalankan mode, mengunci tombol selama proses, dan menyediakan **Jeda sekarang**.

Jadwal harian DSH tidak memilih mode sendiri. Prompt jadwal membaca `plugin.runMode.mode` dari `jagalamar_status` lalu memanggil `jagalamar_run` dengan mode dan batas yang sama. `ensureSchedulePrompt` dan penyimpanan jadwal mengganti prompt lama yang selalu memanggil `apply`.

## Kompatibilitas

DSH `^0.3.0-rc.4`; sasaran mesin saat ini Windows dengan Python 3.11+. Browser memakai Chrome sistem atau Chromium yang disiapkan pemasang. Bladebro dan DonSeTch adalah alat MCP opsional di luar mesin; tidak ada ketergantungan kode padanya. Selector JobStreet berasal dari mesin yang sudah berjalan dan tetap dapat berubah bila situs memperbarui tampilannya.

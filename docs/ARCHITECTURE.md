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
| Mesin Python | `runtime/engine/bot.py` | Mencari lowongan, menilai, mengisi formulir, mengirim sesuai batas, mencatat log dan ringkasan; mode `--login` membuka jendela Chrome terlihat dan menunggu pengguna masuk sendiri tanpa mengirim. |
| Surat | `runtime/engine/letters.py` | Merender `letters.json` dengan nilai `profile.json` dan nama posisi/perusahaan. Tidak memuat identitas pribadi. |
| Laporan | `runtime/engine/report.py` | Membuat Excel dan Word dari log terkirim dan cache detail. |
| Pemeriksaan | `runtime/engine/verify.py` | Membaca riwayat situs untuk membandingkan judul terkirim hari ini tanpa mengirim. |
| Pemasang | `scripts/setup.mjs` | Satu perintah yang membuat lingkungan Python terisolasi dan memasang kebutuhan mesin. |

## Berkas data pengguna

Di `stateDir` (bawaan `~/.jagalamar`): `config.json` kriteria nonidentitas, `profile.json` fakta yang disetujui pemilik, `letters.json` varian dan aturan judul, `state.json` status jeda, `run.lock`, `browser-profile/`, `applied-log.csv`, `details/`, `reports/`, `backups/`, `runs/`, `settings-history.jsonl`, dan `setup-history.jsonl`. Paket hanya mengirim cadangan awal umum di `runtime/engine/defaults/`; tidak ada CV, surat, laporan, cookie, atau riwayat milik pemilik sebelumnya.

## Pemisahan AI dan mesin

Agen dengan koneksi model DSH membaca CV dan membuat usulan teks melalui `jagalamar_setup plan`. Belum ada berkas yang ditulis. Setelah pemilik meninjau atau menyunting di UI, `apply` dengan `confirm: true` dan `expectedRevision` menyalin cadangan lalu menulis secara atomik. Kriteria memakai jalur serupa dengan `jagalamar_settings`. Saat mengirim, tidak ada panggilan model: mesin merender templat tersimpan dan memilih varian dengan aturan judul yang dikonfirmasi.

## Keselamatan

Status yang hilang atau rusak selalu dijeda. Tool berisiko mewajibkan konfirmasi sesuai tingkatnya. Batas maksimal efektif adalah nilai terkecil antara pengaturan dan batas plugin; target minimum hanya untuk laporan. Mesin membaca `state.json` di setiap titik aman. Jeda kooperatif dapat berakhir penghentian paksa setelah batas waktu dan dilaporkan sebagai `forcedStop`. Menyimpan profil, surat, atau pengaturan tidak pernah mengaktifkan pelamaran.

Mode `login` pada `jagalamar_run` (dan tombol **Masuk ke JobStreet** di Ringkasan) adalah satu-satunya mode yang boleh berjalan saat pelamaran dijeda. Jendela Chrome dibuka tanpa `--start-minimized`, lalu ditunggu sampai halaman profil JobStreet terdeteksi atau batas 600 detik habis. Mode ini tidak memakai kuota, tidak menulis log lamaran, dan tidak membuat laporan pengiriman. Sesi tersimpan di `browser-profile` milik plugin.

## Kompatibilitas

DSH `^0.3.0-rc.4`; sasaran mesin saat ini Windows dengan Python 3.11+. Browser memakai Chrome sistem atau Chromium yang disiapkan pemasang. Bladebro dan DonSeTch adalah alat MCP opsional di luar mesin; tidak ada ketergantungan kode padanya. Selector JobStreet berasal dari mesin yang sudah berjalan dan tetap dapat berubah bila situs memperbarui tampilannya.

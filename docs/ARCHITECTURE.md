# Arsitektur JagaLamar

JagaLamar menghubungkan satu profil DeepSeek Harness ke satu salinan lokal `jobstreet-auto`. Plugin menambahkan lapisan pemeriksaan, enam tool untuk agen, dan halaman Ruang Kendali di sekitar aplikasi yang sudah menjadi pelaksana teknis.

| Bagian | Lokasi | Tanggung jawab |
|---|---|---|
| Pendaftaran plugin | `cordis.patch.yml` | Memasang plugin Host `jagalamar` sebagai `dsh-jagalamar`. |
| Plugin Host | `index.js` | Mendaftarkan enam tool, panduan runtime, jadwal otomatis DSH bila tersedia, dan route halaman yang terautentikasi. |
| Operasi layanan | `src/core.js` | Menyimpan status jeda, memeriksa draf dan pengaturan, membatasi pengiriman, mengunci proses, mencatat log, membaca laporan, memeriksa bukti, dan memanggil penghubung Python. |
| Penghubung | `runtime/jagamalar_bridge.py` | Membaca status aplikasi tanpa browser, lalu menjalankan aplikasi dengan mode yang diizinkan setelah memastikan otomasi lama sudah berhenti. Memeriksa status jeda plugin di titik aman aplikasi. |
| Panduan | `skills/job-hunting-agent/SKILL.md` | Mengatur kapan tool dipakai, izin apa yang harus diminta, dan cara melaporkan bukti. Identifier runtime DSH: `job-hunting-agent`. |
| Route halaman | `src/ui-api.js` | Menyediakan operasi GET/POST terbatas untuk halaman Ruang Kendali dan menerjemahkan kesalahan. Memanggil `src/core.js`, bukan salinan aturan kedua. |
| Halaman Ruang Kendali | `client.js` | JavaScript biasa yang dimuat DSH. Mendaftarkan sidebar dan halaman utama, menampilkan empat tab berbahasa Indonesia, dan memanggil `/jagalamar/api/`. |

## Batas kepercayaan

1. **Model ke tool plugin.** Panduan meminta izin eksplisit. Tool juga mewajibkan `confirm: true` untuk mode browser, aktif kembali, dan penyimpanan pengaturan. Plugin tidak dapat membaca isi percakapan untuk menyimpulkan izin; model wajib meminta lebih dulu lalu menyertakan konfirmasi eksplisit.
2. **Plugin ke aplikasi.** Jadwal Windows lama dan berkas statusnya tidak diubah plugin. Penghubung memastikan status lama dijeda, jadwal lama dimatikan, dan tidak ada proses lama berjalan. Baru setelah itu ia memakai status jeda plugin di titik aman aplikasi. Jeda dapat menghentikan proses di titik aman; setelah batas waktu 45 detik, program beserta turunannya dihentikan paksa dan hasilnya dilaporkan apa adanya.
3. **Browser ke plugin.** Setiap route meminta Peer pemilik DSH. Route juga memeriksa header `x-jagalamar-client`, Origin bila diberikan, dan metadata permintaan yang tidak lintas situs. Pemeriksaan ini melengkapi autentikasi DSH dan menolak formulir dari situs lain.
4. **Plugin ke repositori.** Repositori tidak memuat konfigurasi akun, identitas asli, log, laporan, cadangan, profil browser, cookie, atau status plugin. Berkas saat berjalan berada di `~/.jagalamar` secara bawaan dan diabaikan Git serta paket npm.

## Alur utama

### Ringkasan dan status

`jagalamar_status` atau GET `/jagalamar/api/status` memanggil `getStatus()`. Fungsi ini membaca status plugin dan menjalankan perintah baca-saja `status` milik penghubung. Hasilnya memuat keadaan otomasi lama, jadwal Windows, proses berjalan, jumlah terkirim hari ini, batas maksimal yang dikonfigurasi, batas efektif di bawah batas tertinggi plugin, selisih target minimum, serta nama laporan terbaru. Identitas dan kontak tidak dikembalikan. Halaman hanya memilih kolom yang akan ditampilkan.

### Jeda dan proses terjaga

POST `/jagalamar/api/control` menangani jeda dan pengaktifan kembali. Pengiriman hanya tersedia melalui tool agen `jagalamar_run`; Ruang Kendali tidak memiliki tombol jalankan atau kirim.

`runAutomation()` memeriksa status aman, mode, konfirmasi, status aktif, kunci proses, dan bahwa otomasi lama sudah berhenti. Penghubung hanya meneruskan `--preview <n>`, `--dry-run --limit <n>`, atau `--limit <n>` ke `bot.py` yang sudah ada. Untuk `apply`, batas efektif adalah `min(permintaan, batas efektif - terkirim hari ini)`. Setiap proses menulis log lokal dan melaporkan jumlah terkirim sebelum dan sesudah serta keadaan target minimum.

### Kriteria Lowongan dan Batas Harian

GET `/settings` mengembalikan pengaturan yang didukung setelah dibersihkan dan revisi SHA-256 dari berkas pengaturan aktif. Halaman menyimpan revisi itu sebagai acuan. Hanya isian yang berubah yang dikirim ke POST `/settings/plan`. Layanan memeriksa, membandingkan dengan pengaturan aktif, lalu mengembalikan nilai Sebelum dan Sesudah tanpa menulis berkas.

Simpan hanya mengirim perubahan yang direncanakan, konfirmasi, dan revisi yang sudah ditinjau. `settings()` menolak bila revisi tidak cocok dengan `SETTINGS_STALE` sebelum membuat cadangan atau menulis. Bila cocok, layanan membuat cadangan di folder data plugin, mengganti `config.json` secara atomik, menambahkan catatan ke `settings-history.jsonl`, dan mengembalikan revisi baru. Penyimpanan tidak pernah mengubah status jeda plugin.

### Laporan dan pemeriksaan bukti

`jagalamar_reports` dan GET `/reports` membaca nama laporan Markdown, Excel, dan Word yang dikenali di folder laporan aplikasi. Hanya Markdown bertanggal atau terbaru yang dikembalikan sebagai teks. Berkas biner tetap tersedia melalui tool present/document.

`jagalamar_verify` memerlukan konfirmasi, status aktif, tanpa proses berjalan, dan otomasi lama sudah berhenti. Ia menjalankan `verify.py` tanpa menulis data terkirim dan melaporkan hasil, waktu, batas waktu, serta keadaan jeda ke log lokal.

## Kompatibilitas dan batas

Paket menyasar DeepSeek Harness `^0.3.0-rc.4` dan sudah dijalankan pada profil desktop dengan rilis tersebut. Halaman berupa JavaScript biasa tanpa modul pihak ketiga, langkah build, CDN, iframe, atau salinan paket klien Harness.

Versi 1.0.0 mendukung satu kota awal pencarian, satu daftar lokasi diterima, dua isian gaji, nilai kecocokan minimum, batas maksimal, dan target minimum. Bentuk pekerjaan, cara kerja, wilayah yang dikecualikan, beberapa kota, ringkasan umpan balik, riwayat aktivitas, dan pemulihan pengaturan dari halaman masih dalam peta pengembangan. Lihat [ROADMAP.md](ROADMAP.md) dan [SECURITY.md](../SECURITY.md).

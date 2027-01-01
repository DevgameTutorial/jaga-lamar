# Arsitektur JagaLamar mandiri

JagaLamar adalah satu paket plugin DeepSeek Harness dengan mesin pelaksana sendiri di `runtime/engine/`. Pemasangan tidak lagi membaca kode, konfigurasi, atau status dari `jobstreet-auto`. Data pengguna berada di folder data plugin (`~/.jagalamar` secara bawaan), bukan di folder paket.

| Bagian | Lokasi | Tanggung jawab |
|---|---|---|
| Plugin Host | `index.js` | Mendaftarkan delapan tool, panduan runtime, jadwal DSH bila tersedia, dan route halaman terautentikasi. |
| Jadwal | `src/schedule.js` | Membaca, meninjau, dan mengubah jam jadwal harian JagaLamar melalui layanan jadwal DSH. Jam disimpan WIB; perubahan tidak mengubah status jeda. |
| Layanan inti | `src/core.js` | Status jeda, pengaturan atomik, profil dan surat, batas pengiriman, kunci proses, log, laporan, pemeriksaan, dan pemanggilan mesin. |
| Lapisan AI | `src/ai.js` | Memanggil layanan model DeepSeek Harness, memahami kriteria + profil, menyusun kueri, menilai kartu dan deskripsi, lalu menyajikan jembatan loopback lokal untuk mesin Python. |
| Route halaman | `src/ui-api.js` | GET/POST terbatas untuk Ruang Kendali; memanggil fungsi yang sama dengan tool. |
| Halaman | `client.js` | Lima tab: Ringkasan, Profil & Surat, Kriteria Lowongan, Batas Harian, Laporan. |
| Panduan | `skills/job-hunting-agent/SKILL.md` | Mengatur alur agen, termasuk membaca CV menjadi draf terverifikasi. |
| Mesin Python | `runtime/engine/bot.py` | Mencari dengan kueri dari rencana AI, meminta triase kartu, memanggil pembacaan halaman detail, memakai penilaian AI, mengisi formulir, mengirim sesuai batas, mencatat log dan ringkasan; mode `--login` membuka jendela Chrome terlihat dan menunggu pengguna masuk sendiri tanpa mengirim. |
| Halaman detail | `runtime/engine/job_detail.py` | Membaca satu halaman lowongan dengan kontrak yang sama untuk preview, dry-run, apply, dan laporan. Menyimpan observasi ke `details/<job_id>.json` beserta waktu ambil dan hash isi. |
| Penilai lowongan | `runtime/engine/job_eval.py` | Utilitas murni untuk lokasi, gaji, normalisasi teks, dan penilai cadangan CLI/tes. Jalur plugin biasa memakai AI; penilai kata kunci tidak lagi menjadi keputusan akhir. |
| Klien AI mesin | `runtime/engine/ai_client.py` | Mengirim data kartu/lowongan ke jembatan AI lokal, memvalidasi bentuk balasan, lalu menerapkan batas objektif lokasi, gaji, dan ambang skor. |
| Surat | `runtime/engine/letters.py` | Merender `letters.json` dengan nilai `profile.json` dan nama posisi/perusahaan. Tidak memuat identitas pribadi. |
| Laporan | `runtime/engine/report.py` | Membuat Markdown ringkas, Excel, Word, catatan rinci `laporan-lengkap-*.md`, dan `summary-*.json` dari catatan sesi `runs/<run_id>.json`, log terkirim, dan cache detail. Ringkasan disusun menurut prioritas pengguna. |
| Antrean apply | `src/queue.js`, `runtime/engine/apply_queue.py` | Host menghitung kelayakan, menambah/menghapus item, dan menampilkan snapshot; mesin mengonsumsi item lebih dulu saat `apply`, mencatat hasil, dan membawa rekomendasi yang belum sempat dikirim. |
| Pemeriksaan | `runtime/engine/verify.py` | Membaca riwayat situs untuk membandingkan judul terkirim hari ini tanpa mengirim. |
| Pemasang | `scripts/setup.mjs` | Satu perintah yang membuat lingkungan Python terisolasi dan memasang kebutuhan mesin. |

## Berkas data pengguna

Di `stateDir` (bawaan `~/.jagalamar`): `config.json` kriteria nonidentitas, `profile.json` fakta yang disetujui pemilik, `letters.json` varian dan aturan judul, `state.json` status jeda, `run.lock`, `browser-profile/`, `applied-log.csv`, `details/`, `reports/`, `apply-queue.json`, `apply-queue.lock`, `backups/`, `runs/` (log `.log` dan catatan sesi `.json`), `settings-history.jsonl`, dan `setup-history.jsonl`. Paket hanya mengirim cadangan awal umum di `runtime/engine/defaults/`; tidak ada CV, surat, laporan, cookie, atau riwayat milik pemilik sebelumnya.

Setiap sesi preview, dry-run, atau apply menulis `runs/<run_id>.json`. Laporan harian membaca catatan sesi dan log `sent`, lalu menulis ulang `reports/YYYY-MM-DD.md` (ringkasan), `summary-YYYY-MM-DD.json`, `laporan-lamaran-YYYY-MM-DD.xlsx`, `.docx`, dan `laporan-lengkap-YYYY-MM-DD.md` (rincian). Ringkasan harian menggabungkan evaluasi semua sesi pada tanggal itu; evaluasi terbaru per `job_id` menang, dan lowongan yang sudah terkirim hari itu selalu masuk kelompok terkirim. Ringkasan memuat **Lolos kriteria / terkirim**, **Perlu ditinjau**, dan **Ditolak berskor cukup tinggi** (ambang minimal `max(minScore, 3)`), dengan judul, perusahaan, gaji, alasan, status, skor, serta tautan lowongan di setiap kandidat. Laporan tetap dibuat saat belum ada lamaran terkirim. `applied-log.csv` tidak diubah strukturnya.

Tab **Laporan** mengambil `reports/summary-YYYY-MM-DD.json` lewat `GET /jagalamar/api/reports/summary` dan menampilkannya sebagai kartu, bukan Markdown mentah. Tombol **Buka Excel** dan **Buka Word** memakai `POST /jagalamar/api/reports/open`; route itu memvalidasi nama berkas dari daftar laporan lalu memanggil layanan Host `desktopFiles.open`. Teks Markdown ringkas tetap tersedia lewat tombol terpisah.

`apply-queue.json` berisi `items` aktif dan `history` (maksimal 50 entri di berkas; API menampilkan 30 terbaru). Item aktif menyimpan `job_id`, `run_id`, `mode`, judul, perusahaan, lokasi, gaji, tautan, skor, `why`, `evaluator`, alasan, `source`, `human_approved`, `location_override`, `location_confirmed_at`, `added_at`, dan `expires_at` (7 hari). Item kedaluwarsa dipindahkan ke riwayat dengan hasil `expired`. `GET /jagalamar/api/queue?runId=...` mengembalikan snapshot beserta peta kelayakan per `job_id`; `POST /jagalamar/api/queue/add` memvalidasi ulang kelayakan di server lalu menulis item; `POST /jagalamar/api/queue/remove` hanya menghapus item aktif dengan `job_id` yang dikenal.

Kelayakan item `review` dihitung dari catatan sesi: skor harus memenuhi `criteria.min_score`; alasan harus berasal dari penilaian AI (`ai:review`) atau guard lokasi yang dapat dikonfirmasi; kegagalan AI, halaman detail tidak terbaca, dan penilaian non-AI tidak dapat diantrekan. Item dengan guard lokasi menerima `location_override` hanya setelah konfirmasi satu item. `recommended` berstatus `pending` atau `dry-run` dibawa otomatis oleh mesin tanpa tombol; item yang sudah diproses, ditolak, sudah dikirim, atau berstatus `needs_check` tidak bisa diantrekan lagi.

Saat mode `apply`, mesin membaca antrean sebelum mencari lowongan baru. Urutannya: item antrean (skor tertinggi lalu waktu ditambahkan), rekomendasi `pending`/`dry-run` dari run apply/dry-run sebelumnya, lalu kandidat baru. Untuk item yang disetujui, AI tidak dipanggil ulang; `ai_client.build_fit` menerima keputusan sintetis dan tetap menjalankan guard objektif terhadap data halaman detail serta kriteria terbaru. `location_override` hanya melewati guard lokasi untuk item tersebut. Hasil ditulis ke riwayat antrean (`sent`, `dropped`, `needs_check`, `expired`), ke catatan sesi baru, dan ke laporan harian. Mode `preview` dan `dry_run` tidak mengonsumsi antrean.

## Peran AI saat mencari dan mengirim

Agen dengan koneksi model DSH tetap membantu menyiapkan CV menjadi profil dan surat melalui `jagalamar_setup plan`. Saat pelamaran berjalan, Host memakai layanan `llm` dan model bawaan DSH yang sedang dipilih. Tidak ada kunci API baru dan tidak ada panggilan langsung ke penyedia.

Sebelum Chrome dibuka, `src/ai.js` menerima kriteria dan fakta karier dari profil (tanpa nama, email, telepon, atau alamat), lalu meminta rencana berisi `intent`, 4–8 `search_queries`, kelompok peran, syarat utama, nilai tambah, dan hal yang dihindari. Rencana disimpan ke `runs/<run_id>.ai-plan.json`. Bila model tidak tersedia, run non-login gagal dengan `AI_UNAVAILABLE`; tidak ada fallback diam-diam ke pencocokan kata kunci.

Mesin membuka hasil pencarian JobStreet untuk kueri dari rencana itu. Setelah penyaringan riwayat, lokasi, umur, dan gaji, Host meminta AI menilai kartu dari judul, kategori, cuplikan, lokasi, dan gaji. Skor kartu hanya memilih maksimal `selection.max_candidates` kandidat untuk dibuka detailnya. Semua kandidat yang lolos triase lalu dinilai AI dengan deskripsi lengkap, pertanyaan perusahaan, profil, kriteria, dan rencana pencarian.

AI mengembalikan `decision`, `score` 0–10, alasan, peringatan, data yang belum diketahui, dan bukti. `ai_client.build_fit` tetap menegakkan batas eksplisit: lokasi harus cocok, gaji tercantum tidak boleh di bawah `min_listed_salary`, pengiklan anonim bila dikecualikan, dan skor tidak boleh di bawah `min_score` untuk lolos. Lokasi yang hanya menyebut kota induk tetap masuk `review`. Hanya `recommended` yang masuk antrean `dry_run` atau `apply`.

Laporan memakai alasan dari penilaian AI. Bukti dan catatan rencana tetap tersimpan agar keputusan dapat ditelusuri. Skor kecocokan bukan peluang diterima kerja.

## Keselamatan

Status yang hilang atau rusak selalu dijeda. Tool berisiko mewajibkan konfirmasi sesuai tingkatnya. Batas maksimal efektif adalah nilai terkecil antara pengaturan dan batas plugin; target minimum hanya untuk laporan. Mesin membaca `state.json` di setiap titik aman. Jeda kooperatif dapat berakhir penghentian paksa setelah batas waktu dan dilaporkan sebagai `forcedStop`. Menyimpan profil, surat, atau pengaturan tidak pernah mengaktifkan pelamaran.

Mode `login` pada `jagalamar_run` (dan tombol **Masuk ke JobStreet** di Ringkasan) adalah satu-satunya mode yang boleh berjalan saat pelamaran dijeda. Jendela Chrome dibuka tanpa `--start-minimized`, lalu ditunggu sampai halaman profil JobStreet terdeteksi atau batas 600 detik habis. Mode ini tidak memakai kuota, tidak menulis log lamaran, dan tidak membuat laporan pengiriman. Sesi tersimpan di `browser-profile` milik plugin.

Mode penjalanan disimpan di `run-mode.json` dan dibaca oleh `runAutomation`. Sebelum pemilik memilih, mode kosong; run non-login ditolak dengan `MODE_REQUIRED`. Setelah dipilih, mode terkunci dan run dengan mode lain ditolak dengan `MODE_LOCKED`. `control` action `mode` dan `POST /jagalamar/api/mode` mengubah mode secara langsung dengan `confirm: true`; `expectedUpdatedAt` menolak perubahan basi dengan `MODE_STALE`. Jeda tidak menghapus mode, dan pergantian mode tidak membuka browser.

Ruang Kendali menampilkan tiga pilihan di kartu **Mode penjalanan**: `preview` untuk **Hanya mencari**, `dry_run` untuk **Minta tinjauan** (maksimal 3 kandidat), dan `apply` untuk **Langsung apply** (memakai sisa kuota). Memilih mode langsung menyimpan dan menguncinya; peralihan ke **Langsung apply** meminta konfirmasi tambahan. `POST /jagalamar/api/run` menerima mode yang sama dengan mode terkunci, memakai pemeriksaan owner, header klien, Origin, dan `confirm: true`, lalu memanggil `runAutomation`. Halaman tetap meminta konfirmasi sebelum menjalankan mode, mengunci tombol selama proses, dan menyediakan **Jeda sekarang**.

`POST /jagalamar/api/run` dan `POST /jagalamar/api/login` adalah respons JSON panjang. Setelah semua pemeriksaan awal lolos dan kunci proses dipegang, route mengirim header `200` lebih awal lalu satu byte spasi JSON setiap 15 detik selama AI menyusun rencana dan mesin berjalan. Spasi di luar objek JSON sah, jadi saat selesai route menulis objek hasil akhir dan menutup respons seperti biasa. Galat setelah header terkirim tetap dikirim sebagai `{ ok: false, error: { code, message } }` dan dipetakan oleh UI. Mekanisme ini mencegah `UND_ERR_HEADERS_TIMEOUT` (batas tunggu header 5 menit pada `fetch` Node 24) di gateway Electron Desktop yang meneruskan permintaan `dsh-app://` ke Host. Galat validasi sebelum proses diterima tetap memakai kode status HTTP semula (400, 403, 409). Jika koneksi benar-benar putus, UI menyatakan status proses belum pasti dan meminta pengguna memeriksa Ringkasan; mesin tidak dihentikan oleh putusnya sambungan tampilan.

Jadwal harian disimpan di layanan jadwal DSH (`~/.dsh/storages/schedule.json`) dan hanya berjalan selama Host DSH terbuka. `ensureSchedule` membuat jadwal harian 05:00 WIB bila belum ada dan memperbarui prompt yang usang; fungsi ini dipanggil saat `resume` atau pemilihan mode lewat tool maupun route HTTP, tanpa mengaktifkan jadwal yang sengaja dijeda di DSH. Kartu **Jadwal otomatis DSH** tampil di dekat pemilih mode dengan status, jam, waktu berikutnya, dan peringatan bila jadwal belum ada, dijeda, plugin dijeda, atau mode belum dipilih. `POST /jagalamar/api/schedule/resume` mengaktifkan kembali jadwal dijeda hanya dengan `confirm: true`.

`applySchedule`, `ensureSchedule`, dan route jadwal mengirim `daily.time` ke layanan DSH dalam format `HH:mm:ss` (layanan menolak `HH:mm`) lalu menormalkan `HH:mm` untuk input dan tampilan. `projectSchedule` menurunkan `scheduledAtLocal` WIB dari `scheduledAt` bila katalog hanya membawa waktu UTC.

Prompt jadwal memeriksa `jagalamar_status` (kini termasuk ringkasan `schedule`) dan kuota efektif. Bila plugin aktif dan mode terkunci, prompt meminta `jagalamar_run` dipanggil satu kali dengan mode terkunci dan `confirm: true`, memperingatkan agar tidak mengisi limit pada mode apply, menegaskan antrean apply diproses lebih dulu sebelum pemeriksaan lowongan baru, lalu meminta laporan ringkas. Kegagalan membaca atau mengunci `apply-queue.json` menghentikan run `apply` sebelum carryover dan pencarian baru (fail-closed).

## Kompatibilitas

DSH `^0.4.0-rc.1`; sasaran mesin saat ini Windows dengan Python 3.11+. Browser memakai Chrome sistem atau Chromium yang disiapkan pemasang. Bladebro dan DonSeTch adalah alat MCP opsional di luar mesin; tidak ada ketergantungan kode padanya. Selector JobStreet berasal dari mesin yang sudah berjalan dan tetap dapat berubah bila situs memperbarui tampilannya.

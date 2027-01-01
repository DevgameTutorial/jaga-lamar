# Keamanan dan penggunaan yang aman

JagaLamar dapat mengirim lamaran nyata di JobStreet. Perlakukan `jagalamar_run` mode `apply`, `jagalamar_control` action `resume`, dan setiap perubahan kriteria atau templat sebagai tindakan yang memerlukan persetujuan pemilik.

## Keadaan bawaan

- Folder data baru dianggap dijeda. Berkas status hilang, rusak, atau bukan boolean aman selalu dijeda.
- Pemasangan tidak menyentuh otomasi atau jadwal lain di luar plugin. Semua pemeriksaan dan status milik mesin JagaLamar sendiri di folder datanya.
- Mode non-login memerlukan pelamaran aktif dan mode terkunci yang cocok di `run-mode.json`. Mode yang belum dipilih ditolak dengan `MODE_REQUIRED`; mode berbeda ditolak dengan `MODE_LOCKED`. Setiap mode proses membuka browser nyata dan wajib `confirm: true`. `dry_run` berhenti di halaman tinjauan; `apply` dibatasi sisa batas maksimal harian.
- Mode selain pratinjau memerlukan profil bernama dan surat utama. Surat dirender dari data pengguna, bukan dari teks pribadi yang ditanam di paket.
- Penyimpanan kriteria, profil, dan surat bersifat atomik, membuat cadangan, dan tidak pernah mengaktifkan pelamaran.
- Ruang Kendali memiliki kartu **Mode penjalanan** dengan tiga pilihan. Memilih mode langsung menulis mode terkunci yang dipakai jadwal dan tombol aksi; peralihan ke **Langsung apply** meminta konfirmasi tambahan. Menjalankan mode terkunci tetap meminta konfirmasi dan pelamaran harus aktif. Hanya **Langsung apply** yang mengirim lamaran. Jeda bersifat melindungi; pengaktifan, menjalankan proses, dan setiap penyimpanan memiliki konfirmasi serta penjaga revisi.

## Data pribadi dan CV

CV, profil, dan surat adalah data pribadi. Isinya berada di folder data lokal pengguna dan tidak dikirim ke server milik plugin. Ketika pengguna meminta agen membaca CV, isinya diproses oleh penyedia model melalui koneksi DeepSeek Harness yang sudah aktif. Saat mencari lowongan, ringkasan, pendidikan, pengalaman, keterampilan, sertifikasi, portofolio, ketersediaan, dan kota dikirim ke penyedia model yang sama untuk menilai kecocokan. Nama, email, telepon, dan alamat tidak ikut dikirim. Plugin tidak meminta kunci API tambahan. Jangan menaruh identitas, CV, surat, cookie, atau laporan nyata di repositori atau tes; gunakan data sintetis.

AI membuat draf awal atau revisi profil dan surat, serta menilai kecocokan lowongan saat mencari. Fakta yang tidak ada di sumber harus kosong atau ditandai belum diketahui, bukan dikarang. Draf profil/surat belum berlaku sampai disimpan melalui `jagalamar_setup apply` dengan `confirm: true` atau disunting pengguna di Ruang Kendali. Suntingan pengguna tidak ditimpa tanpa persetujuan. Isi surat tidak dieksekusi dan tidak boleh memuat script; hanya tempat isian yang dikenali yang diganti saat mengirim.

Mesin Python berbicara dengan layanan `llm` Host melalui server HTTP `127.0.0.1` sementara yang memerlukan token acak per sesi. Token dan kredensial penyedia tidak ditulis ke berkas data, laporan, atau log. Bila model tidak tersedia, run non-login gagal dengan `AI_UNAVAILABLE` sebelum browser dibuka.

## Route halaman

Halaman memanggil `/jagalamar/api/` melalui jalur web DSH yang terautentikasi. Setiap route memakai `auth: "required"`, memeriksa Peer pemilik, header `x-jagalamar-client: ruang-kendali-v1`, Origin yang cocok bila diberikan, dan metadata `Sec-Fetch-Site` yang bukan lintas situs. POST wajib `application/json` dengan badan paling banyak 128 KiB. Route hanya menerima isian yang didaftarkan lalu memanggil fungsi layanan yang sama dengan tool.

Route `/jagalamar/api/mode` hanya menerima mode `preview`, `dry_run`, atau `apply`, mewajibkan `confirm: true`, dan menolak perubahan bila mode sudah berubah sejak halaman membaca `expectedUpdatedAt`. Route ini tidak membuka browser. Route `/jagalamar/api/run` hanya menerima mode yang sama dengan mode terkunci, mewajibkan `confirm: true`, dan memanggil `runAutomation`; batasnya `preview` 10, `dry_run` 3, dan `apply` memakai sisa kuota. Halaman mengunci tombol selama proses dan tetap menampilkan kendali jeda.

Route `/jagalamar/api/run` dan `/jagalamar/api/login` memeriksa owner, header klien, Origin, `Sec-Fetch-Site`, dan konfirmasi sebelum menjalankan apa pun. Header `200` beserta denyut spasi JSON hanya dikirim setelah pemeriksaan itu lolos dan kunci proses diperoleh. Denyut tidak memuat data, tidak mengubah state, dan berhenti saat respons ditutup. Galat setelah header terkirim dikembalikan dalam badan JSON `{ ok: false, error }`. Putusnya sambungan tampilan tidak menghentikan atau membatalkan mesin; penghentian tetap hanya melalui jeda atau batas waktu proses.

`GET /jagalamar/api/reports/summary` hanya membaca `summary-YYYY-MM-DD.json` yang dibuat pembuat laporan. `POST /jagalamar/api/reports/open` hanya menerima nama berkas yang sudah ada dalam daftar laporan `.md`, `.xlsx`, atau `.docx` di folder `reports`; nama di luar daftar ditolak, sehingga path traversal tidak diterima. Route ini meminta layanan Host `desktopFiles.open` membuka berkas dengan aplikasi default desktop. Tindakan membuka berkas tidak mengubah isi laporan.

Route antrean `GET /jagalamar/api/queue`, `POST /jagalamar/api/queue/add`, dan `POST /jagalamar/api/queue/remove` memakai pemeriksaan owner, header klien, Origin, dan `Sec-Fetch-Site` yang sama. `add` hanya menerima `job_id` yang ada di catatan sesi `runs/<run_id>.json` dan lolos kelayakan di server: item `review` dengan skor memenuhi ambang, alasan AI yang dapat dicoba, serta bukan kegagalan sementara. Item dengan guard lokasi hanya diterima satu per satu dengan `confirmLocation: true`. Route antrean tidak membuka browser dan tidak mengirim lamaran. Berkas `apply-queue.json` berada di folder data plugin, ditulis atomik dengan kunci `apply-queue.lock`; JSON rusak ditolak tanpa ditimpa. Saat run `apply`, mesin memeriksa ulang semua aturan objektif dengan data terbaru; persetujuan pengguna hanya menggantikan penilaian AI. Item `failed` ditandai `needs_check` dan tidak diulang otomatis. Bila berkas antrean tidak dapat dibaca atau dikunci proses lain, run `apply` berhenti sebelum pencarian lowongan baru dan tidak menghapus antrean.

`POST /jagalamar/api/schedule/resume` memerlukan `confirm: true` dan hanya mengaktifkan jadwal JagaLamar yang dijeda di DSH atas tindakan eksplisit pemilik. Resume plugin dan pemilihan mode juga memastikan jadwal harian DSH ada (05:00 WIB bila belum ada) serta memperbarui prompt-nya, tetapi tidak mengaktifkan jadwal yang dijeda dan tidak mengubah status jeda plugin atau mengirim lamaran. `GET /jagalamar/api/status` dan `jagalamar_status` kini menampilkan ringkasan jadwal DSH.

Pengaturan dan setup memakai revisi SHA-256. Halaman mengirim isian yang berbeda beserta revisi tinjauan. Bila berkas berubah setelah tinjauan, layanan menolak dengan `SETTINGS_STALE` atau `SETUP_STALE` sebelum menulis. Tool agen dapat memberi `expectedRevision` agar mendapat pemeriksaan yang sama.

## Browser dan mesin

Hanya proses Python milik paket yang dijalankan dengan mode yang diizinkan. Node pemegang `run.lock` adalah satu-satunya penulis status. Mesin hanya membaca status jeda serta menulis log, laporan, dan cache detail di folder data plugin. Profil browser berada di folder data plugin atau lokasi yang dipilih pemilik; kredensial login dan cookie tidak pernah disimpan repositori. Penghentian paksa setelah batas waktu dapat terjadi setelah lamaran memasuki tahap akhir; periksa bukti dan jangan mengklaim nol terkirim tanpa bukti.

## Melaporkan masalah

Jangan membuka masalah publik berisi cookie, kredensial, pengaturan pribadi, riwayat, log nyata, atau tangkapan layar akun yang sedang masuk. Gunakan reproduksi dengan data sintetis atau mesin tiruan. Keamanan JobStreet, Chrome, Playwright, dan akun tetap menjadi tanggung jawab pemiliknya.

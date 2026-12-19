# Keamanan dan penggunaan yang aman

JagaLamar dapat mengirim lamaran nyata di JobStreet. Perlakukan `jagalamar_run` dengan `mode: "apply"` dan `jagalamar_control` dengan `action: "resume"` sebagai tindakan berdampak besar.

## Keadaan bawaan

- Folder status plugin yang baru dianggap dijeda.
- Berkas status dan jadwal Windows otomasi lama tidak diubah plugin. Aplikasi hanya dijalankan setelah otomasi lama benar-benar berhenti: status lama dijeda, jadwal lama dimatikan, dan tidak ada program lama berjalan.
- Setiap proses membuka browser nyata dan wajib memakai `confirm: true`.
- Mode `apply` dibatasi sisa batas maksimal harian dan batas tertinggi yang diizinkan plugin.
- Penyimpanan pengaturan bersifat atomik, membuat cadangan, dan tidak pernah mengaktifkan pelamaran otomatis.
- Halaman Ruang Kendali tidak memiliki tombol menjalankan atau mengirim lamaran. Tombol jeda bersifat melindungi. Pengaktifan kembali dan penyimpanan pengaturan masing-masing memakai dialog konfirmasi.

## Route halaman

Halaman memanggil `/jagalamar/api/` melalui jalur web DSH yang sudah terautentikasi. Setiap route menyatakan `auth: "required"` dan memastikan Peer yang masuk adalah pemilik. Permintaan harus membawa `x-jagalamar-client: ruang-kendali-v1`, Origin yang cocok bila diberikan, dan metadata `Sec-Fetch-Site` yang bukan lintas situs. Route POST mewajibkan `application/json` dengan badan paling banyak 64 KiB. Route hanya menerima tindakan dan isian yang diizinkan, lalu memanggil fungsi layanan yang sama dengan tool agen.

Penyimpanan pengaturan memakai pemeriksaan revisi. Rencana tinjauan mengembalikan revisi SHA-256 dari pengaturan aktif yang sudah diurai. Halaman hanya mengirim isian yang berbeda dari acuannya beserta revisi tersebut. Bila revisi tidak cocok, layanan mengembalikan `SETTINGS_STALE` sebelum membuat cadangan atau menulis, sehingga dialog lama tidak dapat memulihkan nilai yang sudah diubah. Tool agen boleh tidak menyertakan revisi dan akan memeriksa terhadap pengaturan terbaru; bila menyertakan `expectedRevision`, perlindungannya sama.

Header khusus adalah perlindungan permintaan lintas situs, bukan faktor autentikasi. Autentikasi tetap menjadi tanggung jawab DSH. Skrip same-origin yang sudah berjalan di halaman pemilik memiliki kewenangan yang sama dengan halaman Ruang Kendali. Karena itu, tinjau plugin klien pihak ketiga dengan batas kepercayaan tersebut.

## Melaporkan masalah

Jangan membuka masalah publik berisi cookie, kredensial akun, pengaturan pribadi, riwayat lamaran, log, atau tangkapan layar akun nyata yang sedang masuk. Sampai alamat pelaporan pribadi tersedia, bagikan hanya reproduksi bersih yang dibuat dengan `test/fixtures/fake-engine`. Tangkapan layar halaman nyata dapat memuat sidebar pribadi lain; potong atau gambar ulang dari data contoh sebelum dibagikan.

## Cakupan

Repositori plugin tidak pernah menyimpan profil browser atau sesi JobStreet. Plugin memanggil aplikasi lokal yang sudah ada. Keamanan aplikasi itu, Playwright, Chrome, Windows Task Scheduler, dan akun JobStreet tetap menjadi tanggung jawab pemiliknya masing-masing.

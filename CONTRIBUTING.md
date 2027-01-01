# Ikut mengembangkan JagaLamar

JagaLamar adalah plugin pelamaran kerja yang berjalan lokal. Jaga perubahan tetap kecil agar mudah ditinjau dan jangan melemahkan batas keselamatan.

## Sebelum mengubah kode

- Buka masalah GitHub untuk perubahan perilaku. Laporan keamanan mengikuti [SECURITY.md](SECURITY.md), bukan masalah publik.
- Jangan menempel cookie, kredensial, kontak, riwayat lamaran nyata, laporan akun pribadi, atau tangkapan layar JobStreet yang sedang masuk akun. Gunakan contoh dari `test/fixtures/fake-engine`.
- Pastikan perubahan memang milik plugin. Seluruh mesin kini berada di `runtime/engine/` dalam repositori ini. Jangan menambah ketergantungan runtime pada folder aplikasi lain atau membawa data pribadi, CV, surat, laporan, atau state nyata ke paket.

## Penyiapan lokal

Plugin tidak memiliki dependensi runtime npm. Gunakan Node.js 20 atau lebih baru dan Python 3.11 atau lebih baru; CI menjalankan Node 24 dan Python 3.13. Di Windows, pastikan `git`, `npm`, dan `python` dapat dipanggil dari PowerShell.

```powershell
npm run check
npm test
```

`npm run check` memeriksa sintaks JavaScript, mengompilasi penghubung Python, memvalidasi manifes plugin, dan meninjau daftar berkas `npm pack --dry-run`. `npm test` memakai test runner Node dan aplikasi tiruan. Tes tidak membuka browser, tidak menjalankan aplikasi nyata, tidak mengubah pengaturan nyata, dan tidak mengirim lamaran.

Untuk memuat plugin di profil DSH lokal, ikuti langkah pemasangan di [README.md](README.md). Biarkan Plugin Manager DSH memasang paket. Jangan menyalin paket ke folder profil dengan tangan atau mengirim berkas profil ke repositori.

## Aturan perubahan

- Tool agen dan Ruang Kendali memanggil fungsi layanan yang sama di `src/core.js`. Jangan menggandakan aturan jeda atau pengaturan di `client.js`.
- Pengiriman nyata dan pengaktifan kembali tetap tindakan eksplisit. Menyimpan pengaturan, memuat ulang halaman, atau mencoba lagi tidak boleh mengaktifkan pelamaran otomatis.
- Teks halaman berbahasa Indonesia sehari-hari melalui layanan bahasa DSH. Gunakan token tema `--dsw-alias-*` dan warisi huruf DSH. Jangan memasang paket klien DSH atau iframe.
- Profil dan surat adalah data pengguna. Jangan menanam identitas atau templat pribadi di `runtime/engine/defaults/`. AI hanya menyusun draf yang divalidasi; jangan menambah panggilan model pada jalur pengiriman.
- Tambahkan tes untuk setiap perubahan perilaku. Untuk tinjauan pengaturan yang basi, pertahankan pemeriksaan revisi dan pastikan nilai yang diubah pihak lain tidak tertimpa.
- Jalankan `npm test`, tes Python `python -B -m unittest discover -s test -p "engine*.py" -v`, dan `npm run check`. Uji browser nyata hanya dengan izin pemilik dan jangan mengklaim pengujian yang tidak dilakukan.
- Perbarui [CHANGELOG.md](CHANGELOG.md), [README.md](README.md), [docs/ROADMAP.md](docs/ROADMAP.md), dan catatan rilis di `releases/` bila perilaku atau cakupan berubah. Tulis hanya yang sudah diperiksa.

## Pull request

Jelaskan masalah, perubahan, akibat keamanannya, dan perintah yang sudah dijalankan. Sertakan tangkapan layar hanya berisi data contoh atau tanpa informasi akun. Pull request tidak berarti izin melakukan push, publikasi npm, atau mengaktifkan lamaran nyata. Pemilik repositori yang memutuskan publikasi dan pengaktifan. Angka versi plugin saat ini 1.4.0; perubahan versi berikutnya mengikuti persetujuan pemilik.

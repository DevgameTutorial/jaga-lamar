# JagaLamar v1.4.0

Dirilis 28 Desember 2026.

## Pembaruan

- **Antrean apply berikutnya di tab Laporan.** Lowongan yang sebelumnya hanya menumpuk di bagian **Perlu ditinjau** kini dapat dimasukkan ke antrean lewat tombol **Masukkan ke antrean berikutnya** atau aksi massal **Masukkan semua yang memenuhi syarat**. Item antrean diproses lebih dulu pada run **Langsung apply** berikutnya, lalu rekomendasi yang belum sempat dikirim, baru pencarian baru.
- **Persetujuan yang tetap diperiksa.** Menekan tombol antrean tidak membuka browser dan tidak mengirim lamaran saat itu. Saat run berjalan, halaman lowongan dibaca ulang dan batas gaji, area, riwayat lamaran, blokir perusahaan, serta status lowongan tetap diperiksa. Persetujuan Anda hanya menggantikan penilaian AI. Item dengan lokasi yang belum pasti diminta dikonfirmasi terlebih dahulu.
- **Kendali dan hasil yang terlihat.** Banner **Antrean apply berikutnya** menampilkan item aktif, tombol **Batalkan**, pemberitahuan dengan **Urungkan**, dan riwayat hasil terbaru. Item yang terkirim keluar dari antrean. Lowongan tutup, sudah dilamar, berada di bawah ambang skor, atau gagal dengan hasil tidak pasti tidak diantrekan; kegagalan tidak diulang otomatis.
- **Rekomendasi yang belum sempat dikirim dibawa otomatis.** Kandidat `pending` atau `dry-run` dari run apply/dry-run sebelumnya diproses sebelum pencarian baru. Mode **Hanya mencari** dan **Minta tinjauan** tidak mengonsumsi antrean.
- **Sambungan Ruang Kendali lebih tahan proses panjang.** Tombol **Kirim lamaran** dan **Masuk ke JobStreet** mengirim tanda hidup berkala ke Ruang Kendali selama proses berjalan.

## Yang perlu diketahui

- Antrean disimpan di `~\.jagalamar\apply-queue.json` dan kedaluwarsa setelah 7 hari.
- Auto-antrean otomatis (Tahap 2) belum diaktifkan pada versi ini. Tombol dan aksi massal sudah tersedia untuk memasukkan kandidat tinjauan yang layak.
- Skor kecocokan membantu menyaring kandidat; skor tinggi bukan jaminan diterima kerja. Jawaban formulir lamaran tetap mengikuti aturan yang sudah ada.

## Riwayat v1.3.0 (27 Desember 2026)

- Pencarian dan seleksi memakai AI dari model DeepSeek Harness yang sedang dipilih, dengan dukungan DeepSeek Harness 0.4.0. Perbaikan denyut respons panjang untuk Ruang Kendali ikut tersedia di v1.4.0.

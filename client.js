/**
 * JagaLamar · Ruang Kendali — native DSH client panel.
 *
 * Plain JavaScript on purpose: DSH loads client bundles as shipped. React is
 * supplied by the Host module table. Styling uses only --dsw-alias-* tokens,
 * so both Host themes supply the palette; no Client package is imported.
 */
(function () {
  'use strict'

  let React = null
  const NS = 'jagalamar'
  const PANEL_ID = 'jagalamar'
  const API_PREFIX = '/jagalamar/api'
  const CLIENT_HEADER = { 'x-jagalamar-client': 'ruang-kendali-v1' }

  // Satu salinan bahasa Indonesia untuk semua locale DSH. DSH versi ini belum
  // menyediakan bahasa Indonesia dan plugin belum merancang dukungan global.
  const ID = {
    panel: 'JagaLamar',
    tagline: 'Pencarian kerja yang terkendali.',
    refresh: 'Muat ulang status',
    refreshing: 'Memuat ulang…',
    overview: 'Ringkasan',
    setup: 'Profil & Surat',
    preferences: 'Kriteria Lowongan',
    limits: 'Batas Harian',
    reports: 'Laporan',
    sections: 'Bagian halaman JagaLamar',
    statusPaused: 'Dijeda',
    statusActive: 'Aktif',
    statusRunning: 'Berjalan',
    gatePausedTitle: 'Pelamaran dijeda',
    gateActiveTitle: 'Pelamaran aktif',
    gatePausedDesc: 'Aktifkan dulu untuk menjalankan pencarian atau pengiriman. Mengaktifkan tidak langsung mengirim lamaran.',
    gateActiveDesc: 'Anda dapat memilih langkah di bawah: mencari, meninjau, atau mengirim. Batas harian tetap berlaku. Pelamaran terjadwal mengikuti jadwal DSH selama DeepSeek Harness terbuka dan plugin aktif.',
    reviewActivation: 'Aktifkan kembali…',
    pauseNow: 'Jeda sekarang',
    activating: 'Mengaktifkan…',
    todayQuota: 'Pengiriman hari ini',
    sentToday: 'terkirim hari ini',
    targetMin: 'Target minimum: {value} lamaran per hari',
    noMin: 'Target minimum: belum diatur (0 lamaran per hari).',
    remaining: 'Sisa sampai batas maksimal: {value} lamaran',
    policyCapped: 'Batas maksimum yang berlaku {effective}, lebih rendah dari pengaturan {configured}.',
    policyCeiling: 'Batas tertinggi yang diizinkan: {value} lamaran per hari',
    shortfall: 'Target minimum kurang {value} lamaran. Sistem tidak akan melonggarkan kriteria hanya untuk mengejar target.',
    quotaUnit: 'dari batas maksimal {max} lamaran hari ini',
    quotaUnitZero: 'batas maksimal 0 · pengiriman dihentikan',
    quotaRemainingZero: 'Batas maksimal sudah terpenuhi. Sisa 0 lamaran baru hari ini.',
    quotaConfigured: 'Batas maksimal tersimpan: {value} lamaran per hari',
    quotaEffective: 'Batas berlaku hari ini: {effective} dari batas tersimpan {configured}',
    targetReachedDynamic: 'Target minimum tercapai: {sent} dari {target} lamaran.',
    targetShortDynamic: 'Target minimum {target} lamaran per hari. Baru {sent} terkirim, kurang {shortfall}.',
    legacyTitle: 'Otomasi lama',
    legacyState: 'Status otomasi lama',
    legacyPaused: 'Dijeda',
    legacyNotPaused: 'Tidak dijeda',
    legacyTask: 'Jadwal otomatis Windows',
    legacyDisabled: 'Dimatikan',
    legacyEnabled: 'Aktif',
    legacyMissing: 'Tidak ditemukan',
    legacyBots: 'Program lama yang masih berjalan',
    none: 'Tidak ada',
    legacyQuiet: 'Otomasi lama sudah berhenti sepenuhnya. JagaLamar dapat dijalankan.',
    legacyBusy: 'Otomasi lama masih aktif atau berjalan. Pelamaran otomatis tidak dapat diaktifkan sampai otomasi lama dimatikan sepenuhnya.',
    scheduleTitle: 'Jadwal otomatis DSH',
    scheduleName: 'Nama jadwal',
    scheduleNext: 'Jadwal berikutnya',
    scheduleNo: 'Belum ada jadwal JagaLamar di DeepSeek Harness.',
    scheduleActive: 'Aktif',
    schedulePaused: 'Dijeda di DSH',
    scheduleNone: 'Tidak ditemukan',
    scheduleMissing: 'Belum ada jadwal',
    scheduleUnavailablePill: 'Tidak tersedia',
    scheduleWhenLabel: 'Waktu jalan',
    scheduleEveryday: 'Setiap hari pukul {time} WIB',
    scheduleRunNote: 'Berjalan selama DeepSeek Harness terbuka dan plugin tidak dijeda. Saat waktunya tiba, antrean apply berikutnya diproses lebih dulu sebelum pencarian lowongan baru.',
    scheduleModeNote: 'Mode penjalanan belum dipilih. Jadwal akan berhenti dan melapor tanpa mengirim lamaran sampai mode dikunci.',
    schedulePluginPausedNote: 'Plugin sedang dijeda. Jadwal tetap tersedia, tetapi tidak ada lamaran yang dikirim sampai Anda mengaktifkan kembali pelamaran.',
    scheduleMissingTitle: 'Jadwal otomatis belum dibuat',
    scheduleMissingDesc: 'Tanpa jadwal di DeepSeek Harness, pelamaran tidak berjalan sendiri meski plugin aktif dan mode sudah terkunci. Buat jadwal harian pukul {time} WIB di bawah. Jadwal yang sama juga dibuat otomatis saat Anda mengaktifkan plugin atau memilih mode penjalanan.',
    schedulePausedTitle: 'Jadwal dijeda di DeepSeek Harness',
    schedulePausedNote: 'Selama jadwal dijeda, pelamaran terjadwal tidak berjalan. Mengubah jam tidak mengaktifkannya kembali.',
    scheduleResumeButton: 'Aktifkan jadwal',
    scheduleResumeTitle: 'Aktifkan kembali jadwal harian?',
    scheduleResumeDesc: 'Jadwal akan berjalan lagi pukul {time} WIB selama DeepSeek Harness terbuka. Pelamaran tetap mengikuti status plugin dan mode terkunci; pada mode Langsung apply, lamaran nyata dapat terkirim saat jadwal berjalan.',
    scheduleResumeConfirm: 'Aktifkan jadwal',
    scheduleResuming: 'Mengaktifkan jadwal…',
    scheduleResumed: 'Jadwal harian DSH sudah diaktifkan kembali.',
    reportsTitle: 'Laporan terbaru',
    reportsDate: '{count} berkas untuk {date}',
    reportsNone: 'Belum ada berkas laporan.',
    viewReports: 'Lihat laporan',
    runTitle: 'Mode penjalanan',
    runDesc: 'Pilih satu mode. Pilihan langsung aktif dan terkunci untuk jadwal otomatis maupun tombol aksi. Hanya Langsung apply yang mengirim lamaran.',
    runModeLegend: 'Jenis penjalanan program',
    runLockedBadge: 'Terkunci',
    runUnsetBadge: 'Belum dipilih',
    runNoModeNote: 'Pilih mode untuk mengaktifkannya. Pilihan langsung terkunci.',
    runModeSaving: 'Mengunci mode…',
    runOnlySearchTitle: 'Hanya mencari',
    runOnlySearchDesc: 'AI membaca kriteria dan profil, mencari lowongan, lalu menilai judul dan deskripsi. Tidak mengisi formulir, tidak mengirim.',
    runReviewTitle: 'Minta tinjauan',
    runReviewDesc: 'Isi formulir untuk maksimal 3 kandidat unggulan sampai halaman tinjauan. Tidak menekan kirim.',
    runApplyTitle: 'Langsung apply',
    runApplyDesc: 'Kirim lamaran untuk item antrean berikutnya lalu kandidat yang direkomendasikan, maksimal {remaining} hari ini.',
    runStartSearch: 'Mulai mencari',
    runStartReview: 'Siapkan tinjauan',
    runStartApply: 'Kirim lamaran',
    runStart: 'Jalankan program',
    runPausedNote: 'Aktifkan pelamaran dulu untuk menjalankan program.',
    runActiveNote: 'Masih ada proses berjalan. Tunggu selesai atau tekan Jeda sekarang.',
    runReadyHint: 'Tekan tombol untuk membuka Chrome dan meminta konfirmasi.',
    modeLockedDone: 'Mode terkunci ke {mode}. Jadwal otomatis dan tombol aksi akan memakai mode ini.',
    modeLockedWithSchedule: 'Mode terkunci ke {mode}. Jadwal harian DSH pukul {time} WIB dibuat otomatis dan akan memakai mode ini.',
    modeLockedSchedulePaused: 'Mode terkunci ke {mode}. Jadwal harian DSH sedang dijeda; aktifkan di bagian Jadwal otomatis DSH.',
    modeLockedScheduleError: 'Mode terkunci ke {mode}, tetapi jadwal otomatis DSH belum siap: {reason}',
    modeDialogApplyTitle: 'Kunci mode Langsung apply?',
    modeDialogApplyDesc: 'Mode langsung aktif untuk jadwal otomatis berikutnya dan tombol aksi. Lamaran nyata dapat terkirim hingga sisa kuota {remaining} hari ini. Mode tetap terkunci sampai Anda menggantinya. Bila jadwal harian DSH belum ada, jadwal pukul 05:00 WIB dibuat otomatis.',
    modeConfirmApply: 'Kunci Langsung apply',
    modeFailed: 'Mode tidak dapat dikunci.',
    runProgressSearch: 'AI sedang mencari dan menilai lowongan…',
    runProgressReview: 'Sedang menyiapkan halaman tinjauan…',
    runProgressApply: 'Sedang mengirim lamaran…',
    runProgressHint: 'Biarkan jendela ini terbuka. Proses dapat memakan beberapa menit.',
    runDialogSearchTitle: 'Mulai pencarian saja?',
    runDialogSearchDesc: 'JagaLamar memakai AI untuk memahami kriteria dan profil, membuka Chrome, mencari lowongan, lalu menilai halaman detailnya. Tidak ada formulir yang diisi dan tidak ada lamaran yang dikirim.',
    runDialogReviewTitle: 'Siapkan tinjauan lamaran?',
    runDialogReviewDesc: 'JagaLamar akan mencari, menilai, lalu mencoba formulir untuk hingga 3 kandidat yang direkomendasikan sampai halaman tinjauan. Program tidak menekan tombol kirim.',
    runDialogApplyTitle: 'Kirim lamaran sekarang?',
    runDialogApplyDesc: 'JagaLamar akan mengirim lamaran nyata hanya untuk kandidat yang direkomendasikan, maksimal {remaining} lamaran tersisa hari ini.',
    runDialogHint: 'Proses membuka Chrome dan dapat memakan beberapa menit.',
    runConfirmSearch: 'Mulai mencari',
    runConfirmReview: 'Siapkan tinjauan',
    runConfirmApply: 'Kirim lamaran',
    runBusySearch: 'Mencari…',
    runBusyReview: 'Menyiapkan…',
    runBusyApply: 'Mengirim…',
    runDoneSearch: 'Pencarian selesai. Laporan sudah diperbarui.',
    runDoneReview: 'Tinjauan formulir selesai. Tidak ada lamaran yang dikirim.',
    runDoneApply: 'Pengiriman selesai. Lamaran baru terkirim: {count}.',
    runDoneWithIssue: 'Proses selesai dengan catatan. Periksa laporan untuk detailnya.',
    runStopped: 'Proses dihentikan. Periksa laporan untuk melihat hasilnya.',
    runFailed: 'Proses tidak dapat dijalankan.',
    runStatusUnknown: 'Status proses belum dapat dipastikan.',
    errModeStale: 'Mode sudah berubah sejak halaman dibaca. Pilihan terbaru sudah dimuat; pilih lagi bila perlu.',
    errModeLocked: 'Mode sedang terkunci ke pilihan lain. Ganti mode terlebih dahulu.',
    errModeRequired: 'Belum ada mode yang dipilih. Pilih salah satu mode penjalanan terlebih dahulu.',
    guideScoreSummary: 'Pelajari cara nilai kecocokan dihitung',
    guideLimitsSummary: 'Pelajari beda batas maksimal dan target minimum',
    guideSetupSummary: 'Dibantu AI: caranya dan batas privasi',
    guideExampleLabel: 'Contoh',
    activeRun: 'Proses sedang berjalan: {mode}',
    activeRunDesc: 'Tekan Jeda sekarang untuk meminta program berhenti di titik aman berikutnya. Bila tidak berhenti tepat waktu, plugin menghentikannya.',
    stopping: 'Permintaan jeda sedang diproses. Menunggu program berhenti di titik aman…',
    loading: 'Memuat keadaan JagaLamar…',
    loadFailed: 'Keadaan JagaLamar tidak dapat dimuat.',
    retry: 'Coba lagi',
    apiProtocol: 'Balasan dari layanan tidak dapat dibaca.',
    stale: 'Gagal memuat ulang. Menampilkan data terakhir yang berhasil dibaca.',
    pauseDone: 'Pelamaran otomatis sudah dijeda.',
    resumeDone: 'Pelamaran otomatis sudah diaktifkan kembali. Tindakan ini tidak mengirim lamaran.',
    resumeDoneWithSchedule: 'Pelamaran otomatis aktif kembali. Jadwal harian DSH pukul {time} WIB dibuat otomatis dan berjalan selama DeepSeek Harness terbuka.',
    resumeDoneSchedulePaused: 'Pelamaran otomatis aktif kembali, tetapi jadwal harian DSH sedang dijeda. Aktifkan jadwal agar pelamaran terjadwal berjalan.',
    resumeDoneScheduleError: 'Pelamaran otomatis aktif kembali, tetapi jadwal otomatis DSH belum siap: {reason}',
    resumeTitle: 'Aktifkan kembali pelamaran otomatis?',
    resumeDesc: 'Setelah diaktifkan, sistem dapat kembali mencari lowongan dan mengirim lamaran sesuai kriteria serta batas harian. Tombol ini sendiri tidak mengirim lamaran. Bila jadwal harian DSH belum ada, jadwal pukul 05:00 WIB dibuat otomatis dan berjalan selama DeepSeek Harness terbuka. Jadwal otomatis Windows yang lama tetap dimatikan.',
    resumeLegacyBlock: 'Otomasi lama belum berhenti sepenuhnya. Selesaikan itu terlebih dahulu.',
    cancel: 'Batal',
    activate: 'Aktifkan',
    preferencesTitle: 'Atur lowongan yang dicari',
    preferencesDesc: 'Tentukan lowongan yang dicari dan batas kelayakannya. Perubahan berlaku setelah Anda tinjau dan simpan.',
    limitsTitle: 'Atur batas lamaran harian',
    limitsDesc: 'Atur batas keras pengiriman dan target laporan. Target tidak pernah memaksa sistem mengirim lowongan di luar kriteria.',
    groupSearchTitle: 'Lowongan yang dicari',
    groupSearchDesc: 'Posisi dan wilayah yang ingin Anda cari.',
    groupSalaryTitle: 'Gaji',
    groupSalaryDesc: 'Harapan gaji dan batas bawah gaji yang tercantum.',
    groupScoreTitle: 'Nilai kecocokan',
    groupScoreDesc: 'AI memberi skor 0–10 setelah memahami maksud kriteria, profil, dan isi lowongan.',
    fieldKeywords: 'Kata kunci pekerjaan',
    hintKeywords: 'Nama posisi, peran, atau keahlian yang dicari. AI menafsirkan maksudnya bersama profil, bukan hanya mencocokkan tulisan yang sama.',
    fieldAreas: 'Lokasi yang diterima',
    hintAreas: 'Kota atau kecamatan yang boleh. Nama seperti “Kabupaten Bogor” juga mengenali label “Bogor, Jawa Barat”.',
    fieldCenter: 'Kota awal pencarian',
    hintCenter: 'Satu kota awal untuk pencarian.',
    fieldExpected: 'Gaji bulanan yang diharapkan (Rp)',
    hintExpected: 'Angka rupiah per bulan, contoh 6000000. Gaji yang tercantum menjadi bukti pendukung.',
    fieldMinScore: 'Nilai kecocokan minimum',
    hintMinScore: 'Ambang skor AI 0–10; 5 seimbang. Isi 0 untuk mematikan ambang angka. Batas lokasi dan gaji tetap berlaku.',
    scoreGuideTitle: 'Memilih nilai kecocokan minimum',
    scoreGuideZeroTitle: '0 · Tanpa ambang angka',
    scoreGuideZeroBody: 'Skor AI tetap ditampilkan, tetapi lowongan yang direkomendasikan AI boleh diproses selama lolos batas lokasi dan gaji.',
    scoreGuideFiveTitle: '5 · Seimbang dan disarankan',
    scoreGuideFiveBody: 'Minta AI merekomendasikan lowongan dengan bukti kecocokan yang cukup kuat. Judul boleh berbeda dari kata kunci bila peran dan tugasnya sepadan.',
    scoreGuideTenTitle: '10 · Paling ketat',
    scoreGuideTenBody: 'Hanya lowongan yang sangat dekat dengan kriteria dan profil yang mendapat skor 10. Banyak lowongan layak bisa tersaring. Nilai ini bukan peluang diterima kerja.',
    scoreGuideNote: 'AI membaca maksud seluruh kriteria bersama profil, lalu menilai peran, tugas, keterampilan, pengalaman, dan gaji. Skor bukan hitungan jumlah kata kunci. Batas lokasi, gaji tercantum minimum, nilai minimum, dan larangan pengiklan anonim tetap diperiksa terpisah. Lowongan tanpa deskripsi yang terbaca ditandai perlu ditinjau.',
    fieldMinListed: 'Gaji minimum yang tercantum di lowongan (Rp)',
    hintMinListed: 'Gaji di bawah angka ini dilewati. Rentang dinilai dari batas bawah. Isi 0 tanpa batas.',
    fieldMax: 'Batas maksimal lamaran per hari',
    hintMax: 'Batas keras 0–{policy} lamaran per hari. {policy} adalah batas tertinggi; 0 menghentikan pengiriman.',
    fieldMin: 'Target minimum lamaran per hari',
    hintMin: 'Patokan laporan 0–{max}; hanya patokan laporan, bukan perintah mengirim. Nilai 0 berarti tanpa target.',
    limitsGuideTitle: 'Beda antara batas maksimal dan target minimum',
    limitsGuideMaxTitle: 'Batas maksimal: tidak boleh dilewati',
    limitsGuideMaxBody: 'Batas paling banyak lamaran yang dikirim dalam sehari. Setelah jumlah lamaran terkirim mencapai angka ini, sistem berhenti mengirim sampai hari berikutnya.',
    limitsGuideMinTitle: 'Target minimum: patokan yang dicatat',
    limitsGuideMinBody: 'Jumlah lamaran yang ingin Anda capai. Bila lowongan yang layak kurang, sistem berhenti dan laporan menunjukkan kekurangannya. Target tidak pernah memaksa sistem melamar lowongan yang tidak layak.',
    limitsGuideExample: 'Contoh: batas maksimal 5 dan target minimum 3. Jika hari ini baru 2 lamaran terkirim, Ringkasan menyebut kurang 1 dari target. Sistem tetap tidak akan melamar lowongan di luar kriteria atau mengirim lebih dari 5.',
    addKeyword: 'Tambah kata kunci',
    inputKeyword: 'Kata kunci baru',
    removeKeyword: 'Hapus kata kunci {value}',
    addArea: 'Tambah lokasi',
    inputArea: 'Lokasi baru yang diterima',
    removeArea: 'Hapus lokasi {value}',
    decrease: 'Kurangi {field}',
    increase: 'Tambahkan {field}',
    draftDirty: 'Ada perubahan yang belum disimpan.',
    draftClean: 'Tidak ada perubahan yang belum disimpan.',
    discard: 'Batalkan perubahan',
    review: 'Tinjau perubahan',
    checking: 'Memeriksa perubahan…',
    noChanges: 'Tidak ada perubahan yang perlu disimpan.',
    changesTitle: 'Simpan perubahan pengaturan ini?',
    changesDesc: 'Pengaturan yang sekarang disalin sebagai cadangan, lalu diganti dengan pengaturan baru. Tindakan ini tidak mengaktifkan pelamaran otomatis dan tidak mengirim lamaran.',
    saveChanges: 'Simpan perubahan',
    saving: 'Menyimpan…',
    saved: 'Pengaturan sudah disimpan dan akan dipakai pada proses berikutnya.',
    saveFailed: 'Pengaturan tidak dapat disimpan.',
    controlFailed: 'Status pelamaran otomatis tidak dapat diubah.',
    settingsStale: 'Pengaturan berubah setelah Anda mulai meninjau. Perubahan Anda masih tersimpan di draf dan data terbaru sudah dimuat ulang. Periksa kembali perubahan sebelum menyimpan.',
    settingsStaleReloadFailed: 'Pengaturan berubah setelah Anda mulai meninjau. Perubahan Anda masih tersimpan di draf, tetapi data terbaru gagal dimuat ulang. Periksa koneksi atau muat ulang, lalu tinjau kembali sebelum menyimpan.',
    errConfirmationRequired: 'Tindakan ini memerlukan konfirmasi dari Anda sebagai pemilik akun.',
    errLegacyActive: 'Otomasi lama masih aktif atau berjalan. Jadwal Windows lama harus dimatikan, statusnya dijeda, dan tidak ada program lama yang berjalan sebelum pelamaran otomatis dapat diaktifkan atau dijalankan.',
    errRunInProgress: 'Masih ada proses yang berjalan. Tunggu sampai selesai sebelum mengubah status atau pengaturan.',
    errPluginPaused: 'Pelamaran otomatis sedang dijeda. Aktifkan kembali terlebih dahulu.',
    errQuotaFull: 'Batas pengiriman lamaran hari ini sudah penuh. Tidak ada proses yang dijalankan.',
    errAiUnavailable: 'AI belum siap. Pastikan model DeepSeek Harness sudah dipilih dan koneksi aktif, lalu coba lagi. Tidak ada browser yang dibuka.',
    errPolicyCeiling: 'Batas maksimal yang diminta melebihi batas yang diizinkan, yaitu {policy} lamaran per hari.',
    errSettingsInvalid: 'Ada isian pengaturan yang ditolak oleh sistem.',
    errReportNotFound: 'Laporan tersebut tidak ditemukan di folder laporan aplikasi.',
    errInternal: 'Terjadi kesalahan internal saat memproses permintaan. Coba lagi atau periksa log DeepSeek Harness.',
    errValidationField: 'Periksa isian ini.',
    errEngineUnavailable: 'Aplikasi jobstreet-auto atau penghubung Python tidak dapat dihubungi. Periksa folder aplikasi dan program Python.',
    errNetwork: 'Sambungan ke layanan JagaLamar terputus. Proses mungkin masih berjalan; periksa status terbaru sebelum mencoba lagi.',
    errProtocol: 'Balasan dari layanan tidak dapat dibaca. Coba muat ulang.',
    errUnknown: 'Permintaan tidak dapat diselesaikan. Coba lagi.',
    validationKeywordsMax: 'Gunakan paling banyak 100 kata kunci.',
    validationAreasMax: 'Gunakan paling banyak 100 lokasi yang diterima.',
    validationSummary: 'Periksa kembali isian yang ditandai.',
    validationKeywords: 'Tambahkan sedikitnya satu kata kunci.',
    validationAreas: 'Tambahkan sedikitnya satu lokasi yang diterima.',
    validationCenter: 'Isi satu kota awal pencarian.',
    validationInteger: 'Isi dengan bilangan bulat.',
    validationExpected: 'Isi dengan bilangan bulat positif, misalnya 6000000.',
    validationScore: 'Isi dengan bilangan bulat dari 0 sampai 10.',
    validationMax: 'Isi dengan bilangan bulat dari 0 sampai {policy}.',
    validationMin: 'Isi dengan bilangan bulat dari 0 sampai {max}.',
    validationNonNegative: 'Isi dengan 0 atau bilangan bulat positif.',
    changeFrom: 'Sebelum',
    changeTo: 'Sesudah',
    emptyList: 'Tidak ada',
    applyLimitations: 'Belum tersedia pada versi ini: pilihan bentuk pekerjaan (penuh waktu, kontrak, magang), cara kerja (di kantor, campuran, atau dari rumah), wilayah yang dikecualikan, beberapa kota pencarian sekaligus, dan halaman pengaturan lanjutan.',
    backupNote: 'Salinan pengaturan lama dan riwayat perubahan disimpan di folder data plugin, bukan di dalam kode program.',
    reportsDesc: 'Ringkasan seleksi yang mudah dipindai. Setiap kandidat memuat gaji, alasan, dan tautan lowongan; laporan Excel dan Word dapat dibuka langsung dari sini.',
    loadingReports: 'Memuat laporan…',
    reportsFailed: 'Laporan tidak dapat dimuat.',
    readSummary: 'Baca ringkasan',
    reading: 'Membaca…',
    summaryFor: 'Laporan untuk {date}',
    closePreview: 'Tutup pratinjau',
    previewTruncated: 'Pratinjau dipotong setelah {count} karakter pertama. Berkas Markdown tetap menyimpan teks lengkap.',
    reportsEmpty: 'Belum ada laporan yang cocok.',
    reportTypeSummary: 'Ringkasan Markdown',
    reportTypeExcel: 'Berkas Excel',
    reportTypeWord: 'Dokumen Word',
    reportNoPreview: 'Buka melalui agen sebagai berkas.',
    reportSummaryLoading: 'Memuat ringkasan…',
    reportSummaryUnavailable: 'Ringkasan terstruktur belum tersedia untuk tanggal ini. Gunakan teks Markdown atau berkas Excel/Word.',
    reportLatestRun: 'Sesi terakhir: {mode} pukul {time} · {status}',
    reportOpenExcel: 'Buka Excel',
    reportOpenWord: 'Buka Word',
    reportOpening: 'Membuka…',
    reportOpened: 'Berkas dibuka di aplikasi desktop.',
    reportStatSent: 'terkirim',
    reportStatRecommended: 'lolos kriteria',
    reportStatReview: 'perlu keputusan',
    reportStatRejected: 'ditolak',
    reportStatUnique: '{count} lowongan unik',
    reportStatDetail: '{count} detail diperiksa',
    reportLabelSalary: 'Gaji',
    reportLabelReason: 'Alasan',
    reportLabelScore: 'Skor',
    reportViewJob: 'Lihat lowongan',
    reportNearMissHidden: 'Masih ada {count} kandidat lain di atas ambang skor yang tidak ditampilkan.',
    reportPlainMarkdown: 'Lihat teks Markdown',
    reportCloseMarkdown: 'Tutup teks Markdown',
    reportDateLabel: 'Tanggal laporan',
    reportFilesLabel: 'Berkas laporan',
    reportDetailHint: 'Rincian lengkap tersedia di berkas Excel dan Word.',
    previewTitle: 'Pratinjau laporan',
    modePreview: 'Hanya mencari',
    modeDryRun: 'Minta tinjauan',
    modeApply: 'Pengiriman lamaran',
    modeVerify: 'Pemeriksaan bukti di situs',
    modeLogin: 'Login JobStreet',
    loginTitle: 'Sesi JobStreet',
    loginDesc: 'Masuk sekali di jendela Chrome yang dibuka plugin. Sesi tersimpan; tidak ada lamaran yang dikirim.',
    loginButton: 'Masuk ke JobStreet',
    loginWaiting: 'Menunggu login di jendela Chrome…',
    loginSuccess: 'Login JobStreet terdeteksi. Sesi sudah tersimpan di profil browser JagaLamar.',
    loginNotDetected: 'Login belum terdeteksi. Jendela mungkin ditutup atau waktu tunggu habis; coba lagi.',
    loginBlocked: 'Selesaikan proses lain atau otomasi lama yang masih berjalan terlebih dahulu.',
    footer: '{plugin} {version} · Panduan {skill} · Aplikasi {state}',
    engineConnected: 'terhubung',
    engineUnknown: 'tidak tersedia',
    setupTitle: 'Profil dan surat lamaran Anda',
    setupDesc: 'Isi fakta yang benar dan surat yang dipakai saat melamar. Anda dapat meminta agen membaca CV untuk mengisi draf.',
    setupAiTitle: 'Dibantu AI, tetap Anda yang memutuskan',
    setupAiBody: 'Minta agen membaca CV Anda di percakapan untuk membuat draf profil dan surat. Periksa dan sunting hasilnya di sini sebelum menyimpan. Saat mencari lowongan, AI memakai profil karier untuk menilai kecocokan; surat tetap dirender dari templat tersimpan.',
    setupPrivacy: 'CV, profil, dan surat disimpan di folder data lokal plugin. Saat mencari, ringkasan, pendidikan, pengalaman, keterampilan, portofolio, ketersediaan, kota, dan data lowongan dikirim ke penyedia model melalui koneksi DeepSeek Harness. Nama dan kontak tidak ikut. Jangan masukkan password, OTP, cookie, atau data orang lain.',
    profileSection: 'Profil untuk surat',
    profileSectionDesc: 'Teks di bawah mengisi tempat isian pada surat. Kosongkan bagian yang tidak Anda miliki; jangan menambah pengalaman atau sertifikat yang tidak benar.',
    profileFieldName: 'Nama lengkap',
    profileFieldSummary: 'Ringkasan singkat tentang diri Anda',
    profileFieldEducation: 'Pendidikan',
    profileFieldExperience: 'Pengalaman kerja atau proyek',
    profileFieldSkills: 'Keterampilan',
    profileFieldCertifications: 'Sertifikasi atau pelatihan',
    profileFieldPortfolio: 'Portofolio atau karyamu',
    profileFieldAvailability: 'Ketersediaan kerja',
    profileFieldCity: 'Kota domisili',
    profileFieldEmail: 'Email',
    profileFieldPhone: 'Telepon',
    lettersSection: 'Surat lamaran',
    lettersSectionDesc: 'Surat utama dipakai untuk semua lowongan kecuali judulnya cocok dengan aturan varian. Tambah varian untuk bidang lain yang benar-benar Anda kuasai, lalu atur kata kunci judul yang memilih varian itu.',
    lettersDefault: 'Surat utama',
    lettersVariantLabel: 'Nama varian',
    lettersVariantBody: 'Isi surat',
    lettersAdd: 'Tambah varian surat',
    lettersRemove: 'Hapus varian {label}',
    lettersRulesTitle: 'Aturan pemilihan berdasarkan judul lowongan',
    lettersRulesDesc: 'Aturan diperiksa dari atas ke bawah. Bila judul memuat salah satu kata kunci, varian pada baris itu yang dipakai. Bila tidak ada yang cocok, surat utama yang dipakai.',
    lettersRuleMatch: 'Kata kunci judul, pisahkan dengan koma',
    lettersRuleVariant: 'Varian yang dipakai',
    lettersRuleAdd: 'Tambah aturan judul',
    lettersAddRule: 'Tambah aturan judul',
    lettersRuleRemove: 'Hapus aturan {number}',
    lettersPlaceholdersTitle: 'Tempat isian yang dapat dipakai di isi surat',
    lettersPlaceholdersBody: 'Tulis dengan dua kurung kurawal, misalnya {{nama}}, {{nama_posisi}}, {{nama_perusahaan}}, {{ringkasan}}, {{pendidikan}}, {{pengalaman}}, {{keterampilan}}, {{sertifikasi}}, {{portofolio}}, {{ketersediaan}}, {{kota}}, {{email}}, {{telepon}}. Nama posisi dan perusahaan diisi dari lowongan saat melamar.',
    setupReviewTitle: 'Simpan profil dan surat ini?',
    setupReviewDesc: 'Salinan lama dicadangkan lalu diganti dengan isi yang Anda tinjau. Surat tersimpan dipakai pada pelamaran berikutnya. Tindakan ini tidak mengaktifkan pelamaran otomatis dan tidak mengirim lamaran.',
    setupSaved: 'Profil dan surat sudah disimpan. Pelamaran otomatis tetap mengikuti status jeda atau aktif yang berlaku.',
    setupNoChanges: 'Tidak ada perubahan profil atau surat yang perlu disimpan.',
    setupStale: 'Profil atau surat berubah setelah Anda mulai menyunting. Muat ulang halaman untuk mengambil data terbaru lalu tinjau kembali.',
    setupLoadFailed: 'Profil dan surat tidak dapat dimuat.',
    setupProfileChanges: 'Isian profil yang berubah: {fields}',
    setupLettersChanged: 'Katalog surat atau aturan varian berubah.',
    setupProfileOnly: 'Profil',
    setupLettersOnly: 'Surat',
    errSetupInvalid: 'Ada isian profil atau surat yang belum benar. Periksa pesan dari layanan.',
    errSetupRequired: 'Lengkapi nama pada profil dan surat utama sebelum mencoba atau mengirim lamaran.',
    savedProfile: 'Profil dan surat tersimpan.',
    savingSetup: 'Menyimpan profil…',
    scheduleTimeLabel: 'Jam mulai otomatis setiap hari',
    scheduleTimeHint: 'Pilih jam 24 jam dalam WIB. Jadwal harian berikutnya akan memakai jam ini. Mengubah jam tidak mengaktifkan pelamaran dan tidak mengirim lamaran.',
    scheduleEditTitle: 'Atur jam jalan otomatis',
    scheduleReview: 'Tinjau jam baru',
    scheduleSave: 'Simpan jam jadwal',
    scheduleSaved: 'Jam jadwal harian sudah disimpan. Pelamaran otomatis tetap mengikuti status jeda atau aktif yang berlaku.',
    scheduleUnchanged: 'Jadwal sudah memakai jam tersebut.',
    scheduleCreate: 'Buat jadwal harian',
    scheduleConfirmTitle: 'Simpan jam jalan otomatis ini?',
    scheduleConfirmDesc: 'Jadwal harian DeepSeek Harness akan berjalan pada jam yang dipilih dalam WIB. Perubahan hanya mengatur waktu; status jeda atau aktif pelamaran tidak berubah.',
    scheduleConfirmCreate: 'Jadwal harian baru akan dibuat di DeepSeek Harness. Pelamaran tetap dijeda sampai Anda mengaktifkannya secara terpisah.',
    scheduleConfirmUpdate: 'Sebelum: pukul {before} WIB. Sesudah: pukul {after} WIB.',
    scheduleNoTask: 'Belum ada jadwal JagaLamar. Pilih jam untuk membuat jadwal harian pertama.',
    scheduleUnavailable: 'Pengaturan jam tidak tersedia karena layanan jadwal DeepSeek Harness tidak ditemukan.',
    scheduleNotDaily: 'Jadwal yang ada bukan jadwal harian. Kelola jadwal itu dari halaman jadwal DSH.',
    schedulePausedNote: 'Jadwal ini sedang dijeda di DSH. Mengubah jam tidak mengaktifkannya kembali.',
    scheduleBusy: 'Menyimpan jadwal…',
    errScheduleTime: 'Jam harus memakai format 24 jam HH:MM dalam WIB, misalnya 05:30.',
    errScheduleStale: 'Jadwal berubah setelah ditinjau. Muat ulang Ringkasan lalu tinjau kembali.',
    errScheduleUnavailable: 'Layanan jadwal DeepSeek Harness tidak tersedia. Periksa apakah jadwal otomatis aktif di profil ini.',
    errScheduleUnsupported: 'Jadwal JagaLamar yang ada bukan jadwal harian. Kelola jadwal itu melalui halaman jadwal DSH.',
    queueTitle: 'Antrean apply berikutnya',
    queueBannerDesc: 'Lowongan di antrean diproses lebih dulu saat apply berikutnya. Memasukkan ke antrean tidak mengirim lamaran sekarang.',
    queueShow: 'Lihat antrean',
    queueHide: 'Tutup antrean',
    queueCountActive: '{count} lowongan menunggu',
    queueEmpty: 'Belum ada lowongan di antrean. Pilih lowongan dari bagian Perlu keputusan di laporan.',
    queueItemScore: 'Skor {score}/10',
    queueItemCancel: 'Batalkan',
    queueItemCancelLabel: 'Batalkan {title} dari antrean',
    queueItemExpires: 'Berlaku sampai {time}',
    queueRecentTitle: 'Hasil terbaru',
    queueOutcomeSent: 'Terkirim',
    queueOutcomeDropped: 'Dilewati',
    queueOutcomeExpired: 'Kedaluwarsa',
    queueOutcomeNeedsCheck: 'Perlu diperiksa',
    queueReviewHeading: 'Perlu keputusan',
    queueBadgeNotQueued: 'Belum diantrekan',
    queueBadgeQueued: 'Sudah di antrean',
    queueBadgeSent: 'Sudah terkirim',
    queueBadgeNeedsCheck: 'Perlu diperiksa',
    queueBadgeDropped: 'Dilewati',
    queueBadgeExpired: 'Kedaluwarsa',
    queueAdd: 'Masukkan ke antrean berikutnya',
    queueConfirmLocation: 'Konfirmasi lokasi',
    queueConfirmLocationPrompt: 'Lokasi lowongan belum dapat dipastikan. Tetap masukkan ke antrean berikutnya?',
    queueConfirmYes: 'Ya, masukkan',
    queueConfirmNo: 'Batal',
    queueBulkAdd: 'Masukkan semua yang memenuhi syarat ({count})',
    queueAddedToast: '{count} lowongan masuk ke antrean berikutnya.',
    queueAddedPartialToast: '{added} ditambahkan, {skipped} dilewati.',
    queueAddedNoneToast: 'Tidak ada lowongan baru yang ditambahkan.',
    queueUndo: 'Urungkan',
    queueUndoDone: 'Penambahan antrean dibatalkan.',
    queueRemovedToast: 'Lowongan dikeluarkan dari antrean.',
    queueDismiss: 'Tutup pemberitahuan',
    queueCarryover: 'Akan dibawa otomatis ke apply berikutnya',
    errQueueInvalid: 'Berkas antrean tidak dapat dibaca dan tidak diubah. Laporan tetap dapat dipakai; periksa berkas antrean di folder data plugin.',
    errQueueLocked: 'Antrean sedang diubah oleh proses lain. Coba lagi sebentar.',
    errQueueRunNotFound: 'Pilihan antrean untuk sesi laporan ini belum tersedia karena catatan sesinya tidak ditemukan. Daftar antrean tetap ditampilkan.',
    errQueueInputInvalid: 'Permintaan antrean tidak valid. Muat ulang laporan lalu coba lagi.',
    errQueueRunUnavailable: 'Catatan sesi untuk laporan ini belum tersedia, jadi lowongan belum dapat diantrekan. Muat ulang laporan lalu coba lagi.',
  }

  const CSS = `
.jlm-page { height:100%; overflow:auto; box-sizing:border-box; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif); font-size:14px; line-height:1.5; }
.jlm-page *, .jlm-page *::before, .jlm-page *::after { box-sizing:border-box; }
.jlm-shell { max-width:960px; margin:0 auto; padding:28px clamp(20px,4vw,48px) 56px; }
.jlm-header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; margin-bottom:24px; }
.jlm-brand { display:flex; align-items:center; gap:14px; min-width:0; }
.jlm-brandmark { width:44px; height:44px; flex:none; display:grid; place-items:center; border-radius:var(--dsw-radius-md,12px); color:var(--dsw-alias-state-business-primary); background:var(--dsw-alias-state-business-tertiary); }
.jlm-brand h1 { margin:0; font-size:24px; line-height:32px; font-weight:600; letter-spacing:-0.02em; }
.jlm-tagline { margin:2px 0 0; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:20px; }
.jlm-header-side { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; }
.jlm-pill { display:inline-flex; align-items:center; gap:6px; min-height:28px; padding:0 10px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-card-fill); color:var(--dsw-alias-label-primary); font-size:12px; font-weight:600; white-space:nowrap; }
.jlm-dot { width:8px; height:8px; flex:none; border-radius:50%; background:var(--dsw-alias-state-idle-primary); }
.jlm-dot--paused { background:var(--dsw-alias-state-warn-primary); }
.jlm-dot--active { background:var(--dsw-alias-state-success-primary); }
.jlm-dot--busy { background:var(--dsw-alias-state-warn-secondary); }
.jlm-btn { appearance:none; display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:34px; padding:0 12px; border:1px solid transparent; border-radius:var(--dsw-radius-sm,8px); background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; font-weight:600; line-height:1.2; cursor:pointer; transition:background-color var(--ds-transition-duration-fast,.1s), border-color var(--ds-transition-duration-fast,.1s), color var(--ds-transition-duration-fast,.1s); }
.jlm-btn:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); }
.jlm-btn:focus-visible, .jlm-link:focus-visible, .jlm-tab:focus-visible, .jlm-chip-remove:focus-visible, .jlm-step:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:2px; }
.jlm-btn:disabled { opacity:.48; cursor:not-allowed; }
.jlm-btn--primary { background:var(--dsw-alias-button-primary-fill); color:var(--dsw-alias-label-primary-foreground); }
.jlm-btn--primary:hover:not(:disabled) { background:var(--dsw-alias-button-primary-hover); }
.jlm-btn--secondary { background:var(--dsw-alias-bg-layer-1); border-color:var(--dsw-alias-border-l3); color:var(--dsw-alias-label-primary); }
.jlm-btn--ghost { color:var(--dsw-alias-label-secondary); }
.jlm-btn--ghost:hover:not(:disabled) { color:var(--dsw-alias-label-primary); }
.jlm-btn--icon { width:34px; padding:0; }
.jlm-tabs { display:flex; gap:4px; margin-bottom:24px; overflow-x:auto; border-bottom:1px solid var(--dsw-alias-border-l2); }
.jlm-tab { appearance:none; display:inline-flex; align-items:center; gap:6px; min-height:40px; margin-bottom:-1px; padding:8px 12px; border:0; border-bottom:2px solid transparent; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:13px; font-weight:600; white-space:nowrap; cursor:pointer; }
.jlm-tab:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover); }
.jlm-tab[aria-selected='true'] { color:var(--dsw-alias-label-primary); border-bottom-color:var(--dsw-alias-state-business-primary); }
.jlm-dirty-dot { width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-warn-primary); }
.jlm-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
.jlm-card { min-width:0; padding:20px; border:1px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-lg,16px); background:var(--dsw-alias-card-fill); }
.jlm-card--wide { grid-column:1/-1; }
.jlm-card-title { margin:0; font-size:14px; line-height:20px; font-weight:600; }
.jlm-form-title:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:2px; }
.jlm-card-desc { margin:4px 0 0; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:20px; }
.jlm-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:16px; }
.jlm-hero { display:flex; align-items:flex-start; justify-content:space-between; flex-wrap:wrap; gap:16px; }
.jlm-state { display:flex; align-items:flex-start; gap:14px; min-width:0; flex:1 1 360px; }
.jlm-state-icon { width:44px; height:44px; flex:none; display:grid; place-items:center; border-radius:50%; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l2); }
.jlm-state-title { margin:0; font-size:18px; line-height:26px; font-weight:600; letter-spacing:-0.01em; }
.jlm-state-desc { margin:4px 0 0; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:20px; max-width:58ch; }
.jlm-state-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.jlm-quota-head { display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
.jlm-quota-number { margin:0; font-size:28px; line-height:36px; font-weight:600; letter-spacing:-0.02em; font-variant-numeric:tabular-nums; }
.jlm-quota-unit { margin-left:6px; font-size:13px; font-weight:400; color:var(--dsw-alias-label-secondary); }
.jlm-progress { position:relative; height:10px; margin:4px 0 12px; overflow:hidden; border-radius:999px; background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); }
.jlm-progress-fill { height:100%; border-radius:inherit; background:var(--dsw-alias-state-business-primary); transition:width var(--ds-transition-duration-slow,.3s) ease; }
.jlm-progress-marker { position:absolute; top:0; bottom:0; width:2px; background:var(--dsw-alias-label-primary); opacity:.8; }
.jlm-quota-meta { display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px 12px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.jlm-kv { margin:0; }
.jlm-kv > div { display:flex; justify-content:space-between; align-items:baseline; gap:16px; padding:9px 0; border-bottom:1px solid var(--dsw-alias-border-l1); }
.jlm-kv > div:last-child { border-bottom:0; padding-bottom:0; }
.jlm-kv dt { color:var(--dsw-alias-label-secondary); font-size:13px; }
.jlm-kv dd { margin:0; color:var(--dsw-alias-label-primary); font-size:13px; font-weight:500; text-align:right; overflow-wrap:anywhere; }
.jlm-inline { display:inline-flex; align-items:center; gap:5px; }
.jlm-alert { display:flex; align-items:flex-start; gap:10px; margin-bottom:16px; padding:12px 14px; border:1px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md,12px); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-alert:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:2px; }
.jlm-alert svg { flex:none; margin-top:1px; color:var(--dsw-alias-label-primary); }
.jlm-alert--error { border-color:var(--dsw-alias-state-error-primary); background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); }
.jlm-alert--success { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); }
.jlm-alert--warn { border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); }
.jlm-alert strong { display:block; color:var(--dsw-alias-label-primary); font-weight:600; margin-bottom:2px; }
.jlm-alert a { color:var(--dsw-alias-link); }
.jlm-spinner { width:14px; height:14px; flex:none; display:inline-block; border:2px solid var(--dsw-alias-border-l3); border-top-color:var(--dsw-alias-label-primary); border-radius:50%; animation:jlm-spin .8s linear infinite; }
.jlm-loading { display:flex; align-items:center; justify-content:center; gap:10px; min-height:260px; color:var(--dsw-alias-label-secondary); font-size:13px; }
.jlm-empty-state { padding:42px 24px; text-align:center; }
.jlm-empty-state .jlm-state-icon { margin:0 auto 12px; }
.jlm-empty-state p { max-width:46ch; margin:0 auto 16px; color:var(--dsw-alias-label-secondary); font-size:13px; }
.jlm-footer { display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px 16px; margin-top:24px; padding-top:16px; border-top:1px solid var(--dsw-alias-border-l2); color:var(--dsw-alias-label-tertiary); font-size:12px; }
.jlm-form { padding:24px; }
.jlm-form .jlm-card-head { margin-bottom:20px; }
.jlm-form-title { margin:0; font-size:18px; line-height:26px; font-weight:600; }
.jlm-fieldset { min-width:0; margin:0; padding:0; border:0; }
.jlm-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 20px; }
.jlm-field { display:flex; flex-direction:column; gap:6px; min-width:0; margin-bottom:20px; }
.jlm-field--wide { grid-column:1/-1; }
.jlm-group-heading { gap:2px; margin:4px 0 16px; padding-top:18px; border-top:1px solid var(--dsw-alias-border-l2); }
.jlm-group-heading:first-child { margin-top:-4px; padding-top:0; border-top:0; }
.jlm-group-heading h3 { margin:0; color:var(--dsw-alias-label-primary); font-size:14px; line-height:20px; font-weight:600; }
.jlm-group-heading p { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-label { font-size:13px; line-height:18px; font-weight:600; color:var(--dsw-alias-label-primary); }
.jlm-hint { margin:0; font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
.jlm-input { width:100%; height:38px; padding:0 10px; border:1px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-sm,8px); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; }
.jlm-input--short { max-width:360px; }
.jlm-input::placeholder { color:var(--dsw-alias-label-tertiary); opacity:1; }
.jlm-input[aria-invalid='true'] { border-color:var(--dsw-alias-state-error-primary); }
.jlm-input:focus-visible, .jlm-chip-add .jlm-input:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:1px; }
.jlm-chips { display:flex; flex-wrap:wrap; align-items:center; gap:6px; min-height:46px; padding:8px; border:1px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-sm,8px); background:var(--dsw-alias-bg-layer-1); }
.jlm-chips[aria-invalid='true'] { border-color:var(--dsw-alias-state-error-primary); }
.jlm-chips:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:2px; }
.jlm-chip { display:inline-flex; align-items:center; gap:2px; min-height:26px; padding:0 3px 0 9px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font-size:12px; line-height:1.2; }
.jlm-chip-remove { appearance:none; width:24px; height:24px; padding:0; display:grid; place-items:center; border:0; border-radius:50%; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; }
.jlm-chip-remove:hover:not(:disabled) { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover); }
.jlm-chip-add { display:flex; gap:6px; margin-top:6px; }
.jlm-chip-add .jlm-input { height:34px; flex:1; min-width:0; }
.jlm-btn--small { min-height:30px; padding:0 10px; font-size:12px; }
.jlm-error-text { margin:0; color:var(--dsw-alias-state-error-primary); font-size:12px; line-height:18px; }
.jlm-stepper { display:inline-flex; align-items:center; width:max-content; max-width:100%; height:38px; overflow:hidden; border:1px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-sm,8px); background:var(--dsw-alias-bg-layer-1); }
.jlm-stepper[data-invalid='true'] { border-color:var(--dsw-alias-state-error-primary); }
.jlm-step { appearance:none; width:36px; height:36px; flex:none; display:grid; place-items:center; padding:0; border:0; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; }
.jlm-step:hover:not(:disabled) { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover); }
.jlm-step:disabled { opacity:.4; cursor:not-allowed; }
.jlm-step-input { appearance:textfield; width:76px; height:36px; padding:0 4px; border:0; border-left:1px solid var(--dsw-alias-border-l1); border-right:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:14px; font-weight:600; text-align:center; }
.jlm-step-input::-webkit-inner-spin-button, .jlm-step-input::-webkit-outer-spin-button { appearance:none; margin:0; }
.jlm-step-input:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:-2px; }
.jlm-guide { grid-column:1/-1; margin:0 0 4px; padding:16px; border:1px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md,12px); background:var(--dsw-alias-bg-layer-2); }
.jlm-guide h3 { margin:0 0 12px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:20px; font-weight:600; }
.jlm-guide-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
.jlm-guide-item { display:flex; align-items:flex-start; gap:10px; }
.jlm-guide-icon { width:28px; height:28px; flex:none; display:grid; place-items:center; border:1px solid var(--dsw-alias-border-l2); border-radius:50%; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); }
.jlm-guide-item h4 { margin:0 0 3px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:18px; font-weight:600; }
.jlm-guide-item p { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-guide-example { margin:12px 0 0; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-form-actions { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-top:8px; padding-top:18px; border-top:1px solid var(--dsw-alias-border-l2); }
.jlm-draft-state { display:inline-flex; align-items:center; gap:7px; margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; }
.jlm-form-buttons { display:flex; flex-wrap:wrap; gap:8px; margin-left:auto; }
.jlm-validation { margin-bottom:20px; }
.jlm-validation ul { margin:6px 0 0; padding-left:18px; }
.jlm-validation li { margin-top:2px; }
.jlm-report-list { margin:0; padding:0; list-style:none; }
.jlm-report-row { display:grid; grid-template-columns:96px minmax(0,1fr) auto; align-items:center; gap:12px; padding:12px 0; border-bottom:1px solid var(--dsw-alias-border-l1); }
.jlm-report-row:last-child { border-bottom:0; padding-bottom:0; }
.jlm-report-date { color:var(--dsw-alias-label-secondary); font-size:12px; font-variant-numeric:tabular-nums; white-space:nowrap; }
.jlm-report-name { min-width:0; display:flex; align-items:center; flex-wrap:wrap; gap:6px 8px; overflow-wrap:anywhere; font-size:13px; color:var(--dsw-alias-label-primary); }
.jlm-report-type { display:inline-flex; min-height:20px; align-items:center; padding:0 6px; border:1px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-xs,4px); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:600; }
.jlm-report-size { color:var(--dsw-alias-label-tertiary); font-size:12px; }
.jlm-report-action { text-align:right; }
.jlm-report-note { color:var(--dsw-alias-label-tertiary); font-size:12px; }
.jlm-report-toolbar { display:flex; flex-wrap:wrap; align-items:flex-end; gap:12px; margin-bottom:16px; }
.jlm-report-date { min-width:190px; }
.jlm-report-date .jlm-label { display:block; margin-bottom:5px; }
.jlm-report-date .jlm-input { height:36px; padding:0 10px; border:1px solid var(--dsw-alias-border-l3); border-radius:10px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; }
.jlm-report-summary { display:grid; gap:16px; }
.jlm-report-updated { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-report-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
.jlm-report-stat { min-width:0; padding:10px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-layer-1); }
.jlm-report-stat strong { display:block; color:var(--dsw-alias-label-primary); font-size:20px; line-height:25px; font-weight:600; font-variant-numeric:tabular-nums; }
.jlm-report-stat span { display:block; margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:16px; }
.jlm-report-stat--sent { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 32%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,var(--dsw-alias-bg-layer-1)); }
.jlm-report-meta-line { display:flex; flex-wrap:wrap; gap:4px 12px; margin:-6px 0 0; color:var(--dsw-alias-label-tertiary); font-size:11.5px; line-height:17px; }
.jlm-report-groups { display:grid; gap:18px; }
.jlm-report-group { min-width:0; }
.jlm-report-group-head { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.jlm-report-group-head h3 { margin:0; color:var(--dsw-alias-label-primary); font-size:13px; line-height:18px; font-weight:600; }
.jlm-report-group-count { display:inline-grid; place-items:center; min-width:20px; height:20px; padding:0 6px; border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:600; }
.jlm-report-items { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
.jlm-report-item { min-width:0; padding:12px 14px; border:1px solid var(--dsw-alias-border-l2); border-radius:12px; background:var(--dsw-alias-bg-layer-1); }
.jlm-report-item--sent { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 30%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 5%,var(--dsw-alias-bg-layer-1)); }
.jlm-report-item-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.jlm-report-item-title { margin:0; color:var(--dsw-alias-label-primary); font-size:13px; line-height:18px; font-weight:600; overflow-wrap:anywhere; }
.jlm-report-item-company { margin:2px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:17px; overflow-wrap:anywhere; }
.jlm-report-badge { display:inline-flex; align-items:center; flex:none; min-height:22px; padding:0 8px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; line-height:16px; font-weight:600; white-space:nowrap; }
.jlm-report-badge--sent { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 34%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 9%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-success-primary); }
.jlm-report-badge--failed { border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 34%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-error-primary); }
.jlm-report-badge--skipped { border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 34%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-warn-primary); }
.jlm-report-facts { display:flex; flex-wrap:wrap; gap:4px 14px; margin-top:7px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:17px; }
.jlm-report-facts strong { color:var(--dsw-alias-label-primary); font-weight:600; }
.jlm-report-reason { margin:6px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; overflow-wrap:anywhere; }
.jlm-report-reason strong { color:var(--dsw-alias-label-primary); font-weight:600; }
.jlm-report-link { display:inline-flex; align-items:center; gap:4px; margin-top:7px; color:var(--dsw-alias-link); font-size:12px; font-weight:600; text-decoration:none; }
.jlm-report-link:hover { text-decoration:underline; }
.jlm-report-link:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:2px; border-radius:4px; }
.jlm-report-empty { margin:0; padding:10px 12px; border:1px dashed var(--dsw-alias-border-l2); border-radius:10px; color:var(--dsw-alias-label-tertiary); font-size:12px; line-height:18px; }
.jlm-report-near-more { margin:6px 0 0; color:var(--dsw-alias-label-tertiary); font-size:11.5px; line-height:17px; }
.jlm-report-files { margin-top:16px; padding-top:14px; border-top:1px solid var(--dsw-alias-border-l2); }
.jlm-report-files-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:2px; }
.jlm-report-files-head h3 { margin:0; color:var(--dsw-alias-label-primary); font-size:12px; line-height:18px; font-weight:600; }
.jlm-report-file-row { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid var(--dsw-alias-border-l1); }
.jlm-report-file-row:last-child { border-bottom:0; padding-bottom:0; }
.jlm-report-file-name { color:var(--dsw-alias-label-primary); font-size:12px; line-height:17px; overflow-wrap:anywhere; }
.jlm-report-file-meta { display:block; margin-top:2px; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:16px; }
.jlm-report-actions { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; }
@media (max-width:760px) { .jlm-report-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } .jlm-report-file-row { grid-template-columns:minmax(0,1fr); } .jlm-report-actions { justify-content:flex-start; } }
.jlm-preview { margin-top:18px; padding:16px; border:1px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md,12px); background:var(--dsw-alias-bg-layer-2); }
.jlm-preview-head { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:10px; }
.jlm-preview h3 { margin:0; font-size:13px; font-weight:600; }
.jlm-preview pre { max-height:380px; overflow:auto; margin:0; color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; line-height:20px; white-space:pre-wrap; overflow-wrap:anywhere; }
.jlm-dialog-scrim { position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center; padding:24px; background:var(--dsw-alias-bg-mask-3); }
.jlm-dialog { width:min(540px,100%); max-height:calc(100vh - 48px); overflow:auto; padding:24px; border:1px solid var(--dsw-alias-border-l3); border-radius:var(--dsw-radius-xl,20px); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); }
.jlm-dialog h2 { margin:0 0 8px; font-size:18px; line-height:26px; font-weight:600; }
.jlm-dialog p { margin:0; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:20px; }
.jlm-dialog-changes { margin:16px 0 4px; border-top:1px solid var(--dsw-alias-border-l2); }
.jlm-change { padding:12px 0; border-bottom:1px solid var(--dsw-alias-border-l2); }
.jlm-change-name { margin:0 0 5px; color:var(--dsw-alias-label-primary); font-size:13px; font-weight:600; }
.jlm-change-values { display:flex; flex-wrap:wrap; gap:6px 12px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; overflow-wrap:anywhere; }
.jlm-before { text-decoration:line-through; opacity:.8; }
.jlm-after { color:var(--dsw-alias-label-primary); font-weight:500; }
.jlm-dialog-note { margin-top:16px !important; font-size:12px !important; color:var(--dsw-alias-label-tertiary) !important; }
.jlm-dialog-actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-top:20px; }
.jlm-link { color:var(--dsw-alias-link); text-decoration:underline; text-underline-offset:2px; }
/* Antarmuka ringkas: satu jalur baca, panduan rinci dilipat, aksi utama di atas. */
.jlm-page { background:radial-gradient(1000px 420px at 50% -180px, color-mix(in srgb,var(--dsw-alias-state-business-primary) 13%, transparent), transparent 72%), var(--dsw-alias-bg-base); }
.jlm-shell { max-width:1040px; padding:24px clamp(16px,3vw,36px) 64px; }
.jlm-header { align-items:center; margin-bottom:20px; }
.jlm-brand { gap:12px; }
.jlm-brandmark { width:40px; height:40px; border-radius:12px; }
.jlm-brand h1 { font-size:22px; line-height:28px; }
.jlm-tagline { margin-top:1px; font-size:12px; line-height:18px; }
.jlm-tabs { display:flex; width:max-content; max-width:100%; gap:2px; padding:4px; margin-bottom:22px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-bg-layer-2); }
.jlm-tab { min-height:34px; margin:0; padding:6px 14px; border:1px solid transparent; border-radius:999px; font-size:13px; font-weight:500; }
.jlm-tab[aria-selected='true'] { background:var(--dsw-alias-card-fill); border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-primary); box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 10%, transparent); }
.jlm-grid { gap:14px; }
.jlm-card { padding:20px; border-radius:16px; box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary) 4%, transparent); }
.jlm-card-head { margin-bottom:14px; }
.jlm-card-title { font-size:14px; letter-spacing:-0.01em; }
.jlm-card-desc { margin-top:3px; font-size:12px; line-height:18px; }
.jlm-btn { min-height:36px; border-radius:10px; font-weight:600; }
.jlm-btn--small { min-height:30px; padding:0 10px; font-size:12px; }
.jlm-btn--run { min-height:42px; padding:0 18px; font-size:13px; }
.jlm-form { padding:22px; }
.jlm-form .jlm-card-head { margin-bottom:16px; }
.jlm-field { margin-bottom:18px; }
.jlm-field .jlm-hint { line-height:18px; }
.jlm-footer { margin-top:28px; }
.jlm-dialog { box-shadow:0 24px 64px color-mix(in srgb,var(--dsw-alias-bg-base) 70%, transparent); }
.jlm-preview pre { max-height:560px; font-size:12.5px; line-height:1.65; }
.jlm-sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }

/* Pemilih jenis penjalanan */
.jlm-run-card { overflow:hidden; border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 32%,var(--dsw-alias-border-l2)); background:linear-gradient(140deg, color-mix(in srgb,var(--dsw-alias-state-business-primary) 9%, var(--dsw-alias-card-fill)) 0%, var(--dsw-alias-card-fill) 62%); }
.jlm-run-card .jlm-card-head { margin-bottom:0; }
.jlm-run-copy { max-width:68ch; }
.jlm-lock-badge { display:inline-flex; align-items:center; gap:6px; flex:none; padding:4px 9px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 35%,var(--dsw-alias-border-l2)); border-radius:999px; background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 9%,var(--dsw-alias-card-fill)); color:var(--dsw-alias-state-business-primary); font-size:11px; line-height:16px; font-weight:600; white-space:nowrap; }
.jlm-lock-badge--unset { border-color:var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); }
.jlm-mode-set { min-width:0; margin:16px 0 0; padding:0; border:0; }
.jlm-mode-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
.jlm-mode-option { position:relative; display:flex; align-items:flex-start; gap:11px; min-width:0; min-height:112px; padding:14px; border:1px solid var(--dsw-alias-border-l2); border-radius:13px; background:var(--dsw-alias-bg-layer-1); cursor:pointer; transition:border-color .15s ease, background-color .15s ease, box-shadow .15s ease; }
.jlm-mode-option:hover { border-color:var(--dsw-alias-border-l3); background:var(--dsw-alias-interactive-bg-hover); }
.jlm-mode-option[data-checked='true'] { border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 78%, var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%, var(--dsw-alias-card-fill)); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%, transparent); }
.jlm-mode-option[data-checked='true']:hover { border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 78%, var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 13%, var(--dsw-alias-card-fill)); }
.jlm-mode-option:focus-within { outline:2px solid var(--dsw-alias-link); outline-offset:2px; }
.jlm-mode-radio { position:absolute; width:1px; height:1px; margin:0; opacity:0; pointer-events:none; }
.jlm-mode-mark { display:grid; place-items:center; flex:none; width:34px; height:34px; border-radius:10px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); }
.jlm-mode-option[data-checked='true'] .jlm-mode-mark { background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%, var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-business-primary); }
.jlm-mode-copy { display:flex; flex-direction:column; gap:3px; min-width:0; padding-right:16px; }
.jlm-mode-name { color:var(--dsw-alias-label-primary); font-size:13px; line-height:18px; font-weight:600; }
.jlm-mode-desc { color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-mode-check { position:absolute; top:12px; right:12px; display:grid; place-items:center; width:18px; height:18px; border:1px solid var(--dsw-alias-border-l3); border-radius:50%; color:transparent; background:var(--dsw-alias-bg-layer-1); }
.jlm-mode-option[data-checked='true'] .jlm-mode-check { border-color:var(--dsw-alias-state-business-primary); background:var(--dsw-alias-state-business-primary); color:var(--dsw-alias-label-primary-foreground); }
.jlm-run-actions { display:flex; align-items:center; flex-wrap:wrap; gap:12px; margin-top:16px; }
.jlm-run-hint { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-run-progress { display:flex; align-items:flex-start; gap:10px; margin-top:14px; padding:12px 14px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 30%,var(--dsw-alias-border-l2)); border-radius:12px; background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-run-progress strong { display:block; margin-bottom:1px; color:var(--dsw-alias-label-primary); font-weight:600; }
.jlm-run-progress .jlm-spinner { margin-top:2px; }

/* Panduan rinci dilipat agar formulir tetap lapang. */
.jlm-guide { grid-column:1/-1; margin:0 0 4px; padding:0; overflow:hidden; border:1px solid var(--dsw-alias-border-l2); border-radius:12px; background:var(--dsw-alias-bg-layer-2); }
.jlm-guide > summary { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:11px 13px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; font-weight:600; list-style:none; cursor:pointer; }
.jlm-guide > summary::-webkit-details-marker { display:none; }
.jlm-guide > summary:hover { color:var(--dsw-alias-label-primary); }
.jlm-guide > summary:focus-visible { outline:2px solid var(--dsw-alias-link); outline-offset:-2px; border-radius:10px; }
.jlm-guide > summary::after { content:'+'; flex:none; color:var(--dsw-alias-label-tertiary); font-size:17px; line-height:16px; font-weight:400; }
.jlm-guide[open] > summary::after { content:'−'; }
.jlm-guide-body { padding:0 13px 13px; border-top:1px solid var(--dsw-alias-border-l1); }
.jlm-guide-body > h3 { margin:12px 0 10px; }
.jlm-guide-intro { margin:12px 0 10px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-guide[open] > summary { color:var(--dsw-alias-label-primary); }
.jlm-setup-guide { margin-bottom:14px; }
.jlm-setup-guide .jlm-guide-body > p { margin:12px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; }
.jlm-setup-guide .jlm-alert { margin:12px 0 0; }

/* Antrean apply berikutnya di Laporan. */
.jlm-queue-banner { margin-top:2px; padding:14px 16px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 34%,var(--dsw-alias-border-l2)); border-radius:14px; background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,var(--dsw-alias-bg-layer-1)); }
.jlm-queue-banner--empty { border-style:dashed; border-color:var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); }
.jlm-queue-banner-head { display:flex; align-items:flex-start; justify-content:space-between; flex-wrap:wrap; gap:12px; }
.jlm-queue-banner-copy { flex:1 1 260px; min-width:0; }
.jlm-queue-banner-title-row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.jlm-queue-banner-title { margin:0; color:var(--dsw-alias-label-primary); font-size:14px; line-height:20px; font-weight:600; }
.jlm-queue-count { display:inline-flex; align-items:center; min-height:22px; padding:0 8px; border-radius:999px; background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-business-primary); font-size:11px; line-height:16px; font-weight:600; white-space:nowrap; }
.jlm-queue-banner--empty .jlm-queue-count { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); }
.jlm-queue-banner-desc { margin:3px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; max-width:72ch; }
.jlm-queue-panel { margin-top:12px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); }
.jlm-queue-items { display:grid; gap:8px; margin:0; padding:0; list-style:none; }
.jlm-queue-item { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:10px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-layer-1); }
.jlm-queue-item-main { flex:1 1 200px; min-width:0; }
.jlm-queue-item-title { margin:0; color:var(--dsw-alias-label-primary); font-size:13px; line-height:18px; font-weight:600; overflow-wrap:anywhere; }
.jlm-queue-item-company { margin:1px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:17px; overflow-wrap:anywhere; }
.jlm-queue-item-meta { display:flex; flex-wrap:wrap; gap:2px 10px; margin:4px 0 0; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:16px; }
.jlm-queue-empty { margin:0; padding:10px 12px; border:1px dashed var(--dsw-alias-border-l2); border-radius:10px; color:var(--dsw-alias-label-tertiary); font-size:12px; line-height:18px; }
.jlm-queue-history { margin-top:12px; }
.jlm-queue-history-title { margin:0 0 6px; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:16px; font-weight:600; letter-spacing:.02em; text-transform:uppercase; }
.jlm-queue-history-items { display:grid; gap:4px; margin:0; padding:0; list-style:none; }
.jlm-queue-history-item { display:flex; align-items:baseline; justify-content:space-between; gap:10px; padding:4px 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:17px; }
.jlm-queue-history-copy { min-width:0; overflow-wrap:anywhere; }
.jlm-queue-history-company { color:var(--dsw-alias-label-tertiary); }
.jlm-queue-history-outcome { flex:none; font-size:11px; line-height:16px; font-weight:600; }
.jlm-queue-outcome--sent { color:var(--dsw-alias-state-success-primary); }
.jlm-queue-outcome--needs_check, .jlm-queue-outcome--expired { color:var(--dsw-alias-state-warn-primary); }
.jlm-queue-outcome--dropped { color:var(--dsw-alias-label-tertiary); }
.jlm-report-group-head { flex-wrap:wrap; }
.jlm-report-group-title { display:flex; align-items:center; gap:8px; min-width:0; }
.jlm-report-bulk { margin-left:auto; }
.jlm-report-item--review { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:10px 16px; }
.jlm-report-item--review .jlm-report-item-main { min-width:0; }
.jlm-report-item--review .jlm-report-item-side { display:flex; flex-direction:column; align-items:flex-end; gap:8px; min-width:0; }
.jlm-report-item--review .jlm-report-item-side .jlm-report-link { margin-top:0; }
.jlm-report-item--queued { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 34%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,var(--dsw-alias-bg-layer-1)); }
.jlm-report-badge--queued { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 34%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-state-success-primary); }
.jlm-queue-reason { margin:5px 0 0; color:var(--dsw-alias-label-tertiary); font-size:12px; line-height:17px; overflow-wrap:anywhere; }
.jlm-queue-carryover { display:flex; align-items:center; gap:6px; margin:6px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:17px; }
.jlm-queue-carryover::before { content:''; width:6px; height:6px; flex:none; border-radius:50%; background:var(--dsw-alias-state-business-primary); }
.jlm-queue-confirm { grid-column:1/-1; margin-top:2px; padding:12px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 36%,var(--dsw-alias-border-l2)); border-radius:11px; background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--dsw-alias-bg-layer-1)); }
.jlm-queue-confirm-text { margin:0; color:var(--dsw-alias-label-primary); font-size:12px; line-height:18px; overflow-wrap:anywhere; }
.jlm-queue-confirm-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
.jlm-queue-toast { position:fixed; left:50%; bottom:24px; z-index:950; display:flex; align-items:center; gap:12px; max-width:min(560px,calc(100vw - 32px)); padding:10px 12px 10px 14px; transform:translateX(-50%); border:1px solid var(--dsw-alias-border-l3); border-radius:12px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-size:13px; line-height:19px; box-shadow:0 16px 40px color-mix(in srgb,var(--dsw-alias-bg-base) 60%, transparent); }
.jlm-queue-toast--error { border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,var(--dsw-alias-border-l2)); }
.jlm-queue-toast-text { flex:1; min-width:0; overflow-wrap:anywhere; }
.jlm-queue-toast-actions { display:flex; flex:none; align-items:center; gap:4px; }

@keyframes jlm-spin { to { transform:rotate(360deg); } }
@media (max-width:760px) { .jlm-grid { grid-template-columns:minmax(0,1fr); } .jlm-card--wide { grid-column:auto; } .jlm-fields { grid-template-columns:minmax(0,1fr); } .jlm-guide-grid { grid-template-columns:minmax(0,1fr); } .jlm-report-row { grid-template-columns:minmax(0,1fr); gap:4px; } .jlm-report-action { text-align:left; } .jlm-header { flex-wrap:wrap; } .jlm-hero { flex-direction:column; } .jlm-state-actions { width:100%; } .jlm-tabs { width:100%; } .jlm-mode-grid { grid-template-columns:minmax(0,1fr); } .jlm-mode-option { min-height:0; } .jlm-run-actions { align-items:stretch; flex-direction:column; } .jlm-run-actions .jlm-btn { width:100%; } .jlm-report-item--review { grid-template-columns:minmax(0,1fr); } .jlm-report-item--review .jlm-report-item-side { flex-direction:row; flex-wrap:wrap; align-items:center; justify-content:flex-start; } .jlm-report-bulk { width:100%; margin-left:0; } .jlm-queue-banner-head { flex-direction:column; align-items:stretch; } .jlm-queue-banner-head .jlm-btn { width:100%; } .jlm-queue-toast { bottom:16px; } }
@media (prefers-reduced-motion:reduce) { .jlm-page *, .jlm-page *::before, .jlm-page *::after { animation:none !important; transition:none !important; } }
`

  const ICONS = {
    shield: [
      ['path', { d: 'M12 3 4.5 6v5.4c0 4.7 3.1 7.9 7.5 9.6 4.4-1.7 7.5-4.9 7.5-9.6V6L12 3Z' }],
      ['path', { d: 'm8.6 12 2.4 2.4 4.5-5' }],
    ],
    refresh: [
      ['path', { d: 'M20 11a8 8 0 0 0-14.3-4.9L4 8' }],
      ['path', { d: 'M4 4v4h4' }],
      ['path', { d: 'M4 13a8 8 0 0 0 14.3 4.9L20 16' }],
      ['path', { d: 'M20 20v-4h-4' }],
    ],
    pause: [
      ['rect', { x: 6, y: 5, width: 4, height: 14, rx: 1 }],
      ['rect', { x: 14, y: 5, width: 4, height: 14, rx: 1 }],
    ],
    play: [['path', { d: 'M8 5v14l11-7L8 5Z' }]],
    check: [['path', { d: 'm5 12 4 4L19 6' }]],
    alert: [
      ['path', { d: 'M12 4 3.5 19h17L12 4Z' }],
      ['path', { d: 'M12 10v4' }],
      ['path', { d: 'M12 17h.01' }],
    ],
    file: [
      ['path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z' }],
      ['path', { d: 'M14 3v5h5' }],
      ['path', { d: 'M8.5 13h7' }],
      ['path', { d: 'M8.5 16.5h5' }],
    ],
    close: [['path', { d: 'm6 6 12 12' }], ['path', { d: 'M18 6 6 18' }]],
    plus: [['path', { d: 'M12 5v14' }], ['path', { d: 'M5 12h14' }]],
    minus: [['path', { d: 'M5 12h14' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 8 }], ['path', { d: 'M12 8v4l2.5 1.5' }]],
    login: [
      ['path', { d: 'M10 17l5-5-5-5' }],
      ['path', { d: 'M15 12H3' }],
      ['path', { d: 'M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4' }],
    ],
    search: [
      ['circle', { cx: 11, cy: 11, r: 7 }],
      ['path', { d: 'm20 20-4-4' }],
    ],
    eye: [
      ['path', { d: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z' }],
      ['circle', { cx: 12, cy: 12, r: 2.5 }],
    ],
    send: [
      ['path', { d: 'm21 3-7.5 18-3.8-7.7L2 9.5 21 3Z' }],
      ['path', { d: 'M10 13.5 21 3' }],
    ],
    lock: [
      ['rect', { x: 5, y: 10, width: 14, height: 10, rx: 2 }],
      ['path', { d: 'M8 10V7a4 4 0 0 1 8 0v3' }],
    ],
  }

  function Glyph({ name, size = 16, strokeWidth = 1.8 }) {
    const parts = ICONS[name] || ICONS.shield
    return React.createElement('svg', {
      viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
      strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
    }, parts.map((part, index) => React.createElement(part[0], { key: index, ...part[1] })))
  }

  function Spinner() {
    return React.createElement('span', { className: 'jlm-spinner', 'aria-hidden': 'true' })
  }

  function Button({ variant = 'secondary', icon, children, busy = false, disabled = false, className = '', type = 'button', ...rest }) {
    return React.createElement('button', {
      type, className: `jlm-btn jlm-btn--${variant}${className ? ` ${className}` : ''}`, disabled: disabled || busy, ...rest,
    }, busy ? React.createElement(Spinner) : icon ? React.createElement(Glyph, { name: icon, size: 15 }) : null, children)
  }

  function Alert({ kind = 'info', title, children, alertRef, role, className = '' }) {
    const icon = kind === 'success' ? 'check' : kind === 'info' ? 'shield' : 'alert'
    return React.createElement('div', {
      className: `jlm-alert jlm-alert--${kind}${className ? ` ${className}` : ''}`,
      role: role || (kind === 'error' ? 'alert' : 'status'), ref: alertRef, tabIndex: alertRef ? -1 : undefined,
    }, React.createElement(Glyph, { name: icon, size: 16 }),
      React.createElement('div', null, title ? React.createElement('strong', null, title) : null, children))
  }

  function fill(template, values) {
    return String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] === undefined ? `{${key}}` : String(values[key]))
  }

  function formatNumber(value) {
    return new Intl.NumberFormat('id-ID').format(value ?? 0)
  }

  function formatBytes(value) {
    if (!Number.isFinite(value)) return ''
    if (value < 1024) return `${new Intl.NumberFormat('id-ID').format(value)} B`
    const kb = new Intl.NumberFormat('id-ID', { maximumFractionDigits: value >= 10240 ? 0 : 1 }).format(value / 1024)
    return `${kb} KB`
  }

  function formatLocalTime(value) {
    if (typeof value !== 'string') return ''
    try {
      const time = new Date(value)
      if (Number.isNaN(time.getTime())) throw new Error('invalid time')
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
        timeZone: 'Asia/Jakarta', timeZoneName: 'short',
      }).format(time)
    } catch {
      return value.replace('T', ' ').replace(/([+-]\d\d:\d\d|Z)$/, '').slice(0, 16)
    }
  }

  function safeMessage(error, fallback) {
    return error && typeof error.message === 'string' && error.message ? error.message : fallback
  }

  function modeLabel(mode, t) {
    if (mode === 'preview') return t('modePreview')
    if (mode === 'dry_run') return t('modeDryRun')
    if (mode === 'apply') return t('modeApply')
    if (mode === 'verify') return t('modeVerify')
    if (mode === 'login') return t('modeLogin')
    return String(mode || '')
  }

  function translateError(error, t, policy = 5) {
    switch (error?.code) {
      case 'CONFIRMATION_REQUIRED': return t('errConfirmationRequired')
      case 'LEGACY_AUTOMATION_ACTIVE': return t('errLegacyActive')
      case 'RUN_IN_PROGRESS': return t('errRunInProgress')
      case 'PLUGIN_PAUSED': return t('errPluginPaused')
      case 'QUOTA_FULL': return t('errQuotaFull')
      case 'MODE_STALE': return t('errModeStale')
      case 'MODE_LOCKED': return t('errModeLocked')
      case 'MODE_REQUIRED': return t('errModeRequired')
      case 'AI_UNAVAILABLE':
      case 'AI_PLAN_FAILED':
      case 'AI_BRIDGE_FAILED':
        return safeMessage(error, t('errAiUnavailable'))
      case 'POLICY_CEILING': return fill(t('errPolicyCeiling'), { policy })
      case 'SETTINGS_INVALID': return t('errSettingsInvalid')
      case 'SETTINGS_STALE': return t('settingsStale')
      case 'SETUP_INVALID': return safeMessage(error, t('errSetupInvalid'))
      case 'SETUP_STALE': return t('setupStale')
      case 'SETUP_REQUIRED': return t('errSetupRequired')
      case 'INVALID_SCHEDULE_TIME': return t('errScheduleTime')
      case 'SCHEDULE_STALE': return t('errScheduleStale')
      case 'SCHEDULE_UNAVAILABLE': return t('errScheduleUnavailable')
      case 'SCHEDULE_UNSUPPORTED': return t('errScheduleUnsupported')
      case 'SCHEDULE_NOT_FOUND': return t('errScheduleStale')
      case 'QUEUE_INVALID': return t('errQueueInvalid')
      case 'QUEUE_LOCKED': return t('errQueueLocked')
      case 'QUEUE_RUN_NOT_FOUND': return t('errQueueRunNotFound')
      case 'QUEUE_INPUT_INVALID': return t('errQueueInputInvalid')
      case 'REPORT_NOT_FOUND': return t('errReportNotFound')
      case 'INTERNAL_ERROR': return t('errInternal')
      case 'NETWORK_ERROR': return t('errNetwork')
      case 'API_PROTOCOL': return t('errProtocol')
      case 'ENGINE_NOT_FOUND':
      case 'ENGINE_STATUS_FAILED':
      case 'ENGINE_CONFIG_UNREADABLE':
      case 'BRIDGE_UNAVAILABLE':
      case 'BRIDGE_PROTOCOL':
      case 'STATUS_TIMEOUT':
        return t('errEngineUnavailable')
      default: return safeMessage(error, t('errUnknown'))
    }
  }

  function localizedFieldMessage(field, t, hostMessage = '') {
    switch (field) {
      case 'keywords': return hostMessage.includes('100') ? t('validationKeywordsMax') : t('validationKeywords')
      case 'areas': return hostMessage.includes('100') ? t('validationAreasMax') : t('validationAreas')
      case 'areaSearchCenters': return t('validationCenter')
      case 'expectedSalary': return t('validationExpected')
      case 'minScore': return t('validationScore')
      case 'minListedSalary': return t('validationNonNegative')
      default: return t('errValidationField')
    }
  }

  async function apiRequest(path, options = {}) {
    const init = { method: options.method || 'GET', credentials: 'same-origin', headers: { ...CLIENT_HEADER } }
    if (options.body !== undefined) {
      init.headers['content-type'] = 'application/json'
      init.body = JSON.stringify(options.body)
    }
    let response
    try {
      response = await fetch(`${API_PREFIX}${path}`, init)
    } catch {
      const error = new Error('Ruang Kendali could not reach the Host.')
      error.code = 'NETWORK_ERROR'
      throw error
    }
    let data
    try {
      data = await response.json()
    } catch {
      const error = new Error('The Host returned an unreadable response.')
      error.code = 'API_PROTOCOL'
      throw error
    }
    if (!response.ok || data?.ok === false) {
      const error = new Error(data?.error?.message || `Ruang Kendali request failed (${response.status}).`)
      error.code = data?.error?.code || 'HTTP_ERROR'
      error.details = data?.error?.details
      throw error
    }
    return data
  }

  function cloneDraft(value) {
    return { ...value, keywords: [...value.keywords], areas: [...value.areas] }
  }

  function toDraft(settings) {
    return {
      keywords: Array.isArray(settings.keywords) ? [...settings.keywords] : [],
      areas: Array.isArray(settings.areas) ? [...settings.areas] : [],
      center: Array.isArray(settings.areaSearchCenters) ? String(settings.areaSearchCenters[0] ?? '') : '',
      expectedSalary: String(settings.expectedSalary ?? ''),
      minScore: String(settings.minScore ?? ''),
      minListedSalary: String(settings.minListedSalary ?? ''),
      maxPerDay: String(settings.maxPerDay ?? ''),
      minPerDay: String(settings.minPerDay ?? 0),
    }
  }

  function numeric(value) {
    const text = String(value ?? '').trim()
    if (text === '') return NaN
    const parsed = Number(text)
    return Number.isFinite(parsed) ? parsed : NaN
  }

  function normalizedDraft(draft) {
    return {
      keywords: draft.keywords.map(item => item.trim()).filter(Boolean),
      areas: draft.areas.map(item => item.trim()).filter(Boolean),
      areaSearchCenters: draft.center.trim() ? [draft.center.trim()] : [],
      expectedSalary: numeric(draft.expectedSalary),
      minScore: numeric(draft.minScore),
      minListedSalary: numeric(draft.minListedSalary),
      maxPerDay: numeric(draft.maxPerDay),
      minPerDay: numeric(draft.minPerDay),
    }
  }

  function changedDraftFields(draft, baseline) {
    const current = normalizedDraft(draft)
    const original = normalizedDraft(baseline)
    const patch = {}
    for (const key of Object.keys(current)) {
      if (JSON.stringify(current[key]) !== JSON.stringify(original[key])) patch[key] = current[key]
    }
    return patch
  }

  function validateDraft(draft, policy, t) {
    const errors = []
    const add = (field, message) => errors.push({ field, message })
    if (!draft.keywords.length) add('keywords', t('validationKeywords'))
    else if (draft.keywords.length > 100) add('keywords', t('validationKeywordsMax'))
    if (!draft.areas.length) add('areas', t('validationAreas'))
    else if (draft.areas.length > 100) add('areas', t('validationAreasMax'))
    if (!draft.center.trim()) add('areaSearchCenters', t('validationCenter'))
    const expected = numeric(draft.expectedSalary)
    if (!Number.isInteger(expected) || expected < 1 || expected > 1_000_000_000_000) add('expectedSalary', t('validationExpected'))
    const score = numeric(draft.minScore)
    if (!Number.isInteger(score) || score < 0 || score > 10) add('minScore', t('validationScore'))
    const listed = numeric(draft.minListedSalary)
    if (!Number.isInteger(listed) || listed < 0 || listed > 1_000_000_000_000) add('minListedSalary', t('validationNonNegative'))
    const max = numeric(draft.maxPerDay)
    if (!Number.isInteger(max) || max < 0 || max > policy) add('maxPerDay', fill(t('validationMax'), { policy }))
    const min = numeric(draft.minPerDay)
    if (!Number.isInteger(min) || min < 0 || (Number.isInteger(max) && min > max)) add('minPerDay', fill(t('validationMin'), { max: Number.isInteger(max) ? max : policy }))
    return errors
  }

  function FieldError({ id, error }) {
    if (!error) return null
    return React.createElement('p', { className: 'jlm-error-text', id: `${id}-error`, role: 'alert' }, error)
  }

  function TagEditor({ t, id, label, hint, values, onChange, addLabel, inputLabel, removeTemplate, error, disabled }) {
    const [input, setInput] = React.useState('')
    const labelId = `${id}-label`
    const hintId = `${id}-hint`
    const add = () => {
      const value = input.trim()
      if (!value || disabled) return
      if (!values.some(item => item.toLocaleLowerCase() === value.toLocaleLowerCase())) onChange([...values, value])
      setInput('')
    }
    return React.createElement('div', { className: 'jlm-field jlm-field--wide', id, tabIndex: -1 },
      React.createElement('span', { className: 'jlm-label', id: labelId }, label),
      React.createElement('p', { className: 'jlm-hint', id: hintId }, hint),
      React.createElement('div', {
        className: 'jlm-chips', role: 'group', 'aria-labelledby': labelId,
        'aria-describedby': `${hintId}${error ? ` ${id}-error` : ''}`, 'aria-invalid': error ? 'true' : undefined,
      }, values.map(value => React.createElement('span', { className: 'jlm-chip', key: value },
        React.createElement('span', null, value),
        React.createElement('button', {
          type: 'button', className: 'jlm-chip-remove', disabled,
          'aria-label': fill(removeTemplate, { value }), onClick: () => onChange(values.filter(item => item !== value)),
        }, React.createElement(Glyph, { name: 'close', size: 13 }))))),
      React.createElement('div', { className: 'jlm-chip-add' },
        React.createElement('input', {
          className: 'jlm-input', type: 'text', value: input, placeholder: inputLabel,
          'aria-label': inputLabel, disabled, onChange: event => setInput(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); add() } },
        }),
        React.createElement(Button, { variant: 'secondary', className: 'jlm-btn--small', icon: 'plus', onClick: add, disabled: disabled || !input.trim() }, addLabel)),
      React.createElement(FieldError, { id, error }))
  }

  function TextField({ t, id, label, hint, value, onChange, error, disabled, type = 'text', min, max, step, short = false, wide = false }) {
    const hintId = `${id}-hint`
    return React.createElement('div', { className: `jlm-field${wide ? ' jlm-field--wide' : ''}` },
      React.createElement('label', { className: 'jlm-label', htmlFor: id }, label),
      React.createElement('p', { className: 'jlm-hint', id: hintId }, hint),
      React.createElement('input', {
        className: `jlm-input${short ? ' jlm-input--short' : ''}`, id, name: id, type, value, min, max, step, disabled, inputMode: 'numeric',
        'aria-invalid': error ? 'true' : undefined, 'aria-describedby': `${hintId}${error ? ` ${id}-error` : ''}`,
        onChange: event => onChange(event.target.value),
      }),
      React.createElement(FieldError, { id, error }))
  }

  function FieldGroupHeading({ title, description }) {
    return React.createElement('div', { className: 'jlm-field jlm-field--wide jlm-group-heading' },
      React.createElement('h3', null, title),
      React.createElement('p', null, description))
  }

  function LimitsGuide({ t }) {
    return React.createElement('details', { className: 'jlm-guide' },
      React.createElement('summary', null, t('guideLimitsSummary')),
      React.createElement('div', { className: 'jlm-guide-body' },
        React.createElement('div', { className: 'jlm-guide-grid' },
          React.createElement('div', { className: 'jlm-guide-item' },
            React.createElement('span', { className: 'jlm-guide-icon' }, React.createElement(Glyph, { name: 'shield', size: 16 })),
            React.createElement('div', null,
              React.createElement('h4', null, t('limitsGuideMaxTitle')),
              React.createElement('p', null, t('limitsGuideMaxBody')))),
          React.createElement('div', { className: 'jlm-guide-item' },
            React.createElement('span', { className: 'jlm-guide-icon' }, React.createElement(Glyph, { name: 'clock', size: 16 })),
            React.createElement('div', null,
              React.createElement('h4', null, t('limitsGuideMinTitle')),
              React.createElement('p', null, t('limitsGuideMinBody'))))),
        React.createElement('p', { className: 'jlm-guide-example' }, t('limitsGuideExample'))))
  }

  function MatchScoreGuide({ t }) {
    return React.createElement('details', { className: 'jlm-guide' },
      React.createElement('summary', null, t('guideScoreSummary')),
      React.createElement('div', { className: 'jlm-guide-body' },
        React.createElement('p', { className: 'jlm-guide-intro' }, t('scoreGuideTitle')),
        React.createElement('div', { className: 'jlm-guide-grid' },
          React.createElement('div', { className: 'jlm-guide-item' },
            React.createElement('span', { className: 'jlm-guide-icon' }, React.createElement(Glyph, { name: 'shield', size: 16 })),
            React.createElement('div', null,
              React.createElement('h4', null, t('scoreGuideZeroTitle')),
              React.createElement('p', null, t('scoreGuideZeroBody')))),
          React.createElement('div', { className: 'jlm-guide-item' },
            React.createElement('span', { className: 'jlm-guide-icon' }, React.createElement(Glyph, { name: 'check', size: 16 })),
            React.createElement('div', null,
              React.createElement('h4', null, t('scoreGuideFiveTitle')),
              React.createElement('p', null, t('scoreGuideFiveBody')))),
          React.createElement('div', { className: 'jlm-guide-item' },
            React.createElement('span', { className: 'jlm-guide-icon' }, React.createElement(Glyph, { name: 'alert', size: 16 })),
            React.createElement('div', null,
              React.createElement('h4', null, t('scoreGuideTenTitle')),
              React.createElement('p', null, t('scoreGuideTenBody'))))),
        React.createElement('p', { className: 'jlm-guide-example' }, t('scoreGuideNote'))))
  }

  function StepperField({ t, id, label, hint, value, onChange, min, max, error, disabled }) {
    const hintId = `${id}-hint`
    const current = numeric(value)
    const step = delta => {
      const base = Number.isFinite(current) ? current : min
      onChange(String(Math.min(max, Math.max(min, base + delta))))
    }
    return React.createElement('div', { className: 'jlm-field' },
      React.createElement('label', { className: 'jlm-label', htmlFor: id }, label),
      React.createElement('p', { className: 'jlm-hint', id: hintId }, hint),
      React.createElement('div', { className: 'jlm-stepper', 'data-invalid': error ? 'true' : undefined },
        React.createElement('button', {
          type: 'button', className: 'jlm-step', 'aria-label': fill(t('decrease'), { field: label }), disabled: disabled || (Number.isFinite(current) && current <= min), onClick: () => step(-1),
        }, React.createElement(Glyph, { name: 'minus', size: 15 })),
        React.createElement('input', {
          className: 'jlm-step-input', id, name: id, type: 'number', min, max, step: 1, value, disabled,
          'aria-invalid': error ? 'true' : undefined, 'aria-describedby': `${hintId}${error ? ` ${id}-error` : ''}`,
          onChange: event => onChange(event.target.value),
        }),
        React.createElement('button', {
          type: 'button', className: 'jlm-step', 'aria-label': fill(t('increase'), { field: label }), disabled: disabled || (Number.isFinite(current) && current >= max), onClick: () => step(1),
        }, React.createElement(Glyph, { name: 'plus', size: 15 }))),
      React.createElement(FieldError, { id, error }))
  }

  function Modal({ t, title, description, children, onClose, onConfirm, confirmLabel, busy, busyLabel }) {
    const ref = React.useRef(null)
    const closeRef = React.useRef(onClose)
    const busyRef = React.useRef(busy)
    closeRef.current = onClose
    busyRef.current = busy
    React.useEffect(() => {
      const previous = document.activeElement
      const node = ref.current
      const focusables = () => Array.from(node.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(el => !el.hasAttribute('hidden'))
      const first = node.querySelector('[data-autofocus]') || focusables()[0]
      first?.focus?.()
      const onKey = event => {
        if (event.key === 'Escape') {
          if (!busyRef.current) { event.preventDefault(); closeRef.current?.() }
          return
        }
        if (event.key !== 'Tab') return
        const items = focusables()
        if (!items.length) { event.preventDefault(); return }
        const start = items[0], end = items[items.length - 1]
        if (event.shiftKey && (document.activeElement === start || document.activeElement === node)) { event.preventDefault(); end.focus() }
        else if (!event.shiftKey && document.activeElement === end) { event.preventDefault(); start.focus() }
      }
      document.addEventListener('keydown', onKey, true)
      return () => {
        document.removeEventListener('keydown', onKey, true)
        if (previous && typeof previous.focus === 'function' && previous.isConnected && !previous.disabled && previous.getAttribute?.('aria-disabled') !== 'true') previous.focus()
      }
    }, [])
    return React.createElement('div', { className: 'jlm-dialog-scrim', onMouseDown: event => { if (event.target === event.currentTarget && !busy) onClose() } },
      React.createElement('div', { className: 'jlm-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'jlm-dialog-title', 'aria-describedby': 'jlm-dialog-desc', ref },
        React.createElement('h2', { id: 'jlm-dialog-title' }, title),
        React.createElement('p', { id: 'jlm-dialog-desc' }, description),
        children,
        React.createElement('div', { className: 'jlm-dialog-actions' },
          React.createElement(Button, { variant: 'secondary', onClick: onClose, disabled: busy, 'data-autofocus': true }, t('cancel')),
          React.createElement(Button, { variant: 'primary', onClick: onConfirm, busy: busy, disabled: busy }, busy ? busyLabel : confirmLabel))))
  }

  function SettingsEditor({ t, title, description, error, dirty, busy, onReview, onDiscard, children }) {
    const errorRef = React.useRef(null)
    const headingRef = React.useRef(null)
    React.useEffect(() => { if (error) errorRef.current?.focus?.() }, [error])
    const disabled = busy === 'plan' || busy === 'applySettings'
    const discard = () => {
      onDiscard()
      requestAnimationFrame(() => headingRef.current?.focus?.())
    }
    return React.createElement('form', { className: 'jlm-card jlm-form', noValidate: true, onSubmit: event => { event.preventDefault(); if (!disabled) onReview() } },
      React.createElement('div', { className: 'jlm-card-head' },
        React.createElement('div', null, React.createElement('h2', { className: 'jlm-form-title', tabIndex: -1, ref: headingRef }, title), React.createElement('p', { className: 'jlm-card-desc' }, description))),
      error ? React.createElement('div', { className: 'jlm-validation' },
        React.createElement(Alert, { kind: 'error', alertRef: errorRef, title: error.message },
          error.errors?.length ? React.createElement('ul', null, error.errors.map((item, index) => React.createElement('li', { key: index },
            React.createElement('a', { className: 'jlm-link', href: `#jlm-field-${item.field}` }, `${fieldName(item.field, t)}: ${item.message}`)))) : null)) : null,
      React.createElement('fieldset', { className: 'jlm-fieldset', disabled },
        React.createElement('div', { className: 'jlm-fields' }, ...children)),
      React.createElement('div', { className: 'jlm-form-actions' },
        React.createElement('p', { className: 'jlm-draft-state' }, dirty ? React.createElement('span', { className: 'jlm-dirty-dot', 'aria-hidden': 'true' }) : null, dirty ? t('draftDirty') : t('draftClean')),
        React.createElement('div', { className: 'jlm-form-buttons' },
          React.createElement(Button, { variant: 'ghost', onClick: discard, disabled: !dirty || Boolean(busy) }, t('discard')),
          React.createElement(Button, { variant: 'primary', type: 'submit', icon: 'check', busy: busy === 'plan', disabled: !dirty || Boolean(busy) }, busy === 'plan' ? t('checking') : t('review')))))
  }

  function fieldName(field, t) {
    return {
      keywords: t('fieldKeywords'), areas: t('fieldAreas'), areaSearchCenters: t('fieldCenter'),
      expectedSalary: t('fieldExpected'), minScore: t('fieldMinScore'), minListedSalary: t('fieldMinListed'),
      maxPerDay: t('fieldMax'), minPerDay: t('fieldMin'),
    }[field] || field
  }

  function formatChangeValue(value, t) {
    if (Array.isArray(value)) return value.length ? value.join(', ') : t('emptyList')
    if (value === null || value === undefined || value === '') return '—'
    return typeof value === 'number' ? formatNumber(value) : String(value)
  }

  function ScheduleCard({ t, schedule, scheduleInfo, pluginActive, mode, onChanged }) {
    const [data, setData] = React.useState(null)
    const [time, setTime] = React.useState('05:00')
    const [loading, setLoading] = React.useState(true)
    const [busy, setBusy] = React.useState(null)
    const [error, setError] = React.useState(null)
    const [notice, setNotice] = React.useState(null)
    const [dialog, setDialog] = React.useState(null)
    const [resumeDialog, setResumeDialog] = React.useState(false)
    const alive = React.useRef(true)
    const load = React.useCallback(async () => {
      setLoading(true); setError(null)
      try {
        const result = await apiRequest('/schedule')
        if (!alive.current) return
        setData(result)
        setTime(result.schedule?.time || result.defaultTime || '05:00')
      } catch (cause) {
        if (alive.current) setError(translateError(cause, t))
      } finally { if (alive.current) setLoading(false) }
    }, [t])
    React.useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [load])
    // Status halaman diperbarui setelah resume/mode/aktivasi; muat ulang
    // jadwal hanya bila identitas atau waktunya berubah agar input tidak terus-menerus di-reset.
    const scheduleKey = schedule ? `${schedule.id || ''}|${schedule.updatedAt || ''}|${schedule.status || ''}|${schedule.time || ''}` : 'none'
    React.useEffect(() => { if (data !== null) { load() } }, [scheduleKey])
    React.useEffect(() => { if (data?.schedule?.time && !dialog) setTime(data.schedule.time) }, [data?.schedule?.time, dialog])
    const current = data?.schedule ?? schedule ?? null
    const info = data ?? scheduleInfo ?? null
    const available = info?.available !== false
    const defaultTime = info?.defaultTime || '05:00'
    const pausedInDsh = Boolean(current && current.status !== 'active')
    const activeSchedule = Boolean(current && current.status === 'active')
    async function review() {
      if (!time || busy) return
      setBusy('plan'); setError(null); setNotice(null)
      try {
        const result = await apiRequest('/schedule/plan', { method: 'POST', body: { time } })
        if (!result.changed) { setNotice({ kind: 'info', message: t('scheduleUnchanged') }); return }
        setDialog(result)
      } catch (cause) {
        setError(translateError(cause, t))
      } finally { if (alive.current) setBusy(null) }
    }
    async function save() {
      if (!dialog || busy) return
      setBusy('apply'); setError(null); setNotice(null)
      try {
        const result = await apiRequest('/schedule/apply', { method: 'POST', body: { time: dialog.time, confirm: true, expectedUpdatedAt: dialog.expectedUpdatedAt } })
        setDialog(null)
        setNotice({ kind: 'success', message: result.applied === false ? t('scheduleUnchanged') : t('scheduleSaved') })
        await load()
        onChanged?.()
      } catch (cause) {
        setDialog(null); setError(translateError(cause, t))
      } finally { if (alive.current) setBusy(null) }
    }
    async function resume() {
      if (busy) return
      setBusy('resume'); setError(null); setNotice(null)
      try {
        await apiRequest('/schedule/resume', { method: 'POST', body: { confirm: true } })
        setResumeDialog(false)
        setNotice({ kind: 'success', message: t('scheduleResumed') })
        await load()
        onChanged?.()
      } catch (cause) {
        setResumeDialog(false); setError(translateError(cause, t))
      } finally { if (alive.current) setBusy(null) }
    }
    const busyNow = Boolean(busy)
    const canReview = available && Boolean(time) && !busyNow && (!current || current.time !== time)
    const statusText = !available ? t('scheduleUnavailablePill')
      : !current ? t('scheduleMissing')
        : activeSchedule ? t('scheduleActive') : t('schedulePaused')
    const statusPill = React.createElement('span', { className: 'jlm-pill' },
      current ? React.createElement('span', { className: `jlm-dot ${activeSchedule ? 'jlm-dot--active' : 'jlm-dot--paused'}`, 'aria-hidden': 'true' }) : null,
      statusText)
    return React.createElement('section', { className: 'jlm-card' },
      React.createElement('div', { className: 'jlm-card-head' }, React.createElement('h2', { className: 'jlm-card-title' }, t('scheduleTitle')), statusPill),
      error ? React.createElement(Alert, { kind: 'error' }, error) : null,
      notice ? React.createElement(Alert, { kind: notice.kind }, notice.message) : null,
      loading && !data ? React.createElement('div', { className: 'jlm-loading', role: 'status' }, React.createElement(Spinner), t('loading')) : null,
      !available ? React.createElement(Alert, { kind: 'warn' }, info?.reason || t('scheduleUnavailable')) : null,
      available ? React.createElement(React.Fragment, null,
        data === null ? null : current ? React.createElement('dl', { className: 'jlm-kv' },
          React.createElement('div', null, React.createElement('dt', null, t('scheduleName')), React.createElement('dd', null, current.title)),
          current.time ? React.createElement('div', null, React.createElement('dt', null, t('scheduleWhenLabel')), React.createElement('dd', null, fill(t('scheduleEveryday'), { time: current.time }))) : null,
          activeSchedule && (current.scheduledAtLocal || current.scheduledAt) ? React.createElement('div', null, React.createElement('dt', null, t('scheduleNext')), React.createElement('dd', null, formatLocalTime(current.scheduledAtLocal || current.scheduledAt))) : null)
          : React.createElement(Alert, { kind: 'warn', title: t('scheduleMissingTitle') }, fill(t('scheduleMissingDesc'), { time: defaultTime })),
        current && activeSchedule ? React.createElement('p', { className: 'jlm-hint', style: { marginTop: '12px' } }, t('scheduleRunNote')) : null,
        !pluginActive ? React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Alert, { kind: 'info' }, t('schedulePluginPausedNote'))) : null,
        pluginActive && !mode ? React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Alert, { kind: 'warn' }, t('scheduleModeNote'))) : null,
        current && pausedInDsh ? React.createElement(React.Fragment, null,
          React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Alert, { kind: 'warn', title: t('schedulePausedTitle') }, t('schedulePausedNote'))),
          React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Button, { variant: 'primary', icon: 'play', disabled: busyNow, onClick: () => setResumeDialog(true) }, t('scheduleResumeButton')))) : null,
        React.createElement('div', { className: 'jlm-field', style: { marginTop: '16px' } },
          React.createElement('label', { className: 'jlm-label', htmlFor: 'jlm-schedule-time' }, t('scheduleTimeLabel')),
          React.createElement('p', { className: 'jlm-hint', id: 'jlm-schedule-hint' }, t('scheduleTimeHint')),
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
            React.createElement('input', { id: 'jlm-schedule-time', name: 'jlm-schedule-time', className: 'jlm-input jlm-input--short', type: 'time', step: 60, value: time, disabled: busyNow, 'aria-describedby': 'jlm-schedule-hint', onChange: event => { setNotice(null); setError(null); setTime(event.target.value) } }),
            React.createElement(Button, { variant: 'primary', icon: current ? 'clock' : 'plus', busy: busy === 'plan', disabled: !canReview, onClick: review }, current ? t('scheduleReview') : t('scheduleCreate'))))) : null,
      dialog ? React.createElement(Modal, { t, title: t('scheduleConfirmTitle'), description: dialog.installed ? t('scheduleConfirmDesc') : t('scheduleConfirmCreate'), onClose: () => { if (!busy) setDialog(null) }, onConfirm: save, confirmLabel: t('scheduleSave'), busy: busy === 'apply', busyLabel: t('scheduleBusy') },
        dialog.installed ? React.createElement('p', { className: 'jlm-dialog-note' }, fill(t('scheduleConfirmUpdate'), { before: dialog.before?.time || '—', after: dialog.time })) : React.createElement('p', { className: 'jlm-dialog-note' }, `${t('scheduleTimeLabel')}: ${dialog.time} WIB`)) : null,
      resumeDialog ? React.createElement(Modal, {
        t, title: t('scheduleResumeTitle'), description: fill(t('scheduleResumeDesc'), { time: current?.time || defaultTime }),
        onClose: () => { if (!busy) setResumeDialog(false) }, onConfirm: resume,
        confirmLabel: t('scheduleResumeConfirm'), busy: busy === 'resume', busyLabel: t('scheduleResuming'),
      }) : null)
  }

  function RunChooser({ t, status, modeBusy, runBusy, onSelectMode, onRun }) {
    const h = React.createElement
    const runMode = status?.plugin?.runMode
    const currentMode = runMode?.mode ?? null
    const locked = Boolean(runMode?.locked && currentMode)
    const paused = Boolean(status?.plugin?.state?.paused)
    const active = status?.plugin?.activeRun
    const remaining = Math.max(0, status?.effectiveQuota?.remaining ?? 0)
    const modes = [
      { key: 'search', apiMode: 'preview', title: t('runOnlySearchTitle'), desc: t('runOnlySearchDesc'), icon: 'search' },
      { key: 'review', apiMode: 'dry_run', title: t('runReviewTitle'), desc: t('runReviewDesc'), icon: 'eye' },
      { key: 'apply', apiMode: 'apply', title: t('runApplyTitle'), desc: fill(t('runApplyDesc'), { remaining: formatNumber(remaining) }), icon: 'send' },
    ]
    const current = modes.find(item => item.apiMode === currentMode) ?? null
    const choice = current?.key ?? null
    const startLabel = choice === 'search' ? t('runStartSearch') : choice === 'review' ? t('runStartReview') : choice === 'apply' ? t('runStartApply') : t('runStart')
    const progress = runBusy === 'search' ? t('runProgressSearch') : runBusy === 'review' ? t('runProgressReview') : runBusy === 'apply' ? t('runProgressApply') : ''
    const applyBlocked = choice === 'apply' && remaining <= 0
    const canSelect = !modeBusy && !runBusy && !active
    const disabled = !locked || paused || Boolean(active) || Boolean(runBusy) || Boolean(modeBusy) || applyBlocked
    const hint = !locked ? t('runNoModeNote') : modeBusy ? t('runModeSaving') : paused ? t('runPausedNote') : active || runBusy ? t('runActiveNote') : applyBlocked ? t('quotaRemainingZero') : t('runReadyHint')
    return h('section', { className: 'jlm-card jlm-card--wide jlm-run-card', 'aria-labelledby': 'jlm-run-title' },
      h('div', { className: 'jlm-card-head' },
        h('div', { className: 'jlm-run-copy' },
          h('h2', { id: 'jlm-run-title', className: 'jlm-card-title' }, t('runTitle')),
          h('p', { className: 'jlm-card-desc' }, t('runDesc'))),
        h('span', { className: `jlm-lock-badge${locked ? '' : ' jlm-lock-badge--unset'}` },
          locked ? h(Glyph, { name: 'lock', size: 12 }) : null,
          locked ? t('runLockedBadge') : t('runUnsetBadge'))),
      h('fieldset', { className: 'jlm-mode-set' },
        h('legend', { className: 'jlm-sr-only' }, t('runModeLegend')),
        h('div', { className: 'jlm-mode-grid' }, modes.map(item => h('label', {
          key: item.key, className: 'jlm-mode-option', 'data-checked': choice === item.key ? 'true' : 'false',
        },
          h('input', {
            type: 'radio', className: 'jlm-mode-radio', name: 'jlm-run-mode', value: item.key,
            checked: choice === item.key, disabled: !canSelect, onChange: () => onSelectMode(item.key),
          }),
          h('span', { className: 'jlm-mode-mark', 'aria-hidden': 'true' }, h(Glyph, { name: item.icon, size: 18 })),
          h('span', { className: 'jlm-mode-copy' },
            h('span', { className: 'jlm-mode-name' }, item.title),
            h('span', { className: 'jlm-mode-desc' }, item.desc)),
          h('span', { className: 'jlm-mode-check', 'aria-hidden': 'true' }, h(Glyph, { name: 'check', size: 12 })))))),
      runBusy
        ? h('div', { className: 'jlm-run-progress', role: 'status' }, h(Spinner), h('div', null, h('strong', null, progress), t('runProgressHint')))
        : h('div', { className: 'jlm-run-actions' },
          h(Button, {
            variant: 'primary', icon: choice === 'search' ? 'search' : choice === 'review' ? 'eye' : choice === 'apply' ? 'send' : 'play',
            className: 'jlm-btn--run', disabled, onClick: onRun,
          }, startLabel),
          h('p', { className: 'jlm-run-hint' }, hint)))
  }

  function OverviewTab({ t, status, busy, runBusy, modeBusy, onReviewActivation, onPause, onSelectMode, onRun, onViewReports, onScheduleChanged, onLogin }) {
    const { plugin, engine, effectiveQuota, policy, ui } = status
    const paused = plugin.state.paused
    const active = plugin.activeRun
    const legacy = engine.legacy
    const embedded = engine.engine?.embedded === true
    const quota = effectiveQuota
    const max = Math.max(0, quota.maxPerDay ?? 0)
    const configuredMax = Math.max(0, quota.configuredMaxPerDay ?? max)
    const sent = Math.max(0, quota.sentToday ?? 0)
    const pct = max > 0 ? Math.min(100, (quota.sentToday / max) * 100) : 0
    const targetPct = max > 0 && quota.targetMinPerDay > 0 ? Math.min(100, (quota.targetMinPerDay / max) * 100) : null
    const quotaUnitText = max === 0 ? t('quotaUnitZero') : fill(t('quotaUnit'), { max: formatNumber(max) })
    const remainingText = quota.remaining === 0 ? t('quotaRemainingZero') : fill(t('remaining'), { value: formatNumber(quota.remaining) })
    const targetText = quota.targetMinPerDay <= 0 ? t('noMin')
      : quota.targetReached ? fill(t('targetReachedDynamic'), { sent: formatNumber(sent), target: formatNumber(quota.targetMinPerDay) })
        : fill(t('targetShortDynamic'), { target: formatNumber(quota.targetMinPerDay), sent: formatNumber(sent), shortfall: formatNumber(quota.shortfall) })
    const quotaLimitText = configuredMax !== max
      ? fill(t('quotaEffective'), { effective: formatNumber(max), configured: formatNumber(configuredMax) })
      : fill(t('quotaConfigured'), { value: formatNumber(configuredMax) })
    const legacyRows = [
      [t('legacyState'), legacy.paused ? t('legacyPaused') : t('legacyNotPaused'), legacy.paused ? 'check' : 'alert'],
      [t('legacyTask'), legacy.task.exists ? (legacy.task.enabled ? t('legacyEnabled') : t('legacyDisabled')) : t('legacyMissing'), legacy.task.exists && !legacy.task.enabled ? 'check' : 'alert'],
      [t('legacyBots'), legacy.runningPids.length ? legacy.runningPids.join(', ') : t('none'), legacy.runningPids.length ? 'alert' : 'check'],
    ]
    const reports = engine.reports || []
    const latestReport = reports[0]
    const latestDate = latestReport ? (/(\d{4}-\d{2}-\d{2})/.exec(latestReport.name) || [])[1] : null
    const latestFiles = latestDate ? reports.filter(item => item.name.includes(latestDate)) : []
    const schedule = ui?.schedule
    const scheduleInfo = ui?.scheduleInfo ?? null
    return React.createElement('div', { className: 'jlm-grid', role: 'tabpanel', id: 'jlm-panel-overview', 'aria-labelledby': 'jlm-tab-overview' },
      React.createElement('section', { className: 'jlm-card jlm-card--wide' },
        React.createElement('div', { className: 'jlm-hero' },
          React.createElement('div', { className: 'jlm-state' },
            React.createElement('div', { className: 'jlm-state-icon' }, React.createElement(Glyph, { name: paused ? 'pause' : 'shield', size: 22 })),
            React.createElement('div', null,
              React.createElement('h2', { className: 'jlm-state-title' }, paused ? t('gatePausedTitle') : t('gateActiveTitle')),
              React.createElement('p', { className: 'jlm-state-desc' }, paused ? t('gatePausedDesc') : t('gateActiveDesc')),
              paused && plugin.state.reason ? React.createElement('p', { className: 'jlm-state-desc', style: { marginTop: '6px' } }, plugin.state.reason) : null)),
          React.createElement('div', { className: 'jlm-state-actions' },
            paused ? React.createElement(Button, {
              variant: 'primary', icon: 'play', onClick: onReviewActivation, disabled: Boolean(active) || !legacy.quiescent || Boolean(busy),
              title: !legacy.quiescent ? t('resumeLegacyBlock') : undefined,
            }, t('reviewActivation')) : React.createElement(Button, { variant: 'secondary', icon: 'pause', onClick: onPause, disabled: Boolean(busy) }, t('pauseNow')))),
        active ? React.createElement('div', { style: { marginTop: '16px', marginBottom: '0' } },
          React.createElement(Alert, { kind: 'warn', title: fill(t('activeRun'), { mode: modeLabel(active.mode, t) }) },
            React.createElement('span', null, paused ? t('stopping') : t('activeRunDesc')))) : null),

      React.createElement(RunChooser, { t, status, modeBusy, runBusy, onSelectMode, onRun }),

      React.createElement(ScheduleCard, {
        t, schedule, scheduleInfo, pluginActive: !paused, mode: plugin.runMode?.mode ?? null, onChanged: onScheduleChanged,
      }),

      React.createElement('section', { className: 'jlm-card' },
        React.createElement('div', { className: 'jlm-card-head' }, React.createElement('h2', { className: 'jlm-card-title' }, t('todayQuota')), React.createElement('span', { className: 'jlm-report-date' }, engine.quota.date)),
        React.createElement('div', { className: 'jlm-quota-head' },
          React.createElement('p', { className: 'jlm-quota-number' }, formatNumber(sent), React.createElement('span', { className: 'jlm-quota-unit' }, quotaUnitText)),
          React.createElement('span', { className: 'jlm-report-date' }, remainingText)),
        React.createElement('div', {
          className: 'jlm-progress', role: 'progressbar', 'aria-label': t('todayQuota'), 'aria-valuemin': 0,
          'aria-valuemax': max, 'aria-valuenow': Math.min(sent, max), 'aria-valuetext': max === 0 ? `Pengiriman dihentikan; ${sent} lamaran tercatat terkirim hari ini` : `${sent} dari ${max} terkirim hari ini`,
        }, React.createElement('div', { className: 'jlm-progress-fill', style: { width: `${pct}%` } }), targetPct === null ? null : React.createElement('span', { className: 'jlm-progress-marker', style: { left: `${targetPct}%` }, 'aria-hidden': 'true' })),
        React.createElement('div', { className: 'jlm-quota-meta' },
          React.createElement('span', null, targetText),
          React.createElement('span', null, quotaLimitText)),
        quota.configuredMaxPerDay > policy.maxPerDay ? React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Alert, { kind: 'warn' }, fill(t('policyCapped'), { effective: quota.maxPerDay, configured: quota.configuredMaxPerDay }))) : null,
        quota.targetMinPerDay > 0 && !quota.targetReached ? React.createElement('div', { style: { marginTop: '12px' } }, React.createElement(Alert, { kind: 'warn' }, fill(t('shortfall'), { value: quota.shortfall }))) : null),

      embedded ? null : React.createElement('section', { className: 'jlm-card' },
        React.createElement('div', { className: 'jlm-card-head' }, React.createElement('h2', { className: 'jlm-card-title' }, t('legacyTitle'))),
        React.createElement('dl', { className: 'jlm-kv' }, legacyRows.map(([label, value, icon]) => React.createElement('div', { key: label },
          React.createElement('dt', null, label), React.createElement('dd', null, React.createElement('span', { className: 'jlm-inline' }, React.createElement('span', { style: { display: 'inline-flex' } }, React.createElement(Glyph, { name: icon, size: 14 })), value))))),
        React.createElement('div', { style: { marginTop: '14px' } }, React.createElement(Alert, { kind: legacy.quiescent ? 'success' : 'error' }, legacy.quiescent ? t('legacyQuiet') : t('legacyBusy')))),

      React.createElement('section', { className: 'jlm-card' },
        React.createElement('div', { className: 'jlm-card-head' }, React.createElement('h2', { className: 'jlm-card-title' }, t('loginTitle')), React.createElement(Glyph, { name: 'login', size: 18 })),
        React.createElement('p', { className: 'jlm-card-desc' }, t('loginDesc')),
        React.createElement('div', { style: { marginTop: '14px' } }, React.createElement(Button, {
          variant: 'secondary', icon: 'login', busy: busy === 'login',
          disabled: Boolean(busy) || Boolean(active) || !legacy.quiescent, onClick: onLogin,
          title: !legacy.quiescent ? t('loginBlocked') : undefined,
        }, busy === 'login' ? t('loginWaiting') : t('loginButton')))),

      React.createElement('section', { className: 'jlm-card' },
        React.createElement('div', { className: 'jlm-card-head' }, React.createElement('h2', { className: 'jlm-card-title' }, t('reportsTitle')), React.createElement(Glyph, { name: 'file', size: 18 })),
        latestDate ? React.createElement('div', null,
          React.createElement('p', { className: 'jlm-card-title' }, latestDate),
          React.createElement('p', { className: 'jlm-card-desc' }, fill(t('reportsDate'), { count: latestFiles.length, date: latestDate })),
          React.createElement('div', { style: { marginTop: '14px' } }, React.createElement(Button, { variant: 'secondary', icon: 'file', onClick: onViewReports }, t('viewReports')))) : React.createElement('p', { className: 'jlm-card-desc' }, t('reportsNone'))))
  }

  function reportBadgeModifier(status) {
    if (status === 'sent') return ' jlm-report-badge--sent'
    if (status === 'failed') return ' jlm-report-badge--failed'
    if (status === 'skipped') return ' jlm-report-badge--skipped'
    return ''
  }

  function queueOutcomeLabel(outcome, t) {
    if (outcome === 'sent') return t('queueOutcomeSent')
    if (outcome === 'dropped') return t('queueOutcomeDropped')
    if (outcome === 'expired') return t('queueOutcomeExpired')
    if (outcome === 'needs_check') return t('queueOutcomeNeedsCheck')
    return String(outcome || '')
  }

  function reviewBadge(item, entry, queued, t) {
    if (queued) return { text: t('queueBadgeQueued'), modifier: ' jlm-report-badge--queued' }
    if (item.status === 'sent' || entry?.code === 'already_sent') {
      return {
        text: item.status === 'sent' ? (item.status_label || t('queueBadgeSent')) : t('queueBadgeSent'),
        modifier: ' jlm-report-badge--sent',
      }
    }
    if (entry?.code === 'needs_check') return { text: t('queueBadgeNeedsCheck'), modifier: ' jlm-report-badge--skipped' }
    if (entry?.code === 'expired') return { text: t('queueBadgeExpired'), modifier: ' jlm-report-badge--skipped' }
    if (entry?.code === 'dropped') return { text: t('queueBadgeDropped'), modifier: ' jlm-report-badge--skipped' }
    return { text: t('queueBadgeNotQueued'), modifier: '' }
  }

  function ReportSummaryView({ t, summary, queueData, queueError, queueLoading, queueBusy, onAddQueue, onRemoveQueue }) {
    const h = React.createElement
    const counts = summary?.counts || {}
    const stats = [
      ['sent', 'reportStatSent', ' jlm-report-stat--sent'],
      ['recommended', 'reportStatRecommended', ''],
      ['review', 'reportStatReview', ''],
      ['rejected', 'reportStatRejected', ''],
    ]
    const sections = Array.isArray(summary?.sections) ? summary.sections : []
    const [queueOpen, setQueueOpen] = React.useState(false)
    const [confirmJobId, setConfirmJobId] = React.useState(null)
    React.useEffect(() => { setConfirmJobId(null) }, [summary?.date])
    const activeQueue = queueData?.queue || {}
    const activeItems = Array.isArray(activeQueue.items) ? activeQueue.items : []
    const activeCount = Number.isFinite(activeQueue.count) ? activeQueue.count : activeItems.length
    const historyItems = (Array.isArray(activeQueue.history) ? activeQueue.history : []).slice(0, 5)
    const eligibility = queueData?.eligibility && typeof queueData.eligibility === 'object' ? queueData.eligibility : null
    const busy = Boolean(queueBusy)
    const activeIds = new Set(activeItems.map(item => String(item?.job_id ?? '')).filter(Boolean))
    const isJobBusy = jobId => Boolean(queueBusy && Array.isArray(queueBusy.jobIds) && queueBusy.jobIds.includes(jobId))
    const jobLink = item => item.url
      ? h('a', { className: 'jlm-report-link', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, t('reportViewJob'))
      : null

    const queueBanner = h('section', {
      className: `jlm-queue-banner${activeCount > 0 ? '' : ' jlm-queue-banner--empty'}`,
      'aria-label': t('queueTitle'),
    },
      h('div', { className: 'jlm-queue-banner-head' },
        h('div', { className: 'jlm-queue-banner-copy' },
          h('div', { className: 'jlm-queue-banner-title-row' },
            h('h3', { className: 'jlm-queue-banner-title' }, t('queueTitle')),
            h('span', { className: 'jlm-queue-count' }, fill(t('queueCountActive'), { count: formatNumber(activeCount) }))),
          h('p', { className: 'jlm-queue-banner-desc' }, t('queueBannerDesc'))),
        h(Button, {
          variant: 'secondary', className: 'jlm-btn--small', icon: 'clock',
          'aria-expanded': queueOpen ? 'true' : 'false', 'aria-controls': 'jlm-queue-panel',
          onClick: () => setQueueOpen(open => !open),
        }, queueOpen ? t('queueHide') : t('queueShow'))),
      queueOpen ? h('div', { id: 'jlm-queue-panel', className: 'jlm-queue-panel' },
        queueLoading && activeItems.length === 0
          ? h('p', { className: 'jlm-queue-empty', role: 'status' }, t('loading'))
          : activeItems.length > 0
            ? h('ol', { className: 'jlm-queue-items' }, activeItems.map(item => {
              const jobId = String(item?.job_id ?? '')
              const removeBusy = isJobBusy(jobId) && (queueBusy?.type === 'remove' || queueBusy?.type === 'undo')
              return h('li', { className: 'jlm-queue-item', key: jobId || `${item?.title}-${item?.added_at}` },
                h('div', { className: 'jlm-queue-item-main' },
                  h('p', { className: 'jlm-queue-item-title' }, item?.title || '(judul tidak tersedia)'),
                  h('p', { className: 'jlm-queue-item-company' }, item?.company || '(perusahaan tidak tersedia)'),
                  h('p', { className: 'jlm-queue-item-meta' },
                    h('span', null, fill(t('queueItemScore'), { score: item?.score ?? 0 })),
                    item?.location ? h('span', null, item.location) : null,
                    item?.expires_at ? h('span', null, fill(t('queueItemExpires'), { time: formatLocalTime(item.expires_at) })) : null)),
                h(Button, {
                  variant: 'ghost', className: 'jlm-btn--small', busy: removeBusy, disabled: busy,
                  'aria-label': fill(t('queueItemCancelLabel'), { title: item?.title || jobId }),
                  onClick: () => onRemoveQueue([jobId]),
                }, t('queueItemCancel')))
            }))
            : h('p', { className: 'jlm-queue-empty' }, t('queueEmpty')),
        historyItems.length > 0 ? h('div', { className: 'jlm-queue-history' },
          h('p', { className: 'jlm-queue-history-title' }, t('queueRecentTitle')),
          h('ul', { className: 'jlm-queue-history-items' }, historyItems.map((entry, index) => h('li', {
            className: 'jlm-queue-history-item',
            key: `${entry?.job_id || 'history'}-${entry?.at || index}-${index}`,
          },
            h('span', { className: 'jlm-queue-history-copy' },
              entry?.title || entry?.job_id || '-',
              entry?.company ? h('span', { className: 'jlm-queue-history-company' }, ` · ${entry.company}`) : null),
            h('span', { className: `jlm-queue-history-outcome jlm-queue-outcome--${entry?.outcome || 'unknown'}` }, queueOutcomeLabel(entry?.outcome, t)))))) : null)
        : null)

    return h('div', { className: 'jlm-report-summary' },
      h('div', null,
        h('p', { className: 'jlm-report-updated' }, summary?.generated_label || ''),
        summary?.latest_run ? h('p', { className: 'jlm-report-updated' }, fill(t('reportLatestRun'), { mode: summary.latest_run.mode_label, time: summary.latest_run.time, status: summary.latest_run.status_label })) : null),
      h('div', { className: 'jlm-report-stats' }, stats.map(([key, labelKey, modifier]) => h('div', { className: `jlm-report-stat${modifier}`, key },
        h('strong', null, formatNumber(counts[key] ?? 0)),
        h('span', null, t(labelKey))))),
      h('div', { className: 'jlm-report-meta-line' },
        h('span', null, fill(t('reportStatUnique'), { count: formatNumber(counts.unique_cards ?? 0) })),
        h('span', null, fill(t('reportStatDetail'), { count: formatNumber(counts.detail_scanned ?? 0) }))),
      queueBanner,
      queueError ? h(Alert, { kind: 'warn', className: 'jlm-report-queue-alert' }, queueError) : null,
      h('div', { className: 'jlm-report-groups' }, sections.map(section => {
        const items = Array.isArray(section.items) ? section.items : []
        const isReview = section.key === 'review'
        const isRecommended = section.key === 'recommended'
        const bulkIds = isReview && eligibility ? items
          .map(item => String(item?.job_id ?? ''))
          .filter(jobId => {
            if (!jobId || activeIds.has(jobId)) return false
            const entry = eligibility[jobId]
            return Boolean(entry && entry.action === 'add' && entry.canBulk === true && !entry.queued)
          }) : []
        const bulkBusy = Boolean(queueBusy && queueBusy.type === 'bulk')
        const renderPlainItem = (item, jobId) => {
          const entry = eligibility ? eligibility[jobId] : undefined
          const carryover = isRecommended && entry?.carryover === true && (item.status === 'pending' || item.status === 'dry-run')
          return h('li', {
            className: `jlm-report-item${item.status === 'sent' ? ' jlm-report-item--sent' : ''}`,
            key: `${section.key}-${item.job_id || item.url || item.title}`,
          },
            h('div', { className: 'jlm-report-item-head' },
              h('div', { style: { minWidth: 0 } },
                h('h4', { className: 'jlm-report-item-title' }, item.title || '(judul tidak tersedia)'),
                h('p', { className: 'jlm-report-item-company' }, item.company || '(perusahaan tidak tersedia)')),
              h('span', { className: `jlm-report-badge${reportBadgeModifier(item.status)}` }, item.status_label || '-')),
            h('div', { className: 'jlm-report-facts' },
              h('span', null, h('strong', null, `${t('reportLabelSalary')}: `), item.salary || 'Tidak dicantumkan'),
              h('span', null, h('strong', null, `${t('reportLabelScore')}: `), item.score_display || `${item.score ?? 0}/10`)),
            carryover ? h('p', { className: 'jlm-queue-carryover' }, t('queueCarryover')) : null,
            h('p', { className: 'jlm-report-reason' }, h('strong', null, `${t('reportLabelReason')}: `), item.reason || '-'),
            jobLink(item))
        }
        const renderReviewItem = (item, jobId) => {
          const entry = eligibility ? eligibility[jobId] : undefined
          const queued = Boolean(entry?.queued) || activeIds.has(jobId)
          const badge = reviewBadge(item, entry, queued, t)
          const itemBusy = isJobBusy(jobId)
          const confirming = !queued && entry?.action === 'confirm_location' && confirmJobId === jobId
          const addBusy = itemBusy && queueBusy?.type === 'add'
          const cancelBusy = itemBusy && (queueBusy?.type === 'remove' || queueBusy?.type === 'undo')
          let control = null
          if (queued) {
            control = h(Button, {
              variant: 'ghost', className: 'jlm-btn--small', busy: cancelBusy, disabled: busy,
              onClick: () => onRemoveQueue([jobId]),
            }, t('queueItemCancel'))
          } else if (entry?.action === 'add') {
            control = h(Button, {
              variant: 'primary', className: 'jlm-btn--small jlm-queue-add', icon: 'plus',
              busy: addBusy, disabled: busy,
              onClick: () => onAddQueue({ jobIds: [jobId] }),
            }, t('queueAdd'))
          } else if (entry?.action === 'confirm_location' && !confirming) {
            control = h(Button, {
              variant: 'secondary', className: 'jlm-btn--small', disabled: busy,
              'aria-expanded': 'false', onClick: () => setConfirmJobId(jobId),
            }, t('queueConfirmLocation'))
          }
          return h('li', {
            className: `jlm-report-item jlm-report-item--review${queued ? ' jlm-report-item--queued' : ''}`,
            key: `review-${item.job_id || item.url || item.title}`,
          },
            h('div', { className: 'jlm-report-item-main' },
              h('h4', { className: 'jlm-report-item-title' }, item.title || '(judul tidak tersedia)'),
              h('p', { className: 'jlm-report-item-company' }, item.company || '(perusahaan tidak tersedia)'),
              h('div', { className: 'jlm-report-facts' },
                h('span', null, h('strong', null, `${t('reportLabelSalary')}: `), item.salary || 'Tidak dicantumkan'),
                h('span', null, h('strong', null, `${t('reportLabelScore')}: `), item.score_display || `${item.score ?? 0}/10`)),
              h('p', { className: 'jlm-report-reason' }, h('strong', null, `${t('reportLabelReason')}: `), item.reason || '-'),
              !queued && entry && entry.action !== 'add' ? h('p', { className: 'jlm-queue-reason' }, entry.label) : null),
            h('div', { className: 'jlm-report-item-side' },
              h('span', { className: `jlm-report-badge${badge.modifier}` }, badge.text),
              control,
              jobLink(item)),
            confirming ? h('div', { className: 'jlm-queue-confirm', role: 'group', 'aria-label': t('queueConfirmLocation') },
              h('p', { className: 'jlm-queue-confirm-text' }, entry.prompt || t('queueConfirmLocationPrompt')),
              h('div', { className: 'jlm-queue-confirm-actions' },
                h(Button, {
                  variant: 'primary', className: 'jlm-btn--small', busy: addBusy, disabled: busy,
                  onClick: () => { setConfirmJobId(null); onAddQueue({ jobIds: [jobId], confirmLocation: true }) },
                }, t('queueConfirmYes')),
                h(Button, {
                  variant: 'ghost', className: 'jlm-btn--small', disabled: busy,
                  onClick: () => setConfirmJobId(null),
                }, t('queueConfirmNo')))) : null)
        }
        return h('section', { className: 'jlm-report-group', key: section.key },
          h('div', { className: 'jlm-report-group-head' },
            h('div', { className: 'jlm-report-group-title' },
              h('h3', null, isReview ? t('queueReviewHeading') : section.title),
              h('span', { className: 'jlm-report-group-count' }, formatNumber(items.length))),
            isReview && bulkIds.length > 0 ? h(Button, {
              variant: 'secondary', className: 'jlm-btn--small jlm-report-bulk', icon: 'plus',
              busy: bulkBusy, disabled: busy,
              onClick: () => onAddQueue({ jobIds: bulkIds }),
            }, fill(t('queueBulkAdd'), { count: formatNumber(bulkIds.length) })) : null),
          items.length ? h('ol', { className: 'jlm-report-items' }, items.map(item => {
            const jobId = String(item?.job_id ?? '')
            return isReview ? renderReviewItem(item, jobId) : renderPlainItem(item, jobId)
          })) : h('p', { className: 'jlm-report-empty' }, section.empty || ''),
          section.key === 'near_miss' && summary.near_miss_total > items.length
            ? h('p', { className: 'jlm-report-near-more' }, fill(t('reportNearMissHidden'), { count: formatNumber(summary.near_miss_total - items.length) })) : null)
      })))
  }

  function ReportsTab({ t }) {
    const h = React.createElement
    const [data, setData] = React.useState(null)
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState(null)
    const [selectedDate, setSelectedDate] = React.useState(null)
    const [summary, setSummary] = React.useState(null)
    const [summaryLoading, setSummaryLoading] = React.useState(false)
    const [summaryError, setSummaryError] = React.useState(null)
    const [preview, setPreview] = React.useState(null)
    const [previewLoading, setPreviewLoading] = React.useState(false)
    const [openBusy, setOpenBusy] = React.useState(null)
    const [openNotice, setOpenNotice] = React.useState(null)
    const [queueData, setQueueData] = React.useState(null)
    const [queueLoading, setQueueLoading] = React.useState(false)
    const [queueError, setQueueError] = React.useState(null)
    const [queueBusy, setQueueBusy] = React.useState(null)
    const [toast, setToast] = React.useState(null)
    const alive = React.useRef(true)
    const queueSeq = React.useRef(0)
    const queueBusyRef = React.useRef(false)
    const toastTimer = React.useRef(null)
    const load = React.useCallback(async () => {
      setLoading(true); setError(null)
      try {
        const result = await apiRequest('/reports?limit=50')
        if (!alive.current) return
        setData(result)
        setSelectedDate(previous => previous && result.dates?.includes(previous) ? previous : (result.dates?.[0] ?? null))
      } catch (cause) {
        if (alive.current) setError(translateError(cause, t))
      } finally {
        if (alive.current) setLoading(false)
      }
    }, [t])
    React.useEffect(() => {
      alive.current = true
      load()
      return () => {
        alive.current = false
        if (toastTimer.current) clearTimeout(toastTimer.current)
      }
    }, [load])
    React.useEffect(() => {
      if (!selectedDate) { setSummary(null); setSummaryError(null); setSummaryLoading(false); return undefined }
      let cancelled = false
      setSummary(null); setSummaryError(null); setSummaryLoading(true); setPreview(null); setOpenNotice(null)
      apiRequest(`/reports/summary?date=${encodeURIComponent(selectedDate)}`)
        .then(result => { if (!cancelled) setSummary(result.summary) })
        .catch(cause => { if (!cancelled) setSummaryError(translateError(cause, t)) })
        .finally(() => { if (!cancelled) setSummaryLoading(false) })
      return () => { cancelled = true }
    }, [selectedDate, t])
    const summaryRunId = summary?.latest_run?.run_id || null
    const showToast = React.useCallback(next => {
      if (toastTimer.current) { clearTimeout(toastTimer.current); toastTimer.current = null }
      setToast(next)
      if (next && next.autoDismiss !== false) {
        toastTimer.current = setTimeout(() => {
          if (alive.current) setToast(null)
        }, 6000)
      }
    }, [])
    const refreshQueue = React.useCallback(async runId => {
      const seq = ++queueSeq.current
      setQueueLoading(true)
      try {
        const query = runId ? `?runId=${encodeURIComponent(runId)}` : ''
        const result = await apiRequest(`/queue${query}`)
        if (!alive.current || seq !== queueSeq.current) return null
        setQueueData(result)
        setQueueError(null)
        return result
      } catch (cause) {
        if (!alive.current || seq !== queueSeq.current) return null
        setQueueError(translateError(cause, t))
        if (runId && cause?.code === 'QUEUE_RUN_NOT_FOUND') {
          try {
            const base = await apiRequest('/queue')
            if (alive.current && seq === queueSeq.current) setQueueData(base)
          } catch { /* alert antrean tetap tampil; laporan tetap dapat dipakai */ }
        }
        return null
      } finally {
        if (alive.current && seq === queueSeq.current) setQueueLoading(false)
      }
    }, [t])
    React.useEffect(() => {
      const activeRunId = summary && summary.date === selectedDate ? summaryRunId : null
      refreshQueue(activeRunId)
    }, [summary, selectedDate, summaryRunId, refreshQueue])
    const addToQueueAction = React.useCallback(async ({ jobIds, confirmLocation = false } = {}) => {
      if (queueBusyRef.current) return
      const ids = Array.isArray(jobIds) ? jobIds.filter(id => typeof id === 'string' && id) : []
      if (ids.length === 0) return
      if (!summaryRunId) {
        showToast({ kind: 'error', message: t('errQueueRunUnavailable') })
        return
      }
      queueBusyRef.current = true
      setQueueBusy({ type: ids.length > 1 ? 'bulk' : 'add', jobIds: ids })
      try {
        const body = { runId: summaryRunId, jobIds: ids }
        if (confirmLocation === true) body.confirmLocation = true
        const result = await apiRequest('/queue/add', { method: 'POST', body })
        if (!alive.current) return
        if (result?.queue) {
          setQueueData({
            ok: true, action: 'queue', runId: summaryRunId,
            queue: result.queue, eligibility: result.eligibility, count: result.count,
          })
        }
        const added = Array.isArray(result?.added) ? result.added : []
        const skipped = Array.isArray(result?.skipped) ? result.skipped : []
        if (added.length > 0 && skipped.length > 0) {
          showToast({
            kind: 'warn', autoDismiss: false, dismissible: true, undoIds: added,
            message: fill(t('queueAddedPartialToast'), { added: formatNumber(added.length), skipped: formatNumber(skipped.length) }),
          })
        } else if (added.length > 0) {
          showToast({
            kind: 'success', autoDismiss: false, dismissible: true, undoIds: added,
            message: fill(t('queueAddedToast'), { count: formatNumber(added.length) }),
          })
        } else if (skipped.length === 1 && skipped[0]?.label) {
          showToast({ kind: 'info', message: String(skipped[0].label) })
        } else if (skipped.length > 1) {
          showToast({ kind: 'info', message: fill(t('queueAddedPartialToast'), { added: formatNumber(0), skipped: formatNumber(skipped.length) }) })
        } else {
          showToast({ kind: 'info', message: t('queueAddedNoneToast') })
        }
        await refreshQueue(summaryRunId)
      } catch (cause) {
        if (alive.current) showToast({ kind: 'error', message: translateError(cause, t) })
      } finally {
        queueBusyRef.current = false
        if (alive.current) setQueueBusy(null)
      }
    }, [summaryRunId, refreshQueue, showToast, t])
    const removeFromQueueAction = React.useCallback(async (jobIds, options = {}) => {
      if (queueBusyRef.current) return
      const ids = Array.isArray(jobIds) ? jobIds.filter(id => typeof id === 'string' && id) : []
      if (ids.length === 0) return
      const undo = options?.undo === true
      queueBusyRef.current = true
      setQueueBusy({ type: undo ? 'undo' : 'remove', jobIds: ids })
      try {
        const result = await apiRequest('/queue/remove', { method: 'POST', body: { jobIds: ids } })
        if (!alive.current) return
        if (result?.queue) {
          setQueueData(previous => ({
            ...(previous || { ok: true, action: 'queue' }),
            action: 'queue', runId: summaryRunId, queue: result.queue, count: result.count,
          }))
        }
        showToast({ kind: 'info', message: undo ? t('queueUndoDone') : t('queueRemovedToast') })
        await refreshQueue(summaryRunId)
      } catch (cause) {
        if (alive.current) showToast({ kind: 'error', message: translateError(cause, t) })
      } finally {
        queueBusyRef.current = false
        if (alive.current) setQueueBusy(null)
      }
    }, [summaryRunId, refreshQueue, showToast, t])
    const undoLastAdd = () => {
      if (!toast || !Array.isArray(toast.undoIds) || toast.undoIds.length === 0) return
      if (queueBusyRef.current) return
      const ids = [...toast.undoIds]
      setToast(null)
      removeFromQueueAction(ids, { undo: true })
    }
    const openMarkdown = async () => {
      if (!selectedDate) return
      if (preview) { setPreview(null); return }
      setPreviewLoading(true); setError(null)
      try {
        setPreview(await apiRequest(`/reports/markdown?date=${encodeURIComponent(selectedDate)}&maxChars=60000`))
      } catch (cause) {
        setError(translateError(cause, t))
      } finally {
        setPreviewLoading(false)
      }
    }
    const openReport = async report => {
      if (openBusy) return
      setOpenBusy(report.name); setOpenNotice(null); setError(null)
      try {
        await apiRequest('/reports/open', { method: 'POST', body: { name: report.name } })
        setOpenNotice({ kind: 'success', message: t('reportOpened') })
      } catch (cause) {
        setOpenNotice({ kind: 'error', message: translateError(cause, t) })
      } finally {
        setOpenBusy(null)
      }
    }
    if (loading && !data) return h('div', { className: 'jlm-card' }, h('div', { className: 'jlm-loading', role: 'status' }, h(Spinner), t('loadingReports')))
    const dates = data?.dates || []
    const reportsForDate = (data?.reports || []).filter(item => item.date === selectedDate)
    const typeLabel = report => report.type === 'summary' ? t('reportTypeSummary') : report.type === 'excel' ? t('reportTypeExcel') : t('reportTypeWord')
    return h('div', { role: 'tabpanel', id: 'jlm-panel-reports', 'aria-labelledby': 'jlm-tab-reports' },
      error ? h(Alert, { kind: 'error' }, error) : null,
      openNotice ? h(Alert, { kind: openNotice.kind }, openNotice.message) : null,
      h('section', { className: 'jlm-card' },
        h('div', { className: 'jlm-card-head' },
          h('div', null, h('h2', { className: 'jlm-card-title' }, t('reports')), h('p', { className: 'jlm-card-desc' }, t('reportsDesc'))),
          h(Button, { variant: 'secondary', className: 'jlm-btn--icon', icon: 'refresh', 'aria-label': t('refresh'), busy: loading, onClick: load })),
        !data?.reports?.length ? h('p', { className: 'jlm-card-desc' }, t('reportsEmpty')) : h(React.Fragment, null,
          h('div', { className: 'jlm-report-toolbar' },
            h('label', { className: 'jlm-report-date', htmlFor: 'jlm-report-date' },
              h('span', { className: 'jlm-label' }, t('reportDateLabel')),
              h('select', { id: 'jlm-report-date', className: 'jlm-input', value: selectedDate ?? '', onChange: event => { setOpenNotice(null); setPreview(null); setSelectedDate(event.target.value) } },
                dates.map(date => h('option', { key: date, value: date }, date))))),
          summaryLoading ? h('div', { className: 'jlm-loading', role: 'status' }, h(Spinner), t('reportSummaryLoading'))
            : summary ? h(ReportSummaryView, {
              t, summary, queueData, queueError, queueLoading, queueBusy,
              onAddQueue: addToQueueAction, onRemoveQueue: removeFromQueueAction,
            })
              : h('p', { className: 'jlm-report-empty' }, summaryError || t('reportSummaryUnavailable')),
          h('div', { className: 'jlm-report-files' },
            h('div', { className: 'jlm-report-files-head' },
              h('h3', null, t('reportFilesLabel')),
              h('span', { className: 'jlm-report-note' }, t('reportDetailHint'))),
            reportsForDate.map(report => h('div', { key: report.name, className: 'jlm-report-file-row' },
              h('span', { className: 'jlm-report-file-name' }, report.name,
                h('span', { className: 'jlm-report-file-meta' }, `${typeLabel(report)} · ${formatBytes(report.bytes)}`)),
              h('span', { className: 'jlm-report-actions' },
                report.type === 'summary'
                  ? h(Button, { variant: 'secondary', className: 'jlm-btn--small', icon: 'file', busy: previewLoading, onClick: openMarkdown }, preview ? t('reportCloseMarkdown') : t('reportPlainMarkdown'))
                  : h(Button, { variant: 'secondary', className: 'jlm-btn--small', icon: 'file', busy: openBusy === report.name, disabled: Boolean(openBusy) && openBusy !== report.name, onClick: () => openReport(report) }, report.type === 'excel' ? t('reportOpenExcel') : t('reportOpenWord')))))))),
      preview ? h('section', { className: 'jlm-preview', 'aria-label': t('previewTitle') },
        h('div', { className: 'jlm-preview-head' },
          h('h3', null, fill(t('summaryFor'), { date: selectedDate })),
          h(Button, { variant: 'ghost', className: 'jlm-btn--small', icon: 'close', onClick: () => setPreview(null) }, t('reportCloseMarkdown'))),
        preview.truncated ? h(Alert, { kind: 'warn' }, fill(t('previewTruncated'), { count: preview.text.length })) : null,
        h('pre', null, preview.text)) : null,
      toast ? h('div', {
        className: `jlm-queue-toast${toast.kind === 'error' ? ' jlm-queue-toast--error' : ''}`,
        role: toast.kind === 'error' ? 'alert' : 'status',
        'aria-live': toast.kind === 'error' ? 'assertive' : 'polite',
      },
        h('span', { className: 'jlm-queue-toast-text' }, toast.message),
        h('div', { className: 'jlm-queue-toast-actions' },
          toast.undoIds?.length ? h(Button, {
            variant: 'secondary', className: 'jlm-btn--small', disabled: Boolean(queueBusy),
            onClick: undoLastAdd,
          }, t('queueUndo')) : null,
          toast.dismissible ? h(Button, {
            variant: 'ghost', className: 'jlm-btn--icon jlm-btn--small', icon: 'close',
            'aria-label': t('queueDismiss'), title: t('queueDismiss'),
            onClick: () => setToast(null),
          }) : null)) : null)
  }

  function SetupTab({ t }) {
    const h = React.createElement
    const [baseline, setBaseline] = React.useState(null)
    const [draft, setDraft] = React.useState(null)
    const [revision, setRevision] = React.useState(null)
    const [loading, setLoading] = React.useState(true)
    const [busy, setBusy] = React.useState(null)
    const [error, setError] = React.useState(null)
    const [notice, setNotice] = React.useState(null)
    const [dialog, setDialog] = React.useState(null)
    const alive = React.useRef(true)
    const clone = value => JSON.parse(JSON.stringify(value))
    const applyResult = result => {
      const next = { profile: result.profile, letters: result.letters }
      const copy = clone(next)
      setBaseline(copy); setDraft(clone(copy)); setRevision(result.revision)
    }
    const load = React.useCallback(async () => {
      setLoading(true); setError(null); setNotice(null)
      try {
        const result = await apiRequest('/setup')
        if (alive.current) applyResult(result)
      } catch (cause) {
        if (alive.current) setError(translateError(cause, t))
      } finally { if (alive.current) setLoading(false) }
    }, [t])
    React.useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [load])
    const fields = [
      ['nama', 'profileFieldName', false], ['ringkasan', 'profileFieldSummary', true], ['pendidikan', 'profileFieldEducation', true],
      ['pengalaman', 'profileFieldExperience', true], ['keterampilan', 'profileFieldSkills', true], ['sertifikasi', 'profileFieldCertifications', true],
      ['portofolio', 'profileFieldPortfolio', true], ['ketersediaan', 'profileFieldAvailability', true], ['kota', 'profileFieldCity', false],
      ['email', 'profileFieldEmail', false], ['telepon', 'profileFieldPhone', false],
    ]
    const labels = Object.fromEntries(fields.map(([key, label]) => [key, t(label)]))
    if (loading && !draft) return h('div', { className: 'jlm-card' }, h('div', { className: 'jlm-loading', role: 'status' }, h(Spinner), t('loading')))
    if (!draft) return h('div', { role: 'tabpanel', id: 'jlm-panel-setup', 'aria-labelledby': 'jlm-tab-setup' }, h(Alert, { kind: 'error' }, error || t('setupLoadFailed')), h('div', { style: { marginTop: '14px' } }, h(Button, { variant: 'secondary', icon: 'refresh', onClick: load }, t('retry'))))
    const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)
    const disabled = Boolean(busy)
    const setProfile = (field, value) => { setNotice(null); setDraft(prev => ({ ...prev, profile: { ...prev.profile, [field]: value } })) }
    const setLetters = updater => { setNotice(null); setDraft(prev => ({ ...prev, letters: updater(prev.letters) })) }
    const addVariant = () => setLetters(letters => {
      if (letters.variants.length >= 8) return letters
      let number = letters.variants.length + 1
      let id = `varian-${number}`
      while (letters.variants.some(item => item.id === id)) { number += 1; id = `varian-${number}` }
      return { ...letters, variants: [...letters.variants, { id, label: `Varian ${number}`, body: 'Kepada Tim Rekrutmen {{nama_perusahaan}}\n\nSaya {{nama}}, melamar posisi {{nama_posisi}} di {{nama_perusahaan}}.\n\n{{ringkasan}}\n\nHormat saya,\n{{nama}}' }] }
    })
    const removeVariant = id => setLetters(letters => {
      if (letters.variants.length <= 1) return letters
      const variants = letters.variants.filter(item => item.id !== id)
      return { ...letters, variants, defaultVariant: id === letters.defaultVariant ? variants[0].id : letters.defaultVariant, rules: letters.rules.filter(rule => rule.variant !== id) }
    })
    const updateVariant = (id, patch) => setLetters(letters => ({ ...letters, variants: letters.variants.map(item => item.id === id ? { ...item, ...patch } : item) }))
    const addRule = () => setLetters(letters => ({ ...letters, rules: [...letters.rules, { match: [], variant: letters.defaultVariant }] }))
    const updateRule = (index, patch) => setLetters(letters => ({ ...letters, rules: letters.rules.map((rule, at) => at === index ? { ...rule, ...patch } : rule) }))
    const removeRule = index => setLetters(letters => ({ ...letters, rules: letters.rules.filter((_, at) => at !== index) }))
    async function review() {
      if (busy || !dirty) return
      setBusy('plan'); setError(null); setNotice(null)
      try {
        const plan = await apiRequest('/setup/plan', { method: 'POST', body: { profile: draft.profile, letters: draft.letters } })
        if (!plan.changed) { setNotice({ kind: 'info', message: t('setupNoChanges') }); return }
        setDialog({ plan, revision: plan.revision })
      } catch (cause) {
        const details = Array.isArray(cause?.details?.errors) ? cause.details.errors.map(item => `${item.field}: ${item.message}`).join(' · ') : ''
        const message = translateError(cause, t)
        setError(details ? `${message} ${details}` : message)
      } finally { if (alive.current) setBusy(null) }
    }
    async function save() {
      if (!dialog || busy) return
      setBusy('save'); setError(null); setNotice(null)
      try {
        const result = await apiRequest('/setup/apply', { method: 'POST', body: { profile: draft.profile, letters: draft.letters, expectedRevision: dialog.revision, confirm: true } })
        setDialog(null); applyResult(result); setNotice({ kind: 'success', message: t('setupSaved') })
      } catch (cause) {
        setDialog(null); setError(translateError(cause, t))
      } finally { if (alive.current) setBusy(null) }
    }
    const stack = { display: 'grid', gap: '12px' }
    const textAreaStyle = { minHeight: '110px', resize: 'vertical', paddingTop: '10px', paddingBottom: '10px', fontFamily: 'inherit', lineHeight: '1.55' }
    return h('div', { role: 'tabpanel', id: 'jlm-panel-setup', 'aria-labelledby': 'jlm-tab-setup' },
      error ? h(Alert, { kind: 'error' }, error) : null,
      notice ? h(Alert, { kind: notice.kind }, notice.message) : null,
      h('details', { className: 'jlm-guide jlm-setup-guide' },
        h('summary', null, t('guideSetupSummary')),
        h('div', { className: 'jlm-guide-body' },
          h('p', null, h('strong', null, t('setupAiTitle') + ' '), t('setupAiBody')),
          h(Alert, { kind: 'info' }, t('setupPrivacy')))),
      h('form', { className: 'jlm-card jlm-form', noValidate: true, onSubmit: event => { event.preventDefault(); review() } },
        h('div', { className: 'jlm-card-head' }, h('div', null, h('h2', { className: 'jlm-form-title' }, t('setupTitle')), h('p', { className: 'jlm-card-desc' }, t('setupDesc'))), h(Button, { variant: 'secondary', className: 'jlm-btn--icon', icon: 'refresh', 'aria-label': t('refresh'), busy: loading, disabled, onClick: load })),
        h('fieldset', { className: 'jlm-fieldset', disabled, style: { border: 0, padding: 0, margin: 0 } },
          h(FieldGroupHeading, { title: t('profileSection'), description: t('profileSectionDesc') }),
          h('div', { className: 'jlm-fields', style: { marginBottom: '28px' } }, fields.map(([key, labelKey, long]) => h('div', { className: `jlm-field${long ? ' jlm-field--wide' : ''}`, key },
            h('label', { className: 'jlm-label', htmlFor: `jlm-profile-${key}` }, t(labelKey)),
            h(long ? 'textarea' : 'input', { id: `jlm-profile-${key}`, className: 'jlm-input', style: long ? { ...textAreaStyle, width: '100%', boxSizing: 'border-box' } : { width: '100%', boxSizing: 'border-box' }, rows: long ? 3 : undefined, type: long ? undefined : 'text', value: draft.profile[key] ?? '', onChange: event => setProfile(key, event.target.value) })))),
          h(FieldGroupHeading, { title: t('lettersSection'), description: t('lettersSectionDesc') }),
          h('div', { className: 'jlm-field jlm-field--wide' }, h('label', { className: 'jlm-label', htmlFor: 'jlm-default-letter' }, t('lettersDefault')), h('select', { id: 'jlm-default-letter', className: 'jlm-input', style: { width: '100%', maxWidth: '420px' }, value: draft.letters.defaultVariant, onChange: event => setLetters(letters => ({ ...letters, defaultVariant: event.target.value })) }, draft.letters.variants.map(item => h('option', { key: item.id, value: item.id }, `${item.label} (${item.id})`)))),
          h('div', { style: stack }, draft.letters.variants.map((variant, index) => h('section', { key: variant.id, style: { border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '12px', padding: '16px' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', marginBottom: '10px' } }, h('strong', null, `${t('lettersVariantLabel')} ${index + 1} · ${variant.id}`), draft.letters.variants.length > 1 ? h(Button, { variant: 'ghost', className: 'jlm-btn--small', icon: 'close', onClick: () => removeVariant(variant.id), disabled }, fill(t('lettersRemove'), { label: variant.label || variant.id })) : null),
            h('label', { className: 'jlm-label', htmlFor: `jlm-variant-label-${variant.id}` }, t('lettersVariantLabel')),
            h('input', { id: `jlm-variant-label-${variant.id}`, className: 'jlm-input', style: { width: '100%', boxSizing: 'border-box', marginBottom: '10px' }, value: variant.label, onChange: event => updateVariant(variant.id, { label: event.target.value }) }),
            h('label', { className: 'jlm-label', htmlFor: `jlm-variant-body-${variant.id}` }, t('lettersVariantBody')),
            h('textarea', { id: `jlm-variant-body-${variant.id}`, className: 'jlm-input', style: { ...textAreaStyle, width: '100%', boxSizing: 'border-box', minHeight: '190px' }, value: variant.body, onChange: event => updateVariant(variant.id, { body: event.target.value }) })))),
          h('div', { style: { marginTop: '12px' } }, h(Button, { variant: 'secondary', icon: 'plus', onClick: addVariant, disabled: draft.letters.variants.length >= 8 }, t('lettersAdd'))),
          h('div', { style: { marginTop: '18px' } }, h('p', { className: 'jlm-hint' }, t('lettersPlaceholdersTitle')), h('p', { className: 'jlm-hint' }, t('lettersPlaceholdersBody'))),
          h('div', { style: { marginTop: '26px' } }, h('h3', null, t('lettersRulesTitle')), h('p', { className: 'jlm-hint' }, t('lettersRulesDesc'))),
          draft.letters.rules.length ? h('div', { style: { ...stack, marginTop: '12px' } }, draft.letters.rules.map((rule, index) => h('div', { key: index, style: { display: 'grid', gridTemplateColumns: 'minmax(160px, 1fr) minmax(130px, 0.6fr) auto', gap: '8px', alignItems: 'end' } },
            h('div', null, h('label', { className: 'jlm-label', htmlFor: `jlm-rule-match-${index}` }, t('lettersRuleMatch')), h('input', { id: `jlm-rule-match-${index}`, className: 'jlm-input', style: { width: '100%', boxSizing: 'border-box' }, value: rule.match.join(', '), onChange: event => updateRule(index, { match: event.target.value.split(',').map(item => item.trim()).filter(Boolean) }) })),
            h('div', null, h('label', { className: 'jlm-label', htmlFor: `jlm-rule-variant-${index}` }, t('lettersRuleVariant')), h('select', { id: `jlm-rule-variant-${index}`, className: 'jlm-input', style: { width: '100%' }, value: rule.variant, onChange: event => updateRule(index, { variant: event.target.value }) }, draft.letters.variants.map(item => h('option', { key: item.id, value: item.id }, item.label)))),
            h(Button, { variant: 'ghost', className: 'jlm-btn--small', icon: 'close', 'aria-label': fill(t('lettersRuleRemove'), { number: index + 1 }), onClick: () => removeRule(index), disabled })))) : null,
          h('div', { style: { marginTop: '12px' } }, h(Button, { variant: 'secondary', icon: 'plus', onClick: addRule, disabled: draft.letters.rules.length >= 50 }, t('lettersAddRule')))),
        h('div', { className: 'jlm-form-actions' },
          h('p', { className: 'jlm-draft-state' }, dirty ? h('span', { className: 'jlm-dirty-dot', 'aria-hidden': 'true' }) : null, dirty ? t('draftDirty') : t('draftClean')),
          h('div', { className: 'jlm-form-buttons' },
            h(Button, { variant: 'ghost', onClick: () => { setDraft(clone(baseline)); setError(null); setNotice(null) }, disabled: !dirty || disabled }, t('discard')),
            h(Button, { variant: 'primary', type: 'submit', icon: 'check', busy: busy === 'plan', disabled: !dirty || disabled }, busy === 'plan' ? t('checking') : t('review'))))),
      dialog ? h(Modal, { t, title: t('setupReviewTitle'), description: t('setupReviewDesc'), onClose: () => { if (!busy) setDialog(null) }, onConfirm: save, confirmLabel: t('saveChanges'), busy: busy === 'save', busyLabel: t('savingSetup') },
        h('div', { className: 'jlm-dialog-changes' },
          dialog.plan.changes.profileFields.length ? h('p', { className: 'jlm-dialog-note' }, fill(t('setupProfileChanges'), { fields: dialog.plan.changes.profileFields.map(field => labels[field] || field).join(', ') })) : null,
          dialog.plan.changes.lettersChanged ? h('p', { className: 'jlm-dialog-note' }, t('setupLettersChanged')) : null)) : null)
  }

  function JagaLamarApp({ t }) {
    const [status, setStatus] = React.useState(null)
    const [baseline, setBaseline] = React.useState(null)
    const [draft, setDraft] = React.useState(null)
    const [loading, setLoading] = React.useState(true)
    const [refreshing, setRefreshing] = React.useState(false)
    const [loadError, setLoadError] = React.useState(null)
    const [notice, setNotice] = React.useState(null)
    const [actionError, setActionError] = React.useState(null)
    const [formError, setFormError] = React.useState(null)
    const [busy, setBusy] = React.useState(null)
    const [runBusy, setRunBusy] = React.useState(null)
    const [modeBusy, setModeBusy] = React.useState(null)
    const [dialog, setDialog] = React.useState(null)
    const [tab, setTab] = React.useState('overview')
    const mounted = React.useRef(true)
    const tabRefs = React.useRef({})
    const noticeRef = React.useRef(null)
    const actionErrorRef = React.useRef(null)
    const [, setRevision] = React.useState(null)

    const applySettingsResult = React.useCallback((result, { resetDraft = true } = {}) => {
      const next = toDraft(result.settings)
      setBaseline(next)
      if (resetDraft) setDraft(cloneDraft(next))
      if (typeof result.revision === 'string') setRevision(result.revision)
    }, [])

    const loadInitial = React.useCallback(async () => {
      if (!mounted.current) return
      setLoading(true); setLoadError(null)
      try {
        const [nextStatus, settingsResult] = await Promise.all([apiRequest('/status'), apiRequest('/settings')])
        if (!mounted.current) return
        setStatus(nextStatus)
        applySettingsResult(settingsResult)
      } catch (error) {
        if (mounted.current) setLoadError(translateError(error, t))
      } finally {
        if (mounted.current) setLoading(false)
      }
    }, [applySettingsResult, t])

    React.useEffect(() => {
      mounted.current = true
      loadInitial()
      return () => { mounted.current = false }
    }, [loadInitial])

    React.useEffect(() => { if (notice) noticeRef.current?.focus?.() }, [notice])
    React.useEffect(() => { if (actionError) actionErrorRef.current?.focus?.() }, [actionError])

    const refreshStatus = React.useCallback(async () => {
      setRefreshing(true)
      try {
        const next = await apiRequest('/status')
        if (mounted.current) { setStatus(next); setLoadError(null) }
      } catch (error) {
        if (mounted.current) setLoadError(`${t('stale')} ${translateError(error, t)}`.trim())
      } finally {
        if (mounted.current) setRefreshing(false)
      }
    }, [t])

    const runSignature = status?.plugin?.activeRun?.childPid ?? null
    React.useEffect(() => {
      if (!runSignature) return undefined
      const timer = setInterval(() => { refreshStatus() }, 2000)
      return () => clearInterval(timer)
    }, [runSignature, refreshStatus])

    React.useEffect(() => {
      if (!runBusy) return undefined
      const timer = setInterval(() => { refreshStatus() }, 2000)
      return () => clearInterval(timer)
    }, [runBusy, refreshStatus])

    const normalized = draft ? normalizedDraft(draft) : null
    const baselineNormalized = baseline ? normalizedDraft(baseline) : null
    const dirty = Boolean(normalized && baselineNormalized) && JSON.stringify(normalized) !== JSON.stringify(baselineNormalized)
    const fieldErrors = React.useMemo(() => {
      const map = {}
      for (const item of formError?.errors || []) if (item?.field && !map[item.field]) map[item.field] = item.message
      return map
    }, [formError])

    const changeDraft = changes => setDraft(previous => previous ? { ...previous, ...changes } : previous)
    const switchTab = next => { setTab(next); setFormError(null) }

    function apiErrorToForm(error) {
      const code = error?.code
      const errors = code === 'SETTINGS_INVALID' && Array.isArray(error?.details?.errors)
        ? error.details.errors.filter(item => item && typeof item.field === 'string').map(item => ({ field: item.field, message: localizedFieldMessage(item.field, t, typeof item.message === 'string' ? item.message : '') }))
        : []
      return { code, message: translateError(error, t, status?.policy?.maxPerDay ?? 5), errors }
    }

    async function reviewSettings() {
      if (!draft || !baseline || busy) return
      setNotice(null); setActionError(null); setFormError(null)
      const policy = status?.policy?.maxPerDay ?? 5
      const errors = validateDraft(draft, policy, t)
      if (errors.length) {
        setFormError({ message: t('validationSummary'), errors })
        return
      }
      setBusy('plan')
      try {
        const patch = changedDraftFields(draft, baseline)
        const plan = await apiRequest('/settings/plan', { method: 'POST', body: { patch } })
        if (!plan.changes?.length) { setNotice({ kind: 'info', message: t('noChanges') }); return }
        setDialog({ kind: 'settings', plan, patch, revision: plan.revision })
      } catch (error) {
        setFormError(apiErrorToForm(error))
      } finally {
        if (mounted.current) setBusy(null)
      }
    }

    async function saveSettings(patch, expectedRevision) {
      setBusy('applySettings'); setActionError(null); setNotice(null)
      try {
        const result = await apiRequest('/settings/apply', { method: 'POST', body: { patch, expectedRevision, confirm: true } })
        setDialog(null)
        applySettingsResult(result)
        setFormError(null)
        setNotice({ kind: 'success', message: result.applied === false ? t('noChanges') : t('saved') })
        refreshStatus()
      } catch (error) {
        setDialog(null)
        const mapped = apiErrorToForm(error)
        setFormError(mapped)
        if (error?.code === 'SETTINGS_STALE') {
          try {
            const latest = await apiRequest('/settings')
            if (mounted.current) applySettingsResult(latest, { resetDraft: false })
          } catch {
            if (mounted.current) setFormError({ ...mapped, message: t('settingsStaleReloadFailed') })
          }
        }
      } finally {
        if (mounted.current) setBusy(null)
      }
    }

    async function performLogin() {
      if (busy) return
      setBusy('login'); setNotice(null); setActionError(null); setFormError(null)
      try {
        const response = await apiRequest('/login', { method: 'POST', body: { confirm: true } })
        setNotice(response.login?.loggedIn === true
          ? { kind: 'success', message: t('loginSuccess') }
          : { kind: 'warn', message: t('loginNotDetected') })
      } catch (error) {
        setNotice({ kind: 'error', message: translateError(error, t, status?.policy?.maxPerDay ?? 5) })
      } finally {
        if (mounted.current) setBusy(null)
        refreshStatus()
      }
    }

    function requestModeChange(choice) {
      if (busy || modeBusy || runBusy || status?.plugin?.activeRun) return
      const mode = choice === 'search' ? 'preview' : choice === 'review' ? 'dry_run' : 'apply'
      if (mode === status?.plugin?.runMode?.mode) return
      setActionError(null); setNotice(null); setFormError(null)
      if (mode === 'apply') setDialog({ kind: 'mode', choice, mode })
      else performModeChange(choice, mode)
    }

    async function performModeChange(choice, mode) {
      if (modeBusy) return
      setDialog(null)
      setModeBusy(choice); setActionError(null); setNotice(null); setFormError(null)
      try {
        const expectedUpdatedAt = status?.plugin?.runMode?.updatedAt ?? null
        const response = await apiRequest('/mode', { method: 'POST', body: { mode, confirm: true, expectedUpdatedAt } })
        if (response?.runMode && mounted.current) {
          setStatus(previous => previous ? { ...previous, plugin: { ...previous.plugin, runMode: response.runMode } } : previous)
        }
        const modeText = modeLabel(mode, t)
        if (response?.scheduleError) {
          setNotice({ kind: 'warn', message: fill(t('modeLockedScheduleError'), { mode: modeText, reason: response.scheduleError }) })
        } else if (response?.scheduleCreated) {
          setNotice({ kind: 'success', message: fill(t('modeLockedWithSchedule'), { mode: modeText, time: response.schedule?.time || '05:00' }) })
        } else if (response?.schedule && response.schedule.status && response.schedule.status !== 'active') {
          setNotice({ kind: 'warn', message: fill(t('modeLockedSchedulePaused'), { mode: modeText }) })
        } else {
          setNotice({ kind: 'success', message: fill(t('modeLockedDone'), { mode: modeText }) })
        }
        refreshStatus()
      } catch (error) {
        setActionError({ context: 'mode', message: translateError(error, t, status?.policy?.maxPerDay ?? 5) })
        refreshStatus()
      } finally {
        if (mounted.current) setModeBusy(null)
      }
    }

    function requestRun() {
      if (busy || runBusy || modeBusy || status?.plugin?.activeRun) return
      const mode = status?.plugin?.runMode?.mode
      if (!mode) return
      const choice = mode === 'preview' ? 'search' : mode === 'dry_run' ? 'review' : 'apply'
      setActionError(null); setNotice(null); setFormError(null)
      setDialog({ kind: 'run', choice, mode })
    }

    async function performRun(choice, mode) {
      if (runBusy) return
      setDialog(null)
      setActionError(null); setNotice(null); setFormError(null)
      setRunBusy(choice)
      try {
        const response = await apiRequest('/run', { method: 'POST', body: { mode, confirm: true } })
        const run = response?.run
        if (run?.stoppedByPause) setNotice({ kind: 'warn', message: t('runStopped') })
        else if (!run?.ok) setNotice({ kind: 'warn', message: t('runDoneWithIssue') })
        else if (choice === 'apply') setNotice({ kind: 'success', message: fill(t('runDoneApply'), { count: formatNumber(run.newlySent ?? 0) }) })
        else if (choice === 'review') setNotice({ kind: 'success', message: t('runDoneReview') })
        else setNotice({ kind: 'success', message: t('runDoneSearch') })
        refreshStatus()
      } catch (error) {
        setActionError({
          context: error?.code === 'NETWORK_ERROR' ? 'runNetwork' : 'run',
          message: translateError(error, t, status?.policy?.maxPerDay ?? 5),
        })
      } finally {
        if (mounted.current) setRunBusy(null)
        refreshStatus()
      }
    }

    async function performControl(action, confirm) {
      setBusy(action); setActionError(null); setNotice(null); setFormError(null)
      try {
        const result = await apiRequest('/control', { method: 'POST', body: { action, confirm: Boolean(confirm) } })
        setDialog(null)
        setStatus(previous => previous ? { ...previous, plugin: { ...previous.plugin, state: result.state } } : previous)
        if (action === 'pause') {
          setNotice({ kind: 'success', message: t('pauseDone') })
        } else if (result?.scheduleError) {
          setNotice({ kind: 'warn', message: fill(t('resumeDoneScheduleError'), { reason: result.scheduleError }) })
        } else if (result?.scheduleCreated) {
          setNotice({ kind: 'success', message: fill(t('resumeDoneWithSchedule'), { time: result.schedule?.time || '05:00' }) })
        } else if (result?.schedule && result.schedule.status && result.schedule.status !== 'active') {
          setNotice({ kind: 'warn', message: t('resumeDoneSchedulePaused') })
        } else {
          setNotice({ kind: 'success', message: t('resumeDone') })
        }
        refreshStatus()
      } catch (error) {
        setDialog(null)
        setActionError({ context: 'control', message: translateError(error, t, status?.policy?.maxPerDay ?? 5) })
      } finally {
        if (mounted.current) setBusy(null)
      }
    }

    function confirmDialog() {
      if (!dialog || busy || modeBusy) return
      if (dialog.kind === 'resume') performControl('resume', true)
      else if (dialog.kind === 'run') performRun(dialog.choice, dialog.mode)
      else if (dialog.kind === 'mode') performModeChange(dialog.choice, dialog.mode)
      else if (dialog.kind === 'settings') saveSettings(dialog.patch, dialog.revision)
    }

    const tabs = [['overview', t('overview')], ['setup', t('setup')], ['preferences', t('preferences')], ['limits', t('limits')], ['reports', t('reports')]]
    const onTabKeyDown = event => {
      const index = tabs.findIndex(item => item[0] === tab)
      let next = null
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = tabs.length - 1
      if (next === null) return
      event.preventDefault()
      const id = tabs[next][0]
      switchTab(id)
      tabRefs.current[id]?.focus()
    }

    const plugin = status?.plugin
    const paused = plugin?.state?.paused ?? true
    const active = plugin?.activeRun
    const policy = status?.policy?.maxPerDay ?? 5
    const maxDraft = numeric(draft?.maxPerDay)
    const maxForTarget = Number.isInteger(maxDraft) && maxDraft >= 0 ? maxDraft : policy
    const runRemaining = Math.max(0, status?.effectiveQuota?.remaining ?? 0)
    const runDialogCopy = dialog?.kind === 'run'
      ? dialog.choice === 'search'
        ? { title: t('runDialogSearchTitle'), description: t('runDialogSearchDesc'), confirm: t('runConfirmSearch'), busy: t('runBusySearch') }
        : dialog.choice === 'review'
          ? { title: t('runDialogReviewTitle'), description: t('runDialogReviewDesc'), confirm: t('runConfirmReview'), busy: t('runBusyReview') }
          : { title: t('runDialogApplyTitle'), description: fill(t('runDialogApplyDesc'), { remaining: formatNumber(runRemaining) }), confirm: t('runConfirmApply'), busy: t('runBusyApply') }
      : null
    const modeDialogCopy = dialog?.kind === 'mode'
      ? { title: t('modeDialogApplyTitle'), description: fill(t('modeDialogApplyDesc'), { remaining: formatNumber(runRemaining) }), confirm: t('modeConfirmApply') }
      : null

    let content = null
    if (!loading && !status && loadError) content = React.createElement('section', { className: 'jlm-card jlm-empty-state', role: 'alert' },
      React.createElement('div', { className: 'jlm-state-icon' }, React.createElement(Glyph, { name: 'alert', size: 22 })),
      React.createElement('p', null, loadError), React.createElement(Button, { variant: 'secondary', icon: 'refresh', onClick: loadInitial }, t('retry')))
    if (status) {
      if (tab === 'overview') content = React.createElement(OverviewTab, {
        t, status, busy, runBusy, modeBusy,
        onReviewActivation: () => setDialog({ kind: 'resume' }),
        onPause: () => performControl('pause', false),
        onSelectMode: requestModeChange,
        onRun: requestRun,
        onViewReports: () => switchTab('reports'),
        onScheduleChanged: refreshStatus,
        onLogin: performLogin,
      })
      if (tab === 'setup') content = React.createElement(SetupTab, { t })
      if (tab === 'preferences' || tab === 'limits') {
        const idPrefix = 'jlm-field'
        const err = field => fieldErrors[field]
        let fields
        if (tab === 'preferences') {
          fields = [
            React.createElement(FieldGroupHeading, { key: 'group-search', title: t('groupSearchTitle'), description: t('groupSearchDesc') }),
            React.createElement(TagEditor, {
              key: 'keywords', t, id: `${idPrefix}-keywords`, label: t('fieldKeywords'), hint: t('hintKeywords'),
              values: draft?.keywords || [], onChange: values => changeDraft({ keywords: values }), addLabel: t('addKeyword'),
              inputLabel: t('inputKeyword'), removeTemplate: t('removeKeyword'), error: err('keywords'), disabled: Boolean(busy),
            }),
            React.createElement(TextField, {
              key: 'center', t, id: `${idPrefix}-areaSearchCenters`, label: t('fieldCenter'), hint: t('hintCenter'),
              value: draft?.center ?? '', onChange: value => changeDraft({ center: value }), error: err('areaSearchCenters'), disabled: Boolean(busy),
              short: true, wide: true,
            }),
            React.createElement(TagEditor, {
              key: 'areas', t, id: `${idPrefix}-areas`, label: t('fieldAreas'), hint: t('hintAreas'),
              values: draft?.areas || [], onChange: values => changeDraft({ areas: values }), addLabel: t('addArea'),
              inputLabel: t('inputArea'), removeTemplate: t('removeArea'), error: err('areas'), disabled: Boolean(busy),
            }),
            React.createElement(FieldGroupHeading, { key: 'group-salary', title: t('groupSalaryTitle'), description: t('groupSalaryDesc') }),
            React.createElement(TextField, {
              key: 'expected', t, id: `${idPrefix}-expectedSalary`, label: t('fieldExpected'), hint: t('hintExpected'), type: 'number', min: 1, step: 100000,
              value: draft?.expectedSalary ?? '', onChange: value => changeDraft({ expectedSalary: value }), error: err('expectedSalary'), disabled: Boolean(busy),
            }),
            React.createElement(TextField, {
              key: 'listed', t, id: `${idPrefix}-minListedSalary`, label: t('fieldMinListed'), hint: t('hintMinListed'), type: 'number', min: 0, step: 100000,
              value: draft?.minListedSalary ?? '', onChange: value => changeDraft({ minListedSalary: value }), error: err('minListedSalary'), disabled: Boolean(busy),
            }),
            React.createElement(FieldGroupHeading, { key: 'group-score', title: t('groupScoreTitle'), description: t('groupScoreDesc') }),
            React.createElement(MatchScoreGuide, { key: 'score-guide', t }),
            React.createElement(TextField, {
              key: 'score', t, id: `${idPrefix}-minScore`, label: t('fieldMinScore'), hint: t('hintMinScore'), type: 'number', min: 0, max: 10, step: 1,
              value: draft?.minScore ?? '', onChange: value => changeDraft({ minScore: value }), error: err('minScore'), disabled: Boolean(busy),
            }),
          ]
        } else {
          fields = [
            React.createElement(LimitsGuide, { key: 'limits-guide', t }),
            React.createElement(StepperField, {
              key: 'max', t, id: `${idPrefix}-maxPerDay`, label: t('fieldMax'), hint: fill(t('hintMax'), { policy }),
              value: draft?.maxPerDay ?? '', min: 0, max: policy, error: err('maxPerDay'), disabled: Boolean(busy),
              onChange: value => {
                const next = numeric(value)
                const changes = { maxPerDay: value }
                if (Number.isInteger(next) && numeric(draft?.minPerDay) > next) changes.minPerDay = String(Math.max(0, next))
                changeDraft(changes)
              },
            }),
            React.createElement(StepperField, {
              key: 'min', t, id: `${idPrefix}-minPerDay`, label: t('fieldMin'), hint: fill(t('hintMin'), { max: maxForTarget }),
              value: draft?.minPerDay ?? '', min: 0, max: maxForTarget, error: err('minPerDay'), disabled: Boolean(busy),
              onChange: value => changeDraft({ minPerDay: value }),
            }),
          ]
        }
        content = React.createElement('div', { role: 'tabpanel', id: `jlm-panel-${tab}`, 'aria-labelledby': `jlm-tab-${tab}` },
          React.createElement(SettingsEditor, {
            t, title: tab === 'preferences' ? t('preferencesTitle') : t('limitsTitle'),
            description: tab === 'preferences' ? t('preferencesDesc') : t('limitsDesc'),
            error: formError, dirty, busy, onReview: reviewSettings,
            onDiscard: () => { setDraft(baseline ? cloneDraft(baseline) : null); setFormError(null); setNotice(null) },
          }, fields),
          React.createElement('p', { className: 'jlm-hint', style: { marginTop: '14px' } }, tab === 'preferences' ? t('applyLimitations') : t('backupNote')))
      }
      if (tab === 'reports') content = React.createElement(ReportsTab, { t })
    }

    return React.createElement('div', { className: 'jlm-page' },
      React.createElement('div', { className: 'jlm-shell' },
        React.createElement('header', { className: 'jlm-header' },
          React.createElement('div', { className: 'jlm-brand' },
            React.createElement('div', { className: 'jlm-brandmark' }, React.createElement(Glyph, { name: 'shield', size: 24 })),
            React.createElement('div', null, React.createElement('h1', null, t('panel')), React.createElement('p', { className: 'jlm-tagline' }, t('tagline')))),
          React.createElement('div', { className: 'jlm-header-side' },
            status ? React.createElement('span', { className: 'jlm-pill' }, React.createElement('span', { className: `jlm-dot ${active ? 'jlm-dot--busy' : paused ? 'jlm-dot--paused' : 'jlm-dot--active'}`, 'aria-hidden': 'true' }), active ? t('statusRunning') : paused ? t('statusPaused') : t('statusActive')) : null,
            React.createElement(Button, { variant: 'ghost', className: 'jlm-btn--icon', icon: 'refresh', 'aria-label': t('refresh'), title: t('refresh'), busy: refreshing, disabled: Boolean(busy) || loading, onClick: refreshStatus }))),

        notice ? React.createElement(Alert, { kind: notice.kind, alertRef: noticeRef }, notice.message) : null,
        actionError ? React.createElement(Alert, { kind: 'error', title: actionError.context === 'run' ? t('runFailed') : actionError.context === 'runNetwork' ? t('runStatusUnknown') : actionError.context === 'mode' ? t('modeFailed') : t('controlFailed'), alertRef: actionErrorRef }, actionError.message) : null,
        loadError && status ? React.createElement(Alert, { kind: 'warn' }, loadError) : null,

        status ? React.createElement('div', { className: 'jlm-tabs', role: 'tablist', 'aria-label': t('sections') }, tabs.map(([id, label]) => React.createElement('button', {
          key: id, type: 'button', role: 'tab', id: `jlm-tab-${id}`, className: 'jlm-tab', 'aria-selected': tab === id ? 'true' : 'false', 'aria-controls': `jlm-panel-${id}`,
          tabIndex: tab === id ? 0 : -1, ref: node => { tabRefs.current[id] = node }, onClick: () => switchTab(id), onKeyDown: onTabKeyDown,
        }, label, (id === 'preferences' || id === 'limits') && dirty ? React.createElement('span', { className: 'jlm-dirty-dot', role: 'img', 'aria-label': t('draftDirty') }) : null))) : null,

        loading && !status ? React.createElement('div', { className: 'jlm-loading', role: 'status' }, React.createElement(Spinner), t('loading')) : content,

        status ? React.createElement('footer', { className: 'jlm-footer' },
          React.createElement('span', null, fill(t('footer'), { plugin: 'JagaLamar', version: plugin?.version ?? '', skill: plugin?.skill?.displayName ?? 'Job-Hunting-Agent', state: t('engineConnected') })),
          React.createElement('span', null, `Ruang Kendali · ${plugin?.version ?? ''}`)) : null,

        dialog ? React.createElement(Modal, {
          t, title: dialog.kind === 'resume' ? t('resumeTitle') : dialog.kind === 'run' ? runDialogCopy.title : dialog.kind === 'mode' ? modeDialogCopy.title : t('changesTitle'),
          description: dialog.kind === 'resume' ? t('resumeDesc') : dialog.kind === 'run' ? runDialogCopy.description : dialog.kind === 'mode' ? modeDialogCopy.description : t('changesDesc'),
          onClose: () => { if (!busy) setDialog(null) }, onConfirm: confirmDialog,
          confirmLabel: dialog.kind === 'resume' ? t('activate') : dialog.kind === 'run' ? runDialogCopy.confirm : dialog.kind === 'mode' ? modeDialogCopy.confirm : t('saveChanges'),
          busy: dialog.kind === 'run' || dialog.kind === 'mode' ? false : (busy === 'resume' || busy === 'applySettings'), busyLabel: dialog.kind === 'resume' ? t('activating') : dialog.kind === 'run' ? runDialogCopy.busy : t('saving'),
        }, dialog.kind === 'settings' ? React.createElement(React.Fragment, null,
          React.createElement('div', { className: 'jlm-dialog-changes' }, dialog.plan.changes.map(change => React.createElement('div', { className: 'jlm-change', key: change.field },
            React.createElement('p', { className: 'jlm-change-name' }, fieldName(change.field, t)),
            React.createElement('div', { className: 'jlm-change-values' },
              React.createElement('span', { className: 'jlm-before' }, `${t('changeFrom')}: ${formatChangeValue(change.before, t)}`),
              React.createElement('span', { 'aria-hidden': 'true' }, '→'),
              React.createElement('span', { className: 'jlm-after' }, `${t('changeTo')}: ${formatChangeValue(change.after, t)}`))))),
          React.createElement('p', { className: 'jlm-dialog-note' }, t('backupNote')))
          : dialog.kind === 'run' ? React.createElement('p', { className: 'jlm-dialog-note' }, t('runDialogHint')) : null) : null))
  }

  window.__ModuleLoader__.load({
    id: 'dsh-jagalamar',
    factory(require) {
      React = require('react')
      const exports = {}
      exports.name = NS
      exports.inject = ['slots', 'locale']
      exports.apply = function apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.plugin = NS
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        }, 'jagalamar: Ruang Kendali styles')
        // DSH 0.3 has no Indonesian pack. Until JagaLamar plans global locales,
        // every Host language resolves to the same Indonesian dictionary.
        ctx.effect(() => ctx.locale.register(NS, { id: ID, en: ID }), 'jagalamar: Ruang Kendali dictionary')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 12, label: () => t('panel'), locale: NS,
        }, function JagaLamarPanelIcon({ size }) {
          return React.createElement(Glyph, { name: 'shield', size: size ?? 18 })
        }))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, function JagaLamarPanel() {
          return React.createElement(JagaLamarApp, { t })
        }))
      }
      return exports
    },
  })
})()

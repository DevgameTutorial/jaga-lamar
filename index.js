/**
 * JagaLamar — DeepSeek Harness Host half.
 *
 * Registers one runtime skill (canonical kebab-case id `job-hunting-agent`,
 * displayed as Job-Hunting-Agent), eight explicit-confirmation tools, and the
 * authenticated HTTP surface used by the native Ruang Kendali client panel.
 * The browser half lives in client.js and imports no Harness Client package.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  JagaLamarError, PLUGIN_NAME, PLUGIN_VERSION, SKILL_DISPLAY_NAME, SKILL_ID,
  PROFILE_FIELDS, LETTER_PLACEHOLDERS, control, getStatus, normalizeConfig, reports, runAutomation, settings, setup, skillFilePath, verifySite,
} from './src/core.js'
import { registerUiRoutes } from './src/ui-api.js'
import { applySchedule, ensureSchedule, getSchedule, planSchedule, SCHEDULE_DEFAULT_TIME } from './src/schedule.js'
import { createAiService } from './src/ai.js'

export const name = 'jagalamar'
export const inject = ['tools', 'skills', 'webServer']

const TEXT_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: true,
    properties: {
      ok: { type: 'boolean' },
    },
    required: ['ok'],
  },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
}

function toolResult(fn, logger, label) {
  return async (args = {}, exec = {}) => {
    try {
      return await fn(args ?? {}, exec)
    } catch (error) {
      if (error instanceof JagaLamarError) {
        return { ok: false, error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } }
      }
      logger?.warn?.(`${label} failed unexpectedly: ${error?.message ?? error}`)
      return { ok: false, error: { code: 'INTERNAL_ERROR', message: error?.message ?? 'Terjadi kesalahan tak terduga pada JagaLamar.' } }
    }
  }
}

export function createTools(options, logger) {
  const statusTool = {
    name: 'jagalamar_status',
    description: 'Membaca keadaan mesin mandiri JagaLamar tanpa membuka browser atau mengubah apa pun: status pelamaran otomatis (dijeda/aktif), proses berjalan, jumlah lamaran terkirim hari ini, sisa batas harian, target minimum, tempat data lokal, dan laporan terbaru.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async () => {
      const status = await getStatus(options)
      const schedule = await getSchedule(options.scheduleProvider)
      return { ...status, schedule }
    }, logger, 'jagalamar_status'),
  }

  const controlTool = {
    name: 'jagalamar_control',
    description: 'Mengatur status aktif, jeda, atau mode penjalanan di plugin JagaLamar. action=pause langsung menjeda dan bersifat melindungi. action=resume mengaktifkan kembali untuk proses berikutnya dan WAJIB confirm:true. action=mode mengunci satu mode (preview, dry_run, atau apply) yang langsung aktif untuk jadwal otomatis maupun tombol aksi; WAJIB confirm:true dan tidak dapat diganti saat proses berjalan. Saat resume atau mode, plugin memastikan jadwal harian DeepSeek Harness ada; bila belum ada, jadwal 05:00 WIB dibuat otomatis dengan instruksi aman yang tetap menghormati status jeda, mode terkunci, dan batas harian. Tindakan ini tidak membuka Chrome dan tidak mengirim lamaran.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pause', 'resume', 'mode'], description: 'pause = jeda untuk melindungi akun; resume = izinkan proses berikutnya yang sudah dikonfirmasi; mode = kunci mode penjalanan yang dipakai jadwal dan tombol aksi.' },
        mode: { type: 'string', enum: ['preview', 'dry_run', 'apply'], description: 'Wajib untuk action=mode. preview = Hanya mencari; dry_run = Minta tinjauan; apply = Langsung apply.' },
        confirm: { type: 'boolean', description: 'Wajib true untuk action=resume atau action=mode.' },
        expectedUpdatedAt: { type: 'string', nullable: true, description: 'Opsional untuk action=mode; tolak perubahan bila mode sudah berubah sejak status dibaca.' },
        reason: { type: 'string', description: 'Alasan singkat yang disimpan bersama status aktif atau jeda.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async args => {
      const result = await control(options, args)
      if (result?.action === 'mode' || result?.action === 'resume') {
        const ensured = await ensureSchedule(options.scheduleProvider)
        return {
          ...result,
          schedule: ensured.schedule ?? null,
          scheduleCreated: ensured.created === true,
          schedulePromptUpdated: ensured.updated === true,
          scheduleError: ensured.ok ? null : (ensured.reason ?? 'Jadwal harian DSH belum siap.'),
        }
      }
      return result
    }, logger, 'jagalamar_control'),
  }

  const settingsTool = {
    name: 'jagalamar_settings',
    description: 'Membaca, meninjau, atau menyimpan pengaturan JagaLamar yang didukung secara atomik. get mengembalikan pengaturan yang sudah dibersihkan dari data identitas dan kontak beserta revisi konfigurasi. plan memeriksa satu usulan perubahan, menampilkan nilai sebelum dan sesudah tanpa menulis, lalu mengembalikan revisi itu. apply menulis perubahan yang sama hanya dengan confirm:true, membuat cadangan, dan tidak pernah mengaktifkan pelamaran otomatis atau mengirim lamaran. Sertakan expectedRevision dari hasil tinjauan agar penyimpanan ditolak bila konfigurasi berubah setelah ditinjau. Isian yang didukung: keywords[] (arah peran yang dipahami AI bersama profil untuk menyusun kueri pencarian), areas[] (lokasi yang diterima), areaSearchCenters[] (satu kota awal pencarian), expectedSalary (gaji bulanan yang diharapkan dalam rupiah), maxPerDay (batas maksimal 0 sampai batas yang diizinkan), minPerDay (target minimum 0 sampai maxPerDay, hanya untuk laporan), minScore (nilai kecocokan minimum 0 sampai 10 dari penilaian AI setelah membaca deskripsi), minListedSalary (gaji minimum yang tercantum di lowongan).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'plan', 'apply'], description: 'get = baca; plan = periksa draf; apply = simpan setelah konfirmasi eksplisit.' },
        confirm: { type: 'boolean', description: 'Wajib true hanya untuk action=apply.' },
        expectedRevision: { type: 'string', description: 'Revisi konfigurasi dari hasil tinjauan. Bila diisi, apply menolak penyimpanan saat konfigurasi sudah berubah.' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Kata kunci, peran, atau keahlian yang dicari. AI memahami maksudnya bersama profil untuk menyusun kueri dan menilai lowongan; tidak harus cocok harfiah.' },
        areas: { type: 'array', items: { type: 'string' }, description: 'Kota atau kecamatan yang diterima sebagai lokasi lowongan.' },
        areaSearchCenters: { type: 'array', items: { type: 'string' }, description: 'Satu kota awal pencarian yang didukung versi ini.' },
        expectedSalary: { type: 'integer', description: 'Gaji bulanan yang diharapkan dalam rupiah.' },
        maxPerDay: { type: 'integer', description: 'Batas maksimal lamaran per hari. Tidak boleh melebihi batas yang diizinkan plugin.' },
        minPerDay: { type: 'integer', description: 'Target minimum lamaran per hari untuk laporan. Tidak pernah menjadi alasan melonggarkan kriteria.' },
        minScore: { type: 'integer', description: 'Nilai kecocokan minimum 0 sampai 10 dari penilaian AI atas deskripsi lowongan. Nilai 0 mematikan ambang angka; batas lokasi dan gaji tetap diperiksa terpisah.' },
        minListedSalary: { type: 'integer', description: 'Gaji bulanan terendah yang harus tercantum di lowongan. Di bawah angka ini lowongan dilewati.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => settings(options, args), logger, 'jagalamar_settings'),
  }

  const setupTool = {
    name: 'jagalamar_setup',
    description: 'Mengelola profil dan katalog surat lamaran milik pengguna pada mesin mandiri JagaLamar. get membaca profil, varian surat, aturan, daftar tempat isian, dan revisi. plan memvalidasi usulan yang dibuat agen setelah membaca CV tanpa menulis berkas. apply menyimpan usulan dengan confirm:true dan expectedRevision, membuat cadangan serta riwayat, lalu tidak mengaktifkan pelamaran. Profil berisi teks: ' + PROFILE_FIELDS.join(', ') + '. Surat berupa {defaultVariant, variants:[{id,label,body}], rules:[{match:[kata kunci judul],variant}]}. Tempat isian yang dikenali: ' + LETTER_PLACEHOLDERS.map(item => `{{${item}}}`).join(', ') + '. Hanya tulis fakta dari CV atau yang dikonfirmasi pemilik; jangan mengarang pengalaman, pendidikan, atau sertifikat. AI membuat draf awal atau revisi, bukan menulis surat baru pada tiap pengiriman.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'plan', 'apply'] },
        confirm: { type: 'boolean', description: 'Wajib true untuk action=apply setelah pemilik menyetujui draf.' },
        expectedRevision: { type: 'string', description: 'Revisi dari get atau plan; apply ditolak bila berkas berubah.' },
        profile: { type: 'object', additionalProperties: false, description: 'Profil lengkap. Isian yang tidak diketahui CV diisi kosong; pemilik dapat mengoreksi di Ruang Kendali.', properties: Object.fromEntries(PROFILE_FIELDS.map(field => [field, { type: 'string' }])) },
        letters: { type: 'object', additionalProperties: false, description: 'Katalog lengkap berisi defaultVariant, variants, dan rules.', properties: { defaultVariant: { type: 'string' }, variants: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { id: { type: 'string' }, label: { type: 'string' }, body: { type: 'string' } }, required: ['id', 'body'] } }, rules: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { match: { type: 'array', items: { type: 'string' } }, variant: { type: 'string' } }, required: ['match', 'variant'] } } } },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => setup(options, args), logger, 'jagalamar_setup'),
  }

  const runTool = {
    name: 'jagalamar_run',
    description: 'Menjalankan mesin mandiri di dalam plugin JagaLamar. Semua mode membuka browser nyata dan memerlukan confirm:true. mode=login membuka jendela Chrome dan menunggu Anda masuk ke JobStreet secara manual; mode ini boleh saat dijeda, tidak memakai kuota, dan tidak mengirim lamaran. Mode preview, dry_run, dan apply memerlukan pelamaran aktif dan harus sama dengan mode terkunci. Ketiga mode memakai AI untuk memahami kriteria dan profil, menyusun kueri, menilai judul/kartu, lalu menilai deskripsi lengkap sebelum memilih kandidat. Bila model tidak tersedia, proses gagal tanpa membuka browser; tidak ada fallback ke pencocokan kata kunci. preview tidak mengirim, dry_run mencoba formulir sampai halaman tinjauan tanpa menekan kirim. apply memproses lebih dulu item antrean yang disetujui pemilik, lalu rekomendasi yang belum sempat dikirim, lalu kandidat baru yang direkomendasikan AI; setiap item tetap wajib lolos batas objektif dengan data terbaru dan dibatasi sisa kuota harian. Hasil apply mencakup lokasi log serta jumlah terkirim sebelum dan sesudah.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['login', 'preview', 'dry_run', 'apply'], description: 'login = buka jendela Chrome dan tunggu login JobStreet manual tanpa mengirim; preview = Hanya mencari; dry_run = Minta tinjauan; apply = Langsung apply. Untuk ketiga mode non-login, nilainya harus sama dengan plugin.runMode.mode yang terkunci.' },
        confirm: { type: 'boolean', description: 'Wajib true setelah pemilik menyetujui mode dan batas ini secara eksplisit.' },
        limit: { type: 'integer', description: 'Batas tambahan berupa bilangan bulat positif. Untuk apply, dibatasi sisa batas harian; dry_run maksimal 5; preview maksimal 30. Pada preview, limit adalah jumlah kandidat yang ditampilkan; mesin dapat membuka halaman detail kandidat lain dalam antrean hingga batas internal untuk menilai kecocokan. Mode login tidak memakai limit.' },
      },
      required: ['mode'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    timeoutMs: options.runTimeoutMs + 30000,
    execute: toolResult(async (args, exec) => runAutomation(options, args, exec.signal), logger, 'jagalamar_run'),
  }

  const reportsTool = {
    name: 'jagalamar_reports',
    description: 'Akses baca saja ke laporan lokal JagaLamar. action=list (bawaan) menampilkan daftar ringkasan Markdown, laporan Excel, dan dokumen Word yang dikenali di folder reports aplikasi. action=summary mengembalikan ringkasan singkat terstruktur untuk tanggal tertentu atau tanggal terbaru: lolos kriteria/terkirim, perlu ditinjau, lalu ditolak berskor cukup tinggi; setiap kandidat memuat judul, perusahaan, gaji, alasan, dan tautan. Sampaikan ringkasan ini kepada pengguna setelah proses selesai; action=read_markdown hanya membaca teks Markdown jika diperlukan. Berkas Excel dan Word dibuka dari Ruang Kendali atau ditampilkan sebagai kartu berkas.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read_markdown', 'summary'], default: 'list' },
        date: { type: 'string', description: 'Tanggal opsional dengan format YYYY-MM-DD.' },
        limit: { type: 'integer', description: 'Khusus list: jumlah laporan maksimal yang dikembalikan, 1 sampai 100, bawaan 20.' },
        maxChars: { type: 'integer', description: 'Khusus read_markdown: batas jumlah karakter teks. Bawaannya mengikuti batas keluaran yang diatur.' },
      },
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => reports(options, args), logger, 'jagalamar_reports'),
  }

  const verifyTool = {
    name: 'jagalamar_verify',
    description: 'Menjalankan pemeriksaan bukti baca saja memakai mesin mandiri JagaLamar. Pemeriksaan membuka browser nyata, membaca daftar lamaran di situs, lalu membandingkan judul lowongan yang tercatat terkirim hari ini tanpa mengirim apa pun. Memerlukan confirm:true, pelamaran otomatis aktif, dan tidak ada proses lain yang berjalan. Hasil mencakup teks pemeriksaan dan lokasi log lokal. Pemeriksaan ini tidak membuktikan wawancara atau tawaran kerja.',
    parameters: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', description: 'Wajib true setelah pemilik menyetujui pembukaan browser nyata untuk pemeriksaan.' },
      },
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    timeoutMs: options.verifyTimeoutMs + 30000,
    execute: toolResult(async (args, exec) => verifySite(options, args, exec.signal), logger, 'jagalamar_verify'),
  }

  const scheduleTool = {
    name: 'jagalamar_schedule',
    description: `Membaca atau mengubah jam jadwal harian JagaLamar melalui layanan jadwal DeepSeek Harness. action=get menampilkan jadwal dan waktu berikutnya. action=plan memeriksa usulan jam HH:MM 24 jam WIB tanpa mengubah jadwal. action=apply dengan confirm:true dan expectedUpdatedAt menyimpan jam baru untuk jadwal harian yang ada, atau membuat jadwal harian bila belum ada. Jadwal memakai mode yang sedang terkunci dan tidak bisa memilih mode sendiri. Mengubah jadwal tidak mengaktifkan pelamaran dan tidak mengirim lamaran. Bila belum ada jadwal, jadwal baru memakai target sesi baru dan instruksi aman yang menghormati status jeda plugin serta mode terkunci. Saat plugin diaktifkan atau mode dikunci, jadwal harian ${SCHEDULE_DEFAULT_TIME} WIB dibuat otomatis bila belum ada. Jadwal berjalan hanya selama DeepSeek Harness terbuka; pada mode apply antrean apply berikutnya diproses lebih dulu sebelum pencarian lowongan baru.`,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'plan', 'apply'] },
        confirm: { type: 'boolean', description: 'Wajib true hanya untuk action=apply.' },
        time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', description: 'Jam harian 24 jam HH:MM dalam WIB, misalnya 05:30 atau 19:45.' },
        expectedUpdatedAt: { type: 'string', nullable: true, description: 'Nilai dari action=plan; apply ditolak bila jadwal berubah lebih dulu.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async args => {
      if (args.action === 'get') return getSchedule(options.scheduleProvider)
      if (args.action === 'plan') return planSchedule(options.scheduleProvider, { time: args.time })
      if (args.action === 'apply') return applySchedule(options.scheduleProvider, { time: args.time, confirm: args.confirm === true, expectedUpdatedAt: args.expectedUpdatedAt })
      throw new JagaLamarError('INVALID_SCHEDULE_ACTION', 'Gunakan action "get", "plan", atau "apply".')
    }, logger, 'jagalamar_schedule'),
  }

  return [statusTool, controlTool, settingsTool, setupTool, scheduleTool, runTool, reportsTool, verifyTool]
}

export function apply(ctx, rawConfig = {}) {
  const scheduleProvider = () => ctx.get?.('schedule')
  const openFile = async absolutePath => {
    const desktopFiles = ctx.get?.('desktopFiles')
    if (!desktopFiles || typeof desktopFiles.open !== 'function') {
      throw new JagaLamarError('FILE_OPEN_UNAVAILABLE', 'Layanan pembuka berkas desktop tidak tersedia pada pemasangan ini.')
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const opened = await desktopFiles.open({ path: absolutePath }, controller.signal)
      if (!opened?.opened) throw new Error('Aplikasi desktop tidak mengonfirmasi berkas terbuka.')
      return opened
    } catch (error) {
      if (error instanceof JagaLamarError) throw error
      throw new JagaLamarError('FILE_OPEN_FAILED', `Berkas tidak dapat dibuka di aplikasi desktop: ${error?.message ?? error}`)
    } finally {
      clearTimeout(timer)
    }
  }
  const options = { ...normalizeConfig(rawConfig), scheduleProvider, openFile, ai: createAiService(ctx) }
  const tools = createTools(options, ctx.logger)
  for (const tool of tools) ctx.tools.register(tool)

  const skillFile = skillFilePath()
  const content = readFileSync(skillFile, 'utf8')
  const description = 'Gunakan Job-Hunting-Agent (id keterampilan job-hunting-agent) melalui plugin JagaLamar untuk mengurus pelamaran kerja JobStreet: periksa keadaan pelamaran otomatis, lihat kandidat, coba formulir tanpa mengirim, jeda atau aktifkan kembali, ubah pengaturan yang didukung, baca laporan, periksa bukti di situs, dan kirim dalam batas harian hanya dengan izin eksplisit. Ruang Kendali adalah halaman pendampingnya di sidebar.'
  ctx.skills.register({
    name: SKILL_ID,
    description,
    whenToUse: 'Muat saat pengguna bertanya tentang JagaLamar, Ruang Kendali, Job-Hunting-Agent, status pelamaran JobStreet, kandidat lowongan, pratinjau, uji formulir tanpa kirim, jeda atau aktifkan kembali, perubahan pengaturan, laporan, pemeriksaan di situs, atau proses pelamaran harian yang meminta izin.',
    content,
    source: 'custom',
    path: skillFile,
    resourceBase: { kind: 'directory', path: path.dirname(skillFile) },
    invocation: { modelInvocable: true, userInvocable: true },
  })

  async function readSchedule() {
    const snapshot = await getSchedule(scheduleProvider)
    return snapshot.available ? snapshot.schedule : null
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => registerUiRoutes(ctx, options, { readSchedule, scheduleProvider }), 'jagalamar: Ruang Kendali routes')
  }
  ctx.logger?.info?.(`[jagalamar] ${PLUGIN_NAME} ${PLUGIN_VERSION}: registered ${tools.map(tool => tool.name).join(', ')} and skill ${SKILL_DISPLAY_NAME} (${SKILL_ID}); gate=${options.stateDir}`)
}

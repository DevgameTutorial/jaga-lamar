/**
 * JagaLamar — DeepSeek Harness Host half.
 *
 * Registers one runtime skill (canonical kebab-case id `job-hunting-agent`,
 * displayed as Job-Hunting-Agent), six explicit-confirmation tools, and the
 * authenticated HTTP surface used by the native Ruang Kendali client panel.
 * The browser half lives in client.js and imports no Harness Client package.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  JagaLamarError, PLUGIN_NAME, PLUGIN_VERSION, SKILL_DISPLAY_NAME, SKILL_ID,
  control, getStatus, normalizeConfig, reports, runAutomation, settings, skillFilePath, verifySite,
} from './src/core.js'
import { registerUiRoutes } from './src/ui-api.js'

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
    description: 'Membaca keadaan JagaLamar tanpa membuka browser atau mengubah apa pun: status pelamaran otomatis (dijeda/aktif), keadaan otomasi lama, jadwal Windows (aktif/dimatikan), program lama yang masih berjalan, jumlah lamaran terkirim hari ini, sisa batas harian, target minimum, dan laporan terbaru.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async () => getStatus(options), logger, 'jagalamar_status'),
  }

  const controlTool = {
    name: 'jagalamar_control',
    description: 'Hanya mengatur status aktif atau jeda pelamaran otomatis di plugin JagaLamar. action=pause langsung menjeda dan bersifat melindungi. action=resume mengaktifkan kembali untuk proses berikutnya yang sudah dikonfirmasi dan WAJIB confirm:true; permintaan ditolak bila otomasi lama belum berhenti sepenuhnya. Tindakan ini tidak mengubah jadwal Windows atau berkas status otomasi lama dan tidak mengirim lamaran.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pause', 'resume'], description: 'pause = jeda untuk melindungi akun; resume = izinkan proses berikutnya yang sudah dikonfirmasi.' },
        confirm: { type: 'boolean', description: 'Wajib true untuk action=resume.' },
        reason: { type: 'string', description: 'Alasan singkat yang disimpan bersama status aktif atau jeda.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async args => control(options, args), logger, 'jagalamar_control'),
  }

  const settingsTool = {
    name: 'jagalamar_settings',
    description: 'Membaca, meninjau, atau menyimpan pengaturan JagaLamar yang didukung secara atomik. get mengembalikan pengaturan yang sudah dibersihkan dari data identitas dan kontak beserta revisi konfigurasi. plan memeriksa satu usulan perubahan, menampilkan nilai sebelum dan sesudah tanpa menulis, lalu mengembalikan revisi itu. apply menulis perubahan yang sama hanya dengan confirm:true, membuat cadangan, dan tidak pernah mengaktifkan pelamaran otomatis atau mengirim lamaran. Sertakan expectedRevision dari hasil tinjauan agar penyimpanan ditolak bila konfigurasi berubah setelah ditinjau. Isian yang didukung: keywords[] (kata kunci pekerjaan), areas[] (lokasi yang diterima), areaSearchCenters[] (satu kota awal pencarian), expectedSalary (gaji bulanan yang diharapkan dalam rupiah), maxPerDay (batas maksimal 0 sampai batas yang diizinkan), minPerDay (target minimum 0 sampai maxPerDay, hanya untuk laporan), minScore (nilai kecocokan minimum 0 sampai 10), minListedSalary (gaji minimum yang tercantum di lowongan).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'plan', 'apply'], description: 'get = baca; plan = periksa draf; apply = simpan setelah konfirmasi eksplisit.' },
        confirm: { type: 'boolean', description: 'Wajib true hanya untuk action=apply.' },
        expectedRevision: { type: 'string', description: 'Revisi konfigurasi dari hasil tinjauan. Bila diisi, apply menolak penyimpanan saat konfigurasi sudah berubah.' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Kata kunci atau nama posisi yang dicari.' },
        areas: { type: 'array', items: { type: 'string' }, description: 'Kota atau kecamatan yang diterima sebagai lokasi lowongan.' },
        areaSearchCenters: { type: 'array', items: { type: 'string' }, description: 'Satu kota awal pencarian yang didukung versi ini.' },
        expectedSalary: { type: 'integer', description: 'Gaji bulanan yang diharapkan dalam rupiah.' },
        maxPerDay: { type: 'integer', description: 'Batas maksimal lamaran per hari. Tidak boleh melebihi batas yang diizinkan plugin.' },
        minPerDay: { type: 'integer', description: 'Target minimum lamaran per hari untuk laporan. Tidak pernah menjadi alasan melonggarkan kriteria.' },
        minScore: { type: 'integer', description: 'Nilai kecocokan lowongan minimum dari 0 sampai 10.' },
        minListedSalary: { type: 'integer', description: 'Gaji bulanan terendah yang harus tercantum di lowongan. Di bawah angka ini lowongan dilewati.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => settings(options, args), logger, 'jagalamar_settings'),
  }

  const runTool = {
    name: 'jagalamar_run',
    description: 'Menjalankan aplikasi lokal jobstreet-auto melalui penghubung JagaLamar yang diizinkan. Memerlukan pelamaran otomatis dalam keadaan aktif, otomasi lama sudah berhenti sepenuhnya, dan confirm:true karena semua mode membuka browser nyata dan menyentuh JobStreet. mode=preview membaca kandidat dan nilainya tanpa mengirim; mode=dry_run mencoba formulir nyata sampai halaman tinjauan tanpa menekan kirim; mode=apply dapat mengirim lamaran nyata dan dibatasi ketat oleh sisa batas harian. Hasil mencakup lokasi log proses serta jumlah terkirim sebelum dan sesudah.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['preview', 'dry_run', 'apply'], description: 'preview = lihat kandidat; dry_run = coba formulir tanpa mengirim; apply = kirim lamaran nyata dalam batas harian.' },
        confirm: { type: 'boolean', description: 'Wajib true setelah pemilik menyetujui mode dan batas ini secara eksplisit.' },
        limit: { type: 'integer', description: 'Batas tambahan berupa bilangan bulat positif. Untuk apply, dibatasi sisa batas harian; dry_run maksimal 5; preview maksimal 30.' },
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
    description: 'Akses baca saja ke laporan lokal JagaLamar. action=list (bawaan) menampilkan daftar ringkasan Markdown, laporan Excel, dan dokumen Word yang dikenali di folder reports aplikasi, beserta tanggal, jenis, ukuran berkas, dan waktu perubahan. action=read_markdown mengembalikan ringkasan Markdown terbaru atau untuk tanggal tertentu agar agen dapat menjelaskan hasil dan kegagalan. Berkas biner Excel dan Word ditampilkan dengan tool present/document, bukan diurai di sini.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read_markdown'], default: 'list' },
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
    description: 'Menjalankan pemeriksaan bukti baca saja memakai verify.py milik aplikasi. Pemeriksaan membuka browser nyata, membaca daftar lamaran di situs, lalu membandingkan judul lowongan yang tercatat terkirim hari ini tanpa mengirim apa pun. Memerlukan confirm:true, pelamaran otomatis aktif, tidak ada proses lain yang berjalan, dan otomasi lama sudah berhenti sepenuhnya. Hasil mencakup teks pemeriksaan dan lokasi log lokal. Pemeriksaan ini tidak membuktikan wawancara atau tawaran kerja.',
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

  return [statusTool, controlTool, settingsTool, runTool, reportsTool, verifyTool]
}

export function apply(ctx, rawConfig = {}) {
  const options = normalizeConfig(rawConfig)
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
    const schedule = ctx.get?.('schedule')
    if (!schedule || typeof schedule.catalog !== 'function') return null
    const rows = await schedule.catalog()
    if (!Array.isArray(rows)) return null
    const row = rows.find(item => typeof item?.title === 'string' && item.title.toLowerCase().includes('jagalamar'))
    if (!row) return null
    return {
      id: row.id,
      title: row.title,
      status: row.status ?? null,
      scheduledAt: row.scheduledAt ?? null,
      scheduledAtLocal: row.scheduledAtLocal ?? null,
    }
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => registerUiRoutes(ctx, options, { readSchedule }), 'jagalamar: Ruang Kendali routes')
  }
  ctx.logger?.info?.(`[jagalamar] ${PLUGIN_NAME} ${PLUGIN_VERSION}: registered ${tools.map(tool => tool.name).join(', ')} and skill ${SKILL_DISPLAY_NAME} (${SKILL_ID}); gate=${options.stateDir}`)
}

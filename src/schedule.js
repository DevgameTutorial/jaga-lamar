/**
 * Pengaturan jadwal harian JagaLamar melalui layanan jadwal milik DSH.
 * Semua waktu disimpan dalam WIB (Asia/Jakarta) dan tidak mengaktifkan plugin.
 */
import { JagaLamarError } from './core.js'

export const SCHEDULE_TIMEZONE = 'Asia/Jakarta'
export const SCHEDULE_DEFAULT_TIME = '05:00'
export const SCHEDULE_TITLE = 'JagaLamar — Lamaran kerja harian terjaga'
export const SCHEDULE_PROMPT = 'Jalankan tugas harian JagaLamar. Muat panduan job-hunting-agent lalu periksa jagalamar_status beserta jadwal DSH-nya. Bila pelamaran otomatis sedang dijeda, ada proses berjalan, plugin.runMode.mode belum dikunci, sisa kuota efektif nol, atau jagalamar_status gagal dibaca, jangan jalankan proses apa pun dan laporkan keadaannya. Bila aktif dan mode sudah terkunci, panggil jagalamar_run satu kali saja dengan mode yang sama dengan plugin.runMode.mode dan confirm: true. Untuk apply, jangan isi limit agar memakai sisa kuota harian; untuk preview limit 10; untuk dry_run limit 3. Jangan memilih atau mengganti mode dan jangan mengulang run. Pada mode apply, mesin memproses antrean apply berikutnya lebih dulu sebelum memeriksa lowongan baru; jangan mengubah urutan itu. Patuhi kriteria, batas maksimal, serta profil dan surat yang sudah disimpan. Setelah proses selesai, panggil jagalamar_reports action=summary untuk tanggal hari ini dan sampaikan ringkasannya kepada pengguna, termasuk hasil item antrean bila ada. Bila hasil run ok:false, completed:false, atau stoppedByPause:true, laporkan kode galat dan exitCode-nya, sebutkan bahwa sisa antrean mungkin belum diproses, dan jangan mencoba lagi di sesi ini. Jangan menyalin log mentah atau laporan detail; tautan lowongan sudah ada di ringkasan. Jangan mengubah pengaturan, jangan mengaktifkan kembali, dan jangan menjalankan pengiriman di luar izin yang sudah diberikan.'

export function normalizeScheduleTime(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) {
    throw new JagaLamarError('INVALID_SCHEDULE_TIME', 'Jam harus memakai format 24 jam HH:MM di WIB, misalnya 05:30 atau 19:45.')
  }
  return value.trim()
}

// DSH menerima waktu harian dalam format HH:mm:ss (boleh pecahan detik),
// sedangkan input jam di Ruang Kendali dan berkas rencana memakai HH:mm.
export function dshDailyTime(value) {
  return `${normalizeScheduleTime(value)}:00`
}

function clockTime(value) {
  if (typeof value !== 'string') return null
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,3})?)?$/.exec(value.trim())
  return match ? `${match[1]}:${match[2]}` : null
}

export function projectSchedule(entry) {
  if (!entry) return null
  const clock = scheduleClock(entry)
  const scheduledAtLocal = entry.scheduledAtLocal ?? jakartaLocalIso(entry.scheduledAt)
  return {
    id: entry.id,
    title: entry.title,
    status: entry.status ?? null,
    scheduledAt: entry.scheduledAt ?? null,
    scheduledAtLocal,
    kind: entry.kind ?? null,
    time: clock.time,
    timeZone: clock.timeZone,
    rrule: typeof entry.rrule === 'string' ? entry.rrule : null,
    updatedAt: entry.updatedAt ?? null,
  }
}

// Katalog layanan DSH dapat hanya membawa scheduledAt (UTC). Turunkan waktu
// WIB untuk tampilan "Jadwal berikutnya" agar kartu Ruang Kendali tidak kosong.
function jakartaLocalIso(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const moment = new Date(value)
  if (Number.isNaN(moment.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHEDULE_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(moment)
  const pick = type => parts.find(part => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}:${pick('second')}+07:00`
}

export function scheduleClock(entry) {
  if (!entry) return { time: null, timeZone: SCHEDULE_TIMEZONE }
  if (entry.kind === 'daily' && typeof entry.time === 'string') {
    return { time: clockTime(entry.time), timeZone: entry.timeZone || SCHEDULE_TIMEZONE }
  }
  if (typeof entry.rrule === 'string') {
    const start = /DTSTART(?:;TZID=([^:;\n]+))?:\d{8}T(\d{2})(\d{2})/.exec(entry.rrule)
    const hour = /(?:^|[;\n])BYHOUR=(\d{1,2})/.exec(entry.rrule)
    const minute = /(?:^|[;\n])BYMINUTE=(\d{1,2})/.exec(entry.rrule)
    const hh = hour ? hour[1].padStart(2, '0') : start?.[2]
    const mm = minute ? minute[1].padStart(2, '0') : start?.[3]
    if (hh !== undefined && mm !== undefined) {
      return { time: `${hh}:${mm}`, timeZone: start?.[1] || entry.timeZone || SCHEDULE_TIMEZONE }
    }
  }
  return { time: null, timeZone: entry.timeZone || SCHEDULE_TIMEZONE }
}

function service(provider) {
  const value = typeof provider === 'function' ? provider() : provider
  if (!value || typeof value.catalog !== 'function') {
    throw new JagaLamarError('SCHEDULE_UNAVAILABLE', 'Layanan jadwal otomatis DeepSeek Harness tidak tersedia pada profil ini.')
  }
  return value
}

async function findTask(provider) {
  const svc = service(provider)
  const rows = await svc.catalog()
  if (!Array.isArray(rows)) throw new JagaLamarError('SCHEDULE_UNAVAILABLE', 'Daftar jadwal DeepSeek Harness tidak dapat dibaca.')
  const matches = rows.filter(item => {
    if (!item || typeof item !== 'object') return false
    const title = typeof item.title === 'string' ? item.title.toLowerCase() : ''
    const prompt = typeof item.prompt === 'string' ? item.prompt.toLowerCase() : ''
    return title.includes('jagalamar') || prompt.includes('tugas harian jagalamar')
  })
  return matches.find(item => item.status === 'active') ?? matches[0] ?? null
}

export async function getSchedule(provider) {
  try {
    const entry = await findTask(provider)
    const clock = scheduleClock(entry)
    return {
      ok: true,
      available: true,
      installed: Boolean(entry),
      schedule: projectSchedule(entry),
      defaultTime: clock.time || SCHEDULE_DEFAULT_TIME,
      timeZone: clock.timeZone || SCHEDULE_TIMEZONE,
    }
  } catch (error) {
    if (error?.name === 'JagaLamarError') {
      return { ok: true, available: false, installed: false, schedule: null, defaultTime: SCHEDULE_DEFAULT_TIME, timeZone: SCHEDULE_TIMEZONE, reason: error.message }
    }
    throw error
  }
}

export async function planSchedule(provider, args = {}) {
  const time = normalizeScheduleTime(args.time)
  const current = await findTask(provider)
  const kind = current ? 'update' : 'create'
  const clock = scheduleClock(current)
  const timeZone = SCHEDULE_TIMEZONE
  const changed = !current || clock.time !== time || clock.timeZone !== SCHEDULE_TIMEZONE || current.prompt !== SCHEDULE_PROMPT
  const before = projectSchedule(current)
  if (before) before.time = clock.time
  return {
    ok: true,
    action: kind,
    changed,
    before,
    proposed: { title: current?.title ?? SCHEDULE_TITLE, kind: 'daily', time, timeZone: SCHEDULE_TIMEZONE },
    time,
    timeZone: SCHEDULE_TIMEZONE,
    expectedUpdatedAt: current ? (current.updatedAt ?? null) : null,
    installed: Boolean(current),
    applied: false,
    note: changed
      ? current
        ? 'Tinjau lalu simpan. Jam berjalan berikutnya mengikuti jadwal harian pukul ' + time + ' WIB. Mengubah jam tidak mengaktifkan atau menjeda pelamaran otomatis.'
        : 'Belum ada jadwal JagaLamar. Simpan untuk membuat jadwal harian pukul ' + time + ' WIB. Jadwal tetap tidak mengaktifkan pelamaran otomatis.'
      : 'Jadwal sudah berjalan pada jam tersebut.',
  }
}

export async function applySchedule(provider, args = {}) {
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengubah jadwal otomatis memerlukan confirm: true dari pemilik akun.')
  }
  const time = normalizeScheduleTime(args.time)
  const plan = await planSchedule(provider, { time })
  if (!plan.installed && args.expectedUpdatedAt !== undefined && args.expectedUpdatedAt !== null) {
    throw new JagaLamarError('SCHEDULE_STALE', 'Jadwal berubah setelah ditinjau. Muat ulang lalu tinjau kembali.')
  }
  if (plan.installed && args.expectedUpdatedAt !== plan.expectedUpdatedAt) {
    throw new JagaLamarError('SCHEDULE_STALE', 'Jadwal berubah setelah ditinjau. Muat ulang lalu tinjau kembali.')
  }
  const svc = service(provider)
  let result
  if (!plan.installed) {
    result = await svc.create({
      title: SCHEDULE_TITLE,
      prompt: SCHEDULE_PROMPT,
      timing: { kind: 'daily', daily: { time: dshDailyTime(time), time_zone: SCHEDULE_TIMEZONE } },
      target: { kind: 'new' },
    })
  } else if (!plan.changed) {
    return { ok: true, action: 'apply', applied: false, schedule: plan.before, note: plan.note }
  } else {
    result = await svc.edit({
      id: plan.before.id,
      action: 'update',
      patch: { timing: { kind: 'daily', daily: { time: dshDailyTime(time), time_zone: SCHEDULE_TIMEZONE } }, prompt: SCHEDULE_PROMPT },
      ...(plan.expectedUpdatedAt === null ? {} : { expectedUpdatedAt: plan.expectedUpdatedAt }),
    })
  }
  if (result?.code === 'schedule_conflict') throw new JagaLamarError('SCHEDULE_STALE', 'Jadwal berubah setelah ditinjau. Muat ulang lalu tinjau kembali.')
  if (result?.code === 'schedule_not_found') throw new JagaLamarError('SCHEDULE_NOT_FOUND', 'Jadwal JagaLamar tidak ditemukan lagi. Muat ulang keadaan terbaru.')
  return {
    ok: true,
    action: 'apply',
    applied: true,
    schedule: projectSchedule(result),
    time,
    timeZone: SCHEDULE_TIMEZONE,
    note: 'Jadwal harian disimpan untuk pukul ' + time + ' WIB. Mengubah jam tidak mengubah status jeda atau aktif pelamaran dan tidak mengirim lamaran.',
  }
}

export async function ensureSchedulePrompt(provider) {
  let current
  try {
    current = await findTask(provider)
  } catch (error) {
    return { ok: false, updated: false, installed: false, reason: error?.message ?? String(error) }
  }
  if (!current) return { ok: true, updated: false, installed: false }
  if (current.prompt === SCHEDULE_PROMPT) return { ok: true, updated: false, installed: true }
  try {
    const svc = service(provider)
    const result = await svc.edit({
      id: current.id,
      action: 'update',
      patch: { prompt: SCHEDULE_PROMPT },
      ...(current.updatedAt === undefined ? {} : { expectedUpdatedAt: current.updatedAt }),
    })
    if (result?.code === 'schedule_conflict') return { ok: false, updated: false, installed: true, code: 'schedule_conflict' }
    if (result?.code === 'schedule_not_found') return { ok: false, updated: false, installed: true, code: 'schedule_not_found' }
    return { ok: true, updated: true, installed: true }
  } catch (error) {
    return { ok: false, updated: false, installed: true, reason: error?.message ?? String(error) }
  }
}

/**
 * Pastikan jadwal harian JagaLamar ada di DSH dan memakai instruksi terbaru.
 * Dipanggil saat pemilik mengaktifkan plugin atau mengunci mode penjalanan.
 * Jadwal yang belum ada dibuat pada jam bawaan 05:00 WIB; jadwal yang sudah
 * ada tidak diubah jamnya. Jadwal yang sedang dijeda di DSH tidak diaktifkan
 * diam-diam: hasil mengembalikan schedule.status agar UI dapat meminta tindakan
 * pemilik. Fungsi ini tidak mengubah status jeda plugin dan tidak mengirim
 * lamaran.
 */
export async function ensureSchedule(provider, args = {}) {
  try {
    const current = await findTask(provider)
    const svc = service(provider)
    if (!current) {
      const time = normalizeScheduleTime(args.time || SCHEDULE_DEFAULT_TIME)
      const result = await svc.create({
        title: SCHEDULE_TITLE,
        prompt: SCHEDULE_PROMPT,
        timing: { kind: 'daily', daily: { time: dshDailyTime(time), time_zone: SCHEDULE_TIMEZONE } },
        target: { kind: 'new' },
      })
      return {
        ok: true,
        available: true,
        installed: true,
        created: true,
        updated: false,
        schedule: projectSchedule(result),
        time,
        timeZone: SCHEDULE_TIMEZONE,
        note: `Jadwal harian DSH pukul ${time} WIB dibuat agar pelamaran berjalan selama DeepSeek Harness terbuka.`,
      }
    }
    let schedule = current
    let updated = false
    if (current.prompt !== SCHEDULE_PROMPT) {
      const result = await svc.edit({
        id: current.id,
        action: 'update',
        patch: { prompt: SCHEDULE_PROMPT },
        ...(current.updatedAt === undefined ? {} : { expectedUpdatedAt: current.updatedAt }),
      })
      if (result?.code === 'schedule_conflict') {
        return { ok: false, available: true, installed: true, created: false, updated: false, code: 'schedule_conflict', reason: 'Jadwal berubah saat instruksi diperbarui. Muat ulang keadaan terbaru.', schedule: projectSchedule(current) }
      }
      if (result?.code === 'schedule_not_found') {
        return { ok: false, available: true, installed: false, created: false, updated: false, code: 'schedule_not_found', reason: 'Jadwal JagaLamar tidak ditemukan saat instruksi diperbarui. Muat ulang keadaan terbaru.' }
      }
      if (result && typeof result === 'object') {
        schedule = result
        updated = true
      }
    }
    const clock = scheduleClock(schedule)
    return {
      ok: true,
      available: true,
      installed: true,
      created: false,
      updated,
      schedule: projectSchedule(schedule),
      time: clock.time,
      timeZone: clock.timeZone,
      note: schedule.status === 'active'
        ? 'Jadwal harian DSH sudah tersedia. Pelamaran berjalan pada jam jadwal selama DeepSeek Harness terbuka, plugin aktif, dan mode terkunci.'
        : 'Jadwal harian DSH ada tetapi sedang dijeda di DSH. Aktifkan jadwal agar pelamaran terjadwal berjalan.',
    }
  } catch (error) {
    if (error?.name === 'JagaLamarError') {
      return { ok: false, available: error.code !== 'SCHEDULE_UNAVAILABLE', installed: false, created: false, updated: false, code: error.code, reason: error.message }
    }
    return { ok: false, available: true, installed: false, created: false, updated: false, reason: `Jadwal harian DSH belum dapat dipastikan: ${error?.message ?? String(error)}` }
  }
}

/**
 * Aktifkan kembali jadwal JagaLamar yang sedang dijeda di DSH. Hanya dipanggil
 * atas tindakan eksplisit pemilik; tidak mengubah status plugin.
 */
export async function resumeSchedule(provider, args = {}) {
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengaktifkan kembali jadwal DSH memerlukan confirm: true dari pemilik akun.')
  }
  let current
  try {
    current = await findTask(provider)
  } catch (error) {
    if (error?.name === 'JagaLamarError') throw error
    throw new JagaLamarError('SCHEDULE_UNAVAILABLE', `Jadwal DeepSeek Harness tidak dapat diperiksa: ${error?.message ?? error}`)
  }
  if (!current) {
    throw new JagaLamarError('SCHEDULE_NOT_FOUND', 'Belum ada jadwal JagaLamar yang dapat diaktifkan. Buat jadwal harian terlebih dahulu.')
  }
  if (current.status === 'active') {
    return { ok: true, action: 'resume', applied: false, schedule: projectSchedule(current), note: 'Jadwal JagaLamar sudah aktif.' }
  }
  const svc = service(provider)
  let result
  try {
    result = await svc.edit({
      id: current.id,
      action: 'update',
      patch: { active: true },
      ...(current.updatedAt === undefined ? {} : { expectedUpdatedAt: current.updatedAt }),
    })
  } catch (error) {
    throw new JagaLamarError('SCHEDULE_UNSUPPORTED', `Jadwal JagaLamar tidak dapat diaktifkan dari plugin: ${error?.message ?? error}. Buka halaman jadwal DeepSeek Harness.`)
  }
  if (result?.code === 'schedule_conflict') throw new JagaLamarError('SCHEDULE_STALE', 'Jadwal berubah setelah halaman dibaca. Muat ulang lalu coba lagi.')
  if (result?.code === 'schedule_not_found') throw new JagaLamarError('SCHEDULE_NOT_FOUND', 'Jadwal JagaLamar tidak ditemukan lagi. Muat ulang keadaan terbaru.')
  if (result?.code) throw new JagaLamarError('SCHEDULE_UNSUPPORTED', `Jadwal JagaLamar tidak dapat diaktifkan (${result.code}). Buka halaman jadwal DeepSeek Harness.`)
  return {
    ok: true,
    action: 'resume',
    applied: true,
    schedule: projectSchedule(result),
    note: 'Jadwal harian DSH sudah diaktifkan kembali. Pelamaran tetap mengikuti status plugin dan mode terkunci.',
  }
}

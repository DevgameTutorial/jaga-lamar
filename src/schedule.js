/**
 * Pengaturan jadwal harian JagaLamar melalui layanan jadwal milik DSH.
 * Semua waktu disimpan dalam WIB (Asia/Jakarta) dan tidak mengaktifkan plugin.
 */
import { JagaLamarError } from './core.js'

export const SCHEDULE_TIMEZONE = 'Asia/Jakarta'
export const SCHEDULE_DEFAULT_TIME = '05:00'
export const SCHEDULE_TITLE = 'JagaLamar — Lamaran kerja harian terjaga'
export const SCHEDULE_PROMPT = 'Jalankan tugas harian JagaLamar. Muat panduan job-hunting-agent lalu periksa jagalamar_status. Bila pelamaran otomatis sedang dijeda, ada proses berjalan, atau plugin.runMode.mode belum dikunci, jangan jalankan proses apa pun dan laporkan keadaannya. Bila aktif dan mode sudah terkunci, jalankan jagalamar_run dengan mode yang sama dengan plugin.runMode.mode dan confirm: true. Jangan memilih atau mengganti mode. Batasnya: preview memakai limit 10, dry_run memakai limit 3, apply tanpa limit agar memakai sisa kuota harian. Patuhi kriteria, batas maksimal, serta profil dan surat yang sudah disimpan. Setelah proses selesai, panggil jagalamar_reports action=summary untuk tanggal hari ini dan sampaikan ringkasannya kepada pengguna. Jangan menyalin log mentah atau laporan detail; tautan lowongan sudah ada di ringkasan. Jangan mengubah pengaturan, jangan mengaktifkan kembali, dan jangan menjalankan pengiriman di luar izin yang sudah diberikan.'

export function normalizeScheduleTime(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) {
    throw new JagaLamarError('INVALID_SCHEDULE_TIME', 'Jam harus memakai format 24 jam HH:MM di WIB, misalnya 05:30 atau 19:45.')
  }
  return value.trim()
}

export function projectSchedule(entry) {
  if (!entry) return null
  const clock = scheduleClock(entry)
  return {
    id: entry.id,
    title: entry.title,
    status: entry.status ?? null,
    scheduledAt: entry.scheduledAt ?? null,
    scheduledAtLocal: entry.scheduledAtLocal ?? null,
    kind: entry.kind ?? null,
    time: clock.time,
    timeZone: clock.timeZone,
    rrule: typeof entry.rrule === 'string' ? entry.rrule : null,
    updatedAt: entry.updatedAt ?? null,
  }
}

export function scheduleClock(entry) {
  if (!entry) return { time: null, timeZone: SCHEDULE_TIMEZONE }
  if (entry.kind === 'daily' && typeof entry.time === 'string') {
    return { time: entry.time, timeZone: entry.timeZone || SCHEDULE_TIMEZONE }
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
  return rows.find(item => typeof item?.title === 'string' && item.title.toLowerCase().includes('jagalamar')) ?? null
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
      timing: { kind: 'daily', daily: { time, time_zone: SCHEDULE_TIMEZONE } },
      target: { kind: 'new' },
    })
  } else if (!plan.changed) {
    return { ok: true, action: 'apply', applied: false, schedule: plan.before, note: plan.note }
  } else {
    result = await svc.edit({
      id: plan.before.id,
      action: 'update',
      patch: { timing: { kind: 'daily', daily: { time, time_zone: SCHEDULE_TIMEZONE } }, prompt: SCHEDULE_PROMPT },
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

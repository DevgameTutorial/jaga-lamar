/**
 * Antrean apply berikutnya (apply-queue.json).
 *
 * Modul ini dipakai Host Node dan berbagi protokol berkas dengan mesin Python:
 * kunci apply-queue.lock (exclusive create, dianggap basi setelah 20 detik),
 * tulis atomik lewat berkas sementara lalu rename, dan berkas yang belum ada
 * berarti antrean kosong. JSON rusak tidak pernah ditimpa; pembacaan melempar
 * QUEUE_INVALID agar pilihan pengguna tidak hilang diam-diam.
 *
 * Di berkas, riwayat disimpan berurutan lama ke baru. Respons API membalik
 * 30 entri terbaru agar yang paling baru tampil lebih dulu.
 */

import {
  closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync,
  unlinkSync, writeFileSync, writeSync,
} from 'node:fs'
import path from 'node:path'
import { JagaLamarError } from './core.js'

export const QUEUE_FILE_NAME = 'apply-queue.json'
export const QUEUE_LOCK_NAME = 'apply-queue.lock'
export const QUEUE_VERSION = 1
export const QUEUE_TTL_DAYS = 7
export const QUEUE_HISTORY_LIMIT = 30
export const QUEUE_HISTORY_STORED_LIMIT = 50
export const QUEUE_LOCK_STALE_MS = 20_000
export const QUEUE_LOCK_RETRY_MS = 50
export const QUEUE_LOCK_TIMEOUT_MS = 3_000
export const QUEUE_MAX_JOBS_PER_REQUEST = 200
export const QUEUE_JOB_URL_BASE = 'https://id.jobstreet.com'

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/
const JOB_ID_MAX = 200
const DAY_MS = 24 * 60 * 60 * 1000

export const QUEUE_LABELS = {
  eligible: 'Bisa dimasukkan ke antrean berikutnya.',
  confirm_location: 'Lokasi lowongan belum pasti; perlu konfirmasi sebelum diantrekan.',
  confirm_location_single: 'Butuh konfirmasi lokasi dan harus ditambahkan satu per satu.',
  carryover: 'Akan dibawa otomatis ke apply berikutnya.',
  transient_or_manual: 'Penilaian AI belum berhasil atau perlu ditinjau manual; belum bisa diantrekan.',
  not_eligible: 'Belum memenuhi syarat untuk diantrekan.',
  processed: 'Sudah diproses pada sesi ini; tidak perlu diantrekan.',
  rejected: 'Tidak memenuhi syarat.',
  already_sent: 'Lamaran untuk lowongan ini sudah terkirim.',
  needs_check: 'Status lamaran ini masih perlu diperiksa; belum bisa diantrekan.',
  dropped: 'Lowongan ini sudah dilewati dari antrean pada sesi ini.',
  expired: 'Antrean lowongan ini sudah kedaluwarsa pada sesi ini.',
  already_queued: 'Sudah ada di antrean.',
  not_in_run: 'Lowongan tidak ditemukan pada catatan sesi ini.',
  location_prompt_fallback: 'Lokasi lowongan belum dapat dipastikan. Tetap masukkan ke antrean berikutnya?',
}

export function queuePaths(dataDir) {
  const dir = path.resolve(String(dataDir ?? ''))
  return {
    dir,
    file: path.join(dir, QUEUE_FILE_NAME),
    lock: path.join(dir, QUEUE_LOCK_NAME),
    runsDir: path.join(dir, 'runs'),
  }
}

function asNumber(value, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function asText(value) {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim()
}

function compareText(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''))
}

function emptyQueueDoc() {
  return { version: QUEUE_VERSION, updated_at: null, items: [], history: [] }
}

function invalidQueue(message, details) {
  return new JagaLamarError('QUEUE_INVALID', message, details)
}

/**
 * Baca berkas antrean. Berkas hilang berarti antrean kosong; JSON rusak,
 * versi tak dikenal, atau bentuk yang salah melempar QUEUE_INVALID tanpa
 * mengubah berkas di disk.
 */
export function readQueueDoc(dataDir) {
  const { file } = queuePaths(dataDir)
  if (!existsSync(file)) return emptyQueueDoc()
  let raw
  try {
    raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  } catch (error) {
    throw invalidQueue(`Berkas antrean tidak dapat dibaca: ${error?.message ?? error}`, { file })
  }
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    throw invalidQueue('Berkas antrean berisi JSON yang rusak. Berkas dibiarkan apa adanya agar pilihan Anda tidak hilang.', { file })
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw invalidQueue('Berkas antrean tidak berisi objek antrean yang valid.', { file })
  }
  if (data.version !== QUEUE_VERSION) {
    throw invalidQueue(`Versi berkas antrean tidak dikenal (${String(data.version ?? 'tidak ada')}).`, { file, version: data.version ?? null })
  }
  if (data.items !== undefined && !Array.isArray(data.items)) {
    throw invalidQueue('Daftar item antrean di berkas tidak valid.', { file })
  }
  if (data.history !== undefined && !Array.isArray(data.history)) {
    throw invalidQueue('Riwayat antrean di berkas tidak valid.', { file })
  }
  const items = data.items ?? []
  const history = data.history ?? []
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !asText(item.job_id)) {
      throw invalidQueue('Ada item antrean yang tidak memiliki job_id yang valid.', { file })
    }
  }
  for (const entry of history) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw invalidQueue('Ada entri riwayat antrean yang tidak valid.', { file })
    }
  }
  return {
    version: QUEUE_VERSION,
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : null,
    items,
    history,
  }
}

/**
 * Tulis atomik: berkas sementara di folder yang sama lalu rename. Riwayat
 * yang tersimpan dibatasi 50 entri terbaru (lama ke baru).
 */
export function writeQueueDoc(dataDir, doc) {
  const { dir, file } = queuePaths(dataDir)
  mkdirSync(dir, { recursive: true })
  const stored = {
    version: QUEUE_VERSION,
    updated_at: typeof doc.updated_at === 'string' ? doc.updated_at : null,
    items: Array.isArray(doc.items) ? doc.items : [],
    history: Array.isArray(doc.history) ? doc.history.slice(-QUEUE_HISTORY_STORED_LIMIT) : [],
  }
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  writeFileSync(tmp, `${JSON.stringify(stored, null, 2)}\n`, 'utf8')
  try {
    renameSync(tmp, file)
  } catch (error) {
    try { unlinkSync(tmp) } catch {}
    throw error
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Jalankan fungsi di bawah kunci antrean eksklusif. Kunci dibuat dengan
 * exclusive create; kunci basi (>20 detik) dihapus dan dicoba lagi. Percobaan
 * diulang tiap ~50ms sampai batas 3 detik, lalu QUEUE_LOCKED dilempar.
 */
export async function withQueueLock(dataDir, fn) {
  const { dir, lock } = queuePaths(dataDir)
  mkdirSync(dir, { recursive: true })
  const deadline = Date.now() + QUEUE_LOCK_TIMEOUT_MS
  for (;;) {
    let fd = null
    try {
      fd = openSync(lock, 'wx')
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      let stale = false
      try {
        stale = Date.now() - statSync(lock).mtimeMs > QUEUE_LOCK_STALE_MS
      } catch (statError) {
        if (statError?.code === 'ENOENT') continue
      }
      if (stale) {
        try { unlinkSync(lock) } catch {}
        continue
      }
      if (Date.now() >= deadline) {
        throw new JagaLamarError('QUEUE_LOCKED', 'Antrean sedang diubah oleh proses lain. Coba lagi sebentar.', { lock })
      }
      await sleep(QUEUE_LOCK_RETRY_MS)
      continue
    }
    try {
      writeSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }))
    } catch {
      // Isi kunci hanya penanda; keberadaan berkas yang mengunci.
    } finally {
      try { closeSync(fd) } catch {}
    }
    break
  }
  try {
    return await fn()
  } finally {
    try { unlinkSync(lock) } catch {}
  }
}

export function validateRunId(runId) {
  if (typeof runId !== 'string' || !RUN_ID_PATTERN.test(runId) || runId.includes('..')) {
    throw new JagaLamarError('QUEUE_INPUT_INVALID', 'runId tidak valid atau tidak aman dipakai sebagai nama berkas.')
  }
  return runId
}

export function normalizeJobIds(value, { required = true } = {}) {
  if (!Array.isArray(value)) {
    throw new JagaLamarError('QUEUE_INPUT_INVALID', 'jobIds harus berupa daftar id lowongan.')
  }
  if (value.length > QUEUE_MAX_JOBS_PER_REQUEST) {
    throw new JagaLamarError('QUEUE_INPUT_INVALID', `Terlalu banyak lowongan dalam satu permintaan (maksimal ${QUEUE_MAX_JOBS_PER_REQUEST}).`)
  }
  const seen = new Set()
  const ids = []
  for (const raw of value) {
    if (typeof raw !== 'string') {
      throw new JagaLamarError('QUEUE_INPUT_INVALID', 'Setiap item jobIds harus berupa teks id lowongan.')
    }
    const id = raw.trim()
    if (!id || id.length > JOB_ID_MAX || /[\u0000-\u001f\u007f]/.test(id)) {
      throw new JagaLamarError('QUEUE_INPUT_INVALID', 'jobIds berisi id lowongan yang tidak valid.')
    }
    if (!seen.has(id)) {
      seen.add(id)
      ids.push(id)
    }
  }
  if (required && ids.length === 0) {
    throw new JagaLamarError('QUEUE_INPUT_INVALID', 'jobIds minimal berisi satu id lowongan.')
  }
  return ids
}

/**
 * Muat catatan sesi runs/<runId>.json. Hanya catatan kind "jagalamar_run"
 * yang diterima.
 */
export function loadRunRecord(dataDir, runId) {
  validateRunId(runId)
  const { runsDir } = queuePaths(dataDir)
  const file = path.join(runsDir, `${runId}.json`)
  if (!existsSync(file)) {
    throw new JagaLamarError('QUEUE_RUN_NOT_FOUND', `Catatan sesi ${runId} tidak ditemukan.`, { runId })
  }
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw new JagaLamarError('QUEUE_RUN_NOT_FOUND', `Catatan sesi ${runId} tidak dapat dibaca sebagai sesi JagaLamar.`, { runId })
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.kind !== 'jagalamar_run') {
    throw new JagaLamarError('QUEUE_RUN_NOT_FOUND', `Catatan sesi ${runId} bukan catatan sesi JagaLamar.`, { runId })
  }
  return data
}

export function runEvaluations(run) {
  const list = Array.isArray(run?.evaluations) ? run.evaluations : []
  const map = new Map()
  for (const ev of list) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue
    const jobId = asText(ev.job_id)
    if (jobId) map.set(jobId, ev)
  }
  return map
}

/**
 * Catatan sesi pada tanggal yang sama dengan run jangkar. Ringkasan harian
 * menggabungkan semua sesi hari itu, jadi antrean juga harus dapat memvalidasi
 * item yang berasal dari sesi lebih pagi.
 */
function reportRunRecords(dataDir, anchorRun) {
  const { runsDir } = queuePaths(dataDir)
  const anchorId = asText(anchorRun?.run_id)
  const anchorDate = asText(anchorRun?.date) || asText(anchorRun?.started_at).slice(0, 10)
  const records = new Map()
  if (!anchorDate) {
    return anchorId ? [{ run: anchorRun, runId: anchorId }] : []
  }
  if (existsSync(runsDir)) {
    let names = []
    try { names = readdirSync(runsDir) } catch { names = [] }
    for (const name of names) {
      if (!name.endsWith('.json') || name.endsWith('.ai-plan.json')) continue
      let data
      try {
        data = JSON.parse(readFileSync(path.join(runsDir, name), 'utf8').replace(/^\uFEFF/, ''))
      } catch {
        continue
      }
      if (!data || typeof data !== 'object' || Array.isArray(data) || data.kind !== 'jagalamar_run') continue
      const runId = asText(data.run_id) || name.replace(/\.json$/, '')
      const runDate = asText(data.date) || asText(data.started_at).slice(0, 10)
      if (anchorDate && runDate !== anchorDate) continue
      records.set(runId, { run: data, runId })
    }
  }
  if (anchorId && !records.has(anchorId)) records.set(anchorId, { run: anchorRun, runId: anchorId })
  return [...records.values()].sort((a, b) => (
    compareText(a.run?.started_at, b.run?.started_at) || compareText(a.runId, b.runId)
  ))
}

function combinedReportEvaluations(records) {
  const evaluations = new Map()
  for (const record of records) {
    for (const [jobId, evaluation] of runEvaluations(record.run)) {
      evaluations.set(jobId, { evaluation, run: record.run, runId: record.runId })
    }
  }
  return evaluations
}

function combinedEligibility(records, queueDoc) {
  const eligibility = {}
  for (const record of records) {
    Object.assign(eligibility, evaluateEligibility(record.run, queueDoc, record.runId))
  }
  return eligibility
}

function latestHistoryByJob(history) {
  const latest = new Map()
  if (!Array.isArray(history)) return latest
  for (const entry of history) {
    if (!entry || typeof entry !== 'object') continue
    const jobId = asText(entry.job_id)
    if (jobId) latest.set(jobId, entry)
  }
  return latest
}

export function reasonForEvaluation(ev) {
  const reasons = Array.isArray(ev?.reasons)
    ? ev.reasons.map(item => asText(item)).filter(Boolean)
    : []
  const chosen = reasons.find(item => !item.startsWith('Deskripsi tidak menyebut kata kunci peran')) || reasons[0] || ''
  const raw = asText(ev?.note) || chosen || asText(ev?.why)
  return raw.replace(/\s+/g, ' ').trim().slice(0, 300)
}

function locationPrompt(ev) {
  const reason = reasonForEvaluation(ev)
  return `${reason || 'Lokasi lowongan belum dapat dipastikan.'} Tetap masukkan ke antrean berikutnya?`
}

function eligibilityEntry(action, code, label, extra = {}) {
  return { action, canBulk: action === 'add', code, label, ...extra }
}

/**
 * Hitung kelayakan antrean untuk setiap evaluasi pada catatan sesi.
 * Aturan ini murni membaca catatan sesi + isi antrean aktif; tidak menulis.
 */
export function evaluateEligibility(run, queueDoc, runId) {
  const effectiveRunId = asText(run?.run_id) || asText(runId)
  const minScore = asNumber(run?.criteria?.min_score, 0)
  const historyLatest = latestHistoryByJob(queueDoc?.history)
  const activeIds = new Set((queueDoc?.items ?? []).map(item => asText(item?.job_id)).filter(Boolean))
  const eligibility = {}
  const evaluations = Array.isArray(run?.evaluations) ? run.evaluations : []
  for (const ev of evaluations) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue
    const jobId = asText(ev.job_id)
    if (!jobId) continue
    const score = asNumber(ev.score, 0)
    const decision = asText(ev.decision)
    const why = asText(ev.why)
    const evaluator = asText(ev.evaluator)
    let entry
    if (decision === 'review') {
      if (score < minScore) {
        entry = eligibilityEntry('none', 'below_min_score', `Skor ${score}/10 di bawah nilai kecocokan minimum ${minScore}/10.`)
      } else if (why.startsWith('tinjau:') || evaluator === 'ai-error') {
        entry = eligibilityEntry('none', 'transient_or_manual', QUEUE_LABELS.transient_or_manual)
      } else if (why.includes('lokasi-kota-induk') || why.includes('lokasi-kosong')) {
        entry = eligibilityEntry('confirm_location', 'confirm_location', QUEUE_LABELS.confirm_location, { prompt: locationPrompt(ev) })
      } else if (why.startsWith('ai:review') || (evaluator === 'ai' && decision === 'review')) {
        entry = eligibilityEntry('add', 'eligible', QUEUE_LABELS.eligible)
      } else {
        entry = eligibilityEntry('none', 'not_eligible', QUEUE_LABELS.not_eligible)
      }
    } else if (decision === 'recommended') {
      const status = asText(ev.status)
      if (status === 'pending' || status === 'dry-run') {
        entry = eligibilityEntry('none', 'carryover', QUEUE_LABELS.carryover, { carryover: true })
      } else {
        entry = eligibilityEntry('none', 'not_eligible', QUEUE_LABELS.processed)
      }
    } else if (decision === 'rejected') {
      entry = eligibilityEntry('none', 'rejected', QUEUE_LABELS.rejected)
    } else {
      entry = eligibilityEntry('none', 'not_eligible', QUEUE_LABELS.not_eligible)
    }
    const latest = historyLatest.get(jobId)
    if (latest) {
      const outcome = asText(latest.outcome)
      const historyRunId = asText(latest.run_id)
      if (outcome === 'sent') {
        entry = eligibilityEntry('none', 'already_sent', QUEUE_LABELS.already_sent)
      } else if (outcome === 'needs_check') {
        entry = eligibilityEntry('none', 'needs_check', QUEUE_LABELS.needs_check)
      } else if ((outcome === 'dropped' || outcome === 'expired') && historyRunId && historyRunId === effectiveRunId) {
        entry = eligibilityEntry('none', outcome, QUEUE_LABELS[outcome])
      }
    }
    if (activeIds.has(jobId)) entry = { ...entry, queued: true, canBulk: false }
    eligibility[jobId] = { jobId, ...entry }
  }
  return eligibility
}

export function publicQueueSnapshot(doc) {
  const items = [...(doc?.items ?? [])].sort((a, b) => (
    asNumber(b.score, 0) - asNumber(a.score, 0)
    || compareText(a.added_at, b.added_at)
    || compareText(a.job_id, b.job_id)
  ))
  const history = [...(doc?.history ?? [])].slice(-QUEUE_HISTORY_LIMIT).reverse()
  return {
    version: QUEUE_VERSION,
    updated_at: typeof doc?.updated_at === 'string' ? doc.updated_at : null,
    items,
    history,
    count: items.length,
  }
}

/**
 * GET /queue: snapshot antrean aktif; eligibility hanya jika runId diberikan
 * dan catatannya valid.
 */
export function readQueueSnapshot(dataDir, args = {}) {
  const requestedRunId = args?.runId
  const doc = readQueueDoc(dataDir)
  const queue = publicQueueSnapshot(doc)
  if (requestedRunId === undefined || requestedRunId === null || requestedRunId === '') {
    return { ok: true, action: 'queue', runId: null, queue, count: queue.count }
  }
  const runId = validateRunId(requestedRunId)
  const run = loadRunRecord(dataDir, runId)
  const records = reportRunRecords(dataDir, run)
  return {
    ok: true,
    action: 'queue',
    runId,
    queue,
    eligibility: combinedEligibility(records, doc),
    count: queue.count,
  }
}

function queueItemFromEvaluation(ev, run, runId, { now, expiresAt, locationOverride }) {
  const jobId = asText(ev.job_id)
  return {
    job_id: jobId,
    run_id: asText(run?.run_id) || asText(runId),
    mode: asText(run?.mode),
    title: asText(ev.title),
    company: asText(ev.company),
    location: asText(ev.location),
    salary: asText(ev.salary),
    url: asText(ev.url) || (jobId ? `${QUEUE_JOB_URL_BASE}/id/job/${jobId}` : ''),
    score: asNumber(ev.score, 0),
    decision: asText(ev.decision),
    why: asText(ev.why),
    evaluator: asText(ev.evaluator),
    reason: reasonForEvaluation(ev),
    source: 'manual',
    human_approved: true,
    location_override: Boolean(locationOverride),
    location_confirmed_at: locationOverride ? now.toISOString() : null,
    added_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
  }
}

/**
 * POST /queue/add. Kelayakan dihitung ulang di server di dalam kunci antrean.
 * Item aktif yang sudah ada tidak diubah (idempoten per job_id).
 */
export async function addToQueue(dataDir, args = {}) {
  const runId = validateRunId(args?.runId)
  const jobIds = normalizeJobIds(args?.jobIds, { required: true })
  const confirmLocation = args?.confirmLocation === true
  return withQueueLock(dataDir, async () => {
    const doc = readQueueDoc(dataDir)
    const run = loadRunRecord(dataDir, runId)
    const records = reportRunRecords(dataDir, run)
    const now = new Date()
    const expiresAt = new Date(now.getTime() + QUEUE_TTL_DAYS * DAY_MS)
    const evaluations = combinedReportEvaluations(records)
    const eligibilityBefore = combinedEligibility(records, doc)
    const activeIds = new Set(doc.items.map(item => asText(item?.job_id)).filter(Boolean))
    const added = []
    const skipped = []
    for (const jobId of jobIds) {
      if (activeIds.has(jobId)) {
        skipped.push({ jobId, code: 'already_queued', label: QUEUE_LABELS.already_queued })
        continue
      }
      const entry = eligibilityBefore[jobId]
      const source = evaluations.get(jobId)
      if (!entry || !source) {
        skipped.push({ jobId, code: 'not_in_run', label: QUEUE_LABELS.not_in_run })
        continue
      }
      let locationOverride = false
      if (entry.action === 'add') {
        locationOverride = false
      } else if (entry.action === 'confirm_location') {
        if (jobIds.length !== 1) {
          skipped.push({ jobId, code: 'confirm_location', label: QUEUE_LABELS.confirm_location_single })
          continue
        }
        if (confirmLocation !== true) {
          skipped.push({ jobId, code: 'confirm_location', label: entry.label })
          continue
        }
        locationOverride = true
      } else {
        skipped.push({ jobId, code: entry.code, label: entry.label })
        continue
      }
      doc.items.push(queueItemFromEvaluation(source.evaluation, source.run, source.runId, { now, expiresAt, locationOverride }))
      activeIds.add(jobId)
      added.push(jobId)
    }
    if (added.length > 0) {
      doc.updated_at = now.toISOString()
      writeQueueDoc(dataDir, doc)
    }
    const queue = publicQueueSnapshot(doc)
    return {
      ok: true,
      action: 'add',
      runId,
      added,
      skipped,
      queue,
      eligibility: combinedEligibility(records, doc),
      count: queue.count,
    }
  })
}

/**
 * POST /queue/remove. Hanya item aktif yang dihapus; id yang tidak dikenal
 * diabaikan diam-diam.
 */
export async function removeFromQueue(dataDir, args = {}) {
  const jobIds = normalizeJobIds(args?.jobIds, { required: false })
  return withQueueLock(dataDir, async () => {
    const doc = readQueueDoc(dataDir)
    const wanted = new Set(jobIds)
    const removed = []
    const kept = []
    for (const item of doc.items) {
      const id = asText(item?.job_id)
      if (wanted.has(id)) {
        if (!removed.includes(id)) removed.push(id)
      } else {
        kept.push(item)
      }
    }
    if (removed.length > 0) {
      doc.items = kept
      doc.updated_at = new Date().toISOString()
      writeQueueDoc(dataDir, doc)
    }
    const queue = publicQueueSnapshot(doc)
    return { ok: true, action: 'remove', removed, queue, count: queue.count }
  })
}

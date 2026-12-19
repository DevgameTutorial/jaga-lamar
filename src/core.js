/**
 * JagaLamar host-side service.
 *
 * The plugin never launches a browser itself. It owns a fail-safe gate, a
 * validated settings draft, and an allow-listed bridge to an installed
 * jobstreet-auto engine. The legacy engine's Windows Task and automation
 * state stay untouched and disabled; the bridge verifies that before it
 * runs the existing bot.py under a plugin-scoped, in-process gate.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, statSync, unlinkSync, writeFileSync, writeSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PLUGIN_NAME = 'JagaLamar'
export const PLUGIN_VERSION = '1.0.0'
export const SKILL_ID = 'job-hunting-agent'
export const SKILL_DISPLAY_NAME = 'Job-Hunting-Agent'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const PLUGIN_ROOT = path.resolve(HERE, '..')
const BRIDGE = path.join(PLUGIN_ROOT, 'runtime', 'jagamalar_bridge.py')
const SKILL_FILE = path.join(PLUGIN_ROOT, 'skills', 'job-hunting-agent', 'SKILL.md')
const REQUIRED_ENGINE_FILES = ['bot.py', 'automation_control.py', 'config.json']
const MAX_CAPTURE_BYTES = 4 * 1024 * 1024

export class JagaLamarError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'JagaLamarError'
    this.code = code
    this.details = details
  }
}

function expandPath(value) {
  if (typeof value !== 'string') return ''
  let out = value.trim()
  if (!out) return ''
  if (out === '~') return os.homedir()
  if (out.startsWith('~/') || out.startsWith('~\\')) out = path.join(os.homedir(), out.slice(2))
  return path.resolve(out)
}

export function normalizeConfig(config = {}) {
  const raw = config && typeof config === 'object' ? config : {}
  const policy = raw.policyMaxPerDay ?? 5
  if (!Number.isInteger(policy) || policy < 0 || policy > 5) {
    throw new JagaLamarError('INVALID_CONFIG', 'policyMaxPerDay harus bilangan bulat dari 0 sampai 5.')
  }
  const statusTimeoutMs = raw.statusTimeoutMs ?? 20000
  const runTimeoutMs = raw.runTimeoutMs ?? 3600000
  const pauseGraceMs = raw.pauseGraceMs ?? 45000
  const verifyTimeoutMs = raw.verifyTimeoutMs ?? 180000
  if (!Number.isFinite(statusTimeoutMs) || statusTimeoutMs < 1000) {
    throw new JagaLamarError('INVALID_CONFIG', 'statusTimeoutMs harus berupa angka sedikitnya 1000.')
  }
  if (!Number.isFinite(runTimeoutMs) || runTimeoutMs < 10000) {
    throw new JagaLamarError('INVALID_CONFIG', 'runTimeoutMs harus berupa angka sedikitnya 10000.')
  }
  if (!Number.isFinite(pauseGraceMs) || pauseGraceMs < 1000 || pauseGraceMs > 300000) {
    throw new JagaLamarError('INVALID_CONFIG', 'pauseGraceMs harus berupa angka dari 1000 sampai 300000.')
  }
  if (!Number.isFinite(verifyTimeoutMs) || verifyTimeoutMs < 10000 || verifyTimeoutMs > 1800000) {
    throw new JagaLamarError('INVALID_CONFIG', 'verifyTimeoutMs harus berupa angka dari 10000 sampai 1800000.')
  }
  return {
    engineDir: expandPath(raw.engineDir ?? ''),
    pythonExecutable: typeof raw.pythonExecutable === 'string' && raw.pythonExecutable.trim()
      ? raw.pythonExecutable.trim()
      : 'python',
    stateDir: expandPath(raw.stateDir ?? '') || path.join(os.homedir(), '.jagalamar'),
    policyMaxPerDay: policy,
    statusTimeoutMs,
    runTimeoutMs,
    pauseGraceMs,
    verifyTimeoutMs,
    maxOutputChars: Number.isInteger(raw.maxOutputChars) && raw.maxOutputChars >= 1000
      ? raw.maxOutputChars
      : 12000,
  }
}

// Child processes owned by this Host process, keyed by stateDir. The state
// file is the durable gate; this map only carries force-stop handles so a
// pause request can reach the running Python process in the same Host.
const ACTIVE_RUNS = new Map()

function forceStopTree(child) {
  if (!child || !child.pid) return
  try {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      killer.unref?.()
    } else {
      child.kill('SIGKILL')
    }
  } catch {
    try { child.kill() } catch {}
  }
}

function validEngineDir(dir) {
  return Boolean(dir) && REQUIRED_ENGINE_FILES.every(file => existsSync(path.join(dir, file)))
}

export function resolveEngineDir(options) {
  if (options.engineDir) {
    if (validEngineDir(options.engineDir)) return options.engineDir
    throw new JagaLamarError(
      'ENGINE_NOT_FOUND',
      'Folder aplikasi yang diatur untuk JagaLamar tidak berisi bot.py, automation_control.py, dan config.json.',
      { engineDir: options.engineDir },
    )
  }
  const candidates = [
    expandPath(process.env.JAGALAMAR_ENGINE_DIR ?? ''),
    expandPath(process.env.JOBSTREET_AUTO_DIR ?? ''),
    path.join(os.homedir(), 'Documents', 'deepseek-harness', 'default-workspace', 'jobstreet-auto'),
    path.resolve(PLUGIN_ROOT, '..', 'jobstreet-auto'),
    path.resolve(process.cwd(), 'jobstreet-auto'),
    process.cwd(),
  ]
  const seen = new Set()
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue
    seen.add(candidate)
    if (validEngineDir(candidate)) return candidate
  }
  throw new JagaLamarError(
    'ENGINE_NOT_FOUND',
    'Aplikasi jobstreet-auto yang sesuai tidak ditemukan. Atur engineDir pada konfigurasi plugin atau variabel JAGALAMAR_ENGINE_DIR.',
  )
}

function writeJsonAtomic(file, value) {
  mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  renameSync(tmp, file)
}

function readText(file) {
  return readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
}

function statePath(options) {
  return path.join(options.stateDir, 'state.json')
}

function defaultPluginState(reason = 'Belum diaktifkan. Pelamaran otomatis tetap dijeda sampai Anda mengaktifkannya kembali.') {
  return { paused: true, updatedAt: null, reason, source: 'fail-safe default' }
}

export function readPluginState(options) {
  const file = statePath(options)
  if (!existsSync(file)) return defaultPluginState()
  try {
    const data = JSON.parse(readText(file))
    if (typeof data?.paused !== 'boolean') return defaultPluginState('Berkas status tidak valid; pelamaran otomatis dianggap sedang dijeda.')
    return {
      paused: data.paused,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      reason: typeof data.reason === 'string' ? data.reason : '',
      source: 'state.json',
    }
  } catch (error) {
    return defaultPluginState(`Berkas status tidak dapat dibaca (${error.message}); pelamaran otomatis dianggap sedang dijeda.`)
  }
}

function savePluginState(options, paused, reason) {
  const state = {
    paused: Boolean(paused),
    updatedAt: new Date().toISOString(),
    reason,
  }
  writeJsonAtomic(statePath(options), state)
  return { ...state, source: 'state.json' }
}

function lockPath(options) {
  return path.join(options.stateDir, 'run.lock')
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

export function readRunLock(options) {
  const file = lockPath(options)
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readText(file))
    const alive = pidAlive(data.pid) || pidAlive(data.childPid)
    return { ...data, alive }
  } catch {
    return { pid: null, childPid: null, alive: false, invalid: true }
  }
}

function acquireRunLock(options, mode) {
  mkdirSync(options.stateDir, { recursive: true })
  const file = lockPath(options)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(file, 'wx')
      const lock = { pid: process.pid, childPid: null, startedAt: new Date().toISOString(), mode }
      writeSync(fd, JSON.stringify(lock))
      closeSync(fd)
      return lock
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      const existing = readRunLock(options)
      if (existing?.alive) {
        throw new JagaLamarError('RUN_IN_PROGRESS', 'A JagaLamar run is already in progress.', { activeRun: existing })
      }
      try { unlinkSync(file) } catch {}
    }
  }
  throw new JagaLamarError('RUN_LOCK_FAILED', 'JagaLamar could not acquire its run lock.')
}

function updateRunLock(options, lock) {
  writeFileSync(lockPath(options), JSON.stringify(lock), 'utf8')
}

function releaseRunLock(options) {
  try { unlinkSync(lockPath(options)) } catch {}
}

function runProcess(command, args, { cwd, env, timeoutMs, signal, onSpawn, maxBytes = MAX_CAPTURE_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', ...env },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      reject(error)
      return
    }
    const started = Date.now()
    let stdout = ''
    let stderr = ''
    let truncated = false
    let timedOut = false
    let settled = false
    const append = (current, chunk) => {
      const next = current + chunk.toString('utf8')
      if (Buffer.byteLength(next, 'utf8') > maxBytes) {
        truncated = true
        return next.slice(-Math.floor(maxBytes / 2))
      }
      return next
    }
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk) })
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk) })
    const timer = setTimeout(() => {
      timedOut = true
      forceStopTree(child)
    }, Math.max(1000, timeoutMs ?? 60000))
    const onAbort = () => { forceStopTree(child) }
    signal?.addEventListener('abort', onAbort, { once: true })
    onSpawn?.(child)
    child.on('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    child.on('close', (code, exitSignal) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve({ code, signal: exitSignal, timedOut, stdout, stderr, truncated, durationMs: Date.now() - started })
    })
  })
}

async function bridgeStatus(options) {
  const engineDir = resolveEngineDir(options)
  let result
  try {
    result = await runProcess(
      options.pythonExecutable,
      [BRIDGE, 'status', '--engine-dir', engineDir],
      { cwd: engineDir, timeoutMs: options.statusTimeoutMs, maxBytes: 512 * 1024 },
    )
  } catch (error) {
    throw new JagaLamarError('BRIDGE_UNAVAILABLE', `Penghubung Python JagaLamar tidak dapat dijalankan: ${error.message}`)
  }
  if (result.timedOut) throw new JagaLamarError('STATUS_TIMEOUT', 'Pemeriksaan status aplikasi terlalu lama dan dihentikan.')
  let payload
  try {
    payload = JSON.parse(result.stdout.trim())
  } catch {
    throw new JagaLamarError('BRIDGE_PROTOCOL', 'Penghubung Python mengembalikan data status yang tidak dapat dibaca.', {
      exitCode: result.code,
      stdout: result.stdout.slice(-1500),
      stderr: result.stderr.slice(-1500),
    })
  }
  if (result.code !== 0 || payload?.ok !== true) {
    throw new JagaLamarError(
      payload?.error?.code ?? 'ENGINE_STATUS_FAILED',
      payload?.error?.message ?? 'Pemeriksaan status aplikasi gagal.',
      { exitCode: result.code, stderr: result.stderr.slice(-1000) },
    )
  }
  return payload
}

export async function getStatus(options) {
  const plugin = readPluginState(options)
  const activeRun = readRunLock(options)
  const raw = await bridgeStatus(options)
  const configuredMax = raw.config.maxPerDay
  const effectiveMax = Number.isInteger(configuredMax)
    ? Math.max(0, Math.min(configuredMax, options.policyMaxPerDay))
    : 0
  const sentToday = raw.quota.sentToday
  const minPerDay = raw.config.minPerDay ?? 0
  return {
    ok: true,
    plugin: {
      name: PLUGIN_NAME,
      version: PLUGIN_VERSION,
      skill: { id: SKILL_ID, displayName: SKILL_DISPLAY_NAME },
      state: plugin,
      activeRun: activeRun?.alive ? activeRun : null,
    },
    policy: { maxPerDay: options.policyMaxPerDay },
    engine: raw,
    effectiveQuota: {
      sentToday,
      maxPerDay: effectiveMax,
      configuredMaxPerDay: configuredMax,
      remaining: Math.max(0, effectiveMax - sentToday),
      targetMinPerDay: minPerDay,
      targetReached: sentToday >= minPerDay,
      shortfall: Math.max(0, minPerDay - sentToday),
    },
  }
}

export async function control(options, args = {}) {
  const action = args.action
  if (action === 'pause') {
    const reason = typeof args.reason === 'string' && args.reason.trim()
      ? args.reason.trim()
      : 'Dijeda melalui plugin JagaLamar.'
    const state = savePluginState(options, true, reason)
    const active = ACTIVE_RUNS.get(options.stateDir)
    let stopping = false
    if (active?.child && active.child.exitCode === null) {
      stopping = true
      if (!active.graceTimer) {
        active.forceStopped = false
        active.graceTimer = setTimeout(() => {
          if (!active.child || active.child.exitCode !== null) return
          active.forceStopped = true
          forceStopTree(active.child)
        }, options.pauseGraceMs)
        active.graceTimer.unref?.()
      }
    }
    return {
      ok: true,
      action: 'pause',
      state,
      activeRun: readRunLock(options),
      stopping,
      graceMs: options.pauseGraceMs,
      note: stopping
        ? 'Pelamaran otomatis dijeda. Proses yang sedang berjalan diminta berhenti di titik aman berikutnya. Bila belum berhenti dalam batas waktu, program beserta turunannya dihentikan paksa dan hasilnya melaporkan hal itu.'
        : 'Pelamaran otomatis dijeda. Tidak ada proses baru yang dimulai.',
    }
  }
  if (action === 'resume') {
    if (args.confirm !== true) {
      throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Aksi resume memerlukan confirm: true dari pemilik akun.')
    }
    if (readRunLock(options)?.alive) {
      throw new JagaLamarError('RUN_IN_PROGRESS', 'Belum dapat diaktifkan kembali karena proses masih berjalan atau sedang berhenti.')
    }
    const raw = await bridgeStatus(options)
    if (!raw.legacy.quiescent) {
      throw new JagaLamarError(
        'LEGACY_AUTOMATION_ACTIVE',
        'Otomasi lama masih aktif atau berjalan. Matikan jadwal Windows lama dan pastikan status otomasi lama sudah dijeda sebelum mengaktifkan pelamaran otomatis.',
        { legacy: raw.legacy },
      )
    }
    const state = savePluginState(options, false, typeof args.reason === 'string' && args.reason.trim() ? args.reason.trim() : 'Diaktifkan kembali melalui plugin JagaLamar atas konfirmasi pemilik.')
    return {
      ok: true,
      action: 'resume',
      state,
      note: 'Pelamaran otomatis sudah aktif kembali. Sistem hanya berjalan melalui perintah yang Anda setujui atau jadwal DSH yang sudah diatur. Status otomasi lama dan jadwal Windows lama tidak diubah.',
    }
  }
  throw new JagaLamarError('INVALID_CONTROL_ACTION', 'Gunakan action "pause" atau "resume".')
}

function integerField(name, value) {
  if (!Number.isInteger(value)) throw invalid([{ field: name, message: 'harus bilangan bulat' }])
  return value
}

function invalid(errors) {
  return new JagaLamarError('SETTINGS_INVALID', 'Perubahan preferensi tidak valid.', { errors })
}

function stringList(name, value, { min = 1, max = 100 } = {}) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw invalid([{ field: name, message: 'harus berupa daftar teks' }])
  }
  const seen = new Set()
  const clean = []
  for (const item of value) {
    const text = item.trim().replace(/\s+/g, ' ')
    const key = text.toLocaleLowerCase('id-ID')
    if (!text) continue
    if (!seen.has(key)) {
      seen.add(key)
      clean.push(text)
    }
  }
  if (clean.length < min || clean.length > max) {
    throw invalid([{ field: name, message: `harus berisi ${min} sampai ${max} nilai unik` }])
  }
  return clean
}

function publicSettings(raw) {
  return {
    keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
    areas: Array.isArray(raw.areas) ? raw.areas : [],
    areaSearchCenters: Array.isArray(raw.area_search_centers) ? raw.area_search_centers : [],
    expectedSalary: raw.expected_salary ?? null,
    maxPerDay: raw.max_per_day ?? null,
    minPerDay: raw.min_per_day ?? 0,
    minScore: raw.selection?.min_score ?? null,
    minListedSalary: raw.selection?.min_listed_salary ?? null,
    defaultLetterVariant: raw.default_letter_variant ?? null,
  }
}

function readRawConfig(options) {
  const engineDir = resolveEngineDir(options)
  try {
    return { engineDir, raw: JSON.parse(readText(path.join(engineDir, 'config.json'))) }
  } catch (error) {
    throw new JagaLamarError('ENGINE_CONFIG_UNREADABLE', `config.json tidak dapat dibaca: ${error.message}`)
  }
}

function configRevision(raw) {
  return createHash('sha256').update(JSON.stringify(raw)).digest('hex')
}

function planChanges(options, raw, patch) {
  const next = structuredClone(raw)
  const changes = []
  if (patch.keywords !== undefined) {
    const value = stringList('keywords', patch.keywords)
    if (JSON.stringify(next.keywords ?? []) !== JSON.stringify(value)) changes.push({ field: 'keywords', before: next.keywords ?? [], after: value })
    next.keywords = value
  }
  if (patch.areas !== undefined) {
    const value = stringList('areas', patch.areas)
    if (JSON.stringify(next.areas ?? []) !== JSON.stringify(value)) changes.push({ field: 'areas', before: next.areas ?? [], after: value })
    next.areas = value
  }
  if (patch.areaSearchCenters !== undefined) {
    const value = stringList('areaSearchCenters', patch.areaSearchCenters, { min: 1, max: 1 })
    if (JSON.stringify(next.area_search_centers ?? []) !== JSON.stringify(value)) changes.push({ field: 'areaSearchCenters', before: next.area_search_centers ?? [], after: value })
    next.area_search_centers = value
  }
  if (patch.expectedSalary !== undefined) {
    const value = integerField('expectedSalary', patch.expectedSalary)
    if (value < 1 || value > 1_000_000_000_000) throw invalid([{ field: 'expectedSalary', message: 'harus bilangan bulat rupiah positif yang wajar' }])
    if (next.expected_salary !== value) changes.push({ field: 'expectedSalary', before: next.expected_salary ?? null, after: value })
    next.expected_salary = value
  }
  let max = next.max_per_day ?? 0
  if (patch.maxPerDay !== undefined) {
    max = integerField('maxPerDay', patch.maxPerDay)
    if (max < 0) throw invalid([{ field: 'maxPerDay', message: 'tidak boleh negatif' }])
    if (max > options.policyMaxPerDay) {
      throw new JagaLamarError('POLICY_CEILING', `Batas maksimal melebihi batas yang diizinkan plugin, yaitu ${options.policyMaxPerDay} lamaran per hari.`, { policyMaxPerDay: options.policyMaxPerDay })
    }
    if (next.max_per_day !== max) changes.push({ field: 'maxPerDay', before: next.max_per_day ?? null, after: max })
    next.max_per_day = max
  }
  if (patch.minPerDay !== undefined) {
    const value = integerField('minPerDay', patch.minPerDay)
    if (value < 0) throw invalid([{ field: 'minPerDay', message: 'tidak boleh negatif' }])
    if (value > max) throw invalid([{ field: 'minPerDay', message: `target minimum tidak boleh melebihi batas maksimum (${max})` }])
    if ((next.min_per_day ?? 0) !== value) changes.push({ field: 'minPerDay', before: next.min_per_day ?? 0, after: value })
    next.min_per_day = value
  }
  if (patch.minScore !== undefined) {
    const value = integerField('minScore', patch.minScore)
    if (value < 0 || value > 10) throw invalid([{ field: 'minScore', message: 'harus bilangan bulat 0 sampai 10' }])
    next.selection ??= {}
    if (next.selection.min_score !== value) changes.push({ field: 'minScore', before: next.selection.min_score ?? null, after: value })
    next.selection.min_score = value
  }
  if (patch.minListedSalary !== undefined) {
    const value = integerField('minListedSalary', patch.minListedSalary)
    if (value < 0 || value > 1_000_000_000_000) throw invalid([{ field: 'minListedSalary', message: 'harus bilangan bulat rupiah tidak negatif yang wajar' }])
    next.selection ??= {}
    if (next.selection.min_listed_salary !== value) changes.push({ field: 'minListedSalary', before: next.selection.min_listed_salary ?? null, after: value })
    next.selection.min_listed_salary = value
  }
  return { next, changes }
}

const EDITABLE_FIELDS = ['keywords', 'areas', 'areaSearchCenters', 'expectedSalary', 'maxPerDay', 'minPerDay', 'minScore', 'minListedSalary']

export async function settings(options, args = {}) {
  const action = args.action
  if (!['get', 'plan', 'apply'].includes(action)) {
    throw new JagaLamarError('INVALID_SETTINGS_ACTION', 'Gunakan action "get", "plan", atau "apply".')
  }
  const { engineDir, raw } = readRawConfig(options)
  if (action === 'get') {
    return {
      ok: true,
      action: 'get',
      settings: publicSettings(raw),
      revision: configRevision(raw),
      editableFields: EDITABLE_FIELDS,
      policy: { maxPerDay: options.policyMaxPerDay },
      limitations: [
        'Kota awal pencarian hanya menerima satu kota karena aplikasi masih memakai kota pertama.',
        'Target minimum disimpan untuk laporan kekurangan. Aplikasi tetap hanya mengirim lowongan yang memenuhi kriteria dan berhenti di batas maksimal.',
        'Bentuk pekerjaan, cara kerja, area larangan, dan keyword pencarian terstruktur belum diterapkan mesin; lihat docs/ROADMAP.md.',
      ],
    }
  }
  const patch = {}
  for (const field of EDITABLE_FIELDS) {
    if (Object.hasOwn(args, field) && args[field] !== undefined) patch[field] = args[field]
  }
  if (Object.keys(patch).length === 0) {
    throw new JagaLamarError('EMPTY_PATCH', 'Sertakan sedikitnya satu field yang dapat diubah.')
  }
  const { next, changes } = planChanges(options, raw, patch)
  if (action === 'plan') {
    return {
      ok: true,
      action: 'plan',
      changes,
      proposed: publicSettings(next),
      revision: configRevision(raw),
      applied: false,
      note: changes.length ? 'Draf belum diterapkan. Panggil action apply dengan confirm: true untuk menerapkan paket yang sama.' : 'Tidak ada perubahan.',
    }
  }
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Menerapkan preferensi memerlukan confirm: true dari pemilik akun.')
  }
  const revision = configRevision(raw)
  if (args.expectedRevision !== undefined && args.expectedRevision !== revision) {
    throw new JagaLamarError(
      'SETTINGS_STALE',
      'Konfigurasi berubah setelah draf ditinjau. Muat ulang keadaan terbaru lalu tinjau kembali sebelum menyimpan.',
    )
  }
  const active = readRunLock(options)
  if (active?.alive) throw new JagaLamarError('RUN_IN_PROGRESS', 'Preferensi tidak dapat diterapkan saat eksekusi berjalan.')
  if (changes.length === 0) {
    return { ok: true, action: 'apply', applied: false, changes: [], revision, note: 'Tidak ada perubahan untuk ditulis.' }
  }
  const backupDir = path.join(options.stateDir, 'backups')
  mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backup = path.join(backupDir, `config-${stamp}.json`)
  writeFileSync(backup, `${JSON.stringify(raw, null, 2)}\n`, 'utf8')
  writeJsonAtomic(path.join(engineDir, 'config.json'), next)
  const record = { at: new Date().toISOString(), changes, backup, revisionBefore: revision, revisionAfter: configRevision(next) }
  const history = path.join(options.stateDir, 'settings-history.jsonl')
  writeFileSync(history, `${JSON.stringify(record)}\n`, { encoding: 'utf8', flag: 'a' })
  return {
    ok: true,
    action: 'apply',
    applied: true,
    changes,
    backup,
    settings: publicSettings(next),
    revision: configRevision(next),
    note: 'Pengaturan sudah disimpan dan berlaku pada proses berikutnya. Penyimpanan tidak mengaktifkan pelamaran otomatis maupun jadwal.',
  }
}

export function buildRunArgs(mode, limit) {
  if (mode === 'preview') return ['--preview', String(limit)]
  if (mode === 'dry_run') return ['--dry-run', '--limit', String(limit)]
  if (mode === 'apply') return ['--limit', String(limit)]
  throw new JagaLamarError('INVALID_RUN_MODE', 'Mode run tidak dikenal.')
}

export async function runAutomation(options, args = {}, signal) {
  const plugin = readPluginState(options)
  if (plugin.paused) {
    throw new JagaLamarError('PLUGIN_PAUSED', 'Pelamaran otomatis sedang dijeda. Tidak ada browser atau aplikasi yang dijalankan.', { state: plugin })
  }
  const mode = args.mode
  if (!['preview', 'dry_run', 'apply'].includes(mode)) {
    throw new JagaLamarError('INVALID_RUN_MODE', 'Gunakan mode "preview", "dry_run", atau "apply".')
  }
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mode ini menyentuh JobStreet atau dapat mengirim lamaran. Diperlukan confirm: true setelah pemilik memahami akibatnya.')
  }
  if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new JagaLamarError('INVALID_LIMIT', 'limit harus bilangan bulat positif.')
  }
  const engineDir = resolveEngineDir(options)
  const lock = acquireRunLock(options, mode)
  try {
    const before = await bridgeStatus(options)
    if (!before.legacy.quiescent) {
      throw new JagaLamarError('LEGACY_AUTOMATION_ACTIVE', 'Otomasi lama belum dijeda sepenuhnya atau jadwal Windows lama masih aktif. Proses baru ditolak.', { legacy: before.legacy })
    }
    const sentBefore = before.quota.sentToday
    const cap = Math.max(0, Math.min(before.config.maxPerDay ?? 0, options.policyMaxPerDay))
    let limit
    let effectiveLimit
    if (mode === 'apply') {
      const remaining = Math.max(0, cap - sentBefore)
      if (remaining === 0) throw new JagaLamarError('QUOTA_FULL', 'Kuota hari ini sudah penuh. Tidak ada eksekusi yang dimulai.')
      limit = args.limit ?? remaining
      effectiveLimit = Math.max(1, Math.min(limit, remaining))
    } else if (mode === 'dry_run') {
      limit = args.limit ?? 1
      if (limit > 5) throw new JagaLamarError('INVALID_LIMIT', 'dry_run dibatasi maksimal 5 kandidat per eksekusi.')
      effectiveLimit = limit
    } else {
      limit = args.limit ?? 10
      if (limit > 30) throw new JagaLamarError('INVALID_LIMIT', 'preview dibatasi maksimal 30 kandidat per eksekusi.')
      effectiveLimit = limit
    }
    const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${mode}`
    const runsDir = path.join(options.stateDir, 'runs')
    mkdirSync(runsDir, { recursive: true })
    const logFile = path.join(runsDir, `${runId}.log`)
    let result
    let spawnError = null
    let stdoutText = ''
    let stderrText = ''
    const active = { child: null, graceTimer: null, forceStopped: false }
    const command = [
      BRIDGE, 'run', '--engine-dir', engineDir, '--mode', mode, '--limit', String(effectiveLimit),
      '--state-file', statePath(options),
    ]
    try {
      result = await runProcess(options.pythonExecutable, command, {
        cwd: engineDir,
        timeoutMs: options.runTimeoutMs,
        signal,
        onSpawn: child => {
          lock.childPid = child.pid ?? null
          active.child = child
          ACTIVE_RUNS.set(options.stateDir, active)
          updateRunLock(options, lock)
        },
      })
      stdoutText = result.stdout
      stderrText = result.stderr
    } catch (error) {
      spawnError = error
    }
    const header = [
      `JagaLamar ${PLUGIN_VERSION}`,
      `runId=${runId}`,
      `mode=${mode}`,
      `effectiveLimit=${effectiveLimit}`,
      `engineDir=${engineDir}`,
      `startedAt=${lock.startedAt}`,
      '',
    ].join('\n')
    writeFileSync(logFile, `${header}${stdoutText}${stderrText ? `\n--- STDERR ---\n${stderrText}` : ''}`, 'utf8')
    if (spawnError) {
      throw new JagaLamarError('BRIDGE_UNAVAILABLE', `Could not start the JagaLamar Python bridge: ${spawnError.message}`, { logFile })
    }
    let after = null
    try { after = await bridgeStatus(options) } catch {}
    const pluginAfter = readPluginState(options)
    const tail = `${stdoutText}${stderrText ? `\n[stderr]\n${stderrText}` : ''}`.trim().slice(-options.maxOutputChars)
    const exitCode = result.code
    const ok = exitCode === 0 && !result.timedOut && Boolean(after) && !active.forceStopped
    const stoppedByPause = pluginAfter.paused
    return {
      ok,
      mode,
      requestedLimit: limit,
      effectiveLimit,
      exitCode,
      timedOut: result.timedOut,
      stoppedByPause,
      forcedStop: active.forceStopped,
      completed: ok && !stoppedByPause,
      durationMs: result.durationMs,
      logFile,
      truncatedLog: result.truncated,
      sentTodayBefore: sentBefore,
      sentTodayAfter: after?.quota?.sentToday ?? null,
      newlySent: after ? Math.max(0, after.quota.sentToday - sentBefore) : null,
      targetAfter: after ? {
        minPerDay: after.config.minPerDay ?? 0,
        reached: after.quota.sentToday >= (after.config.minPerDay ?? 0),
        shortfall: Math.max(0, (after.config.minPerDay ?? 0) - after.quota.sentToday),
      } : null,
      outputTail: tail,
    }
  } finally {
    const active = ACTIVE_RUNS.get(options.stateDir)
    if (active?.graceTimer) clearTimeout(active.graceTimer)
    ACTIVE_RUNS.delete(options.stateDir)
    releaseRunLock(options)
  }
}

const REPORT_TYPES = { '.md': 'summary', '.xlsx': 'excel', '.docx': 'word' }
const REPORT_PATTERN = /^(\d{4}-\d{2}-\d{2})\.md$|^laporan-lamaran-(\d{4}-\d{2}-\d{2})(?:-[a-z0-9-]+)?\.(xlsx|docx)$/

function listReportFiles(engineDir) {
  const folder = path.join(engineDir, 'reports')
  if (!existsSync(folder)) return []
  const entries = []
  for (const item of readdirSync(folder, { withFileTypes: true })) {
    if (!item.isFile()) continue
    const ext = path.extname(item.name).toLowerCase()
    const type = REPORT_TYPES[ext]
    if (!type) continue
    const match = REPORT_PATTERN.exec(item.name)
    if (!match) continue
    const date = match[1] ?? match[2]
    const stat = statSync(path.join(folder, item.name))
    entries.push({ name: item.name, type, date, bytes: stat.size, modifiedAt: stat.mtime.toISOString() })
  }
  const rank = { summary: 0, excel: 1, word: 2 }
  entries.sort((a, b) => b.date.localeCompare(a.date) || rank[a.type] - rank[b.type] || a.name.localeCompare(b.name))
  return entries
}

export async function reports(options, args = {}) {
  const action = args.action ?? 'list'
  const engineDir = resolveEngineDir(options)
  const all = listReportFiles(engineDir)
  if (action === 'list') {
    const limit = args.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new JagaLamarError('INVALID_LIMIT', 'limit laporan harus bilangan bulat 1 sampai 100.')
    }
    let selected = all
    if (args.date !== undefined) {
      if (typeof args.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(args.date)) {
        throw new JagaLamarError('INVALID_DATE', 'date harus berbentuk YYYY-MM-DD.')
      }
      selected = all.filter(item => item.date === args.date)
    }
    return {
      ok: true,
      action: 'list',
      reports: selected.slice(0, limit),
      returned: Math.min(selected.length, limit),
      total: selected.length,
      dates: [...new Set(all.map(item => item.date))],
      note: 'Laporan adalah berkas lokal di folder reports aplikasi. Gunakan tool present untuk menampilkan berkas Word atau Excel; read_markdown hanya membaca ringkasan Markdown.',
    }
  }
  if (action === 'read_markdown') {
    let date = args.date
    if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      throw new JagaLamarError('INVALID_DATE', 'date harus berbentuk YYYY-MM-DD.')
    }
    const candidates = all.filter(item => item.type === 'summary' && (date === undefined || item.date === date))
    if (!candidates.length) {
      throw new JagaLamarError('REPORT_NOT_FOUND', date ? `Ringkasan Markdown untuk ${date} tidak ditemukan.` : 'Belum ada ringkasan Markdown di folder reports.')
    }
    const chosen = candidates[0]
    const maxChars = Math.max(1000, Math.min(options.maxOutputChars, args.maxChars ?? options.maxOutputChars))
    const full = readText(path.join(engineDir, 'reports', chosen.name)).replace(/\r\n/g, '\n')
    return {
      ok: true,
      action: 'read_markdown',
      report: chosen,
      text: full.slice(0, maxChars),
      truncated: full.length > maxChars,
      totalChars: full.length,
      note: 'Ringkasan Markdown dapat memuat 0 lamaran terkirim. Bedakan nol laporan dari nol lamaran.',
    }
  }
  throw new JagaLamarError('INVALID_REPORTS_ACTION', 'Gunakan action "list" atau "read_markdown".')
}

export async function verifySite(options, args = {}, signal) {
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Verifikasi situs membuka browser dan menyentuh akun JobStreet; diperlukan confirm: true.')
  }
  const plugin = readPluginState(options)
  if (plugin.paused) {
    throw new JagaLamarError('PLUGIN_PAUSED', 'Pelamaran otomatis sedang dijeda. Pemeriksaan di situs tidak dijalankan.', { state: plugin })
  }
  const engineDir = resolveEngineDir(options)
  const verifier = path.join(engineDir, 'verify.py')
  if (!existsSync(verifier)) {
    throw new JagaLamarError('VERIFY_UNAVAILABLE', 'Aplikasi tidak menyediakan verify.py.')
  }
  const lock = acquireRunLock(options, 'verify')
  const active = { child: null, graceTimer: null, forceStopped: false }
  try {
    const before = await bridgeStatus(options)
    if (!before.legacy.quiescent) {
      throw new JagaLamarError('LEGACY_AUTOMATION_ACTIVE', 'Otomasi lama belum berhenti sepenuhnya. Pemeriksaan di situs ditolak.', { legacy: before.legacy })
    }
    const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-verify`
    const runsDir = path.join(options.stateDir, 'runs')
    mkdirSync(runsDir, { recursive: true })
    const logFile = path.join(runsDir, `${runId}.log`)
    let result
    let stdoutText = ''
    let stderrText = ''
    try {
      result = await runProcess(options.pythonExecutable, ['verify.py'], {
        cwd: engineDir,
        timeoutMs: options.verifyTimeoutMs,
        signal,
        onSpawn: child => {
          lock.childPid = child.pid ?? null
          active.child = child
          ACTIVE_RUNS.set(options.stateDir, active)
          updateRunLock(options, lock)
        },
      })
      stdoutText = result.stdout
      stderrText = result.stderr
    } catch (error) {
      throw new JagaLamarError('VERIFY_UNAVAILABLE', `Could not start verify.py: ${error.message}`)
    }
    const header = `JagaLamar ${PLUGIN_VERSION}\nrunId=${runId}\nmode=verify\nengineDir=${engineDir}\nstartedAt=${lock.startedAt}\n\n`
    writeFileSync(logFile, `${header}${stdoutText}${stderrText ? `\n--- STDERR ---\n${stderrText}` : ''}`, 'utf8')
    const tail = `${stdoutText}${stderrText ? `\n[stderr]\n${stderrText}` : ''}`.trim().slice(-options.maxOutputChars)
    const timedOut = result.timedOut
    const ok = result.code === 0 && !timedOut && !active.forceStopped
    return {
      ok,
      mode: 'verify',
      exitCode: result.code,
      timedOut,
      forcedStop: active.forceStopped,
      pausedDuringRun: readPluginState(options).paused,
      durationMs: result.durationMs,
      logFile,
      outputTail: tail,
      note: 'verify.py hanya membandingkan lamaran sent hari ini di log dengan riwayat situs. Ia tidak mengirim lamaran dan tidak membuktikan hasil seleksi.',
    }
  } finally {
    const running = ACTIVE_RUNS.get(options.stateDir)
    if (running?.graceTimer) clearTimeout(running.graceTimer)
    ACTIVE_RUNS.delete(options.stateDir)
    releaseRunLock(options)
  }
}

export function skillFilePath() {
  return SKILL_FILE
}

export function bridgeFilePath() {
  return BRIDGE
}

/**
 * JagaLamar host-side service.
 *
 * The plugin never launches a browser itself. Mesin mandiri ada di
 * runtime/engine dan semua data pengguna disimpan di stateDir. Opsi engineDir
 * hanya dipakai tes lama dengan mesin tiruan; pemasangan biasa tidak pernah
 * mencari folder aplikasi lain.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, statSync, unlinkSync, writeFileSync, writeSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AiServiceError, createAiService, criteriaForPrompt, profileForPrompt, startAiBridgeServer,
} from './ai.js'
import {
  addToQueue as addQueueEntry, readQueueSnapshot, removeFromQueue as removeQueueEntry,
} from './queue.js'

export const PLUGIN_NAME = 'JagaLamar'
export const PLUGIN_VERSION = '1.4.0'
export const SKILL_ID = 'job-hunting-agent'
export const SKILL_DISPLAY_NAME = 'Job-Hunting-Agent'
export const RUN_MODES = ['preview', 'dry_run', 'apply']
export const RUN_MODE_LABELS = {
  preview: 'Hanya mencari',
  dry_run: 'Minta tinjauan',
  apply: 'Langsung apply',
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const PLUGIN_ROOT = path.resolve(HERE, '..')
const BRIDGE = path.join(PLUGIN_ROOT, 'runtime', 'jagamalar_bridge.py')
export const BUNDLED_ENGINE = path.join(PLUGIN_ROOT, 'runtime', 'engine')
const SKILL_FILE = path.join(PLUGIN_ROOT, 'skills', 'job-hunting-agent', 'SKILL.md')
const REQUIRED_ENGINE_FILES = ['bot.py', 'engine_control.py', 'job_detail.py', 'job_eval.py', 'runtime_paths.py']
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
  const stateDir = expandPath(raw.stateDir ?? '') || path.join(os.homedir(), '.jagalamar')
  const venvPython = process.platform === 'win32'
    ? path.join(stateDir, 'venv', 'Scripts', 'python.exe')
    : path.join(stateDir, 'venv', 'bin', 'python')
  const configuredPython = typeof raw.pythonExecutable === 'string' && raw.pythonExecutable.trim() ? raw.pythonExecutable.trim() : ''
  return {
    engineDir: expandPath(raw.engineDir ?? ''),
    pythonExecutable: configuredPython || (existsSync(venvPython) ? venvPython : 'python'),
    stateDir,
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
  // Mode pengujian lama masih boleh memberi folder mesin tiruan secara eksplisit.
  // Pemasangan biasa selalu memakai mesin yang ikut di dalam paket plugin.
  if (options.engineDir) {
    if (validEngineDir(options.engineDir)) return options.engineDir
    if (existsSync(path.join(options.engineDir, 'bot.py')) && existsSync(path.join(options.engineDir, 'automation_control.py'))) return options.engineDir
    throw new JagaLamarError(
      'ENGINE_NOT_FOUND',
      'Folder mesin yang diatur untuk JagaLamar tidak berisi mesin yang dikenali.',
      { engineDir: options.engineDir },
    )
  }
  if (validEngineDir(BUNDLED_ENGINE)) return BUNDLED_ENGINE
  throw new JagaLamarError('ENGINE_NOT_FOUND', 'Mesin JagaLamar yang ikut di dalam paket plugin tidak ditemukan. Pasang ulang paket plugin.')
}

export function isBundledEngine(options) {
  return !options.engineDir
}

function defaultsDir() {
  return path.join(BUNDLED_ENGINE, 'defaults')
}

function seedUserData(options) {
  if (!isBundledEngine(options)) return
  mkdirSync(options.stateDir, { recursive: true })
  for (const [source, target] of [['config.json', 'config.json'], ['letters.json', 'letters.json'], ['profile.json', 'profile.json']]) {
    const destination = path.join(options.stateDir, target)
    const sourceFile = path.join(defaultsDir(), source)
    if (!existsSync(destination) && existsSync(sourceFile)) copyFileSync(sourceFile, destination)
  }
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

function readJsonFile(file, fallback = null) {
  try {
    return JSON.parse(readText(file))
  } catch {
    return fallback
  }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 1 }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += char
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row) }
  if (!rows.length) return []
  const header = rows[0]
  return rows.slice(1).filter(line => line.some(value => value !== '')).map(line => Object.fromEntries(header.map((name, index) => [name, line[index] ?? ''])))
}

function jakartaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const pick = type => parts.find(part => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}

export function engineEnvironment(options) {
  const env = {
    JAGALAMAR_DATA_DIR: options.stateDir,
    JAGALAMAR_STATE_FILE: statePath(options),
    JAGALAMAR_BROWSER_CHANNEL: 'chrome',
  }
  if (process.env.JAGALAMAR_BROWSER_PROFILE) env.JAGALAMAR_BROWSER_PROFILE = process.env.JAGALAMAR_BROWSER_PROFILE
  if (process.env.JAGALAMAR_BROWSER_CHANNEL) env.JAGALAMAR_BROWSER_CHANNEL = process.env.JAGALAMAR_BROWSER_CHANNEL
  return env
}

function standaloneStatus(options) {
  seedUserData(options)
  const raw = readJsonFile(path.join(options.stateDir, 'config.json'), {})
  const day = jakartaDate()
  const log = path.join(options.stateDir, 'applied-log.csv')
  const rows = existsSync(log) ? parseCsv(readText(log)) : []
  const sentToday = rows.filter(row => String(row.ts ?? '').startsWith(day) && row.status === 'sent').length
  const maxPerDay = Number(raw.max_per_day ?? 0)
  const minPerDay = Number(raw.min_per_day ?? 0)
  const reportsDir = path.join(options.stateDir, 'reports')
  const reportsList = existsSync(reportsDir) ? readdirSync(reportsDir, { withFileTypes: true }).filter(item => item.isFile()).map(item => ({ name: item.name, bytes: statSync(path.join(reportsDir, item.name)).size })).sort((a, b) => b.name.localeCompare(a.name)).slice(0, 20) : []
  const profiles = path.join(options.stateDir, 'browser-profile')
  return {
    ok: true,
    now: new Date().toISOString(),
    engine: { directory: BUNDLED_ENGINE, python: options.pythonExecutable, embedded: true, ready: existsSync(path.join(BUNDLED_ENGINE, 'bot.py')), browserProfile: profiles },
    legacy: { paused: true, updatedAt: null, reason: 'Mesin berjalan mandiri di dalam plugin; tidak memakai otomasi lama.', task: { exists: false, enabled: false, state: 'Tidak dipakai', nextRun: null, lastRun: null, lastResult: null }, runningPids: [], warnings: [], quiescent: true },
    config: {
      maxPerDay: Number.isFinite(maxPerDay) ? maxPerDay : 0,
      minPerDay: Number.isFinite(minPerDay) ? minPerDay : 0,
      expectedSalary: raw.expected_salary ?? null,
      keywordsCount: Array.isArray(raw.keywords) ? raw.keywords.length : 0,
      areasCount: Array.isArray(raw.areas) ? raw.areas.length : 0,
      areaSearchCenters: Array.isArray(raw.area_search_centers) ? raw.area_search_centers : [],
      minScore: raw.selection?.min_score ?? null,
      minListedSalary: raw.selection?.min_listed_salary ?? null,
      maxCandidates: raw.selection?.max_candidates ?? null,
      defaultLetterVariant: raw.default_letter_variant ?? null,
    },
    quota: { sentToday, logRows: rows.length, date: day, configuredMaxPerDay: maxPerDay, targetMinPerDay: minPerDay, targetReached: sentToday >= minPerDay, shortfall: Math.max(0, minPerDay - sentToday) },
    reports: reportsList,
  }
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

function runModePath(options) {
  return path.join(options.stateDir, 'run-mode.json')
}

function defaultRunMode() {
  return {
    mode: null,
    label: null,
    locked: false,
    updatedAt: null,
    reason: 'Belum ada mode yang dipilih.',
    source: 'default',
  }
}

export function readRunMode(options) {
  const file = runModePath(options)
  if (!existsSync(file)) return defaultRunMode()
  try {
    const data = JSON.parse(readText(file))
    if (!RUN_MODES.includes(data?.mode)) {
      return { ...defaultRunMode(), reason: 'Berkas mode tidak valid; belum ada mode yang dipilih.' }
    }
    return {
      mode: data.mode,
      label: RUN_MODE_LABELS[data.mode],
      locked: true,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      reason: typeof data.reason === 'string' ? data.reason : '',
      source: 'run-mode.json',
    }
  } catch (error) {
    return { ...defaultRunMode(), reason: `Berkas mode tidak dapat dibaca (${error.message}); belum ada mode yang dipilih.` }
  }
}

export function selectRunMode(options, args = {}) {
  if (!RUN_MODES.includes(args.mode)) {
    throw new JagaLamarError('INVALID_RUN_MODE', 'Gunakan mode "preview", "dry_run", atau "apply".')
  }
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengunci mode memerlukan confirm: true dari pemilik akun.')
  }
  if (readRunLock(options)?.alive) {
    throw new JagaLamarError('RUN_IN_PROGRESS', 'Mode tidak dapat diganti saat proses masih berjalan.')
  }
  const current = readRunMode(options)
  if (args.expectedUpdatedAt !== undefined && args.expectedUpdatedAt !== current.updatedAt) {
    throw new JagaLamarError('MODE_STALE', 'Mode sudah berubah sejak halaman dibaca. Muat ulang lalu pilih lagi.')
  }
  if (current.mode === args.mode && current.locked) {
    return {
      ok: true,
      action: 'mode',
      applied: false,
      changed: false,
      runMode: current,
      note: `Mode sudah terkunci ke "${RUN_MODE_LABELS[args.mode]}".`,
    }
  }
  const next = {
    mode: args.mode,
    locked: true,
    updatedAt: new Date().toISOString(),
    reason: 'Dipilih melalui Ruang Kendali atau kontrol plugin.',
  }
  writeJsonAtomic(runModePath(options), next)
  return {
    ok: true,
    action: 'mode',
    applied: true,
    changed: true,
    runMode: {
      ...next,
      label: RUN_MODE_LABELS[args.mode],
      source: 'run-mode.json',
    },
    note: `Mode terkunci ke "${RUN_MODE_LABELS[args.mode]}". Jadwal otomatis dan tombol aksi akan memakai mode ini.`,
  }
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
  if (isBundledEngine(options)) return standaloneStatus(options)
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
  const runMode = readRunMode(options)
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
      runMode,
      activeRun: activeRun?.alive ? activeRun : null,
    },
    policy: { maxPerDay: options.policyMaxPerDay },
    engine: raw,
    ai: options.ai?.describe?.() ?? null,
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
    const embedded = isBundledEngine(options)
    return {
      ok: true,
      action: 'resume',
      state,
      note: embedded
        ? 'Pelamaran otomatis sudah aktif kembali. Sistem hanya berjalan melalui perintah yang Anda setujui atau jadwal DSH yang sudah diatur. Mesin bekerja mandiri tanpa otomasi lama.'
        : 'Pelamaran otomatis sudah aktif kembali. Sistem hanya berjalan melalui perintah yang Anda setujui atau jadwal DSH yang sudah diatur. Status otomasi lama dan jadwal Windows lama tidak diubah.',
    }
  }
  if (action === 'mode') return selectRunMode(options, args)
  throw new JagaLamarError('INVALID_CONTROL_ACTION', 'Gunakan action "pause", "resume", atau "mode".')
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
  seedUserData(options)
  const engineDir = isBundledEngine(options) ? options.stateDir : resolveEngineDir(options)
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
  if ((next.min_per_day ?? 0) > (next.max_per_day ?? 0)) {
    throw invalid([{ field: 'minPerDay', message: `target minimum tidak boleh melebihi batas maksimal (${next.max_per_day ?? 0})` }])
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
        'AI memahami maksud kriteria bersama profil, menyusun kueri pencarian, menilai judul/kartu, lalu menilai deskripsi lengkap. Skor 0–10 adalah kecocokan, bukan peluang diterima kerja.',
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

export const PROFILE_FIELDS = ['nama', 'ringkasan', 'pendidikan', 'pengalaman', 'keterampilan', 'sertifikasi', 'portofolio', 'ketersediaan', 'kota', 'email', 'telepon']
export const LETTER_PLACEHOLDERS = ['nama_posisi', 'nama_perusahaan', ...PROFILE_FIELDS]
const PROFILE_LIMITS = { nama: 160, ringkasan: 1800, pendidikan: 4000, pengalaman: 8000, keterampilan: 4000, sertifikasi: 2500, portofolio: 1800, ketersediaan: 600, kota: 120, email: 180, telepon: 80 }

function setupInvalid(errors) {
  return new JagaLamarError('SETUP_INVALID', 'Draf profil atau surat belum dapat disimpan.', { errors })
}

function normalizeProfileInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw setupInvalid([{ field: 'profile', message: 'Profil harus berupa objek isian.' }])
  const normalized = {}
  const errors = []
  for (const field of PROFILE_FIELDS) {
    let raw = value[field] ?? ''
    if (Array.isArray(raw)) raw = raw.map(item => typeof item === 'string' ? item : '').filter(Boolean).join('\n')
    if (typeof raw !== 'string') raw = String(raw)
    const text = raw.replace(/\r\n/g, '\n').trim()
    if (text.length > PROFILE_LIMITS[field]) errors.push({ field: `profile.${field}`, message: `terlalu panjang; maksimal ${PROFILE_LIMITS[field]} karakter` })
    normalized[field] = text
  }
  const unknown = Object.keys(value).filter(key => !PROFILE_FIELDS.includes(key))
  if (unknown.length) errors.push({ field: 'profile', message: `isian tidak dikenal: ${unknown.join(', ')}` })
  if (errors.length) throw setupInvalid(errors)
  return normalized
}

function normalizeLetterCatalogInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw setupInvalid([{ field: 'letters', message: 'Katalog surat harus berupa objek.' }])
  const errors = []
  const allow = new Set(LETTER_PLACEHOLDERS)
  const rawVariants = Array.isArray(value.variants) ? value.variants : []
  if (!rawVariants.length) errors.push({ field: 'letters.variants', message: 'Tambahkan sedikitnya satu surat.' })
  if (rawVariants.length > 8) errors.push({ field: 'letters.variants', message: 'Gunakan paling banyak 8 varian surat.' })
  const variants = []
  const ids = new Set()
  rawVariants.forEach((item, index) => {
    const id = typeof item?.id === 'string' ? item.id.trim().toLowerCase() : ''
    const label = typeof item?.label === 'string' && item.label.trim() ? item.label.trim() : id
    const body = typeof item?.body === 'string' ? item.body.replace(/\r\n/g, '\n').trim() : ''
    const prefix = `letters.variants.${index}`
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(id)) errors.push({ field: `${prefix}.id`, message: 'Gunakan 1–32 huruf kecil, angka, atau tanda hubung; diawali huruf.' })
    else if (ids.has(id)) errors.push({ field: `${prefix}.id`, message: `id varian ganda: ${id}` })
    else ids.add(id)
    if (!body) errors.push({ field: `${prefix}.body`, message: 'Isi surat tidak boleh kosong.' })
    else if (body.length > 6000) errors.push({ field: `${prefix}.body`, message: 'Isi surat maksimal 6000 karakter.' })
    if (label.length > 80) errors.push({ field: `${prefix}.label`, message: 'Nama varian maksimal 80 karakter.' })
    for (const match of body.matchAll(/{{\s*([^}]*)\s*}}/g)) {
      if (!allow.has(match[1])) errors.push({ field: `${prefix}.body`, message: `tempat isian tidak dikenal: {{${match[1]}}}` })
    }
    const stripped = body.replace(/{{\s*([^}]*)\s*}}/g, '')
    if (stripped.includes('{{') || stripped.includes('}}')) errors.push({ field: `${prefix}.body`, message: 'tanda tempat isian {{...}} tidak lengkap' })
    if (/<script[\s>]/i.test(body)) errors.push({ field: `${prefix}.body`, message: 'isi surat tidak boleh memuat kode' })
    variants.push({ id, label, body })
  })
  const defaultVariant = typeof value.defaultVariant === 'string' ? value.defaultVariant.trim().toLowerCase() : ''
  if (!ids.has(defaultVariant)) errors.push({ field: 'letters.defaultVariant', message: 'pilih satu varian yang tersedia sebagai surat utama' })
  const rawRules = Array.isArray(value.rules) ? value.rules : []
  if (rawRules.length > 50) errors.push({ field: 'letters.rules', message: 'Gunakan paling banyak 50 aturan judul.' })
  const rules = []
  rawRules.forEach((rule, index) => {
    const prefix = `letters.rules.${index}`
    if (!Array.isArray(rule?.match)) { errors.push({ field: `${prefix}.match`, message: 'Daftar kata kunci harus berupa larik teks.' }); return }
    const matches = [...new Set(rule.match.filter(item => typeof item === 'string').map(item => item.trim().toLowerCase()).filter(Boolean))]
    if (!matches.length) errors.push({ field: `${prefix}.match`, message: 'Isi sedikitnya satu kata kunci judul.' })
    if (matches.length > 40) errors.push({ field: `${prefix}.match`, message: 'Gunakan paling banyak 40 kata kunci per aturan.' })
    if (matches.some(item => item.length > 80)) errors.push({ field: `${prefix}.match`, message: 'Setiap kata kunci maksimal 80 karakter.' })
    const variant = typeof rule?.variant === 'string' ? rule.variant.trim().toLowerCase() : ''
    if (!ids.has(variant)) errors.push({ field: `${prefix}.variant`, message: 'Aturan merujuk varian yang tidak tersedia.' })
    rules.push({ match: matches, variant })
  })
  if (errors.length) throw setupInvalid(errors)
  return { defaultVariant, variants, rules }
}

function readSetupData(options) {
  seedUserData(options)
  const profile = normalizeProfileInput(readJsonFile(path.join(options.stateDir, 'profile.json'), {}))
  const letters = normalizeLetterCatalogInput(readJsonFile(path.join(options.stateDir, 'letters.json'), {}))
  return { profile, letters }
}

function setupRevision(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex')
}

export async function setup(options, args = {}) {
  const action = args.action
  if (!['get', 'plan', 'apply'].includes(action)) {
    throw new JagaLamarError('INVALID_SETUP_ACTION', 'Gunakan action "get", "plan", atau "apply".')
  }
  const current = readSetupData(options)
  const revision = setupRevision(current)
  const readiness = {
    profile: Boolean(current.profile.nama.trim()),
    letters: current.letters.variants.some(item => item.id === current.letters.defaultVariant && item.body.trim()),
  }
  if (action === 'get') {
    return {
      ok: true,
      action: 'get',
      profile: current.profile,
      letters: current.letters,
      revision,
      ready: readiness,
      placeholders: LETTER_PLACEHOLDERS,
      aiGuide: 'Agen dapat membaca CV melalui koneksi DeepSeek Harness yang sedang aktif, lalu memanggil jagalamar_setup action=plan dengan profile dan letters. Tunjukkan hasil kepada pemilik. Simpan hanya setelah persetujuan eksplisit dengan action=apply, confirm=true, dan expectedRevision.',
      limitations: [
        'Profil hanya menyimpan fakta yang disetujui pemilik. Jangan mengarang pendidikan, pengalaman, sertifikat, atau keterampilan.',
        'Saat mencari, AI memakai fakta karier dari profil untuk menilai kecocokan lowongan. Nama, email, telepon, dan alamat tidak dikirim ke model. Surat tetap lahir dari templat tersimpan.',
        'Satu surat utama dapat ditambah beberapa varian dengan aturan kata kunci judul. Teks yang ditulis pengguna tidak ditimpa tanpa persetujuan.',
      ],
    }
  }
  const hasProfile = Object.hasOwn(args, 'profile') && args.profile !== undefined
  const hasLetters = Object.hasOwn(args, 'letters') && args.letters !== undefined
  if (!hasProfile && !hasLetters) throw setupInvalid([{ field: 'profile', message: 'Sertakan profile, letters, atau keduanya.' }])
  const nextProfile = hasProfile ? normalizeProfileInput(args.profile) : current.profile
  const nextLetters = hasLetters ? normalizeLetterCatalogInput(args.letters) : current.letters
  const next = { profile: nextProfile, letters: nextLetters }
  const changedProfile = PROFILE_FIELDS.filter(field => current.profile[field] !== nextProfile[field])
  const lettersChanged = JSON.stringify(current.letters) !== JSON.stringify(nextLetters)
  if (action === 'plan') {
    return {
      ok: true,
      action: 'plan',
      profile: nextProfile,
      letters: nextLetters,
      changes: { profileFields: changedProfile, lettersChanged },
      changed: changedProfile.length > 0 || lettersChanged,
      revision,
      applied: false,
      note: changedProfile.length || lettersChanged ? 'Draf belum disimpan. Tinjau lalu panggil action=apply dengan confirm=true dan expectedRevision yang sama.' : 'Tidak ada perubahan.',
    }
  }
  if (args.confirm !== true) throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Menyimpan profil atau surat memerlukan confirm: true dari pemilik.')
  if (args.expectedRevision !== undefined && args.expectedRevision !== revision) {
    throw new JagaLamarError('SETUP_STALE', 'Profil atau surat berubah setelah ditinjau. Muat ulang lalu tinjau kembali sebelum menyimpan.')
  }
  if (!changedProfile.length && !lettersChanged) return { ok: true, action: 'apply', applied: false, changes: { profileFields: [], lettersChanged: false }, revision, note: 'Tidak ada perubahan untuk ditulis.' }
  const backupDir = path.join(options.stateDir, 'backups')
  mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  if (changedProfile.length) {
    copyFileSync(path.join(options.stateDir, 'profile.json'), path.join(backupDir, `profile-${stamp}.json`))
    writeJsonAtomic(path.join(options.stateDir, 'profile.json'), nextProfile)
  }
  if (lettersChanged) {
    copyFileSync(path.join(options.stateDir, 'letters.json'), path.join(backupDir, `letters-${stamp}.json`))
    writeJsonAtomic(path.join(options.stateDir, 'letters.json'), nextLetters)
  }
  const record = { at: new Date().toISOString(), profileFields: changedProfile, lettersChanged, revisionBefore: revision, revisionAfter: setupRevision(next) }
  writeFileSync(path.join(options.stateDir, 'setup-history.jsonl'), `${JSON.stringify(record)}\n`, { encoding: 'utf8', flag: 'a' })
  return {
    ok: true,
    action: 'apply',
    applied: true,
    profile: nextProfile,
    letters: nextLetters,
    changes: { profileFields: changedProfile, lettersChanged },
    revision: record.revisionAfter,
    ready: { profile: Boolean(nextProfile.nama.trim()), letters: nextLetters.variants.some(item => item.id === nextLetters.defaultVariant) },
    note: 'Profil dan surat yang disetujui sudah disimpan. Pengiriman berikutnya memakai teks tersimpan; pelamaran otomatis tidak ikut diaktifkan.',
  }
}

export function buildRunArgs(mode, limit) {
  if (mode === 'preview') return ['--preview', String(limit)]
  if (mode === 'dry_run') return ['--dry-run', '--limit', String(limit)]
  if (mode === 'apply') return ['--limit', String(limit)]
  if (mode === 'login') return ['--login']
  throw new JagaLamarError('INVALID_RUN_MODE', 'Mode run tidak dikenal.')
}

export async function runAutomation(options, args = {}, signal, hooks = {}) {
  const mode = args.mode
  if (!['preview', 'dry_run', 'apply', 'login'].includes(mode)) {
    throw new JagaLamarError('INVALID_RUN_MODE', 'Gunakan mode "preview", "dry_run", "apply", atau "login".')
  }
  const plugin = readPluginState(options)
  if (plugin.paused && mode !== 'login') {
    throw new JagaLamarError('PLUGIN_PAUSED', 'Pelamaran otomatis sedang dijeda. Tidak ada browser atau aplikasi yang dijalankan.', { state: plugin })
  }
  if (args.confirm !== true) {
    throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mode ini membuka browser atau menyentuh JobStreet. Diperlukan confirm: true setelah pemilik memahami akibatnya.')
  }
  if (mode !== 'login') {
    const lockedMode = readRunMode(options)
    if (!lockedMode.mode) {
      throw new JagaLamarError('MODE_REQUIRED', 'Belum ada mode yang dikunci. Pilih mode di Ruang Kendali atau gunakan jagalamar_control action "mode" dengan confirm: true.', { runMode: lockedMode })
    }
    if (mode !== lockedMode.mode) {
      throw new JagaLamarError('MODE_LOCKED', `Mode terkunci ke "${lockedMode.label}". Ganti mode terlebih dahulu sebelum menjalankan mode lain.`, { runMode: lockedMode, requestedMode: mode })
    }
  }
  if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new JagaLamarError('INVALID_LIMIT', 'limit harus bilangan bulat positif.')
  }
  const engineDir = resolveEngineDir(options)
  const embedded = isBundledEngine(options)
  if (embedded && (mode === 'dry_run' || mode === 'apply')) {
    const readyData = readSetupData(options)
    if (!readyData.profile.nama.trim()) {
      throw new JagaLamarError('SETUP_REQUIRED', 'Profil surat belum lengkap. Isi profil dan surat terlebih dahulu sebelum mencoba atau mengirim lamaran.')
    }
  }
  const lock = acquireRunLock(options, mode)
  let aiBridge = null
  try {
    const before = await bridgeStatus(options)
    if (!before.legacy.quiescent) {
      throw new JagaLamarError('LEGACY_AUTOMATION_ACTIVE', 'Otomasi lama belum dijeda sepenuhnya atau jadwal Windows lama masih aktif. Proses baru ditolak.', { legacy: before.legacy })
    }
    const sentBefore = before.quota.sentToday
    let limit = null
    let effectiveLimit = null
    if (mode !== 'login') {
      const cap = Math.max(0, Math.min(before.config.maxPerDay ?? 0, options.policyMaxPerDay))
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
    }
    const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${mode}`
    const runsDir = path.join(options.stateDir, 'runs')
    mkdirSync(runsDir, { recursive: true })
    const logFile = path.join(runsDir, `${runId}.log`)
    // Semua pemeriksaan awal sudah lolos dan kunci proses sudah dipegang.
    // Route HTTP dapat mengirim header sebelum AI menyusun rencana atau mesin berjalan.
    await hooks?.onAccepted?.({ runId, mode, limit: effectiveLimit ?? null })
    let aiPlan = null
    let aiPlanFile = null
    let aiInfo = null
    if (mode !== 'login' && options.ai) {
      aiInfo = typeof options.ai.describe === 'function' ? options.ai.describe() : { available: false, reason: 'Layanan AI tidak tersedia.' }
      if (!aiInfo?.available) {
        throw new JagaLamarError(
          'AI_UNAVAILABLE',
          `JagaLamar belum dapat memakai AI: ${aiInfo?.reason ?? 'layanan model tidak tersedia'}. Pilih model di pengaturan DeepSeek Harness lalu ulangi. Tidak ada browser yang dibuka.`,
        )
      }
      const { raw: aiRawConfig } = readRawConfig(options)
      const storedProfile = readJsonFile(path.join(options.stateDir, 'profile.json'), {})
      const aiCriteria = criteriaForPrompt(aiRawConfig)
      const aiProfile = profileForPrompt(storedProfile)
      try {
        aiPlan = await options.ai.planSearch({ criteria: aiCriteria, profile: aiProfile, signal })
      } catch (error) {
        if (signal?.aborted) throw error
        if (readPluginState(options).paused) {
          throw new JagaLamarError('PLUGIN_PAUSED', 'Pelamaran otomatis dijeda saat AI menyiapkan rencana pencarian. Tidak ada browser yang dibuka.')
        }
        const code = error instanceof AiServiceError && error.code === 'AI_UNAVAILABLE' ? 'AI_UNAVAILABLE' : 'AI_PLAN_FAILED'
        throw new JagaLamarError(code, `AI gagal menyiapkan rencana pencarian: ${error?.message ?? error}`, {
          cause: error?.code ?? 'AI_PLAN_FAILED',
        })
      }
      aiPlanFile = path.join(runsDir, `${runId}.ai-plan.json`)
      writeJsonAtomic(aiPlanFile, {
        record_version: 1,
        generated_at: new Date().toISOString(),
        provider: aiInfo.provider,
        model: aiInfo.model,
        criteria: aiCriteria,
        plan: aiPlan,
      })
      try {
        aiBridge = await startAiBridgeServer({ ai: options.ai, criteria: aiCriteria, profile: aiProfile, plan: aiPlan, signal })
      } catch (error) {
        const code = error instanceof AiServiceError && error.code === 'AI_UNAVAILABLE' ? 'AI_UNAVAILABLE' : 'AI_BRIDGE_FAILED'
        throw new JagaLamarError(code, `Jembatan AI lokal gagal disiapkan: ${error?.message ?? error}`)
      }
    }
    let result
    let spawnError = null
    let stdoutText = ''
    let stderrText = ''
    const active = { child: null, graceTimer: null, forceStopped: false }
    const command = embedded
      ? [path.join(engineDir, 'bot.py'), ...buildRunArgs(mode, effectiveLimit)]
      : [
        BRIDGE, 'run', '--engine-dir', engineDir, '--mode', mode, '--limit', String(effectiveLimit ?? 0),
        '--state-file', statePath(options),
      ]
    try {
      result = await runProcess(options.pythonExecutable, command, {
        cwd: engineDir,
        timeoutMs: options.runTimeoutMs,
        signal,
        env: embedded ? {
          ...engineEnvironment(options),
          JAGALAMAR_RUN_ID: runId,
          JAGALAMAR_RUN_MODE: mode,
          ...(aiBridge ? {
            JAGALAMAR_AI_URL: aiBridge.url,
            JAGALAMAR_AI_TOKEN: aiBridge.token,
            JAGALAMAR_AI_PLAN: aiPlanFile,
          } : {}),
        } : undefined,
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
      `effectiveLimit=${effectiveLimit ?? '-'}`,
      ...(aiInfo?.available ? [`ai=${aiInfo.provider}/${aiInfo.model}`] : []),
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
    const loginSucceeded = mode === 'login' ? /(^|\n)LOGIN_OK\b/.test(stdoutText) : true
    const ok = exitCode === 0 && !result.timedOut && Boolean(after) && !active.forceStopped && loginSucceeded
    const stoppedByPause = mode !== 'login' && pluginAfter.paused
    return {
      ok,
      mode,
      ...(mode === 'login' ? { loggedIn: ok } : {}),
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
      ai: aiPlan ? {
        provider: aiInfo.provider,
        model: aiInfo.model,
        intent: aiPlan.intent,
        searchQueries: aiPlan.search_queries,
        planFile: aiPlanFile,
      } : null,
      outputTail: tail,
    }
  } finally {
    if (aiBridge) await aiBridge.close().catch(() => {})
    const active = ACTIVE_RUNS.get(options.stateDir)
    if (active?.graceTimer) clearTimeout(active.graceTimer)
    ACTIVE_RUNS.delete(options.stateDir)
    releaseRunLock(options)
  }
}

const REPORT_TYPES = { '.md': 'summary', '.xlsx': 'excel', '.docx': 'word' }
const REPORT_PATTERN = /^(\d{4}-\d{2}-\d{2})\.md$|^laporan-lamaran-(?:sd-)?(\d{4}-\d{2}-\d{2})(?:-[a-z0-9-]+)?\.(md|xlsx|docx)$/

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
  const engineDir = isBundledEngine(options) ? options.stateDir : resolveEngineDir(options)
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
      note: 'Laporan adalah berkas lokal di folder reports aplikasi. action=summary mengembalikan ringkasan singkat berurutan; action=open membuka berkas Excel atau Word di aplikasi desktop.',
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
    const requested = Number.isInteger(args.maxChars) ? args.maxChars : options.maxOutputChars
    const maxChars = Math.max(1000, Math.min(250000, requested))
    const full = readText(path.join(engineDir, 'reports', chosen.name)).replace(/\r\n/g, '\n')
    return {
      ok: true,
      action: 'read_markdown',
      report: chosen,
      text: full.slice(0, maxChars),
      truncated: full.length > maxChars,
      totalChars: full.length,
      note: 'Laporan Markdown adalah ringkasan singkat: lolos kriteria/terkirim, perlu ditinjau, lalu ditolak berskor cukup tinggi. Laporan dapat memuat 0 lamaran terkirim; bedakan nol laporan dari nol lamaran. Nilai maxChars dapat dinaikkan sampai 250000.',
    }
  }
  if (action === 'summary') {
    let date = args.date
    if (date !== undefined && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      throw new JagaLamarError('INVALID_DATE', 'date harus berbentuk YYYY-MM-DD.')
    }
    if (date === undefined) {
      const dates = [...new Set(all.filter(item => item.type === 'summary').map(item => item.date))].sort().reverse()
      if (!dates.length) throw new JagaLamarError('REPORT_NOT_FOUND', 'Belum ada ringkasan laporan di folder reports.')
      date = dates[0]
    }
    const file = path.join(engineDir, 'reports', `summary-${date}.json`)
    if (!existsSync(file)) {
      throw new JagaLamarError('REPORT_NOT_FOUND', `Ringkasan terstruktur untuk ${date} belum tersedia. Jalankan ulang laporan agar berkas ringkasan dibuat.`)
    }
    let summary
    try {
      summary = JSON.parse(readText(file))
    } catch (error) {
      throw new JagaLamarError('REPORT_NOT_FOUND', `Ringkasan terstruktur untuk ${date} tidak dapat dibaca: ${error.message}`)
    }
    if (!summary || typeof summary !== 'object' || !Array.isArray(summary.sections)) {
      throw new JagaLamarError('REPORT_NOT_FOUND', `Ringkasan terstruktur untuk ${date} tidak valid.`)
    }
    return {
      ok: true,
      action: 'summary',
      date,
      summary,
      text: typeof summary.markdown === 'string' ? summary.markdown : '',
      report: all.find(item => item.type === 'summary' && item.date === date) ?? null,
    }
  }
  if (action === 'open') {
    const name = typeof args.name === 'string' ? args.name : ''
    const chosen = all.find(item => item.name === name)
    if (!chosen) throw new JagaLamarError('REPORT_NOT_FOUND', 'Berkas laporan tidak ditemukan atau namanya tidak dikenali.')
    if (typeof options.openFile !== 'function') {
      throw new JagaLamarError('FILE_OPEN_UNAVAILABLE', 'Pembukaan berkas di aplikasi desktop tidak tersedia pada pemasangan ini.')
    }
    try {
      await options.openFile(path.join(engineDir, 'reports', chosen.name))
    } catch (error) {
      if (error instanceof JagaLamarError) throw error
      throw new JagaLamarError('FILE_OPEN_FAILED', `Berkas ${chosen.name} tidak dapat dibuka: ${error?.message ?? error}`)
    }
    return { ok: true, action: 'open', report: chosen, opened: true }
  }
  throw new JagaLamarError('INVALID_REPORTS_ACTION', 'Gunakan action "list", "read_markdown", "summary", atau "open".')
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
  const embedded = isBundledEngine(options)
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
      result = await runProcess(options.pythonExecutable, embedded ? [verifier] : ['verify.py'], {
        cwd: engineDir,
        timeoutMs: options.verifyTimeoutMs,
        signal,
        env: embedded ? engineEnvironment(options) : undefined,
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

// ------------------------------------------------------------------ antrean

/**
 * Folder data antrean mengikuti folder data mesin: stateDir untuk mesin
 * bawaan, atau folder mesin tiruan saat tes memberi engineDir eksplisit.
 */
function queueDataDir(options) {
  return isBundledEngine(options) ? options.stateDir : resolveEngineDir(options)
}

/**
 * GET /jagalamar/api/queue. Tanpa runId hanya mengembalikan snapshot antrean;
 * dengan runId yang valid ikut menghitung kelayakan per lowongan.
 */
export async function getQueue(options, args = {}) {
  return readQueueSnapshot(queueDataDir(options), { runId: args?.runId })
}

/**
 * POST /jagalamar/api/queue/add. Menambah lowongan yang lolos kelayakan
 * server-side; tidak membuka browser dan tidak mengirim lamaran.
 */
export async function addQueue(options, args = {}) {
  return addQueueEntry(queueDataDir(options), {
    runId: args?.runId,
    jobIds: args?.jobIds,
    confirmLocation: args?.confirmLocation === true,
  })
}

/**
 * POST /jagalamar/api/queue/remove. Membatalkan item antrean aktif.
 */
export async function removeQueue(options, args = {}) {
  return removeQueueEntry(queueDataDir(options), { jobIds: args?.jobIds })
}

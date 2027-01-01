/**
 * Ruang Kendali HTTP surface.
 *
 * The browser UI runs in the authenticated DSH page. Every route uses the
 * Host's default "required" admission, so a live owner Peer is mandatory.
 * The custom request header and Origin/Sec-Fetch-Site checks block a
 * cross-site form or no-cors request from driving a state change.
 *
 * These routes call the same Host functions as the model-facing tools. They
 * do not contain a second implementation of pause, settings, or reporting.
 */

import {
  JagaLamarError, PLUGIN_VERSION, addQueue, control, getQueue, getStatus, removeQueue, reports,
  runAutomation, settings, setup,
} from './core.js'
import {
  applySchedule, ensureSchedule, getSchedule, planSchedule, resumeSchedule,
  SCHEDULE_DEFAULT_TIME, SCHEDULE_TIMEZONE,
} from './schedule.js'

export const UI_ORIGIN_HEADER = 'x-jagalamar-client'
export const UI_CLIENT_VALUE = 'ruang-kendali-v1'
export const UI_API_PREFIX = '/jagalamar/api'

const BODY_LIMIT = 128 * 1024
const DEFAULT_RUN_HEARTBEAT_MS = 15_000
const EDITABLE_FIELDS = ['keywords', 'areas', 'areaSearchCenters', 'expectedSalary', 'maxPerDay', 'minPerDay', 'minScore', 'minListedSalary']
const STATUS_BY_CODE = {
  CONFIRMATION_REQUIRED: 403,
  LEGACY_AUTOMATION_ACTIVE: 409,
  RUN_IN_PROGRESS: 409,
  PLUGIN_PAUSED: 409,
  QUOTA_FULL: 409,
  MODE_REQUIRED: 409,
  MODE_LOCKED: 409,
  MODE_STALE: 409,
  AI_UNAVAILABLE: 503,
  AI_PLAN_FAILED: 502,
  AI_BRIDGE_FAILED: 502,
  POLICY_CEILING: 400,
  SETTINGS_INVALID: 400,
  SETTINGS_STALE: 409,
  SETUP_INVALID: 400,
  SETUP_STALE: 409,
  SETUP_REQUIRED: 409,
  INVALID_SETUP_ACTION: 400,
  INVALID_SCHEDULE_ACTION: 400,
  INVALID_SCHEDULE_TIME: 400,
  SCHEDULE_UNAVAILABLE: 503,
  SCHEDULE_UNSUPPORTED: 409,
  SCHEDULE_STALE: 409,
  SCHEDULE_NOT_FOUND: 404,
  INVALID_LIMIT: 400,
  INVALID_DATE: 400,
  INVALID_ARGUMENTS: 400,
  EMPTY_PATCH: 400,
  INVALID_SETTINGS_ACTION: 400,
  INVALID_CONTROL_ACTION: 400,
  INVALID_RUN_MODE: 400,
  INVALID_REPORTS_ACTION: 400,
  REPORT_NOT_FOUND: 404,
  FILE_OPEN_UNAVAILABLE: 503,
  FILE_OPEN_FAILED: 500,
  ENGINE_NOT_FOUND: 503,
  QUEUE_INVALID: 409,
  QUEUE_RUN_NOT_FOUND: 404,
  QUEUE_LOCKED: 409,
  QUEUE_INPUT_INVALID: 400,
}

function send(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value)
  res.end(body)
}

/**
 * Respons JSON untuk operasi panjang. Header dikirim lebih dulu agar gateway
 * Desktop tidak menunggu sampai seluruh proses selesai (batas tunggu header
 * Node fetch 5 menit), lalu spasi JSON dikirim berkala agar koneksi tidak
 * dianggap diam oleh batas tunggu isi respons. Spasi di depan JSON sah.
 */
function beginStreamingJson(res, heartbeatMs = DEFAULT_RUN_HEARTBEAT_MS) {
  let finished = false
  let timer = null
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = null
    res.off('close', onClose)
  }
  const onClose = () => {
    finished = true
    stop()
  }
  res.once('close', onClose)
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.flushHeaders?.()
  res.write('\n')
  res.flush?.()
  const intervalMs = Number.isFinite(heartbeatMs) && heartbeatMs >= 10 ? heartbeatMs : DEFAULT_RUN_HEARTBEAT_MS
  timer = setInterval(() => {
    if (finished || res.writableEnded || res.destroyed) { stop(); return }
    try {
      res.write('\n')
      // Saat DSH memakai kompresi gzip, flush memaksa byte keluar ke soket.
      res.flush?.()
    } catch { stop() }
  }, intervalMs)
  timer.unref?.()
  return {
    end(payload) {
      if (finished) return
      finished = true
      stop()
      if (res.destroyed || res.writableEnded) return
      try {
        res.write(JSON.stringify(payload))
        res.end()
      } catch {
        try { res.destroy() } catch {}
      }
    },
  }
}

async function runWithHeartbeat(res, heartbeatMs, onAccepted, start, wrap) {
  let stream = null
  const accept = info => {
    if (!stream) stream = beginStreamingJson(res, heartbeatMs)
    onAccepted?.(info)
  }
  try {
    const result = await start(accept)
    const payload = wrap(result)
    if (stream) {
      stream.end(payload)
      return undefined
    }
    return payload
  } catch (error) {
    if (stream) {
      stream.end(errorPayload(error).body)
      return undefined
    }
    throw error
  }
}

async function readJson(req) {
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    const error = new Error('Content-Type application/json is required.')
    error.uiCode = 'JSON_REQUIRED'
    error.uiStatus = 415
    throw error
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.length
    if (bytes > BODY_LIMIT) {
      const error = new Error('Request body is too large.')
      error.uiCode = 'BODY_TOO_LARGE'
      error.uiStatus = 413
      throw error
    }
    chunks.push(buffer)
  }
  if (bytes === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const error = new Error('JSON body must be an object.')
      error.uiCode = 'INVALID_JSON'
      error.uiStatus = 400
      throw error
    }
    return parsed
  } catch (error) {
    if (error.uiCode) throw error
    const wrapped = new Error('Request body is not valid JSON.')
    wrapped.uiCode = 'INVALID_JSON'
    wrapped.uiStatus = 400
    throw wrapped
  }
}

function requestAllowed(req, peer, expectedOrigin) {
  if (peer?.principal?.kind !== 'owner') return 'OWNER_REQUIRED'
  if (req.headers[UI_ORIGIN_HEADER] !== UI_CLIENT_VALUE) return 'CLIENT_HEADER_REQUIRED'
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== 'null' && origin !== 'file://') {
    try {
      if (new URL(origin).origin !== new URL(expectedOrigin).origin) return 'ORIGIN_REJECTED'
    } catch {
      return 'ORIGIN_REJECTED'
    }
  }
  const site = req.headers['sec-fetch-site']
  if (typeof site === 'string' && !['same-origin', 'same-site', 'none'].includes(site)) return 'ORIGIN_REJECTED'
  return null
}

function pickPatch(value) {
  if (value === undefined) return {}
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    const error = new Error('patch must be an object.')
    error.uiCode = 'INVALID_PATCH'
    error.uiStatus = 400
    throw error
  }
  const picked = {}
  for (const field of EDITABLE_FIELDS) {
    if (Object.hasOwn(value, field)) picked[field] = value[field]
  }
  return picked
}

function errorPayload(error) {
  if (error?.name === 'JagaLamarError') {
    return {
      status: STATUS_BY_CODE[error.code] ?? 500,
      body: { ok: false, error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } },
    }
  }
  if (error?.uiCode) return { status: error.uiStatus ?? 400, body: { ok: false, error: { code: error.uiCode, message: error.message } } }
  return { status: 500, body: { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Ruang Kendali tidak dapat menyelesaikan permintaan.' } } }
}

/**
 * Build route definitions for ctx.webServer.register().
 * @param {ReturnType<import('./core.js').normalizeConfig>} options
 * @param {{origin: string, readSchedule?: () => Promise<object|null>}} context
 */
export function buildUiRoutes(options, { origin, readSchedule, scheduleProvider, runHeartbeatMs = DEFAULT_RUN_HEARTBEAT_MS }) {
  const route = (path, methods, handler) => ({
    kind: 'exact',
    path: `${UI_API_PREFIX}${path}`,
    auth: 'required',
    handler: async (req, res, peer) => {
      try {
        if (!methods.includes(req.method)) {
          send(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Metode HTTP tidak didukung untuk endpoint ini.' } }, { Allow: methods.join(', ') })
          return
        }
        const denied = requestAllowed(req, peer, origin)
        if (denied) {
          send(res, denied === 'OWNER_REQUIRED' ? 403 : denied === 'CLIENT_HEADER_REQUIRED' ? 403 : 403, {
            ok: false,
            error: { code: denied, message: denied === 'CLIENT_HEADER_REQUIRED' ? 'Permintaan bukan dari klien Ruang Kendali.' : 'Hanya pemilik pada halaman yang sama yang dapat memakai endpoint ini.' },
          })
          return
        }
        const url = new URL(req.url ?? '/', 'http://jagalamar.invalid')
        const body = methods.includes('POST') ? await readJson(req) : {}
        const result = await handler({ url, body, res })
        if (result !== undefined) send(res, 200, result)
      } catch (error) {
        const mapped = errorPayload(error)
        send(res, mapped.status, mapped.body)
      }
    },
  })

  return [
    route('/status', ['GET'], async () => {
      const result = await getStatus(options)
      let scheduleInfo = null
      const provider = scheduleProvider ?? options?.scheduleProvider
      try {
        if (provider !== undefined) {
          scheduleInfo = await getSchedule(provider)
        } else if (typeof readSchedule === 'function') {
          const schedule = await readSchedule()
          scheduleInfo = {
            ok: true, available: true, installed: Boolean(schedule), schedule: schedule ?? null,
            defaultTime: SCHEDULE_DEFAULT_TIME, timeZone: SCHEDULE_TIMEZONE,
          }
        }
      } catch {
        scheduleInfo = null
      }
      return { ...result, ui: { version: PLUGIN_VERSION, schedule: scheduleInfo?.schedule ?? null, scheduleInfo } }
    }),
    route('/settings', ['GET'], async () => settings(options, { action: 'get' })),
    route('/settings/plan', ['POST'], async ({ body }) => {
      const patch = pickPatch(body.patch)
      return settings(options, { ...patch, action: 'plan' })
    }),
    route('/settings/apply', ['POST'], async ({ body }) => {
      const patch = pickPatch(body.patch)
      if (body.confirm !== true) {
        throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Menyimpan preferensi memerlukan konfirmasi eksplisit dari pemilik.')
      }
      if (typeof body.expectedRevision !== 'string' || body.expectedRevision.length === 0) {
        throw new JagaLamarError('SETTINGS_STALE', 'Tinjau ulang draf preferensi sebelum menyimpan; revisi konfigurasi tidak disertakan.')
      }
      return settings(options, { ...patch, action: 'apply', confirm: true, expectedRevision: body.expectedRevision })
    }),
    route('/control', ['POST'], async ({ body }) => {
      const action = body.action
      if (action !== 'pause' && action !== 'resume') {
        const error = new Error('Aksi kontrol tidak dikenal.')
        error.uiCode = 'INVALID_CONTROL_ACTION'
        error.uiStatus = 400
        throw error
      }
      const result = await control(options, {
        action,
        confirm: body.confirm === true,
        reason: typeof body.reason === 'string' ? body.reason.slice(0, 240) : undefined,
      })
      if (result?.action !== 'resume') return result
      // Aktivasi berarti sistem harus benar-benar siap berjalan terjadwal.
      // Pastikan jadwal harian DSH ada tanpa mengubah status jeda plugin.
      const ensured = await ensureSchedule(scheduleProvider ?? options?.scheduleProvider)
      return {
        ...result,
        schedule: ensured.schedule ?? null,
        scheduleCreated: ensured.created === true,
        scheduleError: ensured.ok ? null : (ensured.reason ?? 'Jadwal harian DSH belum siap.'),
      }
    }),
    route('/login', ['POST'], async ({ body, res }) => {
      if (body.confirm !== true) {
        throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Membuka jendela login JobStreet memerlukan konfirmasi eksplisit dari pemilik.')
      }
      return runWithHeartbeat(
        res,
        runHeartbeatMs,
        undefined,
        onAccepted => runAutomation(options, { mode: 'login', confirm: true }, undefined, { onAccepted }),
        result => ({ ok: true, login: result }),
      )
    }),
    route('/mode', ['POST'], async ({ body }) => {
      if (!['preview', 'dry_run', 'apply'].includes(body.mode)) {
        throw new JagaLamarError('INVALID_RUN_MODE', 'Gunakan mode "preview", "dry_run", atau "apply".')
      }
      if (body.confirm !== true) {
        throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengunci mode memerlukan konfirmasi eksplisit dari pemilik.')
      }
      const result = await control(options, {
        action: 'mode',
        mode: body.mode,
        confirm: true,
        expectedUpdatedAt: body.expectedUpdatedAt,
      })
      const ensured = await ensureSchedule(scheduleProvider ?? options?.scheduleProvider)
      return {
        ...result,
        schedule: ensured.schedule ?? null,
        schedulePromptUpdated: ensured.updated === true,
        scheduleCreated: ensured.created === true,
        scheduleError: ensured.ok ? null : (ensured.reason ?? 'Jadwal harian DSH belum siap.'),
      }
    }),
    route('/run', ['POST'], async ({ body, res }) => {
      const mode = body.mode
      if (!['preview', 'dry_run', 'apply'].includes(mode)) {
        throw new JagaLamarError('INVALID_RUN_MODE', 'Gunakan mode "preview", "dry_run", atau "apply" untuk menjalankan program.')
      }
      if (body.confirm !== true) {
        throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Menjalankan pencarian atau pengiriman memerlukan konfirmasi eksplisit dari pemilik.')
      }
      const args = { mode, confirm: true }
      if (mode === 'preview') args.limit = 10
      if (mode === 'dry_run') args.limit = 3
      return runWithHeartbeat(
        res,
        runHeartbeatMs,
        undefined,
        onAccepted => runAutomation(options, args, undefined, { onAccepted }),
        run => ({ ok: true, run }),
      )
    }),
    route('/setup', ['GET'], async () => setup(options, { action: 'get' })),
    route('/setup/plan', ['POST'], async ({ body }) => setup(options, {
      action: 'plan',
      ...(body.profile === undefined ? {} : { profile: body.profile }),
      ...(body.letters === undefined ? {} : { letters: body.letters }),
    })),
    route('/setup/apply', ['POST'], async ({ body }) => {
      if (body.confirm !== true) throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Menyimpan profil atau surat memerlukan konfirmasi eksplisit dari pemilik.')
      if (typeof body.expectedRevision !== 'string' || body.expectedRevision.length === 0) throw new JagaLamarError('SETUP_STALE', 'Tinjau ulang profil dan surat sebelum menyimpan; revisi tidak disertakan.')
      return setup(options, {
        action: 'apply', confirm: true, expectedRevision: body.expectedRevision,
        ...(body.profile === undefined ? {} : { profile: body.profile }),
        ...(body.letters === undefined ? {} : { letters: body.letters }),
      })
    }),
    route('/schedule', ['GET'], async () => getSchedule(scheduleProvider ?? options?.scheduleProvider)),
    route('/schedule/plan', ['POST'], async ({ body }) => planSchedule(scheduleProvider ?? options?.scheduleProvider, { time: body.time })),
    route('/schedule/apply', ['POST'], async ({ body }) => {
      if (body.confirm !== true) throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengubah jadwal otomatis memerlukan konfirmasi eksplisit dari pemilik.')
      return applySchedule(scheduleProvider ?? options?.scheduleProvider, {
        time: body.time, confirm: true, expectedUpdatedAt: body.expectedUpdatedAt,
      })
    }),
    route('/schedule/resume', ['POST'], async ({ body }) => {
      if (body.confirm !== true) throw new JagaLamarError('CONFIRMATION_REQUIRED', 'Mengaktifkan kembali jadwal DSH memerlukan konfirmasi eksplisit dari pemilik.')
      return resumeSchedule(scheduleProvider ?? options?.scheduleProvider, { confirm: true })
    }),
    route('/reports', ['GET'], async ({ url }) => {
      const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : 50
      const date = url.searchParams.get('date') ?? undefined
      return reports(options, { action: 'list', limit, ...(date === undefined ? {} : { date }) })
    }),
    route('/reports/markdown', ['GET'], async ({ url }) => {
      const date = url.searchParams.get('date') ?? undefined
      const maxCharsRaw = url.searchParams.get('maxChars')
      const maxChars = maxCharsRaw === null ? undefined : Number(maxCharsRaw)
      return reports(options, {
        action: 'read_markdown',
        ...(date === undefined ? {} : { date }),
        ...(Number.isInteger(maxChars) ? { maxChars } : {}),
      })
    }),
    route('/reports/summary', ['GET'], async ({ url }) => {
      const date = url.searchParams.get('date') ?? undefined
      return reports(options, { action: 'summary', ...(date === undefined ? {} : { date }) })
    }),
    route('/reports/open', ['POST'], async ({ body }) => reports(options, {
      action: 'open',
      name: typeof body.name === 'string' ? body.name : '',
    })),
    route('/queue', ['GET'], async ({ url }) => {
      const runId = url.searchParams.get('runId')
      return getQueue(options, runId === null || runId === '' ? {} : { runId })
    }),
    route('/queue/add', ['POST'], async ({ body }) => addQueue(options, {
      runId: body.runId,
      jobIds: body.jobIds,
      confirmLocation: body.confirmLocation === true,
    })),
    route('/queue/remove', ['POST'], async ({ body }) => removeQueue(options, {
      jobIds: body.jobIds,
    })),
  ]
}

/**
 * Register routes with the Host web server and return one disposer.
 */
export function registerUiRoutes(ctx, options, context) {
  const origin = ctx.webServer.getOrigin()
  const routes = buildUiRoutes(options, {
    origin,
    readSchedule: context?.readSchedule,
    scheduleProvider: context?.scheduleProvider,
    runHeartbeatMs: context?.runHeartbeatMs,
  })
  const disposers = routes.map(route => ctx.webServer.register(route))
  return () => {
    for (const dispose of disposers) {
      try { typeof dispose === 'function' ? dispose() : dispose?.dispose?.() } catch {}
    }
  }
}

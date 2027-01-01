import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { apply, createTools } from '../index.js'
import { buildUiRoutes, UI_CLIENT_VALUE, UI_ORIGIN_HEADER, UI_API_PREFIX } from '../src/ui-api.js'
import {
  applySchedule, ensureSchedule, ensureSchedulePrompt, getSchedule, planSchedule, resumeSchedule,
  SCHEDULE_DEFAULT_TIME, SCHEDULE_PROMPT, SCHEDULE_TITLE,
} from '../src/schedule.js'
import {
  JagaLamarError, SKILL_ID, addQueue, getQueue, setup, control, getStatus, normalizeConfig, readPluginState, readRunLock, readRunMode,
  removeQueue, reports, runAutomation, selectRunMode, settings, verifySite,
} from '../src/core.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE = path.join(HERE, 'fixtures', 'fake-engine')

function workspace() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-test-'))
  const engineDir = path.join(root, 'engine')
  cpSync(FIXTURE, engineDir, { recursive: true })
  const stateDir = path.join(root, 'state')
  const options = normalizeConfig({
    engineDir,
    stateDir,
    pythonExecutable: 'python',
    statusTimeoutMs: 15000,
    runTimeoutMs: 30000,
  })
  return { root, engineDir, stateDir, options }
}

function cleanup(env) {
  rmSync(env.root, { recursive: true, force: true })
}

async function expectCode(promise, code) {
  await assert.rejects(promise, error => {
    assert.ok(error instanceof JagaLamarError)
    assert.equal(error.code, code)
    return true
  })
}

const DSH_DAILY_CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?$/
function assertDshTiming(timing) {
  if (timing && timing.kind === 'daily') {
    assert.match(timing.daily.time, DSH_DAILY_CLOCK, 'layanan DSH mewajibkan daily.time berformat HH:mm:ss')
  }
}

test('registers eight unique Host tools and the kebab-case runtime skill', async () => {
  const env = workspace()
  try {
    const tools = new Map()
    const skills = []
    const routes = []
    const ctx = {
      tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
      skills: { register(skill) { skills.push(skill); return () => {} } },
      webServer: { getOrigin: () => 'http://127.0.0.1:53668', register(route) { routes.push(route); return () => {} } },
      effect(fn) { return fn() },
      get() { return undefined },
      logger: { info() {}, warn() {} },
    }
    apply(ctx, { engineDir: env.engineDir, stateDir: env.stateDir })
    assert.deepEqual([...tools.keys()].sort(), ['jagalamar_control', 'jagalamar_reports', 'jagalamar_run', 'jagalamar_schedule', 'jagalamar_settings', 'jagalamar_setup', 'jagalamar_status', 'jagalamar_verify'])
    assert.equal(skills.length, 1)
    assert.equal(skills[0].name, SKILL_ID)
    assert.equal(skills[0].name, skills[0].name.toLowerCase())
    assert.match(skills[0].description, /Job-Hunting-Agent/)
    assert.match(skills[0].content, /jagalamar_run/)
    assert.match(skills[0].content, /jagalamar_reports/)
    assert.equal(skills[0].invocation.modelInvocable, true)
    assert.equal(routes.length, 22)
    assert.ok(routes.every(route => route.auth === 'required' && route.kind === 'exact'))
    assert.ok(routes.some(route => route.path === `${UI_API_PREFIX}/status`))
    assert.ok(routes.some(route => route.path === `${UI_API_PREFIX}/queue`))
    assert.ok(routes.some(route => route.path === `${UI_API_PREFIX}/queue/add`))
    assert.ok(routes.some(route => route.path === `${UI_API_PREFIX}/queue/remove`))
    const status = await tools.get('jagalamar_status').execute({}, {})
    assert.equal(status.ok, true)
    assert.equal(status.plugin.state.paused, true)
    assert.equal(status.plugin.runMode.mode, null)
    assert.equal(status.plugin.runMode.locked, false)
    assert.equal(status.engine.legacy.quiescent, true)
  } finally {
    cleanup(env)
  }
})

test('Ruang Kendali memakai bahasa Indonesia yang umum dan mengelompokkan pengaturan dengan urutan yang dijelaskan', () => {
  const source = readFileSync(path.join(HERE, '..', 'client.js'), 'utf8')
  const dictionarySource = /const ID = (\{[\s\S]*?\n  \})\n\n  const CSS/.exec(source)
  assert.ok(dictionarySource, 'kamus bahasa Indonesia harus ditemukan')
  const copy = new Function(`return ${dictionarySource[1]}`)()
  const values = Object.values(copy)
  assert.equal(copy.overview, 'Ringkasan')
  assert.equal(copy.preferences, 'Kriteria Lowongan')
  assert.equal(copy.limits, 'Batas Harian')
  assert.equal(copy.reports, 'Laporan')
  assert.equal(copy.fieldMax, 'Batas maksimal lamaran per hari')
  assert.equal(copy.fieldMin, 'Target minimum lamaran per hari')
  assert.equal(copy.runOnlySearchTitle, 'Hanya mencari')
  assert.equal(copy.runReviewTitle, 'Minta tinjauan')
  assert.equal(copy.runApplyTitle, 'Langsung apply')
  assert.match(copy.runOnlySearchDesc, /tidak mengirim/i)
  assert.match(copy.runDialogReviewDesc, /tidak menekan tombol kirim/i)
  assert.match(copy.runApplyDesc, /\{remaining\}/)
  assert.match(copy.runDialogApplyDesc, /lamaran nyata/i)
  assert.equal(copy.runLockedBadge, 'Terkunci')
  assert.match(copy.runDesc, /langsung aktif dan terkunci/i)
  assert.match(copy.hintMax, /tidak boleh dilewati|batas tertinggi/)
  assert.match(copy.hintMin, /hanya patokan laporan|tidak akan melamar lowongan di luar kriteria/)
  assert.match(copy.limitsGuideExample, /batas maksimal 5 dan target minimum 3/)
  for (const value of values) {
    assert.doesNotMatch(value, /\b(gate|legacy|quota|hard ceiling|fitness score)\b/i, `istilah asing tersisa: ${value}`)
  }
  const keysInUse = [...new Set([...source.matchAll(/\bt\('([^']+)'\)/g)].map(match => match[1]))]
  assert.deepEqual(keysInUse.filter(key => !(key in copy)), [])
  assert.match(source, /ctx\.locale\.register\(NS, \{ id: ID, en: ID \}\)/)

  const marker = (needle, from = 0) => {
    const index = source.indexOf(needle, from)
    assert.ok(index >= 0, `penanda urutan tidak ditemukan: ${needle}`)
    return index
  }
  const preferenceStart = marker("if (tab === 'preferences') {\n          fields = [")
  const preferenceOrder = [
    "key: 'group-search'", "key: 'keywords'", "key: 'center'", "key: 'areas'",
    "key: 'group-salary'", "key: 'expected'", "key: 'listed'", "key: 'group-score'", "key: 'score'",
  ]
  let cursor = preferenceStart
  for (const needle of preferenceOrder) cursor = marker(needle, cursor) + needle.length
  const limitStart = marker("fields = [\n            React.createElement(LimitsGuide", preferenceStart)
  const maxPosition = marker("key: 'max'", limitStart)
  const minPosition = marker("key: 'min'", maxPosition)
  assert.ok(limitStart < maxPosition && maxPosition < minPosition, 'penjelasan batas harian harus tampil sebelum kedua isian')
})

test('read-only status is fail-safe, quota-aware, and never exposes identity fields', async () => {
  const env = workspace()
  try {
    const status = await getStatus(env.options)
    assert.equal(status.ok, true)
    assert.equal(status.plugin.name, 'JagaLamar')
    assert.equal(status.plugin.skill.id, 'job-hunting-agent')
    assert.equal(status.plugin.skill.displayName, 'Job-Hunting-Agent')
    assert.equal(status.plugin.state.paused, true)
    assert.equal(status.engine.legacy.paused, true)
    assert.equal(status.engine.legacy.task.enabled, false)
    assert.equal(status.effectiveQuota.sentToday, 0)
    assert.equal(status.effectiveQuota.maxPerDay, 5)
    assert.equal(status.effectiveQuota.remaining, 5)
    assert.equal(status.effectiveQuota.targetMinPerDay, 0)
    assert.equal(status.effectiveQuota.targetReached, true)
    const text = JSON.stringify(status)
    assert.doesNotMatch(text, /private@example\.invalid|\+000000000|Test Person/)
    assert.equal(readPluginState(env.options).paused, true)
  } finally {
    cleanup(env)
  }
})

test('corrupt or missing plugin state is treated as paused', async () => {
  const env = workspace()
  try {
    mkdirSync(env.stateDir, { recursive: true })
    writeFileSync(path.join(env.stateDir, 'state.json'), '{broken', 'utf8')
    const state = readPluginState(env.options)
    assert.equal(state.paused, true)
    assert.match(state.reason, /dianggap sedang dijeda/i)
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true }), 'PLUGIN_PAUSED')
  } finally {
    cleanup(env)
  }
})

test('resume requires explicit confirmation and refuses an active legacy automation', async () => {
  const env = workspace()
  try {
    await expectCode(control(env.options, { action: 'resume' }), 'CONFIRMATION_REQUIRED')
    process.env.FAKE_LEGACY_MODE = 'active_state'
    await expectCode(control(env.options, { action: 'resume', confirm: true }), 'LEGACY_AUTOMATION_ACTIVE')
    process.env.FAKE_LEGACY_MODE = 'running'
    await expectCode(control(env.options, { action: 'resume', confirm: true }), 'LEGACY_AUTOMATION_ACTIVE')
    delete process.env.FAKE_LEGACY_MODE
    const resumed = await control(env.options, { action: 'resume', confirm: true })
    assert.equal(resumed.ok, true)
    assert.equal(resumed.state.paused, false)
    assert.equal(readPluginState(env.options).paused, false)
    const paused = await control(env.options, { action: 'pause', reason: 'test stop' })
    assert.equal(paused.ok, true)
    assert.equal(paused.state.paused, true)
    assert.equal(paused.state.reason, 'test stop')
  } finally {
    delete process.env.FAKE_LEGACY_MODE
    cleanup(env)
  }
})

test('settings validate drafts atomically and applying preferences never resumes automation', async () => {
  const env = workspace()
  try {
    const before = await settings(env.options, { action: 'get' })
    assert.equal(before.ok, true)
    assert.equal(before.settings.maxPerDay, 5)
    assert.equal(before.settings.minPerDay, 0)
    assert.match(before.revision, /^[a-f0-9]{64}$/)
    assert.doesNotMatch(JSON.stringify(before), /private@example\.invalid|Test Person/)
    assert.equal(before.settings.identity, undefined)

    await expectCode(settings(env.options, { action: 'plan', maxPerDay: 6 }), 'POLICY_CEILING')
    await expectCode(settings(env.options, { action: 'plan', minPerDay: 6 }), 'SETTINGS_INVALID')
    await expectCode(settings(env.options, { action: 'plan', areaSearchCenters: ['Bogor', 'Depok'] }), 'SETTINGS_INVALID')
    await expectCode(settings(env.options, { action: 'plan', keywords: [] }), 'SETTINGS_INVALID')

    const original = readFileSync(path.join(env.engineDir, 'config.json'), 'utf8')
    const draft = await settings(env.options, { action: 'plan', maxPerDay: 4, minPerDay: 3, keywords: ['IT Support', 'Web Developer', 'Laravel'] })
    assert.equal(draft.applied, false)
    assert.equal(draft.revision, before.revision)
    assert.deepEqual(draft.proposed.keywords, ['IT Support', 'Web Developer', 'Laravel'])
    assert.equal(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'), original)
    assert.ok(draft.changes.some(change => change.field === 'maxPerDay'))
    assert.ok(draft.changes.some(change => change.field === 'minPerDay'))
    assert.equal(readPluginState(env.options).paused, true)

    const externallyChanged = JSON.parse(original)
    externallyChanged.max_per_day = 3
    writeFileSync(path.join(env.engineDir, 'config.json'), JSON.stringify(externallyChanged), 'utf8')
    await expectCode(settings(env.options, { action: 'apply', confirm: true, expectedRevision: draft.revision, maxPerDay: 4, minPerDay: 3, keywords: ['IT Support', 'Web Developer', 'Laravel'] }), 'SETTINGS_STALE')
    assert.equal(JSON.parse(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8')).max_per_day, 3)
    writeFileSync(path.join(env.engineDir, 'config.json'), original, 'utf8')

    await expectCode(settings(env.options, { action: 'apply', maxPerDay: 4 }), 'CONFIRMATION_REQUIRED')
    const applied = await settings(env.options, { action: 'apply', confirm: true, expectedRevision: draft.revision, maxPerDay: 4, minPerDay: 3, keywords: ['IT Support', 'Web Developer', 'Laravel'] })
    assert.equal(applied.ok, true)
    assert.equal(applied.applied, true)
    assert.match(applied.revision, /^[a-f0-9]{64}$/)
    assert.notEqual(applied.revision, draft.revision)
    assert.ok(existsSync(applied.backup))
    const next = JSON.parse(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'))
    assert.equal(next.max_per_day, 4)
    assert.equal(next.min_per_day, 3)
    assert.deepEqual(next.keywords, ['IT Support', 'Web Developer', 'Laravel'])
    assert.equal(next.identity.name, 'Test Person')
    assert.equal(readPluginState(env.options).paused, true)
    assert.equal(existsSync(path.join(env.stateDir, 'settings-history.jsonl')), true)
  } finally {
    cleanup(env)
  }
})

test('run requires active gate and confirmation; preview and dry-run never send', async () => {
  const env = workspace()
  try {
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true }), 'PLUGIN_PAUSED')
    await control(env.options, { action: 'resume', confirm: true })
    await expectCode(runAutomation(env.options, { mode: 'preview' }), 'CONFIRMATION_REQUIRED')
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true }), 'MODE_REQUIRED')
    await selectRunMode(env.options, { mode: 'preview', confirm: true })
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true, limit: 0 }), 'INVALID_LIMIT')

    const preview = await runAutomation(env.options, { mode: 'preview', confirm: true, limit: 2 })
    assert.equal(preview.ok, true)
    assert.equal(preview.mode, 'preview')
    assert.match(preview.outputTail, /FAKE_ENGINE_OK mode=preview limit=2/)
    assert.equal(preview.sentTodayAfter, 0)
    assert.equal(existsSync(preview.logFile), true)

    await expectCode(runAutomation(env.options, { mode: 'dry_run', confirm: true, limit: 1 }), 'MODE_LOCKED')
    await selectRunMode(env.options, { mode: 'dry_run', confirm: true })
    const dry = await runAutomation(env.options, { mode: 'dry_run', confirm: true, limit: 1 })
    assert.equal(dry.ok, true)
    assert.match(dry.outputTail, /FAKE_ENGINE_OK mode=dry_run limit=1/)
    assert.equal(dry.sentTodayAfter, 0)
    assert.equal(dry.newlySent, 0)
  } finally {
    cleanup(env)
  }
})

test('mode pilihan langsung terkunci dan dipakai jalur aksi, kontrol, serta status', async () => {
  const env = workspace()
  try {
    let status = await getStatus(env.options)
    assert.equal(status.plugin.runMode.mode, null)
    assert.equal(status.plugin.runMode.locked, false)
    await control(env.options, { action: 'resume', confirm: true })
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true }), 'MODE_REQUIRED')
    await expectCode(control(env.options, { action: 'mode', mode: 'preview' }), 'CONFIRMATION_REQUIRED')
    await expectCode(control(env.options, { action: 'mode', mode: 'login', confirm: true }), 'INVALID_RUN_MODE')
    const locked = await control(env.options, { action: 'mode', mode: 'preview', confirm: true, expectedUpdatedAt: null })
    assert.equal(locked.action, 'mode')
    assert.equal(locked.applied, true)
    assert.equal(locked.runMode.mode, 'preview')
    assert.equal(locked.runMode.locked, true)
    assert.equal(locked.runMode.label, 'Hanya mencari')
    assert.match(locked.runMode.updatedAt, /^\d{4}-\d{2}-\d{2}T/)
    status = await getStatus(env.options)
    assert.equal(status.plugin.runMode.mode, 'preview')
    assert.equal(status.plugin.runMode.locked, true)
    assert.equal(readRunMode(env.options).mode, 'preview')
    const again = await control(env.options, { action: 'mode', mode: 'preview', confirm: true })
    assert.equal(again.changed, false)
    assert.equal(again.runMode.updatedAt, locked.runMode.updatedAt)
    const preview = await runAutomation(env.options, { mode: 'preview', confirm: true, limit: 1 })
    assert.equal(preview.ok, true)
    assert.match(preview.outputTail, /mode=preview/)
    await expectCode(runAutomation(env.options, { mode: 'dry_run', confirm: true }), 'MODE_LOCKED')
    await expectCode(control(env.options, { action: 'mode', mode: 'dry_run', confirm: true, expectedUpdatedAt: 'basi' }), 'MODE_STALE')
    const switched = await control(env.options, { action: 'mode', mode: 'dry_run', confirm: true, expectedUpdatedAt: locked.runMode.updatedAt })
    assert.equal(switched.runMode.mode, 'dry_run')
    const dry = await runAutomation(env.options, { mode: 'dry_run', confirm: true, limit: 1 })
    assert.equal(dry.ok, true)
    assert.match(dry.outputTail, /mode=dry_run/)
    const paused = await control(env.options, { action: 'pause', reason: 'mode tetap terkunci' })
    assert.equal(paused.state.paused, true)
    assert.equal((await getStatus(env.options)).plugin.runMode.mode, 'dry_run')
    const changedWhilePaused = await control(env.options, { action: 'mode', mode: 'preview', confirm: true, expectedUpdatedAt: switched.runMode.updatedAt })
    assert.equal(changedWhilePaused.runMode.mode, 'preview')
    assert.equal(readPluginState(env.options).paused, true)
    await control(env.options, { action: 'resume', confirm: true })
    await expectCode(runAutomation(env.options, { mode: 'dry_run', confirm: true, limit: 1 }), 'MODE_LOCKED')
    assert.equal((await getStatus(env.options)).plugin.runMode.mode, 'preview')
  } finally {
    cleanup(env)
  }
})

test('login mode works while paused, waits for manual sign-in, and never sends applications', async () => {
  const env = workspace()
  try {
    assert.equal(readPluginState(env.options).paused, true)
    await expectCode(runAutomation(env.options, { mode: 'login' }), 'CONFIRMATION_REQUIRED')

    const login = await runAutomation(env.options, { mode: 'login', confirm: true })
    assert.equal(login.ok, true)
    assert.equal(login.mode, 'login')
    assert.equal(login.loggedIn, true)
    assert.equal(login.completed, true)
    assert.equal(login.stoppedByPause, false)
    assert.equal(login.sentTodayBefore, 0)
    assert.equal(login.sentTodayAfter, 0)
    assert.equal(login.newlySent, 0)
    assert.equal(login.targetAfter.minPerDay, 0)
    assert.match(login.outputTail, /FAKE_ENGINE_OK mode=login limit=0/)
    assert.match(login.outputTail, /LOGIN_OK/)
    assert.equal(existsSync(login.logFile), true)
    assert.equal(readPluginState(env.options).paused, true)

    await expectCode(runAutomation(env.options, { mode: 'apply', confirm: true }), 'PLUGIN_PAUSED')
  } finally {
    cleanup(env)
  }
})

test('apply is hard-capped by remaining quota, reports target shortfall, and refuses over-quota', async () => {
  const env = workspace()
  try {
    await control(env.options, { action: 'resume', confirm: true })
    await selectRunMode(env.options, { mode: 'apply', confirm: true })
    const first = await runAutomation(env.options, { mode: 'apply', confirm: true, limit: 50 })
    assert.equal(first.ok, true)
    assert.equal(first.requestedLimit, 50)
    assert.equal(first.effectiveLimit, 5)
    assert.equal(first.sentTodayBefore, 0)
    assert.equal(first.sentTodayAfter, 5)
    assert.equal(first.newlySent, 5)
    assert.equal(first.targetAfter.minPerDay, 0)
    assert.equal(first.targetAfter.reached, true)
    assert.match(first.outputTail, /FAKE_ENGINE_OK mode=apply limit=5/)
    await expectCode(runAutomation(env.options, { mode: 'apply', confirm: true, limit: 1 }), 'QUOTA_FULL')

    const status = await getStatus(env.options)
    assert.equal(status.effectiveQuota.sentToday, 5)
    assert.equal(status.effectiveQuota.remaining, 0)
    assert.equal(status.plugin.activeRun, null)
  } finally {
    cleanup(env)
  }
})

test('bridge refuses to run if the legacy task becomes active after plugin resume', async () => {
  const env = workspace()
  try {
    await control(env.options, { action: 'resume', confirm: true })
    await selectRunMode(env.options, { mode: 'preview', confirm: true })
    process.env.FAKE_LEGACY_MODE = 'task_enabled'
    await expectCode(runAutomation(env.options, { mode: 'preview', confirm: true }), 'LEGACY_AUTOMATION_ACTIVE')
    delete process.env.FAKE_LEGACY_MODE
    const status = await getStatus(env.options)
    assert.equal(status.plugin.activeRun, null)
  } finally {
    delete process.env.FAKE_LEGACY_MODE
    cleanup(env)
  }
})

test('pause asks an in-flight run to stop at its next safe checkpoint', async () => {
  const env = workspace()
  try {
    await control(env.options, { action: 'resume', confirm: true })
    await selectRunMode(env.options, { mode: 'apply', confirm: true })
    process.env.FAKE_BOT_LONG = '1'
    const running = runAutomation(env.options, { mode: 'apply', confirm: true, limit: 1 })
    let observed = false
    for (let index = 0; index < 100; index += 1) {
      const lock = readRunLock(env.options)
      if (lock?.alive && lock.childPid) {
        observed = true
        break
      }
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    assert.equal(observed, true, 'bridge child should be running')
    const pause = await control(env.options, { action: 'pause', reason: 'stop in flight test' })
    assert.equal(pause.ok, true)
    assert.equal(pause.stopping, true)
    assert.equal(pause.state.paused, true)
    const result = await running
    delete process.env.FAKE_BOT_LONG
    assert.equal(result.ok, true)
    assert.equal(result.stoppedByPause, true)
    assert.equal(result.forcedStop, false)
    assert.equal(result.completed, false)
    assert.equal(result.exitCode, 0)
    assert.equal(result.newlySent, 0)
    assert.match(result.outputTail, /FAKE_STOPPED_BY_PAUSE|DIJEDA/)
    const status = await getStatus(env.options)
    assert.equal(status.plugin.activeRun, null)
    assert.equal(status.plugin.state.paused, true)
  } finally {
    delete process.env.FAKE_BOT_LONG
    cleanup(env)
  }
})

test('reports list and read only recognizable local artifacts', async () => {
  const env = workspace()
  try {
    const folder = path.join(env.engineDir, 'reports')
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, '2026-12-18.md'), '# Ringkasan\nTerkirim: 3 lamaran.\n' + 'x'.repeat(15000), 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.xlsx'), 'fake xlsx', 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.docx'), 'fake docx', 'utf8')
    writeFileSync(path.join(folder, 'ignore-me.txt'), 'private', 'utf8')
    const listed = await reports(env.options, { action: 'list' })
    assert.equal(listed.ok, true)
    assert.deepEqual(listed.reports.map(item => item.type), ['summary', 'excel', 'word'])
    assert.equal(listed.total, 3)
    assert.doesNotMatch(JSON.stringify(listed), /ignore-me/)
    const filtered = await reports(env.options, { action: 'list', date: '2026-12-17' })
    assert.equal(filtered.total, 0)
    const md = await reports(env.options, { action: 'read_markdown' })
    assert.equal(md.ok, true)
    assert.equal(md.report.name, '2026-12-18.md')
    assert.match(md.text, /Terkirim: 3 lamaran/)
    assert.equal(md.truncated, true)
    const large = await reports(env.options, { action: 'read_markdown', maxChars: 60000 })
    assert.equal(large.truncated, false)
    assert.ok(large.text.length > 15000)
    await expectCode(reports(env.options, { action: 'read_markdown', date: '2026-12-17' }), 'REPORT_NOT_FOUND')
  } finally {
    cleanup(env)
  }
})

test('verify requires confirmation and active gate, and never marks applications as sent', async () => {
  const env = workspace()
  try {
    await expectCode(verifySite(env.options, { confirm: true }), 'PLUGIN_PAUSED')
    await control(env.options, { action: 'resume', confirm: true })
    await expectCode(verifySite(env.options, {}), 'CONFIRMATION_REQUIRED')
    const result = await verifySite(env.options, { confirm: true })
    assert.equal(result.ok, true)
    assert.equal(result.mode, 'verify')
    assert.match(result.outputTail, /lamaran hari ini terverifikasi di situs/)
    assert.equal(result.pausedDuringRun, false)
    assert.equal(existsSync(result.logFile), true)
    const status = await getStatus(env.options)
    assert.equal(status.effectiveQuota.sentToday, 0)
    assert.equal(status.plugin.activeRun, null)
  } finally {
    cleanup(env)
  }
})

test('reports list and read the all-applied Markdown summary', async () => {
  const env = workspace()
  try {
    const folder = path.join(env.engineDir, 'reports')
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, 'laporan-lamaran-sd-2026-12-17.md'), '# Laporan semua\n', 'utf8')
    const listed = await reports(env.options, { action: 'list' })
    assert.equal(listed.total, 1)
    assert.equal(listed.reports[0].date, '2026-12-17')
    assert.equal(listed.reports[0].type, 'summary')
    const md = await reports(env.options, { action: 'read_markdown', date: '2026-12-17' })
    assert.match(md.text, /Laporan semua/)
  } finally {
    cleanup(env)
  }
})

test('reports summary and desktop file opening', async () => {
  const env = workspace()
  try {
    const folder = path.join(env.engineDir, 'reports')
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, '2026-12-18.md'), '# Laporan ringkas\n', 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.xlsx'), 'fake xlsx', 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.docx'), 'fake docx', 'utf8')
    writeFileSync(path.join(folder, 'summary-2026-12-18.json'), JSON.stringify({
      date: '2026-12-18', sections: [], counts: { sent: 0, recommended: 0, review: 0, rejected: 0 }, markdown: '# Laporan ringkas\n',
    }), 'utf8')
    const summary = await reports(env.options, { action: 'summary', date: '2026-12-18' })
    assert.equal(summary.ok, true)
    assert.equal(summary.summary.date, '2026-12-18')
    assert.equal(summary.text, '# Laporan ringkas\n')
    assert.equal(summary.report.name, '2026-12-18.md')
    await expectCode(reports(env.options, { action: 'summary', date: '2026-12-17' }), 'REPORT_NOT_FOUND')

    let opened = null
    env.options.openFile = async filePath => { opened = filePath }
    const openedResult = await reports(env.options, { action: 'open', name: 'laporan-lamaran-2026-12-18.xlsx' })
    assert.equal(openedResult.opened, true)
    assert.equal(opened, path.join(folder, 'laporan-lamaran-2026-12-18.xlsx'))
    await expectCode(reports(env.options, { action: 'open', name: '../secret.xlsx' }), 'REPORT_NOT_FOUND')
    delete env.options.openFile
    await expectCode(reports(env.options, { action: 'open', name: 'laporan-lamaran-2026-12-18.xlsx' }), 'FILE_OPEN_UNAVAILABLE')
  } finally {
    cleanup(env)
  }
})

test('Ruang Kendali API enforces owner, client header, origin, confirmation, and shares Host operations', async () => {
  const env = workspace()
  let server
  try {
    const folder = path.join(env.engineDir, 'reports')
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, '2026-12-18.md'), '# Ringkasan\nTerkirim: 2 lamaran.\n' + 'x'.repeat(15000), 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.xlsx'), 'fake xlsx', 'utf8')
    writeFileSync(path.join(folder, 'laporan-lamaran-2026-12-18.docx'), 'fake docx', 'utf8')
    writeFileSync(path.join(folder, 'summary-2026-12-18.json'), JSON.stringify({
      date: '2026-12-18', sections: [], counts: { sent: 0, recommended: 0, review: 0, rejected: 0 }, markdown: '# Ringkasan\n',
    }), 'utf8')
    const openedByDesktop = []
    env.options.openFile = async filePath => { openedByDesktop.push(filePath) }
    const scheduleState = { task: null, create: [], edit: [] }
    const fakeSchedule = {
      async catalog() { return scheduleState.task ? [scheduleState.task] : [] },
      async create(request) {
        assertDshTiming(request.timing)
        scheduleState.create.push(request)
        scheduleState.task = {
          id: 'sched-api', kind: request.timing.kind, title: request.title, prompt: request.prompt,
          time: request.timing.daily.time, timeZone: request.timing.daily.time_zone, status: 'active',
          scheduledAt: '2026-12-20T22:00:00.000Z', scheduledAtLocal: '2026-12-21T05:00:00+07:00', updatedAt: 'rev-1',
        }
        return scheduleState.task
      },
      async edit(request) {
        scheduleState.edit.push(request)
        if (!scheduleState.task) return { code: 'schedule_not_found' }
        if (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== scheduleState.task.updatedAt) return { code: 'schedule_conflict' }
        assertDshTiming(request.patch.timing)
        const next = { ...scheduleState.task }
        if (request.patch.prompt) next.prompt = request.patch.prompt
        if (request.patch.active === true) next.status = 'active'
        if (request.patch.timing) {
          next.time = request.patch.timing.daily.time
          next.timeZone = request.patch.timing.daily.time_zone
        }
        next.updatedAt = `rev-${scheduleState.edit.length + 1}`
        scheduleState.task = next
        return next
      },
    }
    const routes = []
    server = createServer((req, res) => {
      const pathname = new URL(req.url, 'http://test.invalid').pathname
      const route = routes.find(item => item.path === pathname)
      if (!route) { res.statusCode = 404; res.end('{}'); return }
      const peer = req.headers['x-test-peer'] === 'guest'
        ? { principal: { kind: 'guest' } }
        : { principal: { kind: 'owner' } }
      void route.handler(req, res, peer)
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${server.address().port}`
    routes.push(...buildUiRoutes(env.options, {
      origin,
      scheduleProvider: () => fakeSchedule,
    }))
    const base = `${origin}${UI_API_PREFIX}`
    const headers = { [UI_ORIGIN_HEADER]: UI_CLIENT_VALUE }
    const jsonHeaders = { ...headers, 'content-type': 'application/json' }
    const getJson = async (path, extra = {}) => {
      const response = await fetch(`${base}${path}`, { headers: { ...headers, ...extra.headers } })
      return { status: response.status, data: await response.json(), headers: response.headers }
    }
    const postJson = async (path, body, extra = {}) => {
      const response = await fetch(`${base}${path}`, {
        method: 'POST', headers: { ...jsonHeaders, ...extra.headers }, body: extra.raw ?? JSON.stringify(body),
      })
      return { status: response.status, data: await response.json(), headers: response.headers }
    }

    const status = await getJson('/status')
    assert.equal(status.status, 200)
    assert.equal(status.headers.get('cache-control'), 'no-store')
    assert.equal(status.data.plugin.version, '1.4.0')
    assert.equal(status.data.plugin.state.paused, true)
    assert.equal(status.data.ui.version, '1.4.0')
    assert.equal(status.data.ui.schedule, null)
    assert.equal(status.data.ui.scheduleInfo.available, true)
    assert.equal(status.data.ui.scheduleInfo.installed, false)
    assert.equal(status.data.effectiveQuota.maxPerDay, 5)

    assert.equal((await getJson('/status', { headers: { [UI_ORIGIN_HEADER]: '' } })).data.error.code, 'CLIENT_HEADER_REQUIRED')
    assert.equal((await getJson('/status', { headers: { [UI_ORIGIN_HEADER]: 'wrong' } })).status, 403)
    assert.equal((await getJson('/status', { headers: { origin: 'https://evil.example' } })).data.error.code, 'ORIGIN_REJECTED')
    assert.equal((await getJson('/status', { headers: { 'sec-fetch-site': 'cross-site' } })).data.error.code, 'ORIGIN_REJECTED')
    assert.equal((await getJson('/status', { headers: { origin, 'sec-fetch-site': 'same-origin' } })).status, 200)
    assert.equal((await getJson('/status', { headers: { 'x-test-peer': 'guest' } })).data.error.code, 'OWNER_REQUIRED')

    const loginRefused = await postJson('/login', {})
    assert.equal(loginRefused.status, 403)
    assert.equal(loginRefused.data.error.code, 'CONFIRMATION_REQUIRED')
    const runRefused = await postJson('/run', { mode: 'preview' })
    assert.equal(runRefused.status, 403)
    assert.equal(runRefused.data.error.code, 'CONFIRMATION_REQUIRED')
    const runPaused = await postJson('/run', { mode: 'preview', confirm: true })
    assert.equal(runPaused.status, 409)
    assert.equal(runPaused.data.error.code, 'PLUGIN_PAUSED')
    const runInvalid = await postJson('/run', { mode: 'login', confirm: true })
    assert.equal(runInvalid.status, 400)
    assert.equal(runInvalid.data.error.code, 'INVALID_RUN_MODE')
    const login = await postJson('/login', { confirm: true })
    assert.equal(login.status, 200)
    assert.equal(login.data.login.loggedIn, true)
    assert.equal(login.data.login.newlySent, 0)
    assert.equal(readPluginState(env.options).paused, true)

    const settingsBefore = await getJson('/settings')
    assert.equal(settingsBefore.status, 200)
    assert.equal(settingsBefore.data.settings.maxPerDay, 5)
    assert.doesNotMatch(JSON.stringify(settingsBefore.data), /private@example\.invalid|Test Person/)

    const original = readFileSync(path.join(env.engineDir, 'config.json'), 'utf8')
    const plan = await postJson('/settings/plan', { patch: { maxPerDay: 4, minPerDay: 3 } })
    assert.equal(plan.status, 200)
    assert.equal(plan.data.applied, false)
    assert.match(plan.data.revision, /^[a-f0-9]{64}$/)
    assert.deepEqual(plan.data.changes.map(item => item.field).sort(), ['maxPerDay', 'minPerDay'])
    assert.equal(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'), original)

    const refused = await postJson('/settings/apply', { patch: { maxPerDay: 4 } })
    assert.equal(refused.status, 403)
    assert.equal(refused.data.error.code, 'CONFIRMATION_REQUIRED')
    assert.equal(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'), original)

    const missingRevision = await postJson('/settings/apply', { patch: { maxPerDay: 4 }, confirm: true })
    assert.equal(missingRevision.status, 409)
    assert.equal(missingRevision.data.error.code, 'SETTINGS_STALE')
    assert.equal(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'), original)

    const applied = await postJson('/settings/apply', { patch: { maxPerDay: 4, minPerDay: 3 }, expectedRevision: plan.data.revision, confirm: true })
    assert.equal(applied.status, 200)
    assert.equal(applied.data.applied, true)
    assert.notEqual(applied.data.revision, plan.data.revision)
    assert.equal(existsSync(applied.data.backup), true)
    assert.equal(readPluginState(env.options).paused, true)
    const afterConfig = JSON.parse(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'))
    assert.equal(afterConfig.max_per_day, 4)
    assert.equal(afterConfig.min_per_day, 3)
    assert.equal(afterConfig.identity.name, 'Test Person')

    const stale = await postJson('/settings/apply', { patch: { minScore: 5 }, expectedRevision: plan.data.revision, confirm: true })
    assert.equal(stale.status, 409)
    assert.equal(stale.data.error.code, 'SETTINGS_STALE')
    const unchanged = JSON.parse(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'))
    assert.equal(unchanged.max_per_day, 4)
    assert.equal(unchanged.selection.min_score, 4)

    const policy = await postJson('/settings/plan', { patch: { maxPerDay: 6 } })
    assert.equal(policy.status, 400)
    assert.equal(policy.data.error.code, 'POLICY_CEILING')
    const invalid = await postJson('/settings/plan', { patch: { minScore: 42 } })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.data.error.code, 'SETTINGS_INVALID')
    assert.ok(Array.isArray(invalid.data.error.details.errors))

    const resumeRefused = await postJson('/control', { action: 'resume' })
    assert.equal(resumeRefused.status, 403)
    assert.equal(resumeRefused.data.error.code, 'CONFIRMATION_REQUIRED')
    assert.equal(readPluginState(env.options).paused, true)
    const resumed = await postJson('/control', { action: 'resume', confirm: true })
    assert.equal(resumed.status, 200)
    assert.equal(resumed.data.state.paused, false)
    assert.equal(resumed.data.scheduleCreated, true)
    assert.equal(resumed.data.schedule.time, '05:00')
    assert.equal(resumed.data.schedule.status, 'active')
    assert.equal(scheduleState.create.length, 1)
    assert.equal(scheduleState.create[0].target.kind, 'new')
    assert.equal(scheduleState.create[0].prompt, SCHEDULE_PROMPT)
    assert.equal(readPluginState(env.options).paused, false)
    const statusAfterResume = await getJson('/status')
    assert.equal(statusAfterResume.data.ui.scheduleInfo.installed, true)
    assert.equal(statusAfterResume.data.ui.schedule.status, 'active')
    assert.equal(statusAfterResume.data.ui.schedule.title, SCHEDULE_TITLE)
    // Mode juga memastikan jadwal harian tersedia bila sebelumnya belum ada.
    scheduleState.task = null
    const runWithoutMode = await postJson('/run', { mode: 'preview', confirm: true })
    assert.equal(runWithoutMode.status, 409)
    assert.equal(runWithoutMode.data.error.code, 'MODE_REQUIRED')
    const modeRefused = await postJson('/mode', { mode: 'preview' })
    assert.equal(modeRefused.status, 403)
    assert.equal(modeRefused.data.error.code, 'CONFIRMATION_REQUIRED')
    const modeInvalid = await postJson('/mode', { mode: 'login', confirm: true })
    assert.equal(modeInvalid.status, 400)
    assert.equal(modeInvalid.data.error.code, 'INVALID_RUN_MODE')
    const modeStale = await postJson('/mode', { mode: 'preview', confirm: true, expectedUpdatedAt: 'basi' })
    assert.equal(modeStale.status, 409)
    assert.equal(modeStale.data.error.code, 'MODE_STALE')
    const modeSelected = await postJson('/mode', { mode: 'preview', confirm: true, expectedUpdatedAt: null })
    assert.equal(modeSelected.status, 200)
    assert.equal(modeSelected.data.runMode.mode, 'preview')
    assert.equal(modeSelected.data.runMode.locked, true)
    assert.equal(modeSelected.data.schedulePromptUpdated, false)
    assert.equal(modeSelected.data.scheduleCreated, true)
    assert.equal(modeSelected.data.schedule.time, '05:00')
    assert.equal(scheduleState.create.length, 2)
    assert.match(modeSelected.data.runMode.updatedAt, /^\d{4}-\d{2}-\d{2}T/)
    // Jadwal yang sengaja dijeda di DSH tidak diaktifkan diam-diam; aktifkan lewat aksi eksplisit.
    scheduleState.task = { ...scheduleState.task, status: 'paused', updatedAt: 'rev-paused' }
    assert.equal((await postJson('/schedule/resume', {})).data.error.code, 'CONFIRMATION_REQUIRED')
    assert.equal(scheduleState.task.status, 'paused')
    const scheduleResumed = await postJson('/schedule/resume', { confirm: true })
    assert.equal(scheduleResumed.status, 200)
    assert.equal(scheduleResumed.data.applied, true)
    assert.equal(scheduleResumed.data.schedule.status, 'active')
    assert.equal(scheduleState.task.status, 'active')
    assert.equal((await getJson('/status')).data.ui.schedule.status, 'active')
    const wrongMode = await postJson('/run', { mode: 'dry_run', confirm: true })
    assert.equal(wrongMode.status, 409)
    assert.equal(wrongMode.data.error.code, 'MODE_LOCKED')
    const runPreview = await postJson('/run', { mode: 'preview', confirm: true })
    assert.equal(runPreview.status, 200)
    assert.equal(runPreview.data.ok, true)
    assert.equal(runPreview.data.run.mode, 'preview')
    assert.equal(runPreview.data.run.newlySent, 0)
    assert.equal(runPreview.data.run.completed, true)
    const paused = await postJson('/control', { action: 'pause', reason: 'via Ruang Kendali' })
    assert.equal(paused.status, 200)
    assert.equal(paused.data.state.paused, true)
    assert.match(paused.data.state.reason, /Ruang Kendali/)

    const listed = await getJson('/reports?limit=10')
    assert.equal(listed.status, 200)
    assert.equal(listed.data.reports[0].name, '2026-12-18.md')
    const markdown = await getJson('/reports/markdown?date=2026-12-18&maxChars=60000')
    assert.equal(markdown.status, 200)
    assert.match(markdown.data.text, /Terkirim: 2 lamaran/)
    assert.equal(markdown.data.truncated, false)
    assert.ok(markdown.data.text.length > 15000)
    assert.equal((await getJson('/reports/markdown?date=2026-01-01')).status, 404)
    const summary = await getJson('/reports/summary?date=2026-12-18')
    assert.equal(summary.status, 200)
    assert.equal(summary.data.summary.date, '2026-12-18')
    assert.equal(summary.data.text, '# Ringkasan\n')
    const opened = await postJson('/reports/open', { name: 'laporan-lamaran-2026-12-18.xlsx' })
    assert.equal(opened.status, 200)
    assert.equal(opened.data.opened, true)
    assert.equal(openedByDesktop.length, 1)
    assert.match(openedByDesktop[0], /laporan-lamaran-2026-12-18\.xlsx$/)
    assert.equal((await postJson('/reports/open', { name: '../secret.xlsx' })).status, 404)

    const wrongMethod = await getJson('/control')
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.get('allow'), 'POST')
    assert.equal((await postJson('/settings/plan', null, { headers: { 'content-type': 'text/plain' }, raw: '{}' })).status, 415)
    assert.equal((await postJson('/settings/plan', null, { raw: '{broken' })).data.error.code, 'INVALID_JSON')
    assert.equal((await postJson('/control', { action: 'resume', confirm: false })).data.error.code, 'CONFIRMATION_REQUIRED')
    assert.equal((await getJson('/reports?limit=0')).status, 400)
    assert.equal((await getJson('/status', { headers: { origin: 'null' } })).status, 200)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    cleanup(env)
  }
})

test('route /run mengirim header dan denyut sebelum proses selesai sehingga gateway tidak memutus respons panjang', async () => {
  const env = workspace()
  let server
  try {
    await control(env.options, { action: 'resume', confirm: true })
    await selectRunMode(env.options, { mode: 'preview', confirm: true })
    process.env.FAKE_BOT_LONG = '1'
    process.env.FAKE_BOT_TICKS = '120'
    const routes = []
    server = createServer((req, res) => {
      const pathname = new URL(req.url, 'http://test.invalid').pathname
      const route = routes.find(item => item.path === pathname)
      if (!route) { res.statusCode = 404; res.end('{}'); return }
      void route.handler(req, res, { principal: { kind: 'owner' } })
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${server.address().port}`
    routes.push(...buildUiRoutes(env.options, { origin, runHeartbeatMs: 40 }))
    // Klien dengan batas diam 3 detik. Sebelum perbaikan, header /run baru
    // dikirim setelah bot selesai (~7 detik), sehingga klien memutus sambungan.
    const started = Date.now()
    const result = await new Promise((resolve, reject) => {
      const req = httpRequest(`${origin}${UI_API_PREFIX}/run`, {
        method: 'POST',
        headers: { [UI_ORIGIN_HEADER]: UI_CLIENT_VALUE, 'content-type': 'application/json' },
        timeout: 3000,
      }, res => {
        const headersAt = Date.now() - started
        let body = ''
        let chunks = 0
        res.setEncoding('utf8')
        res.on('data', chunk => { body += chunk; chunks += 1 })
        res.on('end', () => resolve({ status: res.statusCode, headersAt, totalMs: Date.now() - started, chunks, body }))
      })
      req.on('timeout', () => req.destroy(new Error('batas diam klien terlampaui: header/denyut tidak tiba')))
      req.on('error', reject)
      req.end(JSON.stringify({ mode: 'preview', confirm: true }))
    })
    const parsed = JSON.parse(result.body)
    assert.equal(result.status, 200)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.run.mode, 'preview')
    assert.equal(parsed.run.completed, true)
    assert.equal(parsed.run.newlySent, 0)
    assert.equal(readRunLock(env.options), null, 'kunci proses harus dilepas setelah selesai')
    assert.ok(result.totalMs - result.headersAt >= 2000, `bot harus masih berjalan setelah header dikirim (header ${result.headersAt} ms, total ${result.totalMs} ms)`)
    assert.ok(result.chunks >= 3, `denyut harus tiba sebelum JSON akhir (chunk ${result.chunks})`)
  } finally {
    delete process.env.FAKE_BOT_LONG
    delete process.env.FAKE_BOT_TICKS
    if (server) await new Promise(resolve => server.close(resolve))
    cleanup(env)
  }
})

test('mode mandiri memakai mesin di dalam plugin dan data pengguna di stateDir, bukan jobstreet-auto', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-standalone-'))
  try {
    const stateDir = path.join(root, 'data')
    const options = normalizeConfig({ stateDir, pythonExecutable: 'python', statusTimeoutMs: 15000 })
    const status = await getStatus(options)
    assert.equal(status.ok, true)
    assert.equal(status.plugin.version, '1.4.0')
    assert.equal(status.plugin.state.paused, true)
    assert.equal(status.engine.engine.embedded, true)
    assert.equal(status.engine.engine.directory, path.join(HERE, '..', 'runtime', 'engine'))
    assert.equal(status.engine.legacy.quiescent, true)
    assert.equal(status.engine.quota.sentToday, 0)
    for (const file of ['config.json', 'letters.json', 'profile.json']) assert.ok(existsSync(path.join(stateDir, file)), `${file} awal harus ada`)
    const before = await settings(options, { action: 'get' })
    assert.deepEqual(before.settings.keywords, [])
    const plan = await settings(options, { action: 'plan', keywords: ['perawat'], areas: ['Bandung'], areaSearchCenters: ['Bandung'], expectedSalary: 5000000, minScore: 3 })
    assert.equal(plan.applied, false)
    assert.equal(plan.changes.length, 5)
    const saved = await settings(options, { action: 'apply', confirm: true, expectedRevision: plan.revision, keywords: ['perawat'], areas: ['Bandung'], areaSearchCenters: ['Bandung'], expectedSalary: 5000000, minScore: 3 })
    assert.equal(saved.applied, true)
    assert.ok(existsSync(path.join(stateDir, 'config.json')))
    assert.equal((await settings(options, { action: 'get' })).settings.keywords[0], 'perawat')
    const again = await getStatus(options)
    assert.equal(again.engine.config.keywordsCount, 1)
    assert.equal(again.engine.quota.sentToday, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('profil dan surat buatan AI tervalidasi, dapat disunting, disimpan atomik, dan menolak tinjauan basi', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-setup-'))
  try {
    const stateDir = path.join(root, 'data')
    const options = normalizeConfig({ stateDir, pythonExecutable: 'python' })
    const initial = await setup(options, { action: 'get' })
    assert.equal(initial.ready.profile, false)
    assert.equal(initial.letters.defaultVariant, 'generic')
    assert.match(initial.placeholders.join(','), /nama_posisi/)
    const profile = {
      nama: 'Contoh Perawat', ringkasan: 'Perawat rawat inap dengan pengalaman triase.', pendidikan: 'D3 Keperawatan',
      pengalaman: 'Tiga tahun merawat pasien rawat inap.', keterampilan: 'Triase, komunikasi pasien.', sertifikasi: 'STR aktif',
      portofolio: '', ketersediaan: 'Shift malam', kota: 'Bandung', email: 'contoh@example.invalid', telepon: '000-000',
    }
    const letters = {
      defaultVariant: 'umum',
      variants: [
        { id: 'umum', label: 'Utama untuk semua bidang', body: 'Kepada Tim Rekrutmen {{nama_perusahaan}}\n\nSaya {{nama}}, melamar posisi {{nama_posisi}}. {{ringkasan}}' },
        { id: 'kesehatan', label: 'Kesehatan', body: 'Kepada Tim {{nama_perusahaan}}\n\nSaya {{nama}}, melamar posisi {{nama_posisi}}. {{pengalaman}}' },
      ],
      rules: [{ match: ['perawat', 'nurse'], variant: 'kesehatan' }],
    }
    const plan = await setup(options, { action: 'plan', profile, letters })
    assert.equal(plan.changed, true)
    assert.equal(plan.applied, false)
    assert.ok(plan.changes.profileFields.includes('nama'))
    assert.equal(plan.changes.lettersChanged, true)
    const unsaved = JSON.parse(readFileSync(path.join(stateDir, 'profile.json'), 'utf8'))
    assert.equal(unsaved.nama, '')
    const edited = { ...profile, ringkasan: 'Ringkasan sudah disunting pengguna.' }
    const saved = await setup(options, { action: 'apply', profile: edited, letters, confirm: true, expectedRevision: plan.revision })
    assert.equal(saved.applied, true)
    assert.equal(saved.profile.ringkasan, 'Ringkasan sudah disunting pengguna.')
    assert.equal(saved.letters.rules[0].variant, 'kesehatan')
    assert.ok(existsSync(path.join(stateDir, 'setup-history.jsonl')))
    assert.ok(readdirSync(path.join(stateDir, 'backups')).some(name => name.startsWith('profile-')))
    await expectCode(setup(options, { action: 'apply', profile, letters, confirm: true, expectedRevision: plan.revision }), 'SETUP_STALE')
    await expectCode(setup(options, { action: 'plan', letters: { ...letters, defaultVariant: 'hilang' } }), 'SETUP_INVALID')
    await expectCode(setup(options, { action: 'plan', letters: { ...letters, variants: [{ id: 'umum', label: 'X', body: 'Halo {{rahasia}}' }], defaultVariant: 'umum', rules: [] } }), 'SETUP_INVALID')
    await expectCode(setup(options, { action: 'apply', profile, letters, expectedRevision: saved.revision }), 'CONFIRMATION_REQUIRED')
    const reread = await setup(options, { action: 'get' })
    assert.equal(reread.profile.nama, 'Contoh Perawat')
    assert.equal(reread.ready.letters, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('mesin yang dipaketkan tidak memakai jalur atau kendali jobstreet-auto dan tidak memuat identitas pribadi pemilik', () => {
  const engineDir = path.join(HERE, '..', 'runtime', 'engine')
  for (const name of ['bot.py', 'job_detail.py', 'job_eval.py', 'report.py', 'verify.py', 'letters.py', 'engine_control.py', 'runtime_paths.py']) {
    const source = readFileSync(path.join(engineDir, name), 'utf8')
    assert.doesNotMatch(source, /from\s+automation_control|import\s+automation_control|\.blade|jobstreet-auto/i, `${name} masih mengikat mesin lama`)
  }
  const defaults = path.join(engineDir, 'defaults')
  for (const name of ['config.json', 'letters.json', 'profile.json']) {
    const source = readFileSync(path.join(defaults, name), 'utf8')
    assert.doesNotMatch(source, /Hafizh|Alviansyah|Bazcorp|Griya Bukit|089614|jobstreet-auto/i, `${name} membawa data pribadi`)
  }
})

test('jadwal harian fleksibel: validasi jam, perlindungan revisi, dan jadwal baru tidak mengaktifkan plugin', async () => {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-schedule-'))
  const calls = { edit: [], create: [] }
  let entry = { id: 'sched-1', kind: 'daily', title: SCHEDULE_TITLE, prompt: SCHEDULE_PROMPT, time: '05:00', timeZone: 'Asia/Jakarta', status: 'active', scheduledAt: '2026-12-20T22:00:00.000Z', updatedAt: 'rev-1' }
  const fake = {
    async catalog() { return entry ? [entry] : [] },
    async edit(request) {
      calls.edit.push(request)
      if (request.expectedUpdatedAt !== entry.updatedAt) return { code: 'schedule_conflict' }
      assertDshTiming(request.patch.timing)
      const next = { ...entry }
      if (request.patch.timing) {
        next.time = request.patch.timing.daily.time
        next.timeZone = request.patch.timing.daily.time_zone
        next.scheduledAt = '2026-12-20T12:30:00.000Z'
      }
      if (request.patch.prompt) next.prompt = request.patch.prompt
      next.updatedAt = request.patch.timing ? 'rev-2' : 'rev-3'
      entry = next
      return entry
    },
    async create(request) {
      assertDshTiming(request.timing)
      calls.create.push(request)
      entry = { id: 'sched-baru', ...request, time: request.timing.daily.time, timeZone: request.timing.daily.time_zone, status: 'active', scheduledAt: '2026-12-20T22:00:00.000Z', updatedAt: 'rev-1' }
      return entry
    },
  }
  try {
    const recurring = await getSchedule({ async catalog() { return [{ ...entry, kind: 'rrule', time: undefined, timeZone: undefined, rrule: 'DTSTART;TZID=Asia/Jakarta:20261220T050000\nRRULE:FREQ=DAILY' }] } })
    assert.equal(recurring.schedule.kind, 'rrule')
    assert.equal(recurring.schedule.time, '05:00')
    assert.equal(recurring.schedule.timeZone, 'Asia/Jakarta')
    // Entri daily dari DSH menyimpan HH:mm:ss.SSS; UI dan rencana memakai HH:mm.
    const normalizedDaily = await getSchedule({ async catalog() { return [{ ...entry, kind: 'daily', time: '05:00:00.000', timeZone: 'Asia/Jakarta' }] } })
    assert.equal(normalizedDaily.schedule.time, '05:00')
    assert.equal((await planSchedule({ async catalog() { return [{ ...entry, kind: 'daily', time: '05:00:00.000', timeZone: 'Asia/Jakarta' }] } }, { time: '05:00' })).changed, false)
    const catalogRrule = await getSchedule({
      async catalog() {
        return [{
          id: 'sched-katalog', kind: 'rrule', title: SCHEDULE_TITLE, prompt: SCHEDULE_PROMPT,
          rrule: 'DTSTART;TZID=Asia/Jakarta:20270102T050000\nRRULE:FREQ=DAILY',
          scheduledAt: '2027-01-01T22:00:00.000Z', status: 'active', updatedAt: 'rev-1',
        }]
      },
    })
    assert.equal(catalogRrule.schedule.time, '05:00')
    assert.equal(catalogRrule.schedule.scheduledAtLocal, '2027-01-02T05:00:00+07:00', 'waktu berikutnya WIB diturunkan dari scheduledAt')
    const initial = await getSchedule(fake)
    assert.equal(initial.installed, true)
    assert.equal(initial.schedule.time, '05:00')
    assert.equal(initial.schedule.timeZone, 'Asia/Jakarta')
    await expectCode(planSchedule(fake, { time: '25:00' }), 'INVALID_SCHEDULE_TIME')
    await expectCode(planSchedule(fake, { time: '5:30' }), 'INVALID_SCHEDULE_TIME')
    const unchanged = await planSchedule(fake, { time: '05:00' })
    assert.equal(unchanged.changed, false)
    const plan = await planSchedule(fake, { time: '19:30' })
    assert.equal(plan.changed, true)
    assert.equal(plan.before.time, '05:00')
    assert.equal(plan.proposed.time, '19:30')
    assert.equal(plan.expectedUpdatedAt, 'rev-1')
    await expectCode(applySchedule(fake, { time: '19:30', expectedUpdatedAt: 'rev-1' }), 'CONFIRMATION_REQUIRED')
    await expectCode(applySchedule(fake, { time: '19:30', confirm: true, expectedUpdatedAt: 'rev-lama' }), 'SCHEDULE_STALE')
    const saved = await applySchedule(fake, { time: '19:30', confirm: true, expectedUpdatedAt: plan.expectedUpdatedAt })
    assert.equal(saved.applied, true)
    assert.equal(saved.schedule.time, '19:30')
    assert.equal(calls.edit.length, 1)
    assert.deepEqual(calls.edit[0].patch.timing, { kind: 'daily', daily: { time: '19:30:00', time_zone: 'Asia/Jakarta' } })
    assert.equal(calls.edit[0].expectedUpdatedAt, 'rev-1')
    // Mengatur jadwal tidak menulis state jeda atau mengaktifkan pelamaran.
    assert.equal(existsSync(path.join(stateDir, 'state.json')), false)
    entry = null
    assert.equal((await getSchedule(fake)).installed, false)
    const createPlan = await planSchedule(fake, { time: '06:15' })
    assert.equal(createPlan.action, 'create')
    assert.equal(createPlan.expectedUpdatedAt, null)
    const created = await applySchedule(fake, { time: '06:15', confirm: true, expectedUpdatedAt: null })
    assert.equal(created.applied, true)
    assert.equal(calls.create.length, 1)
    assert.equal(calls.create[0].title, SCHEDULE_TITLE)
    assert.equal(calls.create[0].timing.kind, 'daily')
    assert.equal(calls.create[0].timing.daily.time, '06:15:00')
    assert.equal(calls.create[0].timing.daily.time_zone, 'Asia/Jakarta')
    assert.equal(calls.create[0].target.kind, 'new')
    assert.match(calls.create[0].prompt, /plugin\.runMode\.mode/)
    assert.match(calls.create[0].prompt, /jagalamar_reports action=summary/)
    assert.match(calls.create[0].prompt, /dijeda/)
    assert.doesNotMatch(calls.create[0].prompt, /jagalamar_run mode apply/)
    entry.prompt = 'prompt layanan lama yang selalu memakai apply'
    const synced = await ensureSchedulePrompt(fake)
    assert.equal(synced.updated, true)
    assert.equal(entry.prompt, SCHEDULE_PROMPT)
    const stable = await ensureSchedulePrompt(fake)
    assert.equal(stable.updated, false)
    assert.equal(existsSync(path.join(stateDir, 'state.json')), false)
  } finally {
    rmSync(stateDir, { recursive: true, force: true })
  }
})

test('aktivasi memastikan jadwal harian DSH ada dan memperbarui instruksi antrean lebih dulu', async () => {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-schedule-ensure-'))
  const calls = { create: [], edit: [] }
  let entry = null
  const fake = {
    async catalog() { return entry ? [entry] : [] },
    async create(request) {
      calls.create.push(request)
      assertDshTiming(request.timing)
      entry = {
        id: 'sched-auto', kind: 'daily', title: request.title, prompt: request.prompt,
        time: request.timing.daily.time, timeZone: request.timing.daily.time_zone, status: 'active',
        scheduledAt: '2027-01-01T22:00:00.000Z', scheduledAtLocal: '2027-01-02T05:00:00+07:00', updatedAt: 'rev-1',
      }
      return entry
    },
    async edit(request) {
      calls.edit.push(request)
      if (!entry) return { code: 'schedule_not_found' }
      if (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== entry.updatedAt) return { code: 'schedule_conflict' }
      assertDshTiming(request.patch.timing)
      const next = { ...entry }
      if (request.patch.prompt) next.prompt = request.patch.prompt
      if (request.patch.active === true) next.status = 'active'
      next.updatedAt = `rev-${calls.edit.length + 1}`
      entry = next
      return entry
    },
  }
  try {
    const noProvider = await ensureSchedule(undefined)
    assert.equal(noProvider.ok, false)
    assert.equal(noProvider.created, false)
    assert.equal(SCHEDULE_DEFAULT_TIME, '05:00')
    assert.match(SCHEDULE_PROMPT, /antrean apply berikutnya lebih dulu sebelum memeriksa lowongan baru/)
    assert.match(SCHEDULE_PROMPT, /plugin\.runMode\.mode/)
    assert.match(SCHEDULE_PROMPT, /jagalamar_reports action=summary/)
    assert.match(SCHEDULE_PROMPT, /jagalamar_run satu kali saja/)
    assert.match(SCHEDULE_PROMPT, /jangan isi limit/)
    assert.match(SCHEDULE_PROMPT, /sisa kuota efektif nol/)
    assert.match(SCHEDULE_PROMPT, /stoppedByPause:true/)

    const first = await ensureSchedule(fake)
    assert.equal(first.ok, true)
    assert.equal(first.created, true)
    assert.equal(first.updated, false)
    assert.equal(first.schedule.time, '05:00')
    assert.equal(first.schedule.timeZone, 'Asia/Jakarta')
    assert.equal(first.schedule.status, 'active')
    assert.equal(calls.create.length, 1)
    assert.equal(calls.create[0].target.kind, 'new')
    assert.equal(calls.create[0].prompt, SCHEDULE_PROMPT)
    assert.equal(existsSync(path.join(stateDir, 'state.json')), false, 'menyiapkan jadwal tidak mengaktifkan plugin')

    const second = await ensureSchedule(fake)
    assert.equal(second.ok, true)
    assert.equal(second.created, false)
    assert.equal(second.updated, false)
    assert.equal(calls.create.length, 1)

    // Nama jadwal diganti pemilik: tetap dikenali dari instruksi JagaLamar-nya.
    entry = { ...entry, title: 'Jadwal milik pengguna', time: '06:30', prompt: 'Jalankan tugas harian JagaLamar. Prompt lama.' }
    const refreshed = await ensureSchedule(fake)
    assert.equal(refreshed.ok, true)
    assert.equal(refreshed.created, false)
    assert.equal(refreshed.updated, true)
    assert.equal(refreshed.schedule.time, '06:30', 'jam yang sudah dipilih tidak ditimpa')
    assert.equal(entry.prompt, SCHEDULE_PROMPT)
    assert.equal(calls.create.length, 1)
    assert.equal(calls.edit.length, 1)
    assert.equal(calls.edit[0].patch.timing, undefined)
    assert.equal(calls.edit[0].expectedUpdatedAt, 'rev-1')

    // Jadwal yang dijeda di DSH tidak diaktifkan diam-diam oleh ensureSchedule.
    entry = { ...entry, status: 'paused' }
    const paused = await ensureSchedule(fake)
    assert.equal(paused.ok, true)
    assert.equal(paused.schedule.status, 'paused')
    await expectCode(resumeSchedule(fake, {}), 'CONFIRMATION_REQUIRED')
    assert.equal(entry.status, 'paused')
    const resumed = await resumeSchedule(fake, { confirm: true })
    assert.equal(resumed.ok, true)
    assert.equal(resumed.applied, true)
    assert.equal(resumed.schedule.status, 'active')
    assert.equal(entry.status, 'active')
    assert.equal(calls.edit.at(-1).patch.active, true)
    await expectCode(resumeSchedule({ async catalog() { return [] } }, { confirm: true }), 'SCHEDULE_NOT_FOUND')
    await expectCode(resumeSchedule({
      async catalog() { return [{ ...entry, status: 'paused', updatedAt: 'rev-terbaru' }] },
      async edit() { return { code: 'schedule_conflict' } },
    }, { confirm: true }), 'SCHEDULE_STALE')
    assert.equal(existsSync(path.join(stateDir, 'state.json')), false)
  } finally {
    rmSync(stateDir, { recursive: true, force: true })
  }
})

test('tool kontrol mengaktifkan plugin dan tool status melaporkan jadwal DSH', async () => {
  const env = workspace()
  try {
    let task = null
    const created = []
    const fake = {
      async catalog() { return task ? [task] : [] },
      async create(request) {
        assertDshTiming(request.timing)
        created.push(request)
        task = {
          id: 'sched-tool', kind: 'daily', title: request.title, prompt: request.prompt,
          time: request.timing.daily.time, timeZone: request.timing.daily.time_zone, status: 'active',
          scheduledAt: '2027-01-01T22:00:00.000Z', scheduledAtLocal: '2027-01-02T05:00:00+07:00', updatedAt: 'rev-1',
        }
        return task
      },
      async edit() { return { code: 'schedule_conflict' } },
    }
    const tools = createTools({ ...env.options, scheduleProvider: () => fake }, { info() {}, warn() {} })
    const controlTool = tools.find(tool => tool.name === 'jagalamar_control')
    const statusTool = tools.find(tool => tool.name === 'jagalamar_status')
    const resumed = await controlTool.execute({ action: 'resume', confirm: true }, {})
    assert.equal(resumed.ok, true)
    assert.equal(resumed.state.paused, false)
    assert.equal(resumed.scheduleCreated, true)
    assert.equal(resumed.schedule.time, '05:00')
    assert.equal(resumed.scheduleError, null)
    assert.equal(created.length, 1)
    assert.equal(created[0].target.kind, 'new')
    assert.equal(created[0].prompt, SCHEDULE_PROMPT)
    const status = await statusTool.execute({}, {})
    assert.equal(status.ok, true)
    assert.equal(status.schedule.available, true)
    assert.equal(status.schedule.installed, true)
    assert.equal(status.schedule.schedule.time, '05:00')
    assert.equal(status.schedule.schedule.status, 'active')
    const modeResult = await controlTool.execute({ action: 'mode', mode: 'preview', confirm: true }, {})
    assert.equal(modeResult.ok, true)
    assert.equal(modeResult.scheduleCreated, false)
    assert.equal(modeResult.schedulePromptUpdated, false)
    assert.equal(created.length, 1, 'jadwal yang sudah ada tidak dibuat ulang')
  } finally {
    cleanup(env)
  }
})

test('validasi batas minimum dan maksimal konsisten; batas maksimal 0 menghentikan pengiriman', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-limits-'))
  try {
    const stateDir = path.join(root, 'data')
    const options = normalizeConfig({ stateDir, pythonExecutable: 'python' })
    await getStatus(options)
    await expectCode(settings(options, { action: 'plan', maxPerDay: 6 }), 'POLICY_CEILING')
    await expectCode(settings(options, { action: 'plan', maxPerDay: -1 }), 'SETTINGS_INVALID')
    await expectCode(settings(options, { action: 'plan', maxPerDay: 2, minPerDay: 3 }), 'SETTINGS_INVALID')
    await expectCode(settings(options, { action: 'plan', minPerDay: 1.5 }), 'SETTINGS_INVALID')
    await expectCode(settings(options, { action: 'plan', minPerDay: -1 }), 'SETTINGS_INVALID')
    const planned = await settings(options, { action: 'plan', maxPerDay: 2, minPerDay: 2 })
    const saved = await settings(options, { action: 'apply', confirm: true, expectedRevision: planned.revision, maxPerDay: 2, minPerDay: 2 })
    assert.equal(saved.applied, true)
    let status = await getStatus(options)
    assert.equal(status.effectiveQuota.sentToday, 0)
    assert.equal(status.effectiveQuota.maxPerDay, 2)
    assert.equal(status.effectiveQuota.remaining, 2)
    assert.equal(status.effectiveQuota.targetMinPerDay, 2)
    assert.equal(status.effectiveQuota.shortfall, 2)
    // Menurunkan batas maksimal saja di bawah target minimum yang tersimpan harus ditolak, bukan meninggalkan nilai tidak konsisten.
    await expectCode(settings(options, { action: 'plan', maxPerDay: 0 }), 'SETTINGS_INVALID')
    // UI mengirim kedua isian saat batas diturunkan: target ikut diturunkan ke 0.
    const zero = await settings(options, { action: 'plan', maxPerDay: 0, minPerDay: 0 })
    const appliedZero = await settings(options, { action: 'apply', confirm: true, expectedRevision: zero.revision, maxPerDay: 0, minPerDay: 0 })
    assert.equal(appliedZero.applied, true)
    status = await getStatus(options)
    assert.equal(status.effectiveQuota.maxPerDay, 0)
    assert.equal(status.effectiveQuota.remaining, 0)
    assert.equal(status.effectiveQuota.targetMinPerDay, 0)
    assert.equal(status.effectiveQuota.targetReached, true)
    const init = await setup(options, { action: 'get' })
    const profile = { ...init.profile, nama: 'Contoh Uji Batas' }
    const setupPlan = await setup(options, { action: 'plan', profile })
    await setup(options, { action: 'apply', profile, confirm: true, expectedRevision: setupPlan.revision })
    await control(options, { action: 'resume', confirm: true })
    await selectRunMode(options, { mode: 'apply', confirm: true })
    await expectCode(runAutomation(options, { mode: 'apply', confirm: true, limit: 1 }), 'QUOTA_FULL')
    assert.equal((await getStatus(options)).effectiveQuota.sentToday, 0)
    // Target minimum 0 kembali: batas 2 boleh dipakai, tetapi bukan perintah untuk memaksa mengirim.
    const open = await settings(options, { action: 'plan', maxPerDay: 2, minPerDay: 0 })
    await settings(options, { action: 'apply', confirm: true, expectedRevision: open.revision, maxPerDay: 2, minPerDay: 0 })
    status = await getStatus(options)
    assert.equal(status.effectiveQuota.maxPerDay, 2)
    assert.equal(status.effectiveQuota.targetMinPerDay, 0)
    assert.equal(status.effectiveQuota.shortfall, 0)
    assert.equal(status.effectiveQuota.sentToday, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------- antrean apply

function evalItem(jobId, patch = {}) {
  return {
    job_id: jobId,
    title: `Lowongan ${jobId}`,
    company: `PT ${jobId}`,
    location: 'Jakarta Selatan',
    salary: 'Rp7 juta',
    score: 7,
    decision: 'review',
    why: 'ai:review,skor:7',
    evaluator: 'ai',
    note: `Alasan untuk ${jobId}.`,
    reasons: [`Alasan untuk ${jobId}.`],
    status: 'skipped',
    ...patch,
  }
}

function writeRunRecord(dataDir, runId, record = {}) {
  const runsDir = path.join(dataDir, 'runs')
  mkdirSync(runsDir, { recursive: true })
  const body = {
    kind: 'jagalamar_run',
    record_version: 1,
    run_id: runId,
    mode: 'apply',
    criteria: { min_score: 5 },
    evaluations: [],
    ...record,
  }
  writeFileSync(path.join(runsDir, `${runId}.json`), `${JSON.stringify(body, null, 2)}\n`, 'utf8')
  return body
}

function queueFileOf(env) {
  return path.join(env.engineDir, 'apply-queue.json')
}

test('kelayakan antrean mengikuti keputusan, ambang skor, guard lokasi, riwayat, dan antrean aktif', async () => {
  const env = workspace()
  try {
    const runId = '2026-12-28T09-00-00-000Z-apply'
    const evaluations = [
      evalItem('ok', { score: 8, why: 'ai:review,skor:8' }),
      evalItem('low', { score: 4, why: 'ai:review,skor:4' }),
      evalItem('low-guard', { score: 3, why: 'ai-guard:lokasi-kosong,ai:review,skor:3', note: 'Lokasi tidak tercantum.' }),
      evalItem('ai-fail', { why: 'tinjau:ai-gagal', evaluator: 'ai-error' }),
      evalItem('legacy', { why: 'tinjau:halaman-detail-tidak-terbaca', evaluator: 'deterministik' }),
      evalItem('guard-parent', { score: 6, why: 'ai-guard:lokasi-kota-induk,ai:review,skor:6', note: 'Lokasi hanya menyebut wilayah induk (Kota Bekasi); kecamatannya belum dapat dipastikan.' }),
      evalItem('guard-empty', { score: 6, why: 'ai-guard:lokasi-kosong,ai:review,skor:6', note: 'Lokasi tidak tercantum di lowongan.' }),
      evalItem('fallback', { score: 6, why: 'catatan-lain', evaluator: 'deterministik' }),
      evalItem('rec-pending', { score: 7, decision: 'recommended', status: 'pending', why: 'ai:recommended,skor:7' }),
      evalItem('rec-dry', { score: 7, decision: 'recommended', status: 'dry-run', why: 'ai:recommended,skor:7' }),
      evalItem('rec-sent', { score: 7, decision: 'recommended', status: 'sent', why: 'ai:recommended,skor:7' }),
      evalItem('rejected', { score: 9, decision: 'rejected', status: 'skipped', why: 'ai:rejected,skor:9' }),
      evalItem('sent-history'),
      evalItem('needs-check-history'),
      evalItem('dropped-same'),
      evalItem('dropped-other'),
      evalItem('expired-same'),
      evalItem('expired-other'),
      evalItem('latest-history'),
      evalItem('latest-history-block'),
      evalItem('queued-active'),
    ]
    writeRunRecord(env.engineDir, runId, { evaluations })
    const history = [
      { job_id: 'sent-history', title: 'Sent', company: 'PT', run_id: 'run-lama', url: '', outcome: 'sent', note: '', at: '2026-12-20T01:00:00.000Z', consumed_by_run_id: 'run-lama' },
      { job_id: 'needs-check-history', title: 'Cek', company: 'PT', run_id: 'run-lama', url: '', outcome: 'needs_check', note: '', at: '2026-12-20T02:00:00.000Z', consumed_by_run_id: 'run-lama' },
      { job_id: 'dropped-same', title: 'Drop', company: 'PT', run_id: runId, url: '', outcome: 'dropped', note: '', at: '2026-12-20T03:00:00.000Z', consumed_by_run_id: runId },
      { job_id: 'dropped-other', title: 'Drop', company: 'PT', run_id: 'run-lain', url: '', outcome: 'dropped', note: '', at: '2026-12-20T04:00:00.000Z', consumed_by_run_id: 'run-lain' },
      { job_id: 'expired-same', title: 'Exp', company: 'PT', run_id: runId, url: '', outcome: 'expired', note: '', at: '2026-12-20T05:00:00.000Z', consumed_by_run_id: runId },
      { job_id: 'expired-other', title: 'Exp', company: 'PT', run_id: 'run-lain', url: '', outcome: 'expired', note: '', at: '2026-12-20T06:00:00.000Z', consumed_by_run_id: 'run-lain' },
      { job_id: 'latest-history', title: 'Lama', company: 'PT', run_id: 'run-lama', url: '', outcome: 'sent', note: '', at: '2026-12-20T07:00:00.000Z', consumed_by_run_id: 'run-lama' },
      { job_id: 'latest-history', title: 'Baru', company: 'PT', run_id: 'run-lain', url: '', outcome: 'dropped', note: '', at: '2026-12-20T08:00:00.000Z', consumed_by_run_id: 'run-lain' },
      { job_id: 'latest-history-block', title: 'Lama', company: 'PT', run_id: 'run-lain', url: '', outcome: 'dropped', note: '', at: '2026-12-20T09:00:00.000Z', consumed_by_run_id: 'run-lain' },
      { job_id: 'latest-history-block', title: 'Baru', company: 'PT', run_id: 'run-lama', url: '', outcome: 'sent', note: '', at: '2026-12-20T10:00:00.000Z', consumed_by_run_id: 'run-lama' },
    ]
    writeFileSync(queueFileOf(env), JSON.stringify({
      version: 1,
      updated_at: '2026-12-21T00:00:00.000Z',
      items: [{
        job_id: 'queued-active', run_id: 'run-lama', mode: 'apply', title: 'Sudah', company: 'PT', location: 'Jakarta',
        salary: '', url: 'https://id.jobstreet.com/id/job/queued-active', score: 5, decision: 'review', why: 'ai:review,skor:5',
        evaluator: 'ai', reason: 'Sudah dipilih.', source: 'manual', human_approved: true, location_override: false,
        location_confirmed_at: null, added_at: '2026-12-21T00:00:00.000Z', expires_at: '2026-12-28T00:00:00.000Z',
      }],
      history,
    }, null, 2) + '\n', 'utf8')

    const result = await getQueue(env.options, { runId })
    assert.equal(result.ok, true)
    assert.equal(result.action, 'queue')
    assert.equal(result.runId, runId)
    assert.equal(result.queue.count, 1)
    assert.equal(result.queue.items[0].job_id, 'queued-active')
    assert.equal(result.queue.history.length, 10)
    assert.equal(result.queue.history[0].job_id, 'latest-history-block', 'riwayat API harus terbaru lebih dulu')
    const map = result.eligibility
    assert.equal(map.ok.jobId, 'ok')
    assert.equal(map.ok.action, 'add')
    assert.equal(map.ok.canBulk, true)
    assert.equal(map.ok.code, 'eligible')
    assert.match(map.ok.label, /antrean/i)
    assert.equal(map.low.action, 'none')
    assert.equal(map.low.code, 'below_min_score')
    assert.match(map.low.label, /4\/10/)
    assert.match(map.low.label, /5\/10/)
    assert.equal(map['low-guard'].code, 'below_min_score', 'ambang skor diperiksa sebelum guard lokasi')
    assert.equal(map['ai-fail'].code, 'transient_or_manual')
    assert.equal(map['ai-fail'].action, 'none')
    assert.equal(map.legacy.code, 'transient_or_manual')
    for (const id of ['guard-parent', 'guard-empty']) {
      assert.equal(map[id].action, 'confirm_location')
      assert.equal(map[id].code, 'confirm_location')
      assert.equal(map[id].canBulk, false)
      assert.match(map[id].prompt, /antrean/i)
      assert.match(map[id].label, /Lokasi/i)
    }
    assert.match(map['guard-parent'].prompt, /Kota Bekasi/)
    assert.equal(map.fallback.action, 'none')
    assert.equal(map.fallback.code, 'not_eligible')
    assert.equal(map['rec-pending'].action, 'none')
    assert.equal(map['rec-pending'].code, 'carryover')
    assert.equal(map['rec-pending'].carryover, true)
    assert.equal(map['rec-pending'].canBulk, false)
    assert.equal(map['rec-dry'].carryover, true)
    assert.equal(map['rec-sent'].carryover, undefined)
    assert.equal(map['rec-sent'].code, 'not_eligible')
    assert.equal(map.rejected.code, 'rejected')
    assert.equal(map['sent-history'].code, 'already_sent')
    assert.equal(map['sent-history'].action, 'none')
    assert.equal(map['needs-check-history'].code, 'needs_check')
    assert.equal(map['dropped-same'].code, 'dropped')
    assert.equal(map['dropped-other'].action, 'add')
    assert.equal(map['expired-same'].code, 'expired')
    assert.equal(map['expired-other'].action, 'add')
    assert.equal(map['latest-history'].action, 'add', 'hasil terbaru dari run lain tidak memblokir')
    assert.equal(map['latest-history-block'].code, 'already_sent', 'entri terbaru sent selalu memblokir')
    assert.equal(map['queued-active'].queued, true)
    assert.equal(map['queued-active'].canBulk, false)

    const plain = await getQueue(env.options)
    assert.equal(plain.runId, null)
    assert.equal('eligibility' in plain, false)
    assert.equal(plain.queue.count, 1)

    await expectCode(getQueue(env.options, { runId: '../rahasia' }), 'QUEUE_INPUT_INVALID')
    await expectCode(getQueue(env.options, { runId: '2026-01-01T00-00-00-000Z-apply' }), 'QUEUE_RUN_NOT_FOUND')
    writeFileSync(path.join(env.engineDir, 'runs', 'bukan-sesi.json'), JSON.stringify({ kind: 'lain', evaluations: [] }), 'utf8')
    await expectCode(getQueue(env.options, { runId: 'bukan-sesi' }), 'QUEUE_RUN_NOT_FOUND')
  } finally {
    cleanup(env)
  }
})

test('antrean menggabungkan kelayakan semua sesi pada tanggal laporan yang sama', async () => {
  const env = workspace()
  try {
    const pagi = '2026-12-28T02-00-00-000Z-apply'
    const sore = '2026-12-28T10-00-00-000Z-apply'
    writeRunRecord(env.engineDir, pagi, {
      date: '2026-12-28',
      started_at: '2026-12-28 09:00:00',
      evaluations: [evalItem('review-pagi', { score: 8, why: 'ai:review,skor:8' })],
    })
    writeRunRecord(env.engineDir, sore, {
      date: '2026-12-28',
      started_at: '2026-12-28 17:00:00',
      evaluations: [evalItem('review-sore', { score: 7, why: 'ai:review,skor:7' })],
    })
    writeRunRecord(env.engineDir, '2026-12-27T09-00-00-000Z-apply', {
      date: '2026-12-27',
      started_at: '2026-12-27 09:00:00',
      evaluations: [evalItem('review-kemarin', { score: 8, why: 'ai:review,skor:8' })],
    })
    const snapshot = await getQueue(env.options, { runId: sore })
    assert.equal(snapshot.eligibility['review-pagi'].action, 'add')
    assert.equal(snapshot.eligibility['review-sore'].action, 'add')
    assert.equal('review-kemarin' in snapshot.eligibility, false)
    const added = await addQueue(env.options, { runId: sore, jobIds: ['review-pagi'] })
    assert.deepEqual(added.added, ['review-pagi'])
    assert.equal(added.queue.items[0].run_id, pagi)
    assert.equal(added.queue.items[0].mode, 'apply')
    assert.equal(added.eligibility['review-pagi'].queued, true)
  } finally {
    cleanup(env)
  }
})

test('tambah, idempotensi, konfirmasi lokasi, aksi massal, urutan, dan pembatalan antrean', async () => {
  const env = workspace()
  try {
    const runId = '2026-12-28T10-00-00-000Z-apply'
    const evaluations = [
      evalItem('a', { score: 9, why: 'ai:review,skor:9', title: 'Alpha', company: 'PT A', location: 'Jakarta Selatan', salary: 'Rp9 juta', note: 'Cocok untuk posisi ini.' }),
      evalItem('b', { score: 7, why: 'ai:review,skor:7', title: 'Beta', company: 'PT B' }),
      evalItem('c', { score: 8, why: 'ai:review,skor:8', title: 'Gamma', company: 'PT C' }),
      evalItem('loc', { score: 6, why: 'ai-guard:lokasi-kota-induk,ai:review,skor:6', title: 'Lokasi', company: 'PT L', note: 'Lokasi hanya menyebut wilayah induk (Kota Bekasi); kecamatannya belum dapat dipastikan.' }),
      evalItem('loc2', { score: 6, why: 'ai-guard:lokasi-kosong,ai:review,skor:6', title: 'Lokasi Dua', company: 'PT L2', note: 'Lokasi tidak tercantum di lowongan.' }),
      evalItem('low', { score: 2, why: 'ai:review,skor:2', title: 'Skor Rendah', company: 'PT R' }),
      evalItem('rec', { score: 7, decision: 'recommended', status: 'pending', title: 'Bawaan', company: 'PT W' }),
      evalItem('rej', { score: 8, decision: 'rejected', title: 'Ditolak', company: 'PT X' }),
    ]
    writeRunRecord(env.engineDir, runId, { evaluations })

    const initial = await getQueue(env.options)
    assert.equal(initial.queue.count, 0)
    assert.deepEqual(initial.queue.items, [])
    assert.deepEqual(initial.queue.history, [])
    assert.equal(initial.queue.updated_at, null)
    assert.equal(existsSync(queueFileOf(env)), false, 'membaca antrean kosong tidak membuat berkas')

    const added = await addQueue(env.options, { runId, jobIds: ['a', 'b', 'loc', 'low', 'rec', 'missing', 'a'] })
    assert.equal(added.ok, true)
    assert.equal(added.action, 'add')
    assert.deepEqual(added.added, ['a', 'b'])
    assert.deepEqual(added.skipped.map(item => [item.jobId, item.code]), [
      ['loc', 'confirm_location'],
      ['low', 'below_min_score'],
      ['rec', 'carryover'],
      ['missing', 'not_in_run'],
    ])
    assert.ok(added.skipped.every(item => typeof item.label === 'string' && item.label.length > 0))
    assert.equal(added.queue.count, 2)
    assert.deepEqual(added.queue.items.map(item => item.job_id), ['a', 'b'])
    assert.equal(added.eligibility.a.queued, true)
    assert.equal(added.eligibility.a.canBulk, false)
    assert.equal(added.eligibility.b.queued, true)
    assert.equal(added.eligibility.loc.action, 'confirm_location')

    const itemA = added.queue.items[0]
    assert.equal(itemA.run_id, runId)
    assert.equal(itemA.mode, 'apply')
    assert.equal(itemA.title, 'Alpha')
    assert.equal(itemA.company, 'PT A')
    assert.equal(itemA.location, 'Jakarta Selatan')
    assert.equal(itemA.salary, 'Rp9 juta')
    assert.equal(itemA.url, 'https://id.jobstreet.com/id/job/a')
    assert.equal(itemA.score, 9)
    assert.equal(itemA.decision, 'review')
    assert.equal(itemA.why, 'ai:review,skor:9')
    assert.equal(itemA.evaluator, 'ai')
    assert.equal(itemA.reason, 'Cocok untuk posisi ini.')
    assert.equal(itemA.source, 'manual')
    assert.equal(itemA.human_approved, true)
    assert.equal(itemA.location_override, false)
    assert.equal(itemA.location_confirmed_at, null)
    assert.match(itemA.added_at, /^\d{4}-\d{2}-\d{2}T/)
    assert.equal(new Date(itemA.expires_at).getTime() - new Date(itemA.added_at).getTime(), 7 * 24 * 60 * 60 * 1000)
    assert.match(added.queue.updated_at, /^\d{4}-\d{2}-\d{2}T/)
    assert.equal(readdirSync(env.engineDir).filter(name => name.includes('.tmp-')).length, 0)

    // Idempoten: klik ganda / permintaan ulang tidak menggandakan item dan tidak mengubah item lama.
    const beforeRepeat = JSON.parse(readFileSync(queueFileOf(env), 'utf8'))
    const repeat = await addQueue(env.options, { runId, jobIds: ['a'] })
    assert.deepEqual(repeat.added, [])
    assert.deepEqual(repeat.skipped.map(item => [item.jobId, item.code]), [['a', 'already_queued']])
    assert.equal(repeat.queue.count, 2)
    const afterRepeat = JSON.parse(readFileSync(queueFileOf(env), 'utf8'))
    assert.deepEqual(afterRepeat.items, beforeRepeat.items)
    assert.equal(afterRepeat.updated_at, beforeRepeat.updated_at)

    // Konfirmasi lokasi: hanya satu item dan confirmLocation harus true.
    const locRefused = await addQueue(env.options, { runId, jobIds: ['loc'] })
    assert.deepEqual(locRefused.added, [])
    assert.deepEqual(locRefused.skipped.map(item => [item.jobId, item.code]), [['loc', 'confirm_location']])
    const locTruthy = await addQueue(env.options, { runId, jobIds: ['loc'], confirmLocation: 'ya' })
    assert.deepEqual(locTruthy.added, [])
    assert.equal(locTruthy.skipped[0].code, 'confirm_location')
    const locConfirmed = await addQueue(env.options, { runId, jobIds: ['loc'], confirmLocation: true })
    assert.deepEqual(locConfirmed.added, ['loc'])
    assert.equal(locConfirmed.queue.count, 3)
    assert.deepEqual(locConfirmed.queue.items.map(item => item.job_id), ['a', 'b', 'loc'])
    const itemLoc = locConfirmed.queue.items.find(item => item.job_id === 'loc')
    assert.equal(itemLoc.location_override, true)
    assert.match(itemLoc.location_confirmed_at, /^\d{4}-\d{2}-\d{2}T/)
    assert.equal(itemLoc.added_at, itemLoc.location_confirmed_at)

    // Item lokasi di tengah permintaan massal dilewati walau confirmLocation true.
    const bulkWithLocation = await addQueue(env.options, { runId, jobIds: ['c', 'loc2', 'low'], confirmLocation: true })
    assert.deepEqual(bulkWithLocation.added, ['c'])
    assert.deepEqual(bulkWithLocation.skipped.map(item => [item.jobId, item.code]), [
      ['loc2', 'confirm_location'],
      ['low', 'below_min_score'],
    ])
    assert.match(bulkWithLocation.skipped[0].label, /satu per satu/i)
    assert.equal(bulkWithLocation.queue.count, 4)
    assert.deepEqual(bulkWithLocation.queue.items.map(item => item.job_id), ['a', 'c', 'b', 'loc'])

    // Pembatalan: hanya item aktif; id tidak dikenal diabaikan.
    const removed = await removeQueue(env.options, { jobIds: ['c', 'tidak-ada', 'loc'] })
    assert.equal(removed.ok, true)
    assert.equal(removed.action, 'remove')
    assert.deepEqual([...removed.removed].sort(), ['c', 'loc'])
    assert.deepEqual(removed.queue.items.map(item => item.job_id), ['a', 'b'])
    assert.equal(removed.queue.count, 2)
    const again = await removeQueue(env.options, { jobIds: ['c'] })
    assert.deepEqual(again.removed, [])
    const emptyRemove = await removeQueue(env.options, { jobIds: [] })
    assert.deepEqual(emptyRemove.removed, [])

    await expectCode(addQueue(env.options, { runId, jobIds: 'a' }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { runId, jobIds: [] }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { runId, jobIds: [''] }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { runId, jobIds: [7] }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { runId: '../escape', jobIds: ['a'] }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { jobIds: ['a'] }), 'QUEUE_INPUT_INVALID')
    await expectCode(addQueue(env.options, { runId: 'sesi-tidak-ada', jobIds: ['a'] }), 'QUEUE_RUN_NOT_FOUND')
    await expectCode(removeQueue(env.options, { jobIds: 'a' }), 'QUEUE_INPUT_INVALID')
  } finally {
    cleanup(env)
  }
})

test('antrean bundled memakai stateDir, berkas rusak tidak ditimpa, riwayat 30 terbaru, dan kunci antrean', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-queue-'))
  try {
    // Tanpa engineDir: mesin bawaan, data antrean ada di stateDir.
    const stateDir = path.join(root, 'state')
    const options = normalizeConfig({ stateDir, pythonExecutable: 'python' })
    const runId = '2026-12-28T11-00-00-000Z-apply'
    writeRunRecord(stateDir, runId, { evaluations: [evalItem('bundled', { score: 8 })] })
    const addedBundled = await addQueue(options, { runId, jobIds: ['bundled'] })
    assert.deepEqual(addedBundled.added, ['bundled'])
    assert.equal(existsSync(path.join(stateDir, 'apply-queue.json')), true)
    assert.equal(existsSync(path.join(stateDir, 'apply-queue.lock')), false, 'kunci dilepas setelah selesai')

    // Berkas rusak tidak ditimpa oleh operasi apa pun.
    const file = path.join(stateDir, 'apply-queue.json')
    for (const broken of ['{rusak', JSON.stringify({ version: 1, items: {}, history: [] }), JSON.stringify({ version: 2, items: [], history: [] }), JSON.stringify({ version: 1, items: [{ title: 'tanpa id' }], history: [] })]) {
      writeFileSync(file, broken, 'utf8')
      await expectCode(getQueue(options), 'QUEUE_INVALID')
      await expectCode(getQueue(options, { runId }), 'QUEUE_INVALID')
      await expectCode(addQueue(options, { runId, jobIds: ['bundled'] }), 'QUEUE_INVALID')
      await expectCode(removeQueue(options, { jobIds: ['bundled'] }), 'QUEUE_INVALID')
      assert.equal(readFileSync(file, 'utf8'), broken, 'berkas rusak harus dibiarkan apa adanya')
    }

    // Riwayat: berkas menyimpan lama ke baru (maks 50), respons 30 terbaru dibalik.
    const history = Array.from({ length: 60 }, (_, index) => ({
      job_id: `h${index}`, title: `Riwayat ${index}`, company: 'PT', run_id: 'run-lama', url: '',
      outcome: 'sent', note: '', at: `2026-12-01T00:${String(index).padStart(2, '0')}:00.000Z`, consumed_by_run_id: 'run-lama',
    }))
    writeFileSync(file, JSON.stringify({ version: 1, updated_at: null, items: [], history }, null, 2) + '\n', 'utf8')
    const snapshot = await getQueue(options, { runId })
    assert.equal(snapshot.queue.history.length, 30)
    assert.equal(snapshot.queue.history[0].job_id, 'h59')
    assert.equal(snapshot.queue.history[29].job_id, 'h30')
    const added = await addQueue(options, { runId, jobIds: ['bundled'] })
    assert.deepEqual(added.added, ['bundled'])
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(stored.history.length, 50, 'riwayat tersimpan dipangkas ke 50 terbaru')
    assert.equal(stored.history[0].job_id, 'h10')
    assert.equal(stored.history[49].job_id, 'h59')
    assert.equal(added.queue.history[0].job_id, 'h59')

    // Kunci segar membuat operasi menunggu lalu menyerah dengan QUEUE_LOCKED.
    await removeQueue(options, { jobIds: ['bundled'] })
    const lock = path.join(stateDir, 'apply-queue.lock')
    writeFileSync(lock, JSON.stringify({ pid: 999999, startedAt: new Date().toISOString() }), 'utf8')
    const beforeLocked = readFileSync(file, 'utf8')
    const startedAt = Date.now()
    await expectCode(addQueue(options, { runId, jobIds: ['bundled'] }), 'QUEUE_LOCKED')
    assert.ok(Date.now() - startedAt >= 2500, 'percobaan kunci harus menunggu sampai batas waktu')
    assert.equal(existsSync(lock), true, 'kunci milik proses lain tidak dihapus')
    assert.equal(readFileSync(file, 'utf8'), beforeLocked, 'berkas antrean tidak berubah saat terkunci')

    // Kunci basi (lebih dari 20 detik) dihapus dan operasi dilanjutkan.
    const past = new Date(Date.now() - 30_000)
    utimesSync(lock, past, past)
    assert.ok(Date.now() - statSync(lock).mtimeMs > 20_000)
    const afterStale = await addQueue(options, { runId, jobIds: ['bundled'] })
    assert.deepEqual(afterStale.added, ['bundled'])
    assert.equal(existsSync(lock), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('API antrean menegakkan owner, header klien, origin, metode, dan pemetaan galat', async () => {
  const env = workspace()
  let server
  try {
    const runId = '2026-12-28T12-00-00-000Z-apply'
    writeRunRecord(env.engineDir, runId, {
      evaluations: [
        evalItem('ok', { score: 8, why: 'ai:review,skor:8' }),
        evalItem('loc', { score: 6, why: 'ai-guard:lokasi-kota-induk,ai:review,skor:6', note: 'Lokasi hanya menyebut wilayah induk (Kota Bekasi); kecamatannya belum dapat dipastikan.' }),
        evalItem('low', { score: 2, why: 'ai:review,skor:2' }),
      ],
    })
    const routes = []
    server = createServer((req, res) => {
      const pathname = new URL(req.url, 'http://test.invalid').pathname
      const route = routes.find(item => item.path === pathname)
      if (!route) { res.statusCode = 404; res.end('{}'); return }
      const peer = req.headers['x-test-peer'] === 'guest'
        ? { principal: { kind: 'guest' } }
        : { principal: { kind: 'owner' } }
      void route.handler(req, res, peer)
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${server.address().port}`
    routes.push(...buildUiRoutes(env.options, { origin }))
    const base = `${origin}${UI_API_PREFIX}`
    const headers = { [UI_ORIGIN_HEADER]: UI_CLIENT_VALUE }
    const jsonHeaders = { ...headers, 'content-type': 'application/json' }
    const getJson = async (path, extra = {}) => {
      const response = await fetch(`${base}${path}`, { headers: { ...headers, ...extra.headers } })
      return { status: response.status, data: await response.json(), headers: response.headers }
    }
    const postJson = async (path, body, extra = {}) => {
      const response = await fetch(`${base}${path}`, {
        method: 'POST', headers: { ...jsonHeaders, ...extra.headers }, body: extra.raw ?? JSON.stringify(body),
      })
      return { status: response.status, data: await response.json(), headers: response.headers }
    }

    const empty = await getJson('/queue')
    assert.equal(empty.status, 200)
    assert.equal(empty.data.ok, true)
    assert.equal(empty.data.runId, null)
    assert.equal(empty.data.queue.count, 0)
    assert.equal('eligibility' in empty.data, false)
    assert.equal(empty.headers.get('cache-control'), 'no-store')

    const withRun = await getJson(`/queue?runId=${encodeURIComponent(runId)}`)
    assert.equal(withRun.status, 200)
    assert.equal(withRun.data.eligibility.ok.action, 'add')
    assert.equal(withRun.data.eligibility.loc.action, 'confirm_location')
    assert.equal((await getJson('/queue?runId=sesi-tidak-ada')).status, 404)
    assert.equal((await getJson('/queue?runId=sesi-tidak-ada')).data.error.code, 'QUEUE_RUN_NOT_FOUND')
    assert.equal((await getJson('/queue?runId=..%2Fescape')).status, 400)
    assert.equal((await getJson('/queue?runId=..%2Fescape')).data.error.code, 'QUEUE_INPUT_INVALID')

    const addBulk = await postJson('/queue/add', { runId, jobIds: ['ok', 'loc', 'low'] })
    assert.equal(addBulk.status, 200)
    assert.deepEqual(addBulk.data.added, ['ok'])
    assert.deepEqual(addBulk.data.skipped.map(item => [item.jobId, item.code]), [
      ['loc', 'confirm_location'],
      ['low', 'below_min_score'],
    ])
    assert.equal(addBulk.data.queue.count, 1)
    assert.equal(addBulk.data.eligibility.ok.queued, true)

    const confirm = await postJson('/queue/add', { runId, jobIds: ['loc'], confirmLocation: true })
    assert.equal(confirm.status, 200)
    assert.deepEqual(confirm.data.added, ['loc'])
    assert.equal(confirm.data.queue.items.find(item => item.job_id === 'loc').location_override, true)

    const idempotent = await postJson('/queue/add', { runId, jobIds: ['ok'] })
    assert.equal(idempotent.status, 200)
    assert.deepEqual(idempotent.data.added, [])
    assert.equal(idempotent.data.skipped[0].code, 'already_queued')

    const removed = await postJson('/queue/remove', { jobIds: ['ok', 'tidak-ada'] })
    assert.equal(removed.status, 200)
    assert.deepEqual(removed.data.removed, ['ok'])
    assert.deepEqual(removed.data.queue.items.map(item => item.job_id), ['loc'])

    // Owner, header klien, origin, content-type, dan metode.
    assert.equal((await getJson('/queue', { headers: { 'x-test-peer': 'guest' } })).data.error.code, 'OWNER_REQUIRED')
    assert.equal((await getJson('/queue', { headers: { [UI_ORIGIN_HEADER]: '' } })).data.error.code, 'CLIENT_HEADER_REQUIRED')
    assert.equal((await getJson('/queue', { headers: { origin: 'https://evil.example' } })).data.error.code, 'ORIGIN_REJECTED')
    assert.equal((await getJson('/queue', { headers: { 'sec-fetch-site': 'cross-site' } })).data.error.code, 'ORIGIN_REJECTED')
    assert.equal((await postJson('/queue/add', { runId, jobIds: ['ok'] }, { headers: { 'x-test-peer': 'guest' } })).status, 403)
    assert.equal((await postJson('/queue/add', { runId, jobIds: ['ok'] }, { headers: { [UI_ORIGIN_HEADER]: '' } })).data.error.code, 'CLIENT_HEADER_REQUIRED')
    assert.equal((await postJson('/queue/remove', { jobIds: ['loc'] }, { headers: { origin: 'https://evil.example' } })).data.error.code, 'ORIGIN_REJECTED')
    assert.equal((await postJson('/queue/add', null, { headers: { 'content-type': 'text/plain' }, raw: '{}' })).status, 415)
    assert.equal((await postJson('/queue/add', null, { raw: '{rusak' })).data.error.code, 'INVALID_JSON')
    assert.equal((await postJson('/queue/remove', null, { raw: '{rusak' })).data.error.code, 'INVALID_JSON')
    const badAdd = await postJson('/queue/add', { runId, jobIds: [] })
    assert.equal(badAdd.status, 400)
    assert.equal(badAdd.data.error.code, 'QUEUE_INPUT_INVALID')
    const badRemove = await postJson('/queue/remove', { jobIds: 'loc' })
    assert.equal(badRemove.status, 400)
    assert.equal(badRemove.data.error.code, 'QUEUE_INPUT_INVALID')
    assert.equal((await postJson('/queue/add', { runId: 'sesi-tidak-ada', jobIds: ['ok'] })).status, 404)
    assert.equal((await postJson('/queue/add', { runId: 'sesi-tidak-ada', jobIds: ['ok'] })).data.error.code, 'QUEUE_RUN_NOT_FOUND')
    const methodNotAllowed = await postJson('/queue', {})
    assert.equal(methodNotAllowed.status, 405)
    assert.equal(methodNotAllowed.headers.get('allow'), 'GET')
    const methodNotAllowedAdd = await getJson('/queue/add')
    assert.equal(methodNotAllowedAdd.status, 405)
    assert.equal(methodNotAllowedAdd.headers.get('allow'), 'POST')

    // Berkas rusak dipetakan ke 409 QUEUE_INVALID lewat API dan tidak ditimpa.
    await postJson('/queue/remove', { jobIds: ['loc'] })
    const broken = '{rusak'
    writeFileSync(queueFileOf(env), broken, 'utf8')
    for (const response of [
      await getJson('/queue'),
      await getJson(`/queue?runId=${encodeURIComponent(runId)}`),
      await postJson('/queue/add', { runId, jobIds: ['ok'] }),
      await postJson('/queue/remove', { jobIds: ['loc'] }),
    ]) {
      assert.equal(response.status, 409)
      assert.equal(response.data.ok, false)
      assert.equal(response.data.error.code, 'QUEUE_INVALID')
    }
    assert.equal(readFileSync(queueFileOf(env), 'utf8'), broken)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    cleanup(env)
  }
})

test('UI Laporan memuat banner antrean, aksi per kartu, konfirmasi lokasi, dan tombol urungkan', () => {
  const source = readFileSync(path.join(HERE, '..', 'client.js'), 'utf8')
  assert.match(source, /queueReviewHeading: 'Perlu keputusan'/)
  assert.match(source, /queueAdd: 'Masukkan ke antrean berikutnya'/)
  assert.match(source, /queueBadgeNotQueued: 'Belum diantrekan'/)
  assert.match(source, /queueBadgeQueued: 'Sudah di antrean'/)
  assert.match(source, /queueShow: 'Lihat antrean'/)
  assert.match(source, /queueConfirmYes: 'Ya, masukkan'/)
  assert.match(source, /queueConfirmNo: 'Batal'/)
  assert.match(source, /queueUndo: 'Urungkan'/)
  for (const needle of [
    '/queue${query}', "'/queue/add'", "'/queue/remove'", 'jlm-queue-banner', 'jlm-queue-confirm',
    'jlm-queue-toast', 'jlm-report-item--review', "entry.canBulk === true", "'confirm_location'",
    'aria-expanded', 'Urungkan',
  ]) {
    assert.ok(source.includes(needle), `client.js harus memuat ${needle}`)
  }
  // Judul backend untuk bagian review tidak diubah; UI yang memakai "Perlu keputusan".
  assert.equal(source.includes("section.title === 'Perlu keputusan'"), false)
})

test('UI Ringkasan menampilkan status jadwal DSH, peringatan, dan aksi pemulihan di dekat mode penjalanan', () => {
  const source = readFileSync(path.join(HERE, '..', 'client.js'), 'utf8')
  for (const key of [
    'scheduleMissingTitle', 'scheduleMissingDesc', 'scheduleRunNote', 'scheduleModeNote',
    'schedulePluginPausedNote', 'schedulePausedTitle', 'scheduleResumeButton', 'scheduleResumeDesc',
    'scheduleResumeConfirm',
  ]) {
    assert.ok(source.includes(`${key}:`) || source.includes(`${key}: `), `kamus UI harus memuat ${key}`)
  }
  assert.match(source, /modeLockedWithSchedule:/)
  assert.match(source, /resumeDoneWithSchedule:/)
  assert.match(source, /scheduleInfo, pluginActive: !paused, mode: plugin\.runMode\?\.mode/)
  assert.ok(source.includes("'/schedule/resume'"))
  assert.ok(source.includes("'/schedule'"), 'jadwal dibaca ulang setelah aktivasi')
  assert.match(source, /scheduleRunNote: 'Berjalan selama DeepSeek Harness terbuka dan plugin tidak dijeda\. Saat waktunya tiba, antrean apply berikutnya diproses lebih dulu sebelum pencarian lowongan baru\.'/)
  assert.match(source, /schedulePaused: 'Dijeda di DSH'/)
  assert.match(source, /scheduleMissing: 'Belum ada jadwal'/)
  assert.match(source, /scheduleNext: 'Jadwal berikutnya'/, 'label waktu berikutnya tidak boleh menyisakan placeholder {time}')
  const overview = source.slice(source.indexOf('function OverviewTab'), source.indexOf('function reportBadgeModifier'))
  const schedulePosition = overview.indexOf('React.createElement(ScheduleCard')
  const quotaPosition = overview.indexOf("t('todayQuota')")
  assert.ok(schedulePosition >= 0 && quotaPosition > schedulePosition, 'kartu jadwal harus tampil sebelum kartu kuota')
})

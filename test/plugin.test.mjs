import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { apply } from '../index.js'
import { buildUiRoutes, UI_CLIENT_VALUE, UI_ORIGIN_HEADER, UI_API_PREFIX } from '../src/ui-api.js'
import { applySchedule, ensureSchedulePrompt, getSchedule, planSchedule, SCHEDULE_PROMPT, SCHEDULE_TITLE } from '../src/schedule.js'
import {
  JagaLamarError, SKILL_ID, setup, control, getStatus, normalizeConfig, readPluginState, readRunLock, readRunMode, reports, runAutomation,
  selectRunMode, settings, verifySite,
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
    assert.equal(routes.length, 18)
    assert.ok(routes.every(route => route.auth === 'required' && route.kind === 'exact'))
    assert.ok(routes.some(route => route.path === `${UI_API_PREFIX}/status`))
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
      readSchedule: async () => ({ id: 's1', title: 'JagaLamar — test schedule', status: 'active', scheduledAtLocal: '2026-12-20T05:00:00+07:00' }),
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
    assert.equal(status.data.plugin.version, '1.1.0')
    assert.equal(status.data.plugin.state.paused, true)
    assert.equal(status.data.ui.version, '1.1.0')
    assert.match(status.data.ui.schedule.title, /test schedule/)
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
    assert.equal(readPluginState(env.options).paused, false)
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
    assert.match(modeSelected.data.runMode.updatedAt, /^\d{4}-\d{2}-\d{2}T/)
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

test('mode mandiri memakai mesin di dalam plugin dan data pengguna di stateDir, bukan jobstreet-auto', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-standalone-'))
  try {
    const stateDir = path.join(root, 'data')
    const options = normalizeConfig({ stateDir, pythonExecutable: 'python', statusTimeoutMs: 15000 })
    const status = await getStatus(options)
    assert.equal(status.ok, true)
    assert.equal(status.plugin.version, '1.1.0')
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
    assert.deepEqual(calls.edit[0].patch.timing, { kind: 'daily', daily: { time: '19:30', time_zone: 'Asia/Jakarta' } })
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
    assert.equal(calls.create[0].timing.daily.time, '06:15')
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

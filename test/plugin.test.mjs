import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { apply } from '../index.js'
import {
  JagaLamarError, SKILL_ID, control, getStatus, normalizeConfig, readPluginState, readRunLock, reports, runAutomation, settings, verifySite,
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

test('registers six unique Host tools and the kebab-case runtime skill', async () => {
  const env = workspace()
  try {
    const tools = new Map()
    const skills = []
    const ctx = {
      tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
      skills: { register(skill) { skills.push(skill); return () => {} } },
      logger: { info() {}, warn() {} },
    }
    apply(ctx, { engineDir: env.engineDir, stateDir: env.stateDir })
    assert.deepEqual([...tools.keys()].sort(), ['jagalamar_control', 'jagalamar_reports', 'jagalamar_run', 'jagalamar_settings', 'jagalamar_status', 'jagalamar_verify'])
    assert.equal(skills.length, 1)
    assert.equal(skills[0].name, SKILL_ID)
    assert.equal(skills[0].name, skills[0].name.toLowerCase())
    assert.match(skills[0].description, /Job-Hunting-Agent/)
    assert.match(skills[0].content, /jagalamar_run/)
    assert.match(skills[0].content, /jagalamar_reports/)
    assert.equal(skills[0].invocation.modelInvocable, true)
    const status = await tools.get('jagalamar_status').execute({}, {})
    assert.equal(status.ok, true)
    assert.equal(status.plugin.state.paused, true)
    assert.equal(status.engine.legacy.quiescent, true)
  } finally {
    cleanup(env)
  }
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
    assert.match(state.reason, /default aman/i)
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
    assert.doesNotMatch(JSON.stringify(before), /private@example\.invalid|Test Person/)
    assert.equal(before.settings.identity, undefined)

    await expectCode(settings(env.options, { action: 'plan', maxPerDay: 6 }), 'POLICY_CEILING')
    await expectCode(settings(env.options, { action: 'plan', minPerDay: 6 }), 'SETTINGS_INVALID')
    await expectCode(settings(env.options, { action: 'plan', areaSearchCenters: ['Bogor', 'Depok'] }), 'SETTINGS_INVALID')
    await expectCode(settings(env.options, { action: 'plan', keywords: [] }), 'SETTINGS_INVALID')

    const original = readFileSync(path.join(env.engineDir, 'config.json'), 'utf8')
    const draft = await settings(env.options, { action: 'plan', maxPerDay: 4, minPerDay: 3, keywords: ['IT Support', 'Web Developer', 'Laravel'] })
    assert.equal(draft.applied, false)
    assert.deepEqual(draft.proposed.keywords, ['IT Support', 'Web Developer', 'Laravel'])
    assert.equal(readFileSync(path.join(env.engineDir, 'config.json'), 'utf8'), original)
    assert.ok(draft.changes.some(change => change.field === 'maxPerDay'))
    assert.ok(draft.changes.some(change => change.field === 'minPerDay'))
    assert.equal(readPluginState(env.options).paused, true)

    await expectCode(settings(env.options, { action: 'apply', maxPerDay: 4 }), 'CONFIRMATION_REQUIRED')
    const applied = await settings(env.options, { action: 'apply', confirm: true, maxPerDay: 4, minPerDay: 3, keywords: ['IT Support', 'Web Developer', 'Laravel'] })
    assert.equal(applied.ok, true)
    assert.equal(applied.applied, true)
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
    await expectCode(runAutomation(env.options, { mode: 'apply', confirm: true, limit: 0 }), 'INVALID_LIMIT')

    const preview = await runAutomation(env.options, { mode: 'preview', confirm: true, limit: 2 })
    assert.equal(preview.ok, true)
    assert.equal(preview.mode, 'preview')
    assert.match(preview.outputTail, /FAKE_ENGINE_OK mode=preview limit=2/)
    assert.equal(preview.sentTodayAfter, 0)
    assert.equal(existsSync(preview.logFile), true)

    const dry = await runAutomation(env.options, { mode: 'dry_run', confirm: true, limit: 1 })
    assert.equal(dry.ok, true)
    assert.match(dry.outputTail, /FAKE_ENGINE_OK mode=dry_run limit=1/)
    assert.equal(dry.sentTodayAfter, 0)
    assert.equal(dry.newlySent, 0)
  } finally {
    cleanup(env)
  }
})

test('apply is hard-capped by remaining quota, reports target shortfall, and refuses over-quota', async () => {
  const env = workspace()
  try {
    await control(env.options, { action: 'resume', confirm: true })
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
    writeFileSync(path.join(folder, '2026-12-18.md'), '# Ringkasan\nTerkirim: 3 lamaran.\n', 'utf8')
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

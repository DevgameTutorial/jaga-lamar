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
      return { ok: false, error: { code: 'INTERNAL_ERROR', message: error?.message ?? 'Unexpected JagaLamar error.' } }
    }
  }
}

export function createTools(options, logger) {
  const statusTool = {
    name: 'jagalamar_status',
    description: 'Read JagaLamar state without opening a browser or changing anything: plugin gate (paused/active), legacy automation state, Windows Task enabled/disabled, running bot PIDs, daily sent count, effective quota against the policy ceiling, target minimum, and recent reports.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT_OUTPUT,
    timeoutMs: options.statusTimeoutMs + 5000,
    execute: toolResult(async () => getStatus(options), logger, 'jagalamar_status'),
  }

  const controlTool = {
    name: 'jagalamar_control',
    description: 'Control the JagaLamar plugin gate only. action=pause closes the gate immediately and is protective. action=resume opens it for future explicitly confirmed runs and REQUIRES confirm:true; it refuses while the legacy automation is not fully quiescent. It never changes the legacy Windows Task or legacy state file and never sends an application.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pause', 'resume'], description: 'pause = protective stop; resume = allow future confirmed runs.' },
        confirm: { type: 'boolean', description: 'Required true for action=resume.' },
        reason: { type: 'string', description: 'Short audit reason stored with the gate state.' },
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
    description: 'Read, plan, or atomically apply supported JagaLamar preferences. get returns sanitized settings (no identity/contact fields) plus a config revision. plan validates one patch and shows before/after without writing and returns that revision. apply writes the same patch only with confirm:true, creates a backup, and never activates the plugin or sends applications. Pass expectedRevision from the reviewed plan to reject a save if the config changed after review. Supported fields: keywords[], areas[], areaSearchCenters[] (one city on v0.2), expectedSalary (IDR), maxPerDay (0..policy ceiling), minPerDay (0..max, target/reporting only), minScore, minListedSalary.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'plan', 'apply'], description: 'get = read; plan = validate a draft; apply = write after explicit confirmation.' },
        confirm: { type: 'boolean', description: 'Required true only for action=apply.' },
        expectedRevision: { type: 'string', description: 'Optional config revision returned by the reviewed plan; apply refuses if the live config changed.' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Desired search roles/keywords.' },
        areas: { type: 'array', items: { type: 'string' }, description: 'Accepted job-location text fragments.' },
        areaSearchCenters: { type: 'array', items: { type: 'string' }, description: 'One search-center city on v0.1.' },
        expectedSalary: { type: 'integer', description: 'Expected monthly salary in rupiah.' },
        maxPerDay: { type: 'integer', description: 'Hard daily ceiling; cannot exceed the plugin policy ceiling.' },
        minPerDay: { type: 'integer', description: 'Target minimum per day (reporting target, never a reason to relax filters).' },
        minScore: { type: 'integer', description: 'Minimum job fitness score.' },
        minListedSalary: { type: 'integer', description: 'Minimum monthly salary that must be listed; below it the job is skipped.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => settings(options, args), logger, 'jagalamar_settings'),
  }

  const runTool = {
    name: 'jagalamar_run',
    description: 'Run the existing local jobstreet-auto engine through the allow-listed JagaLamar bridge. Requires the plugin gate to be active, the legacy automation to be fully quiescent, and confirm:true because every mode opens a real browser and touches JobStreet. mode=preview reads candidates and scores without submitting; mode=dry_run opens the real application form and stops at review without sending; mode=apply can send real applications and is hard-capped by the remaining daily quota. Results include a run log path and before/after sent counts.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['preview', 'dry_run', 'apply'], description: 'preview = observe candidates; dry_run = exercise form without sending; apply = real submissions within the quota.' },
        confirm: { type: 'boolean', description: 'Required true after the owner has explicitly authorised this mode and scope.' },
        limit: { type: 'integer', description: 'Optional positive cap. apply is capped to remaining daily quota; dry_run max 5; preview max 30.' },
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
    description: 'Read-only access to local JagaLamar reports. action=list (default) lists recognizable summary Markdown, Excel, and Word reports from the engine reports folder with dates, types, byte sizes, and modified time. action=read_markdown returns the latest or a dated plain Markdown summary so the agent can explain outcomes and failures. Binary Excel and Word files should be shown with present/document tools rather than parsed here.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read_markdown'], default: 'list' },
        date: { type: 'string', description: 'Optional YYYY-MM-DD date filter.' },
        limit: { type: 'integer', description: 'list only: maximum reports to return (1..100, default 20).' },
        maxChars: { type: 'integer', description: 'read_markdown only: cap text characters; defaults to the configured output limit.' },
      },
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    execute: toolResult(async args => reports(options, args), logger, 'jagalamar_reports'),
  }

  const verifyTool = {
    name: 'jagalamar_verify',
    description: 'Run the existing engine verify.py read-only evidence check. It opens a real browser, reads the site applied-jobs list, and compares today\'s sent log titles without sending anything. Requires confirm:true, an active plugin gate, no active run, and a fully quiescent legacy automation. Results include the verification text and a local log path. It does not prove interviews or offers.',
    parameters: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', description: 'Required true after the owner authorises opening the real browser for verification.' },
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
  const description = 'Use Job-Hunting-Agent (canonical skill id job-hunting-agent) through the JagaLamar plugin for JobStreet application automation: check guarded status, preview candidates, dry-run the real form without submitting, pause or resume the plugin gate, tune supported preferences, read reports, verify evidence, and send within quota only with explicit confirmation. Ruang Kendali is the matching sidebar dashboard.'
  ctx.skills.register({
    name: SKILL_ID,
    description,
    whenToUse: 'Load when the user asks about JagaLamar, Ruang Kendali, Job-Hunting-Agent, JobStreet Auto Apply status, candidates, preview, dry-run, pause/resume, preference changes, reports, verification, or daily guarded application runs.',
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

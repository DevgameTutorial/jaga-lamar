#!/usr/bin/env node
/**
 * Dependency-free release checks for a GitHub-ready local checkout.
 * No publication, network access, or installed profile mutation happens here.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLUGIN_VERSION } from '../src/core.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const check = (condition, message) => { if (!condition) failures.push(message) }
const read = relative => readFileSync(path.join(ROOT, relative), 'utf8')

const pkg = JSON.parse(read('package.json'))
check(pkg.name === 'dsh-jagalamar', 'package name must be dsh-jagalamar')
check(pkg.version === PLUGIN_VERSION, `package version ${pkg.version} must match PLUGIN_VERSION ${PLUGIN_VERSION}`)
check(pkg.type === 'module', 'package must be ESM')
check(pkg.license === 'MIT', 'license must be MIT')
check(Array.isArray(pkg.dsh?.client?.inject) && pkg.dsh.client.platform === 'web' && pkg.dsh.client.immediately === true, 'web client manifest must be immediate')
check(typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh.startsWith('^0.4.0-'), 'engines.dsh must target the installed 0.4 release line')

const required = [
  'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/id.json',
  'runtime/jagamalar_bridge.py', 'skills/job-hunting-agent/SKILL.md', 'src/core.js', 'src/ui-api.js', 'src/queue.js',
  'README.md', 'SECURITY.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'LICENSE', 'docs/ARCHITECTURE.md', 'docs/ROADMAP.md',
  'runtime/engine/apply_queue.py', 'runtime/engine/bot.py', 'runtime/engine/job_detail.py', 'runtime/engine/job_eval.py',
  'runtime/engine/engine_control.py', 'runtime/engine/report.py', 'runtime/engine/verify.py',
  'runtime/engine/letters.py', 'runtime/engine/runtime_paths.py', 'runtime/engine/requirements.txt',
  'runtime/engine/defaults/config.json', 'runtime/engine/defaults/letters.json', 'runtime/engine/defaults/profile.json',
  'scripts/setup.mjs',
]
for (const relative of required) check(existsSync(path.join(ROOT, relative)), `missing release file: ${relative}`)
for (const [key, target] of Object.entries(pkg.exports ?? {})) {
  if (key === './locale/*.json' || key === './icon') continue
  check(typeof target === 'string' && existsSync(path.join(ROOT, target)), `export ${key} does not resolve`)
  check(pkg.files?.includes(target.replace(/^\.\//, '')), `export ${key} target is not included in package files`)
}
check(pkg.exports?.['./client'] === './client.js', 'client bundle export is required')
check(pkg.exports?.['./icon'] === './icon.svg', 'icon export is required')

for (const locale of ['en', 'id']) {
  const messages = JSON.parse(read(`locale/${locale}.json`))
  check(messages.meta?.title === 'JagaLamar', `${locale} title must be JagaLamar`)
  check(typeof messages.meta?.description === 'string' && messages.meta.description.length >= 30, `${locale} description is missing`)
}

const patch = read('cordis.patch.yml')
check(patch.includes('id: jagalamar') && patch.includes('name: dsh-jagalamar'), 'cordis patch must insert the jagalamar row for dsh-jagalamar')
const icon = read('icon.svg')
check(icon.includes('viewBox="0 0 36 36"') && icon.startsWith('<svg'), 'icon must be a 36×36 SVG')
check(!/<(script|style|image|foreignObject)\b/i.test(icon), 'icon must be self-contained geometry without scripts or external images')
check(statSync(path.join(ROOT, 'icon.svg')).size <= 256 * 1024, 'icon exceeds the DSH bundle limit')
check(read('LICENSE').startsWith('MIT License'), 'LICENSE must be MIT')

const skill = read('skills/job-hunting-agent/SKILL.md')
check(skill.includes('Job-Hunting-Agent') && skill.includes('jagalamar_run') && skill.includes('SETTINGS_STALE'), 'skill must document the guarded tool flow and stale-review rule')
for (const file of ['README.md', 'SECURITY.md', 'CHANGELOG.md', 'docs/ROADMAP.md']) {
  const text = read(file)
  check(text.length > 200, `${file} is unexpectedly short`)
  check(!/C:[\\/]+Users[\\/]+/i.test(text), `${file} contains a machine-specific user path`)
}
check(read('CHANGELOG.md').includes(`## ${pkg.version}`), 'CHANGELOG lacks the current version entry')

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const bundledNpmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
let packed = []
try {
  const args = ['pack', '--dry-run', '--json', '--silent']
  const output = existsSync(bundledNpmCli)
    ? execFileSync(process.execPath, [bundledNpmCli, ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 })
    : execFileSync(npm, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, shell: process.platform === 'win32' })
  const parsed = JSON.parse(output)
  const report = Array.isArray(parsed) ? parsed[0] : parsed[pkg.name]
  packed = (report?.files ?? []).map(item => item.path)
  check(report?.version === pkg.version, 'npm pack version differs from package version')
} catch (error) {
  failures.push(`npm pack dry-run failed: ${error.message}`)
}
for (const relative of required) check(packed.includes(relative), `packed artifact is missing: ${relative}`)
for (const file of packed) {
  check(!/^(?:test|\.github|node_modules|\.git)\//.test(file) && !(/^scripts\//.test(file) && file !== 'scripts/setup.mjs'), `development-only file was packed: ${file}`)
  check(!/(?:^|\/)__pycache__\/|\.pyc$|\.env(?:\.|$)|(?:^|\/)state\.json$|(?:^|\/)runs\//.test(file), `local or generated file was packed: ${file}`)
}

if (failures.length) {
  console.error('Release verification failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
console.log(`Release verification passed: ${pkg.name}@${pkg.version}, ${packed.length} packed files, ${required.length} required checks.`)

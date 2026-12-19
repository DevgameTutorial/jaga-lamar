#!/usr/bin/env node
/**
 * Pemasang kebutuhan mesin JagaLamar.
 *
 * Jalankan dari akar repositori plugin:
 *   npm run setup
 *
 * Perintah ini membuat lingkungan Python terisolasi di folder data pengguna,
 * memasang Playwright, python-docx, openpyxl, lalu mengunduh Chromium. Tidak
 * menyalakan pelamaran, tidak meminta login, dan tidak menyalin data pribadi.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const requirements = path.join(ROOT, 'runtime', 'engine', 'requirements.txt')
const home = process.env.JAGALAMAR_HOME?.trim() || path.join(os.homedir(), '.jagalamar')
const stateDir = path.resolve(home)
const venv = path.join(stateDir, 'venv')
const python = process.platform === 'win32'
  ? path.join(venv, 'Scripts', 'python.exe')
  : path.join(venv, 'bin', 'python')
const args = new Set(process.argv.slice(2))
const checkOnly = args.has('--check')
const skipBrowser = args.has('--skip-browser')
const basePython = process.env.JAGALAMAR_PYTHON?.trim() || (process.platform === 'win32' ? 'python' : 'python3')

function run(command, commandArgs, label) {
  console.log(`\n[setup] ${label}`)
  const result = spawnSync(command, commandArgs, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  if (result.status !== 0) throw new Error(`${label} gagal dengan kode ${result.status}.`)
}

try {
  console.log(`[setup] JagaLamar ${JSON.parse((await import('node:fs')).readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version}`)
  console.log(`[setup] Folder data: ${stateDir}`)
  console.log(`[setup] Lingkungan Python: ${venv}`)
  if (checkOnly) {
    console.log(`[setup] Periksa saja: lingkungan siap=${existsSync(python)}; jalankan npm run setup untuk memasang.`)
    run(basePython, ['--version'], 'Memeriksa Python dasar')
    run(process.execPath, ['--version'], 'Memeriksa Node.js')
    process.exit(0)
  }
  if (!existsSync(path.join(ROOT, 'runtime', 'engine', 'bot.py'))) throw new Error('Mesin mandiri tidak ditemukan di dalam paket plugin. Pasang ulang paket lengkap.')
  mkdirSync(stateDir, { recursive: true })
  run(basePython, ['--version'], 'Memeriksa Python dasar')
  if (!existsSync(python)) run(basePython, ['-m', 'venv', venv], 'Membuat lingkungan Python terisolasi')
  run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '--upgrade', 'pip'], 'Memperbarui pip di lingkungan plugin')
  run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', requirements], 'Memasang Playwright, python-docx, dan openpyxl')
  if (!skipBrowser) run(python, ['-m', 'playwright', 'install', 'chromium'], 'Mengunduh browser Chromium untuk Playwright')
  console.log('\n[setup] Selesai. Kebutuhan mesin sudah berada di folder data plugin.')
  console.log('[setup] Muat ulang plugin di DeepSeek Harness. Login JobStreet sekali pada jendela Chrome yang dibuka JagaLamar saat proses pertama.')
  console.log('[setup] Bladebro dan DonSeTch tidak diperlukan untuk mengirim lamaran; lihat README untuk pemasangan opsional.')
} catch (error) {
  console.error(`\n[setup] GAGAL: ${error.message}`)
  console.error('[setup] Perbaiki penyebabnya lalu jalankan ulang npm run setup. Tidak ada lamaran yang dikirim.')
  process.exit(1)
}

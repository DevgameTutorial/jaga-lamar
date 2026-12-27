import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  createAiService, criteriaForPrompt, parseJsonObject, profileForPrompt, startAiBridgeServer,
} from '../src/ai.js'
import { normalizeConfig, runAutomation } from '../src/core.js'

function fakeContext(replies) {
  const calls = []
  let index = 0
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'provider-uji', model: 'model-uji' }) }
      if (name === 'llm') {
        return {
          stream(options) {
            calls.push(options)
            const reply = replies[Math.min(index, replies.length - 1)]
            index += 1
            return (async function* stream() {
              const middle = Math.max(1, Math.floor(reply.length / 2))
              yield { type: 'text-delta', index: 0, text: reply.slice(0, middle) }
              yield { type: 'text-delta', index: 0, text: reply.slice(middle) }
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          },
        }
      }
      return undefined
    },
  }
  return { ctx, calls }
}

test('profil AI hanya membawa fakta karier, bukan nama atau kontak', () => {
  const profile = profileForPrompt({
    nama: 'Nama Rahasia',
    email: 'rahasia@example.invalid',
    telepon: '0812-rahasia',
    kota: 'Bogor',
    ringkasan: 'Membangun aplikasi web.',
    keterampilan: 'JavaScript, PHP, Laravel',
  })
  assert.equal(profile.nama, undefined)
  assert.equal(profile.email, undefined)
  assert.equal(profile.telepon, undefined)
  assert.equal(profile.kota, 'Bogor')
  assert.match(profile.keterampilan, /Laravel/)
  assert.doesNotMatch(JSON.stringify(profile), /rahasia@example|0812-rahasia/i)
})

test('AI menyusun rencana pencarian dari kriteria + profil dan membatasi kueri', async () => {
  const { ctx, calls } = fakeContext([
    '```json\n{"intent":"Mencari pekerjaan web dan support.","search_queries":["IT Support","Web Developer","IT Support","Laravel Developer","Programmer","Software Engineer","Frontend Developer","Backend Developer","Data Engineer","Fullstack Developer"],"role_families":["Web development","IT support"],"must_have":["Bekerja di lokasi diterima"],"nice_to_have":["Laravel"],"avoid":["Magang"]}\n```',
  ])
  const ai = createAiService(ctx)
  const criteria = criteriaForPrompt({
    keywords: ['IT Support', 'Web Developer'],
    areas: ['Bogor'],
    expected_salary: 5500000,
    selection: { min_score: 3, min_listed_salary: 4500000 },
  })
  const profile = profileForPrompt({ keterampilan: 'JavaScript, PHP, Laravel', ringkasan: 'Membangun web.' })
  const plan = await ai.planSearch({ criteria, profile })
  assert.equal(plan.search_queries.length, 8)
  assert.equal(plan.search_queries[0], 'IT Support')
  assert.ok(plan.search_queries.includes('Laravel Developer'))
  assert.equal(calls.length, 1)
  const requestText = calls[0].messages[0].content[0].text
  assert.match(requestText, /KRITERIA_PENGGUNA/)
  assert.match(requestText, /PROFIL_KARIER/)
  assert.match(requestText, /Laravel/)
  assert.match(requestText, /IT Support/)
  assert.match(calls[0].system, /HANYA satu objek JSON/)
})

test('triase kartu mengulang bila model meninggalkan kartu, lalu menyimpan skor dan alasan', async () => {
  const first = JSON.stringify({ cards: [{ job_id: 'a', score: 8, shortlist: true, reason: 'Sesuai.' }] })
  const second = JSON.stringify({
    cards: [
      { job_id: 'a', score: 8, shortlist: true, reason: 'Sesuai.' },
      { job_id: 'b', score: 3, shortlist: false, reason: 'Tidak searah.' },
    ],
  })
  const { ctx, calls } = fakeContext([first, second])
  const ai = createAiService(ctx)
  const ranked = await ai.rankCards({
    criteria: { keywords: ['Web Developer'], areas: ['Bogor'] },
    profile: { keterampilan: 'Laravel' },
    plan: { intent: 'Web', search_queries: ['Web Developer'], role_families: [], must_have: [], nice_to_have: [], avoid: [] },
    cards: [
      { job_id: 'a', title: 'Web Developer', company: 'A', location: 'Bogor', salary: 'Rp 6 juta', text: 'Laravel' },
      { job_id: 'b', title: 'Sales', company: 'B', location: 'Bogor', salary: '', text: 'Penjualan' },
    ],
  })
  assert.equal(calls.length, 2)
  assert.deepEqual(ranked.map(item => [item.job_id, item.score, item.shortlist]), [['a', 8, true], ['b', 3, false]])
  assert.match(calls[1].messages[0].content[0].text, /tidak lolos validasi/i)
})

test('jembatan AI lokal menolak token salah dan meneruskan penilaian', async () => {
  let seenJob = null
  const fakeAi = {
    available: true,
    async evaluateJob({ job }) {
      seenJob = job
      return { decision: 'review', score: 6, reasons: ['Butuh tinjauan.'], warnings: [], missing: [], evidence: [] }
    },
  }
  const bridge = await startAiBridgeServer({
    ai: fakeAi,
    criteria: { keywords: ['Web Developer'] },
    profile: { keterampilan: 'PHP' },
    plan: { intent: 'Web', search_queries: ['Web Developer'] },
  })
  try {
    const noAuth = await fetch(`${bridge.url}/evaluate`, { method: 'POST', body: '{}' })
    assert.equal(noAuth.status, 401)
    const response = await fetch(`${bridge.url}/evaluate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bridge.token}` },
      body: JSON.stringify({ job: { title: 'Web Developer', description: 'Laravel dan PHP.' } }),
    })
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.result.decision, 'review')
    assert.equal(seenJob.title, 'Web Developer')
  } finally {
    await bridge.close()
  }
})

test('run non-login gagal tertutup jika layanan AI tidak tersedia', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'jagalamar-ai-fail-'))
  try {
    writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ paused: false, reason: 'uji' }), 'utf8')
    writeFileSync(path.join(dir, 'run-mode.json'), JSON.stringify({ mode: 'preview', updatedAt: 'uji' }), 'utf8')
    const options = normalizeConfig({ stateDir: dir })
    options.ai = { describe: () => ({ available: false, reason: 'Model belum dipilih.' }) }
    await assert.rejects(
      runAutomation(options, { mode: 'preview', confirm: true, limit: 1 }),
      error => error?.code === 'AI_UNAVAILABLE' && /Model belum dipilih/.test(error.message),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('parser JSON menerima pagar kode tetapi menolak teks tanpa objek', () => {
  assert.deepEqual(parseJsonObject('```json\n{"ok":true}\n```'), { ok: true })
  assert.throws(() => parseJsonObject('tidak ada json'), /tidak mengandung objek JSON/)
})


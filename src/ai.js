/**
 * JagaLamar's AI layer.
 *
 * The plugin calls the model through DeepSeek Harness' `llm` service. It never
 * carries provider credentials or talks to a provider directly. Search
 * planning, card triage, and detail evaluation all use the same configured
 * default model. Contact details are deliberately left out of every prompt.
 */

import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

export class AiServiceError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'AiServiceError'
    this.code = code
    this.details = details
  }
}

const MAX_SEARCH_QUERIES = 8
const CARD_BATCH_SIZE = 24
const MAX_DESCRIPTION_CHARS = 18000
const MAX_COMPANY_PROFILE_CHARS = 3000
const PROFILE_FIELDS = [
  'ringkasan', 'pendidikan', 'pengalaman', 'keterampilan',
  'sertifikasi', 'portofolio', 'ketersediaan', 'kota',
]

const PLAN_SCHEMA = `{
  "intent": "satu kalimat tentang arah karier yang benar-benar dicari",
  "search_queries": ["4-8 kueri pendek untuk kolom keywords JobStreet, urut prioritas"],
  "role_families": ["2-6 kelompok peran yang relevan"],
  "must_have": ["syarat utama yang berasal dari kriteria pengguna"],
  "nice_to_have": ["nilai tambah dari profil, bukan syarat mutlak"],
  "avoid": ["hal yang jelas tidak diinginkan, bila ada"]
}`

const CARD_SCHEMA = `{
  "cards": [
    {"job_id": "id dari input", "score": 0, "shortlist": true, "reason": "alasan singkat"}
  ]
}`

const EVALUATION_SCHEMA = `{
  "decision": "recommended | review | rejected",
  "score": 0,
  "reasons": ["alasan utama dalam bahasa Indonesia yang menyebut bukti konkret"],
  "warnings": ["kekurangan atau hal yang perlu dicek manusia"],
  "missing": ["fakta yang tidak ada di profil atau lowongan"],
  "evidence": [
    {"requirement": "syarat dari lowongan", "job_quote": "kutipan verbatim dari deskripsi", "profile_fact": "fakta profil yang relevan"}
  ]
}`

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function clipped(value, max) {
  const clean = text(value).replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean
}

function uniqueStrings(value, { maxItems = 20, maxLength = 600 } = {}) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    const clean = clipped(item, maxLength)
    const key = clean.toLocaleLowerCase('id-ID')
    if (!clean || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
    if (out.length >= maxItems) break
  }
  return out
}

function stringList(value, maxItems = 8, maxLength = 600) {
  return uniqueStrings(value, { maxItems, maxLength })
}

function numberInRange(value, min, max, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
}

/** Send only criteria that can affect selection; no contact or private metadata. */
export function criteriaForPrompt(raw = {}) {
  const selection = raw.selection && typeof raw.selection === 'object' ? raw.selection : {}
  return {
    keywords: uniqueStrings(raw.keywords, { maxItems: 100, maxLength: 80 }),
    areas: uniqueStrings(raw.areas, { maxItems: 100, maxLength: 80 }),
    area_search_centers: uniqueStrings(raw.area_search_centers, { maxItems: 3, maxLength: 80 }),
    expected_salary: Number(raw.expected_salary) || 0,
    min_listed_salary: Number(selection.min_listed_salary) || 0,
    min_score: Number(selection.min_score) || 0,
    max_per_day: Number(raw.max_per_day) || 0,
    min_per_day: Number(raw.min_per_day) || 0,
    skip_anonymous: selection.skip_anonymous === true,
    avoid_title_terms: uniqueStrings(raw.skip_title_keywords, { maxItems: 40, maxLength: 80 }),
    explicit_exclusions: uniqueStrings([
      ...(Array.isArray(selection.hard_exclude) ? selection.hard_exclude : []),
      ...(Array.isArray(selection.stack_block) ? selection.stack_block : []),
      ...(Array.isArray(selection.description_block) ? selection.description_block : []),
    ], { maxItems: 40, maxLength: 80 }),
  }
}

/** Career facts only. Name, email, phone, address are not sent to the model. */
export function profileForPrompt(profile = {}) {
  const out = {}
  for (const field of PROFILE_FIELDS) out[field] = clipped(profile?.[field], 8000)
  return out
}

export function jobForPrompt(job = {}) {
  return {
    title: clipped(job.title, 300),
    company: clipped(job.company, 300),
    location: clipped(job.location, 300),
    salary: clipped(job.salary, 200),
    work_type: clipped(job.work_type, 120),
    classification: clipped(job.classification, 300),
    description: clipped(job.description, MAX_DESCRIPTION_CHARS),
    description_truncated: text(job.description).length > MAX_DESCRIPTION_CHARS,
    questions: uniqueStrings(job.questions, { maxItems: 30, maxLength: 300 }),
    company_profile: clipped(job.company_profile, MAX_COMPANY_PROFILE_CHARS),
    unavailable: job.unavailable === true,
  }
}

function cardForPrompt(card = {}) {
  return {
    job_id: String(card.job_id ?? ''),
    title: clipped(card.title, 260),
    company: clipped(card.company, 220),
    location: clipped(card.location, 220),
    salary: clipped(card.salary, 160),
    work_type: clipped(card.work_type, 120),
    classification: clipped(card.classification, 220),
    subclassification: clipped(card.subclassification, 220),
    date: clipped(card.date, 120),
    snippet: clipped(card.text, 600),
  }
}

export function parseJsonObject(value) {
  let clean = String(value ?? '').trim()
  if (!clean) throw new AiServiceError('AI_INVALID_JSON', 'Model tidak mengembalikan teks.')
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```[a-zA-Z0-9_-]*\s*/, '').replace(/\s*```$/, '')
  }
  const start = clean.indexOf('{')
  const end = clean.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new AiServiceError('AI_INVALID_JSON', `Keluaran model tidak mengandung objek JSON. Awal balasan: ${clipped(clean, 700)}`)
  }
  try {
    const parsed = JSON.parse(clean.slice(start, end + 1))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed
  } catch (error) {
    throw new AiServiceError('AI_INVALID_JSON', `JSON model tidak valid: ${error.message}`)
  }
}

export function validateSearchPlan(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AiServiceError('AI_INVALID_PLAN', 'Rencana pencarian harus berupa objek.')
  }
  const queries = uniqueStrings(value.search_queries, { maxItems: MAX_SEARCH_QUERIES, maxLength: 100 })
  if (!queries.length) throw new AiServiceError('AI_INVALID_PLAN', 'Rencana pencarian tidak berisi kueri.')
  return {
    intent: clipped(value.intent, 1200),
    search_queries: queries,
    role_families: stringList(value.role_families, 8, 180),
    must_have: stringList(value.must_have, 8, 500),
    nice_to_have: stringList(value.nice_to_have, 8, 500),
    avoid: stringList(value.avoid, 8, 500),
  }
}

export function validateCardRanking(value, expectedIds) {
  const items = value?.cards ?? value?.results ?? value?.assessments
  if (!Array.isArray(items)) throw new AiServiceError('AI_INVALID_CARDS', 'Balasan triase kartu tidak berisi daftar kartu.')
  const expected = new Set(expectedIds.map(String))
  const out = []
  const seen = new Set()
  for (const item of items) {
    const jobId = String(item?.job_id ?? '')
    if (!expected.has(jobId) || seen.has(jobId)) continue
    const rawScore = Number(item.score)
    if (!Number.isFinite(rawScore)) throw new AiServiceError('AI_INVALID_CARDS', `Skor kartu ${jobId || '(tanpa id)'} bukan angka.`)
    seen.add(jobId)
    out.push({
      job_id: jobId,
      score: Math.round(Math.max(0, Math.min(10, rawScore))),
      shortlist: item.shortlist === true,
      reason: clipped(item.reason, 500),
    })
  }
  if (out.length !== expected.size) {
    const missing = expectedIds.map(String).filter(id => !seen.has(id))
    throw new AiServiceError('AI_INVALID_CARDS', `Model tidak menilai semua kartu (${missing.length} belum dinilai).`, { missing: missing.slice(0, 10) })
  }
  return out
}

export function validateEvaluation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AiServiceError('AI_INVALID_EVALUATION', 'Penilaian harus berupa objek.')
  }
  const decisions = new Set(['recommended', 'review', 'rejected'])
  const decision = text(value.decision).toLowerCase()
  if (!decisions.has(decision)) throw new AiServiceError('AI_INVALID_EVALUATION', 'Keputusan AI tidak dikenal.')
  const rawScore = Number(value.score)
  if (!Number.isFinite(rawScore)) throw new AiServiceError('AI_INVALID_EVALUATION', 'Skor AI bukan angka.')
  const reasons = stringList(value.reasons, 8, 1000)
  if (!reasons.length) throw new AiServiceError('AI_INVALID_EVALUATION', 'AI tidak memberi alasan.')
  const evidence = []
  if (Array.isArray(value.evidence)) {
    for (const row of value.evidence.slice(0, 8)) {
      evidence.push({
        requirement: clipped(row?.requirement, 500),
        job_quote: clipped(row?.job_quote, 900),
        profile_fact: clipped(row?.profile_fact, 900),
      })
    }
  }
  return {
    decision,
    score: Math.round(Math.max(0, Math.min(10, rawScore))),
    reasons,
    warnings: stringList(value.warnings, 8, 900),
    missing: stringList(value.missing, 12, 500),
    evidence,
  }
}

function systemPrompt() {
  return [
    'Anda membantu JagaLamar memahami lowongan kerja di Indonesia untuk seorang pencari kerja.',
    'Kembalikan HANYA satu objek JSON yang valid, tanpa pagar kode dan tanpa kalimat pembuka.',
    'Gunakan bahasa Indonesia untuk semua teks alasan.',
    'Fakta profil adalah sumber kebenaran. Jangan mengarang pengalaman, pendidikan, sertifikat, atau kemampuan.',
    'Nilai makna pekerjaan dan kesesuaiannya, bukan jumlah kemunculan kata kunci.',
  ].join(' ')
}

function searchPlanRequest(criteria, profile) {
  return [
    'Tugas: susun rencana pencarian JobStreet dari kriteria pengguna dan profil.',
    'Kriteria pengguna adalah batas keinginan. Jangan menambah lokasi, gaji, senioritas, jenis pekerjaan, atau preferensi baru.',
    'Daftar keywords adalah ungkapan utama arah karier. Pahami maksudnya, kenali sinonim dan peran yang setara, lalu ringkas menjadi kueri yang baik untuk kolom keywords JobStreet.',
    'Jangan melebar ke peran yang tidak dimaksud hanya karena profil menyebut pengalaman singkat di bidang itu.',
    'Gabungkan kekuatan profil dengan arah kriteria. Jangan menganggap bahwa semua kata kunci harus muncul di setiap lowongan.',
    'area_search_centers dipakai sebagai kota pencarian. areas adalah wilayah yang boleh, bukan bahan untuk mengubah kota pencarian.',
    'Buat 4-8 search_queries pendek yang saling melengkapi dan terurut prioritas. Jangan menyalin puluhan kata kunci mentah.',
    'must_have dan nice_to_have harus berasal dari kriteria/profil, bukan karangan. Kosongkan array bila tidak ada.',
    'Jangan pernah menyalin nama, email, telepon, atau alamat pribadi ke keluaran.',
    '',
    'Skema keluaran:',
    PLAN_SCHEMA,
    '',
    `KRITERIA_PENGGUNA:\n${JSON.stringify(criteria, null, 2)}`,
    '',
    `PROFIL_KARIER:\n${JSON.stringify(profile, null, 2)}`,
  ].join('\n')
}

function cardPrompt(criteria, profile, plan, cards) {
  return [
    'Tugas: triase kartu hasil pencarian sebelum membuka halaman detail.',
    'Nilai gambaran awal dari judul, perusahaan, lokasi, gaji, tipe, klasifikasi, dan cuplikan.',
    'Score 0-10 adalah perkiraan kecocokan permintaan dengan profil, bukan peluang diterima kerja.',
    'shortlist=true bila kartu cukup menjanjikan atau ambigu untuk diperiksa deskripsi lengkapnya; false bila jelas tidak searah.',
    'Jangan menolak hanya karena judul tidak memuat kata kunci harfiah. Pahami padanan peran, tetapi jangan mengarang fakta.',
    'Hormati batas lokasi dan gaji yang tercantum. Gaji kosong bukan alasan otomatis menolak.',
    'Kembalikan satu penilaian untuk SETIAP job_id, tanpa menghilangkan atau menggandakan id.',
    '',
    'Skema keluaran:',
    CARD_SCHEMA,
    '',
    `KRITERIA_PENGGUNA:\n${JSON.stringify(criteria, null, 2)}`,
    '',
    `PROFIL_KARIER:\n${JSON.stringify(profile, null, 2)}`,
    '',
    `RENCANA_PENCARIAN:\n${JSON.stringify(plan, null, 2)}`,
    '',
    `KARTU_LOWONGAN:\n${JSON.stringify(cards, null, 2)}`,
  ].join('\n')
}

function evaluationPrompt(criteria, profile, plan, job) {
  return [
    'Tugas: nilai satu lowongan dari halaman detail untuk keputusan rekomendasi otomatis.',
    'Baca deskripsi lengkap, pertanyaan perusahaan, dan data lain. Bandingkan dengan kriteria dan profil.',
    'Pahami maksud kata kunci: padanan peran boleh dinilai cocok; peran yang jelas berbeda jangan dipaksakan cocok.',
    'Timbang tanggung jawab, senioritas, keterampilan inti, pengalaman, serta kekuatan dan kekurangan profil.',
    'jangan menganggap pengalaman yang tidak disebut di profil; tulis sebagai belum diketahui atau kekurangan bila relevan.',
    'Gunakan bukti spesifik. Kutipan job_quote harus berasal dari teks lowongan; profile_fact harus berasal dari profil.',
    'min_listed_salary adalah batas bawah gaji tercantum. expected_salary adalah harapan, bukan vonis otomatis.',
    'area dan lokasi harus dihormati. Bila nama lokasi hanya daerah induk dan kecamatannya belum jelas, jangan pilih recommended.',
    'Keputusan: recommended bila cocok kuat; review bila menjanjikan tetapi ada ketidakpastian penting; rejected bila jelas tidak cocok.',
    `Syarat angka lokal juga berlaku: skor di bawah min_score=${criteria.min_score} tidak akan direkomendasikan.`,
    'Jangan menghitung skor dari jumlah kemunculan kata. Jelaskan penilaian secara bermakna.',
    'Jangan pernah menyalin kontak pribadi atau mengarang fakta profil.',
    '',
    'Skema keluaran:',
    EVALUATION_SCHEMA,
    '',
    `KRITERIA_PENGGUNA:\n${JSON.stringify(criteria, null, 2)}`,
    '',
    `PROFIL_KARIER:\n${JSON.stringify(profile, null, 2)}`,
    '',
    `RENCANA_PENCARIAN:\n${JSON.stringify(plan, null, 2)}`,
    '',
    `LOWONGAN:\n${JSON.stringify(job, null, 2)}`,
  ].join('\n')
}

function streamFailureText(reason) {
  const failure = reason?.failure
  if (!failure) return 'stream berhenti tanpa alasan'
  return [failure.code, failure.message].filter(Boolean).join(': ').slice(0, 600)
}

/**
 * Build a service over DSH's model-call service. It is safe to keep when the
 * service is unavailable: describe() reports why, and non-login runs fail
 * closed instead of silently falling back to the old keyword scorer.
 */
export function createAiService(ctx) {
  const llm = ctx?.get?.('llm')
  const defaults = ctx?.get?.('agentDefaultModel')
  const hasLlm = Boolean(llm && typeof llm.stream === 'function')
  const hasDefaults = Boolean(defaults && typeof defaults.currentSelection === 'function')

  function currentSelection() {
    if (!hasLlm) throw new AiServiceError('AI_UNAVAILABLE', 'Layanan model DeepSeek Harness tidak tersedia.')
    if (!hasDefaults) throw new AiServiceError('AI_UNAVAILABLE', 'Pilihan model bawaan DeepSeek Harness tidak tersedia.')
    const selection = defaults.currentSelection()
    if (!selection || !text(selection.provider) || !text(selection.model)) {
      throw new AiServiceError('AI_UNAVAILABLE', 'Model bawaan belum dipilih. Pilih model di pengaturan DeepSeek Harness lalu ulangi.')
    }
    return { provider: text(selection.provider), model: text(selection.model), reasoningEffort: selection.reasoningEffort }
  }

  function describe() {
    try {
      const selection = currentSelection()
      return { available: true, provider: selection.provider, model: selection.model }
    } catch (error) {
      return { available: false, reason: error.message }
    }
  }

  async function lowReasoningEffort(selection, signal) {
    try {
      if (typeof llm.resolveModelInfo !== 'function') return undefined
      const info = await llm.resolveModelInfo(selection.provider, selection.model, signal)
      const efforts = Array.isArray(info?.reasoning?.efforts) ? info.reasoning.efforts : []
      for (const wanted of ['low', 'minimal', 'medium']) {
        if (efforts.some(item => String(item?.id ?? '') === wanted)) return wanted
      }
    } catch {
      // An adapter may omit model metadata. Omitting the effort is the safest fallback.
    }
    return undefined
  }

  async function requestJson({ purpose, user, validate, maxTokens, signal, logger }) {
    const selection = currentSelection()
    const reasoningEffort = await lowReasoningEffort(selection, signal)
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let output = ''
      let failure = null
      let finishKind = 'tidak ada finish'
      let blockText = ''
      let reasoningChars = 0
      try {
        const stream = llm.stream({
          provider: selection.provider,
          model: selection.model,
          ...(reasoningEffort ? { reasoningEffort } : {}),
          system: systemPrompt(),
          messages: [{ role: 'user', content: [{ type: 'text', text: attempt === 0 ? user : `${user}\n\nBalasan sebelumnya tidak lolos validasi (${lastError?.message ?? 'format salah'}). Kembalikan HANYA JSON yang sesuai skema.` }] }],
          temperature: 0.1,
          maxTokens,
          signal,
        })
        for await (const chunk of stream) {
          if (chunk?.type === 'text-delta') output += chunk.text ?? ''
          else if (chunk?.type === 'reasoning-delta') reasoningChars += String(chunk.text ?? '').length
          else if (chunk?.type === 'block-end' && chunk.block?.type === 'text') blockText += chunk.block.text ?? ''
          else if (chunk?.type === 'finish') {
            finishKind = chunk.reason?.kind ?? 'tanpa alasan'
            if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') failure = chunk.reason
          }
        }
      } catch (error) {
        if (signal?.aborted) throw error
        lastError = new AiServiceError('AI_CALL_FAILED', `Panggilan model gagal: ${error?.message ?? error}`)
        logger?.warn?.(`[jagalamar] ${lastError.message}`)
        continue
      }
      if (failure) {
        lastError = new AiServiceError('AI_CALL_FAILED', `Panggilan model gagal: ${streamFailureText(failure)}`)
        logger?.warn?.(`[jagalamar] ${lastError.message}`)
        continue
      }
      if (!output && blockText) output = blockText
      if (!output.trim()) {
        lastError = new AiServiceError(
          'AI_EMPTY_RESPONSE',
          `Model tidak mengembalikan teks (finish=${finishKind}, reasoning=${reasoningChars} karakter, maxTokens=${maxTokens}).`,
        )
        logger?.warn?.(`[jagalamar] ${lastError.message}`)
        continue
      }
      try {
        const result = validate(parseJsonObject(output))
        logger?.info?.(`[jagalamar] AI ${purpose} selesai (${selection.provider}/${selection.model})`)
        return result
      } catch (error) {
        lastError = error instanceof AiServiceError
          ? error
          : new AiServiceError('AI_INVALID_JSON', `Keluaran model tidak dapat dipakai: ${error?.message ?? error}`)
        logger?.warn?.(`[jagalamar] ${lastError.message}`)
      }
    }
    throw lastError ?? new AiServiceError('AI_CALL_FAILED', 'Panggilan model gagal.')
  }

  return {
    available: hasLlm && hasDefaults,
    describe,
    async planSearch({ criteria = {}, profile = {}, signal, logger, maxTokens = 5000 } = {}) {
      return requestJson({
        purpose: 'perencanaan pencarian',
        user: searchPlanRequest(criteria, profile),
        validate: validateSearchPlan,
        maxTokens,
        signal,
        logger,
      })
    },
    async rankCards({ criteria = {}, profile = {}, plan, cards = [], signal, logger, maxTokens = 8000 } = {}) {
      const cleanCards = cards.map(cardForPrompt)
      if (!cleanCards.length) return []
      const all = new Map()
      for (let start = 0; start < cleanCards.length; start += CARD_BATCH_SIZE) {
        const batch = cleanCards.slice(start, start + CARD_BATCH_SIZE)
        const ids = batch.map(card => card.job_id)
        const result = await requestJson({
          purpose: `triase kartu ${start + 1}-${start + batch.length}`,
          user: cardPrompt(criteria, profile, plan, batch),
          validate: value => validateCardRanking(value, ids),
          maxTokens,
          signal,
          logger,
        })
        for (const row of result) all.set(row.job_id, row)
      }
      return cleanCards.map(card => all.get(card.job_id) ?? {
        job_id: card.job_id,
        score: 0,
        shortlist: false,
        reason: 'Tidak ada penilaian AI.',
      })
    },
    async evaluateJob({ criteria = {}, profile = {}, plan, job, signal, logger, maxTokens = 6000 } = {}) {
      return requestJson({
        purpose: 'penilaian deskripsi lowongan',
        user: evaluationPrompt(criteria, profile, plan, jobForPrompt(job)),
        validate: validateEvaluation,
        maxTokens,
        signal,
        logger,
      })
    },
  }
}

function readJsonBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', chunk => {
      size += chunk.length
      if (size > limit) {
        reject(new AiServiceError('AI_BRIDGE_PAYLOAD', 'Payload terlalu besar.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch { reject(new AiServiceError('AI_BRIDGE_PAYLOAD', 'Payload AI tidak dapat dibaca.')) }
    })
    req.on('error', reject)
  })
}

function respond(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

/**
 * Local-only loopback bridge that lets the Python browser engine request AI
 * judgments without holding provider credentials. It authenticates every call
 * with a random token and binds to 127.0.0.1.
 */
export async function startAiBridgeServer({ ai, criteria, profile, plan, signal, logger }) {
  if (!ai || ai.available !== true) throw new AiServiceError('AI_UNAVAILABLE', 'Layanan AI JagaLamar tidak tersedia.')
  const token = randomBytes(24).toString('hex')
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST') return respond(res, 405, { ok: false, error: 'Gunakan POST.' })
      const header = String(req.headers.authorization ?? '')
      if (header !== `Bearer ${token}`) return respond(res, 401, { ok: false, error: 'Token salah.' })
      const body = await readJsonBody(req)
      if (req.url === '/rank-cards') {
        const results = await ai.rankCards({ criteria, profile, plan, cards: body.cards ?? [], signal, logger })
        return respond(res, 200, { ok: true, results })
      }
      if (req.url === '/evaluate') {
        const result = await ai.evaluateJob({ criteria, profile, plan, job: body.job ?? {}, signal, logger })
        return respond(res, 200, { ok: true, result })
      }
      return respond(res, 404, { ok: false, error: 'Endpoint AI tidak dikenal.' })
    } catch (error) {
      logger?.warn?.(`[jagalamar] AI bridge error: ${error?.message ?? error}`)
      const status = error instanceof AiServiceError && error.code === 'AI_BRIDGE_PAYLOAD' ? 400 : 502
      return respond(res, status, { ok: false, error: { code: error?.code ?? 'AI_BRIDGE_FAILED', message: error?.message ?? 'Permintaan AI gagal.' } })
    }
  })
  server.requestTimeout = 0
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  let closed = false
  return {
    url: `http://127.0.0.1:${port}`,
    token,
    async close() {
      if (closed) return
      closed = true
      const done = new Promise(resolve => server.close(() => resolve()))
      server.closeAllConnections?.()
      await done
    },
  }
}

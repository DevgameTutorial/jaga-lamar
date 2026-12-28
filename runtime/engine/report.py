"""Laporan harian JagaLamar: Markdown, Excel, dan Word.

Data pemeriksaan diambil dari ``runs/<run_id>.json``; lamaran terkirim dari
``applied-log.csv`` lalu dilengkapi ``details/<job_id>.json``. Semua lokasi data
dibaca dari environment runtime plugin.

Perintah:
    python report.py                    # laporan hari ini
    python report.py --date YYYY-MM-DD  # laporan tanggal tertentu
    python report.py --all              # semua lamaran ever
    python report.py --date YYYY-MM-DD --refresh
"""

import argparse
import csv
import json
import math
import re
import sys
import traceback
from datetime import datetime

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

if __package__:
    from . import engine_control, runtime_paths
else:
    import engine_control
    import runtime_paths

try:
    DATA_DIR = runtime_paths.data_dir()
except runtime_paths.RuntimeConfigError as exc:
    raise RuntimeError(str(exc)) from exc
LOG_CSV = DATA_DIR / "applied-log.csv"
REPORTS_DIR = DATA_DIR / "reports"
DETAILS_DIR = DATA_DIR / "details"
RUNS_DIR = DATA_DIR / "runs"
BASE = "https://id.jobstreet.com"
RUN_RECORD_KIND = "jagalamar_run"

MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
DECISION_LABELS = {
    "recommended": "Direkomendasikan",
    "review": "Perlu ditinjau",
    "rejected": "Tidak memenuhi syarat",
    "unknown": "Belum ada keputusan",
}
DECISION_ORDER = ("recommended", "review", "rejected")
EVAL_STATUS_LABELS = {
    "preview": "Pratinjau, tidak dikirim",
    "pending": "Belum diproses",
    "sent": "Terkirim",
    "dry-run": "Uji formulir, berhenti di tinjauan",
    "skipped": "Dilewati",
    "failed": "Gagal",
}
RUN_STATUS_LABELS = {
    "completed": "Selesai",
    "failed": "Gagal",
    "paused": "Dijeda di tengah proses",
}
SKIP_REASON_LABELS = {
    "sudah-dilamar": "Judul dan perusahaan sudah pernah dilamar",
    "perusahaan": "Perusahaan sudah pernah dilamar",
    "luar-area": "Lokasi di luar area yang diterima",
    "judul-diblokir": "Judul mengandung istilah yang diblokir",
    "kedaluwarsa": "Lowongan berumur 30 hari atau lebih",
    "kartu-ditolak": "Ditolak oleh daftar blokir atau batas gaji di kartu",
    "anonim": "Pengiklan anonim dikecualikan",
    "ai-card-skip": "Tidak diprioritaskan AI setelah membaca judul/kartu",
}

# ---------------------------------------------------------------- util
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
MAX_CELL = 32000


def safe_text(value):
    if value is None:
        return ""
    s = str(value).replace("\r\n", "\n").replace("\r", "\n")
    s = CONTROL.sub("", s)
    if len(s) > MAX_CELL:
        s = s[:MAX_CELL] + "\n... (dipotong)"
    return s


def norm_ws(s):
    return re.sub(r"[ \t]+", " ", s or "").strip()


def load_log():
    if not LOG_CSV.exists():
        return []
    with LOG_CSV.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def sent_rows(date_str=None, include_all=False):
    rows = [r for r in load_log() if r.get("status") == "sent"]
    if include_all:
        return rows
    if not date_str:
        date_str = datetime.now().strftime("%Y-%m-%d")
    return [r for r in rows if str(r.get("ts", "")).startswith(date_str)]


def load_detail(job_id):
    p = DETAILS_DIR / f"{job_id}.json"
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


# ---------------------------------------------------------------- run records
def load_run_records(date_str=None, include_all=False):
    """Baca ringkasan sesi yang ditulis mesin ke ``runs/<run_id>.json``."""
    if not RUNS_DIR.exists():
        return []
    records = []
    for path in sorted(RUNS_DIR.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(data, dict) or data.get("kind") != RUN_RECORD_KIND:
            continue
        data = _normalize_run_record(data)
        if data is None:
            continue
        run_date = str(data.get("date") or str(data.get("started_at", ""))[:10])
        if date_str and not include_all and run_date != date_str:
            continue
        data["_path"] = str(path)
        records.append(data)
    records.sort(key=lambda item: (str(item.get("started_at", "")), str(item.get("run_id", ""))))
    return records


def _string_list(value):
    if isinstance(value, str):
        return [safe_text(value)] if value.strip() else []
    if not isinstance(value, (list, tuple)):
        return []
    return [safe_text(item) for item in value if isinstance(item, (str, int, float)) and str(item).strip()]


def _normalize_run_record(data):
    """Bersihkan catatan sesi agar data rusak tidak menjatuhkan pembuat laporan."""
    if not isinstance(data, dict):
        return None
    clean = {}
    for key in ("run_id", "mode", "date", "started_at", "finished_at", "status", "error"):
        clean[key] = safe_text(data.get(key, ""))
    clean["error"] = clean["error"].strip()
    for key in ("paused",):
        clean[key] = bool(data.get(key, False))
    for key in ("counts", "card_skips"):
        source = data.get(key)
        clean[key] = (
            {str(k): _num(v) for k, v in source.items()}
            if isinstance(source, dict) else {}
        )
    criteria = data.get("criteria") if isinstance(data.get("criteria"), dict) else {}
    clean["criteria"] = {
        "keywords": _string_list(criteria.get("keywords")),
        "areas": _string_list(criteria.get("areas")),
        "area_search_centers": _string_list(criteria.get("area_search_centers")),
        "expected_salary": _num(criteria.get("expected_salary")),
        "min_score": _num(criteria.get("min_score")),
        "min_listed_salary": _num(criteria.get("min_listed_salary")),
        "max_per_day": _num(criteria.get("max_per_day")),
        "min_per_day": _num(criteria.get("min_per_day")),
        "max_candidates": _num(criteria.get("max_candidates")),
        "max_search_pages": _num(criteria.get("max_search_pages")),
    }
    clean["outside_area_samples"] = _string_list(data.get("outside_area_samples"))[:20]
    raw_counts = data.get("outside_area_counts") if isinstance(data.get("outside_area_counts"), dict) else {}
    clean["outside_area_counts"] = {
        safe_text(location): _num(count)
        for location, count in raw_counts.items()
        if safe_text(location) and _num(count) > 0
    }
    clean["duration_seconds"] = data.get("duration_seconds", 0) if isinstance(data.get("duration_seconds"), (int, float)) else 0
    evaluations = []
    raw_evals = data.get("evaluations") if isinstance(data.get("evaluations"), list) else []
    for raw in raw_evals:
        if not isinstance(raw, dict):
            continue
        ev = {}
        for key in ("job_id", "title", "company", "location", "salary", "work_type",
                    "classification", "source", "evaluator", "decision", "label", "why", "note",
                    "status", "status_note", "variant", "answers"):
            ev[key] = safe_text(raw.get(key, ""))
        ev["score"] = _num(raw.get("score"))
        ev["discovery_score"] = _num(raw.get("discovery_score"))
        for key in ("reasons", "warnings", "missing", "skill_hits"):
            ev[key] = _string_list(raw.get(key))
        ev["evidence"] = raw.get("evidence") if isinstance(raw.get("evidence"), list) else []
        ev["role_hits"] = raw.get("role_hits") if isinstance(raw.get("role_hits"), dict) else {}
        evaluations.append(ev)
    clean["evaluations"] = evaluations
    return clean


def _num(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _rupiah(value):
    amount = _num(value)
    return f"Rp{amount:,.0f}".replace(",", ".") if amount else "Tidak dibatasi"


def _date_label(date_str):
    try:
        value = datetime.strptime(str(date_str), "%Y-%m-%d")
    except (TypeError, ValueError):
        return str(date_str or "")
    return f"{value.day} {MONTHS_ID[value.month - 1]} {value.year}"


def _time_only(value):
    text = str(value or "")
    return text[11:16] if len(text) >= 16 else (text or "-")


def _run_status(run):
    return RUN_STATUS_LABELS.get(str((run or {}).get("status", "")), str((run or {}).get("status") or "-"))


def _decision_label(value):
    return DECISION_LABELS.get(str(value or "unknown"), str(value or "Belum ada keputusan"))


def summary_counts(run):
    counts = (run or {}).get("counts") or {}
    return [
        ("Kartu dibaca dari hasil pencarian (termasuk duplikat)", _num(counts.get("cards_scanned"))),
        ("Lowongan unik dilihat", _num(counts.get("unique_cards"))),
        ("Halaman detail diperiksa", _num(counts.get("detail_scanned"))),
        ("Direkomendasikan (cocok dengan kriteria)", _num(counts.get("recommended"))),
        ("Perlu ditinjau", _num(counts.get("review"))),
        ("Tidak memenuhi syarat", _num(counts.get("rejected"))),
        ("Lamaran terkirim dari sesi ini", _num(counts.get("sent"))),
        ("Uji formulir (dry-run)", _num(counts.get("dry_run"))),
        ("Gagal", _num(counts.get("failed"))),
        ("Direkomendasikan tetapi dilewati saat proses", _num(counts.get("recommended_skipped"))),
        ("Direkomendasikan tetapi belum diproses", _num(counts.get("pending"))),
    ]


def criteria_rows(run):
    criteria = (run or {}).get("criteria") or {}
    return [
        ("Kata kunci pekerjaan", ", ".join(criteria.get("keywords") or []) or "-"),
        ("Kota awal pencarian", ", ".join(criteria.get("area_search_centers") or []) or "-"),
        ("Lokasi yang diterima", ", ".join(criteria.get("areas") or []) or "-"),
        ("Gaji bulanan yang diharapkan", _rupiah(criteria.get("expected_salary"))),
        ("Gaji minimum yang tercantum", _rupiah(criteria.get("min_listed_salary"))),
        ("Nilai kecocokan minimum", f"{_num(criteria.get('min_score'))}/10"),
        ("Batas maksimal per hari", _num(criteria.get("max_per_day"))),
        ("Target minimum per hari", _num(criteria.get("min_per_day"))),
        ("Maksimal kandidat diperiksa", _num(criteria.get("max_candidates"))),
        ("Halaman maksimum per kata kunci", _num(criteria.get("max_search_pages"))),
    ]


def skipped_card_rows(run):
    run = run or {}
    skips = run.get("card_skips") or {}
    rows = []
    for key, value in skips.items():
        if _num(value):
            rows.append((SKIP_REASON_LABELS.get(key, key), _num(value)))
    dropped = _num((run.get("counts") or {}).get("queue_dropped"))
    if dropped:
        rows.append(("Tidak masuk antrean detail (batas kandidat)", dropped))
    return rows


def outside_location_rows(run, limit=12):
    counts = (run or {}).get("outside_area_counts") or {}
    rows = [(location, _num(value)) for location, value in counts.items() if _num(value)]
    rows.sort(key=lambda item: (-item[1], item[0]))
    return rows[:limit]


def evaluation_groups(run):
    groups = {key: [] for key in DECISION_ORDER}
    for ev in (run or {}).get("evaluations") or []:
        decision = str(ev.get("decision") or "unknown")
        groups.setdefault(decision, []).append(ev)
    return groups


def _eval_status(ev):
    return EVAL_STATUS_LABELS.get(str(ev.get("status") or ""), str(ev.get("status") or "-"))


def _eval_reasons(ev):
    reasons = [str(item).strip() for item in (ev.get("reasons") or []) if str(item).strip()]
    if not reasons:
        fallback = str(ev.get("note") or ev.get("why") or "").strip()
        if fallback:
            reasons = [fallback]
    return reasons


def _eval_warnings(ev):
    return [str(item).strip() for item in (ev.get("warnings") or []) if str(item).strip()]


# ---------------------------------------------------------------- fetch detail
JOB_DETAIL_JS = r"""
() => {
  const clean = s => (s || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const textOf = sel => {
    const e = document.querySelector(sel);
    return e ? clean(e.innerText) : '';
  };
  const body = clean(document.body.innerText || '');
  const lines = body.split('\n').map(x => x.trim()).filter(Boolean);
  const posted = lines.find(x => /^Diposting\s/i.test(x)) || '';
  let questions = [];
  const qm = body.match(/Pertanyaan dari perusahaan\s*\n\s*Lamaran kamu akan mencakup pertanyaan-pertanyaan berikut:\s*\n([\s\S]*?)\n\s*Profil perusahaan/);
  if (qm) {
    questions = qm[1].split('\n').map(x => x.trim()).filter(Boolean);
  }
  return {
    title: textOf('[data-automation="job-detail-title"]'),
    company: textOf('[data-automation="advertiser-name"]'),
    location: textOf('[data-automation="job-detail-location"]'),
    salary: textOf('[data-automation="job-detail-salary"]'),
    work_type: textOf('[data-automation="job-detail-work-type"]'),
    classification: textOf('[data-automation="job-detail-classifications"]'),
    description: textOf('[data-automation="jobAdDetails"]'),
    questions: questions,
    company_profile: textOf('[data-automation="company-profile"]'),
    posted: posted
  };
}
"""


def work_arrangement(location):
    m = re.findall(r"\(([^)]+)\)", location or "")
    return m[-1].strip() if m else "Tidak disebutkan"


def fetch_detail(page, job_id):
    page.goto(f"{BASE}/id/job/{job_id}", wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(3500)
    try:
        page.wait_for_selector('[data-automation="job-detail-title"]', timeout=15000)
    except Exception:
        pass
    d = page.evaluate(JOB_DETAIL_JS)
    d["job_id"] = str(job_id)
    d["url"] = f"{BASE}/id/job/{job_id}"
    d["work_arrangement"] = work_arrangement(d.get("location", ""))
    d["fetched_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    return d


def ensure_details(rows, refresh=False):
    """Pastikan details/<job_id>.json ada untuk semua baris. Tidak pernah submit."""
    need = []
    seen = set()
    for r in rows:
        jid = str(r.get("job_id", ""))
        if not jid or jid in seen:
            continue
        seen.add(jid)
        p = DETAILS_DIR / f"{jid}.json"
        if refresh or not p.exists():
            need.append(jid)
    if not need:
        return

    engine_control.raise_if_paused()
    from playwright.sync_api import sync_playwright
    if __package__:
        from . import bot
    else:
        import bot

    DETAILS_DIR.mkdir(exist_ok=True)
    print(f"mengambil detail {len(need)} lowongan...", flush=True)
    with sync_playwright() as p:
        ctx = bot.launch(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            bot.ensure_login(page)
            for jid in need:
                engine_control.raise_if_paused()
                try:
                    d = fetch_detail(page, jid)
                    if not d.get("title"):
                        raise RuntimeError("halaman detail tidak terbaca atau lowongan sudah tutup")
                    (DETAILS_DIR / f"{jid}.json").write_text(
                        json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
                    print(f"  detail tersimpan: {jid} | {d['title']} | {d['company']}", flush=True)
                except Exception as exc:
                    print(f"  gagal ambil detail {jid}: {exc}", flush=True)
                page.wait_for_timeout(1200)
        finally:
            try:
                ctx.close()
            except Exception:
                pass


# ---------------------------------------------------------------- prepare rows
def enrich(row):
    d = load_detail(row.get("job_id", ""))
    title = d.get("title") or row.get("title", "")
    company = d.get("company") or row.get("company", "")
    location = d.get("location") or row.get("location", "")
    salary = d.get("salary") or row.get("salary", "")
    desc = d.get("description", "")
    questions = d.get("questions") or []
    qtext = "\n".join(f"{i}. {q}" for i, q in enumerate(questions, 1)) if questions else ""
    return {
        "row": row,
        "detail": d,
        "title": safe_text(title),
        "company": safe_text(company),
        "location": safe_text(location),
        "salary": safe_text(salary) or "Tidak dicantumkan",
        "work_type": safe_text(d.get("work_type") or "") or "Tidak dicantumkan",
        "classification": safe_text(d.get("classification") or "") or "Tidak dicantumkan",
        "work_arrangement": safe_text(d.get("work_arrangement") or work_arrangement(location)),
        "description": safe_text(desc),
        "questions": safe_text(qtext),
        "answers": safe_text(row.get("answers", "")),
        "company_profile": safe_text(d.get("company_profile") or ""),
        "posted": safe_text(d.get("posted") or ""),
        "ts": safe_text(row.get("ts", "")),
        "score": safe_text(row.get("score", "")),
        "why": safe_text(row.get("why", "")),
        "source": safe_text(row.get("source", "")),
        "variant": safe_text(row.get("variant", "")),
        "job_id": str(row.get("job_id", "")),
        "url": f"{BASE}/id/job/{row.get('job_id', '')}",
        "detail_error": "" if desc else "Detail lowongan tidak tersedia (halaman tidak bisa dibaca atau lowongan sudah ditutup).",
        "status": safe_text(row.get("status", "")),
        "note": safe_text(row.get("note", "")),
        "decision": "",
        "decision_label": "",
        "fit_reasons": [],
        "fit_warnings": [],
        "fit_missing": [],
    }


def attach_evaluations(items, runs):
    """Tempelkan keputusan penilai terbaru ke baris lamaran terkirim."""
    by_job = {}
    for run in runs or []:
        for ev in run.get("evaluations") or []:
            job_id = str(ev.get("job_id") or "")
            if job_id:
                current = by_job.get(job_id)
                if current is None or current.get("status") != "sent":
                    by_job[job_id] = ev
    for item in items:
        ev = by_job.get(str(item.get("job_id") or ""))
        if not ev:
            continue
        item["decision"] = str(ev.get("decision") or "")
        item["decision_label"] = _decision_label(item["decision"])
        item["fit_reasons"] = [safe_text(x) for x in _eval_reasons(ev)]
        item["fit_warnings"] = [safe_text(x) for x in _eval_warnings(ev)]
        item["fit_missing"] = [safe_text(x) for x in (ev.get("missing") or []) if str(x).strip()]
    return items


def _md_one_line(value):
    return safe_text(value).replace("\n", " ").replace("|", "\\|").strip()


def _md_table(headers, rows):
    lines = [
        "| " + " | ".join(str(item) for item in headers) + " |",
        "|" + "|".join("---" for _ in headers) + "|",
    ]
    for row in rows:
        cells = [_md_one_line(cell) or "-" for cell in row]
        lines.append("| " + " | ".join(cells) + " |")
    return lines


def _candidate_markdown(ev, number):
    title = _md_one_line(ev.get("title")) or "(judul tidak tersedia)"
    company = _md_one_line(ev.get("company")) or "(perusahaan tidak tersedia)"
    lines = [f"#### {number}. {title} - {company}", ""]
    lines.append(
        f"- **Keputusan:** {_decision_label(ev.get('decision'))} "
        f"(skor {_num(ev.get('score'))}/10). Status: {_eval_status(ev)}."
    )
    if ev.get("job_id"):
        lines.append(f"- **ID lowongan:** {ev.get('job_id')}")
    lines.append(f"- **Lokasi:** {_md_one_line(ev.get('location')) or 'Tidak dicantumkan'}")
    lines.append(f"- **Gaji:** {_md_one_line(ev.get('salary')) or 'Tidak dicantumkan'}")
    reasons = _eval_reasons(ev)
    if reasons:
        lines.append("- **Alasan:**")
        for reason in reasons:
            lines.append(f"  - {_md_one_line(reason)}")
    warnings = _eval_warnings(ev)
    if warnings:
        lines.append("- **Peringatan:**")
        for warning in warnings:
            lines.append(f"  - {_md_one_line(warning)}")
    missing = [str(item).strip() for item in (ev.get("missing") or []) if str(item).strip()]
    if missing:
        lines.append(f"- **Data yang belum diketahui:** {', '.join(missing)}")
    lines.append("")
    return lines


def _sent_markdown(it, number):
    lines = [f"### {number}. {it['title']} - {it['company']}", ""]
    pairs = [
        ("Posisi", it["title"]),
        ("Perusahaan", it["company"]),
        ("Lokasi", it["location"]),
        ("Gaji", it["salary"]),
        ("Tipe pekerjaan", it["work_type"]),
        ("Klasifikasi", it["classification"]),
        ("Pengaturan kerja", it["work_arrangement"]),
        ("Diposting", it["posted"] or "Tidak disebutkan"),
        ("Tanggal lamaran", it["ts"]),
        ("Varian surat", it["variant"] or "-"),
        ("Sumber lowongan", it["source"] or "-"),
    ]
    for label, value in pairs:
        lines.append(f"- **{label}:** {_md_one_line(value) or '-'}")
    if it.get("decision_label"):
        lines.append(f"- **Keputusan seleksi:** {it['decision_label']} (skor {it['score'] or '-'}/10)")
    reasons = it.get("fit_reasons") or []
    if reasons:
        lines.append("- **Alasan seleksi:**")
        for reason in reasons:
            lines.append(f"  - {_md_one_line(reason)}")
    elif it.get("why"):
        lines.append(f"- **Alasan seleksi:** {_md_one_line(it['why'])}")
    warnings = it.get("fit_warnings") or []
    if warnings:
        lines.append("- **Peringatan:**")
        for warning in warnings:
            lines.append(f"  - {_md_one_line(warning)}")
    lines.append(f"- **Tautan:** [Lihat lowongan di JobStreet]({it['url']})")
    if it.get("note"):
        lines.append(f"- **Catatan proses:** {_md_one_line(it['note'])}")
    lines.append("")
    lines += ["#### Deskripsi dan persyaratan", "", it["description"] or it["detail_error"] or "-", ""]
    lines += ["#### Pertanyaan perusahaan", ""]
    lines += [it["questions"] or "Tidak ada pertanyaan dari perusahaan.", ""]
    lines += ["#### Jawaban bot", ""]
    lines += [it["answers"] or "Belum ada jawaban tercatat.", ""]
    lines += ["#### Profil perusahaan", ""]
    lines += [it["company_profile"] or "Profil perusahaan tidak tersedia di halaman lowongan.", ""]
    return lines


def build_markdown(date_str, items, runs, include_all=False):
    """Bangun laporan Markdown lengkap untuk sesi terakhir dan lamaran terkirim."""
    latest = runs[-1] if runs else None
    label = f"hingga {_date_label(datetime.now().strftime('%Y-%m-%d'))}" if include_all else _date_label(date_str)
    now = datetime.now()
    lines = [
        f"# Laporan JagaLamar - {label}",
        "",
        f"Diperbarui {_date_label(now.strftime('%Y-%m-%d'))} pukul {now:%H:%M} WIB.",
        "",
        "Dokumen ini menggabungkan ringkasan pemeriksaan lowongan dengan bukti lamaran yang berhasil dikirim.",
        "",
        "## Ringkasan",
        "",
        f"- **Lamaran terkirim dalam laporan ini:** {len(items)}",
        f"- **Sesi pemeriksaan tercatat:** {len(runs)}",
    ]
    if latest:
        lines.append(
            f"- **Sesi terakhir:** {latest.get('mode', '-')} pukul {_time_only(latest.get('started_at'))}, "
            f"status {_run_status(latest)}."
        )
    else:
        lines.append("- **Sesi terakhir:** belum ada catatan sesi untuk tanggal ini.")
    lines.append("")
    if latest:
        lines += [f"### Rincian sesi terakhir ({latest.get('mode', '-')} pukul {_time_only(latest.get('started_at'))})", ""]
        lines += _md_table(["Tahap", "Jumlah"], summary_counts(latest))
        lines += ["", "## Kriteria yang dipakai", ""]
        lines += _md_table(["Kriteria", "Nilai"], criteria_rows(latest))
        skip_rows = skipped_card_rows(latest)
        if skip_rows:
            lines += ["", "## Alasan lowongan dilewati sebelum detail", ""]
            lines += _md_table(["Alasan", "Jumlah"], skip_rows)
        outside_rows = outside_location_rows(latest)
        if outside_rows:
            lines += ["", "## Lokasi kartu di luar area", ""]
            lines += _md_table(["Lokasi pada kartu", "Jumlah"], outside_rows)
        samples = [str(x) for x in latest.get("outside_area_samples") or [] if str(x).strip()]
        if samples and not outside_rows:
            lines += ["", "Contoh lokasi kartu yang ditolak karena di luar area: " + "; ".join(samples) + "."]
        lines += ["", "## Hasil evaluasi kandidat", ""]
        groups = evaluation_groups(latest)
        shown_any = False
        for decision in DECISION_ORDER:
            group = groups.get(decision) or []
            if not group:
                continue
            shown_any = True
            if decision == "rejected":
                ordered = group
            else:
                ordered = sorted(group, key=lambda item: -_num(item.get("score")))
            lines += [f"### {_decision_label(decision)} ({len(group)})", ""]
            for index, ev in enumerate(ordered, 1):
                lines += _candidate_markdown(ev, index)
        if not shown_any:
            lines.append("Tidak ada kandidat yang mencapai tahap evaluasi detail pada sesi ini.")
    else:
        lines.append("Belum ada catatan pemeriksaan lowongan untuk tanggal ini. Bagian di bawah hanya memuat lamaran terkirim yang tercatat di log lokal.")

    if runs:
        lines += ["", "## Aktivitas sesi", ""]
        rows = []
        for run in runs:
            counts = run.get("counts") or {}
            rows.append([
                _time_only(run.get("started_at")),
                run.get("mode", "-"),
                _run_status(run),
                _num(counts.get("unique_cards")),
                _num(counts.get("detail_scanned")),
                _num(counts.get("recommended")),
                _num(counts.get("review")),
                _num(counts.get("rejected")),
                _num(counts.get("sent")),
                _num(counts.get("dry_run")),
                _num(counts.get("failed")),
            ])
        lines += _md_table(
            ["Waktu", "Mode", "Status", "Kartu unik", "Detail", "Direkomendasikan", "Tinjau", "Ditolak", "Terkirim", "Uji", "Gagal"],
            rows,
        )

    lines += ["", f"## Lowongan yang berhasil dilamar ({len(items)})", ""]
    if items:
        for index, item in enumerate(items, 1):
            lines += _sent_markdown(item, index)
    else:
        lines.append("Belum ada lamaran berstatus terkirim pada cakupan laporan ini.")

    issues = []
    for run in runs:
        if run.get("paused"):
            issues.append(f"Sesi {run.get('mode', '-')} pukul {_time_only(run.get('started_at'))} dijeda di tengah proses.")
        if run.get("error"):
            issues.append(
                f"### Gagal jalan - {run.get('mode', '-')} pukul {_time_only(run.get('started_at'))}\n\n"
                f"```\n{safe_text(run.get('error')).strip()[:1500]}\n```"
            )
    if issues:
        lines += ["", "## Kendala sesi", ""]
        for issue in issues:
            lines += [issue, ""]

    lines += [
        "",
        "## Catatan",
        "",
        "- Lowongan unik adalah lowongan yang berbeda berdasarkan ID lowongan pada sesi tersebut; duplikat dari beberapa kata kunci tidak dihitung dua kali.",
        "- Kandidat yang tidak masuk antrean detail karena batas kandidat belum dinilai. Laporan tidak mengklaim seluruh lowongan di pasar.",
        "- Skor 0-10 adalah ukuran bukti kecocokan teks, bukan peluang diterima kerja atau jaminan lolos seleksi.",
        "- Laporan Markdown diperbarui setiap kali mesin menjalankan preview, dry-run, atau apply.",
        "",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------- ringkasan
SUMMARY_NEAR_MISS_FLOOR = 3
SUMMARY_NEAR_MISS_LIMIT = 8
SUMMARY_STATUS_LABELS = {
    "sent": "Terkirim",
    "failed": "Gagal",
    "skipped": "Dilewati",
    "pending": "Belum diproses",
    "preview": "Pratinjau",
    "dry-run": "Uji formulir",
}
RUN_MODE_LABELS = {
    "preview": "Hanya mencari",
    "dry_run": "Minta tinjauan",
    "apply": "Langsung apply",
}


def job_url(job_id):
    value = safe_text(job_id).strip()
    return f"{BASE}/id/job/{value}" if value else ""


def _summary_reason(ev):
    """Alasan singkat untuk laporan yang dibaca pengguna."""
    reasons = [safe_text(item).strip() for item in _eval_reasons(ev) if str(item).strip()]
    if not reasons:
        return "Alasan tidak dicatat."
    chosen = None
    for reason in reasons:
        if reason.startswith("Deskripsi tidak menyebut kata kunci peran"):
            continue
        chosen = re.sub(r"\s+", " ", reason).strip()
        if chosen:
            break
    if not chosen:
        chosen = re.sub(r"\s+", " ", reasons[0]).strip()
    if (chosen.startswith("Deskripsi menyebut") or chosen.startswith("Judul memuat")) and ': "' in chosen:
        chosen = chosen.split(': "', 1)[0]
    chosen = chosen.split(" Diperlukan sedikitnya", 1)[0].strip()
    if len(chosen) > 180:
        chosen = chosen[:177].rsplit(" ", 1)[0].rstrip(",.;") + "…"
    return chosen or "Alasan tidak dicatat."


def _summary_item(ev, decision_key, *, status=None, run_id="", mode=""):
    job_id = safe_text(ev.get("job_id")).strip()
    raw_status = safe_text(status if status is not None else ev.get("status")).strip()
    url = safe_text(ev.get("url")).strip() or job_url(job_id)
    score = _num(ev.get("score"))
    missing = ev.get("missing") if isinstance(ev.get("missing"), list) else []
    return {
        "job_id": job_id,
        "title": _md_one_line(ev.get("title")) or "(judul tidak tersedia)",
        "company": _md_one_line(ev.get("company")) or "(perusahaan tidak tersedia)",
        "salary": _md_one_line(ev.get("salary")) or "Tidak dicantumkan",
        "score": score,
        "score_display": f"{score}/10",
        "decision": decision_key,
        "status": raw_status,
        "status_label": SUMMARY_STATUS_LABELS.get(raw_status, raw_status or "-"),
        "reason": _summary_reason(ev),
        "url": url,
        "run_id": safe_text(run_id),
        "mode": safe_text(mode),
        "why": safe_text(ev.get("why")),
        "evaluator": safe_text(ev.get("evaluator")),
        "missing": [safe_text(item) for item in missing if safe_text(item)],
    }


def _summary_item_from_sent(item, *, run_id="", mode=""):
    synthetic = {
        "job_id": item.get("job_id", ""),
        "title": item.get("title", ""),
        "company": item.get("company", ""),
        "salary": item.get("salary", ""),
        "score": item.get("score", 0),
        "reasons": item.get("fit_reasons") or [item.get("why") or "Lamaran terkirim."],
        "status": "sent",
        "url": item.get("url", ""),
    }
    return _summary_item(synthetic, "recommended", status="sent", run_id=run_id, mode=mode)


def build_report_summary(date_str, items, runs, include_all=False):
    """Ringkasan berurutan untuk pengguna: lolos, tinjau, lalu nyaris lolos."""
    latest = runs[-1] if runs else None
    # Ringkasan harian menggabungkan evaluasi semua sesi hari itu. Evaluasi
    # terbaru per lowongan menang, sehingga item tinjauan dari sesi pagi tetap
    # terlihat setelah sesi apply sore hanya memproses antrean.
    eval_runs = [latest] if include_all and latest else list(runs)
    merged = {}
    order = []
    for run in eval_runs:
        run_id = safe_text(run.get("run_id"))
        run_mode = safe_text(run.get("mode"))
        for ev in run.get("evaluations") or []:
            if not isinstance(ev, dict):
                continue
            job_id = safe_text(ev.get("job_id")).strip()
            if not job_id:
                continue
            if job_id not in merged:
                order.append(job_id)
            merged[job_id] = (ev, run_id, run_mode)
    evaluations = [merged[job_id] for job_id in order]
    min_score = _num(((latest or {}).get("criteria") or {}).get("min_score"))
    near_miss_threshold = min(10, max(SUMMARY_NEAR_MISS_FLOOR, min_score))
    sent_ids = {str(item.get("job_id") or "") for item in items}

    recommended = []
    review_items = []
    rejected_high = []
    rejected_count = 0
    for ev, ev_run_id, ev_mode in evaluations:
        job_id = str(ev.get("job_id") or "")
        decision = str(ev.get("decision") or "unknown")
        if job_id in sent_ids:
            if decision == "recommended":
                recommended.append(_summary_item(ev, "recommended", status="sent", run_id=ev_run_id, mode=ev_mode))
            continue
        if decision == "recommended":
            recommended.append(_summary_item(ev, "recommended", status=ev.get("status"), run_id=ev_run_id, mode=ev_mode))
        elif decision == "review":
            review_items.append(_summary_item(ev, "review", run_id=ev_run_id, mode=ev_mode))
        elif decision == "rejected":
            rejected_count += 1
            if _num(ev.get("score")) >= near_miss_threshold:
                rejected_high.append(_summary_item(ev, "rejected", run_id=ev_run_id, mode=ev_mode))

    recommended_ids = {item.get("job_id") for item in recommended if item.get("job_id")}
    for item in items:
        job_id = str(item.get("job_id") or "")
        if job_id and job_id in recommended_ids:
            continue
        recommended.append(_summary_item_from_sent(item))

    status_order = {"sent": 0, "failed": 1, "skipped": 2, "pending": 3, "preview": 4, "dry-run": 5}
    recommended.sort(key=lambda item: (
        status_order.get(item.get("status"), 9),
        -_num(item.get("score")),
        str(item.get("title", "")).lower(),
    ))
    review_items.sort(key=lambda item: (-_num(item.get("score")), str(item.get("title", "")).lower()))
    rejected_high.sort(key=lambda item: (-_num(item.get("score")), str(item.get("title", "")).lower()))
    near_miss_total = len(rejected_high)
    rejected_high = rejected_high[:SUMMARY_NEAR_MISS_LIMIT]

    counts = (latest or {}).get("counts") or {}
    all_counts = [(run or {}).get("counts") or {} for run in eval_runs]
    if len(eval_runs) > 1:
        unique_cards = max([_num(item.get("unique_cards")) for item in all_counts] or [0])
        detail_scanned = len(evaluations)
        failed = sum(_num(item.get("failed")) for item in all_counts)
        pending = sum(_num(item.get("pending")) for item in all_counts)
    else:
        unique_cards = _num(counts.get("unique_cards"))
        detail_scanned = _num(counts.get("detail_scanned"))
        failed = _num(counts.get("failed"))
        pending = _num(counts.get("pending"))
    summary_counts_data = {
        "sent": len(items),
        "recommended": len(recommended),
        "review": len(review_items),
        "rejected": rejected_count if evaluations else _num(counts.get("rejected")),
        "near_miss": near_miss_total,
        "unique_cards": unique_cards,
        "detail_scanned": detail_scanned,
        "failed": failed,
        "pending": pending,
    }
    latest_run = None
    if latest:
        latest_run = {
            "run_id": safe_text(latest.get("run_id")),
            "mode": safe_text(latest.get("mode")),
            "mode_label": RUN_MODE_LABELS.get(str(latest.get("mode")), safe_text(latest.get("mode"))),
            "time": _time_only(latest.get("started_at")),
            "status": safe_text(latest.get("status")),
            "status_label": _run_status(latest),
        }
    now = datetime.now()
    suffix = f"sd-{date_str}" if include_all else date_str
    summary = {
        "date": date_str,
        "date_label": _date_label(date_str),
        "generated_at": now.isoformat(timespec="seconds"),
        "generated_label": f"{_date_label(now.strftime('%Y-%m-%d'))} pukul {now:%H:%M} WIB",
        "latest_run": latest_run,
        "counts": summary_counts_data,
        "min_score": min_score,
        "near_miss_threshold": near_miss_threshold,
        "near_miss_limit": SUMMARY_NEAR_MISS_LIMIT,
        "near_miss_total": near_miss_total,
        "sections": [
            {
                "key": "recommended",
                "title": "Lolos kriteria / terkirim",
                "items": recommended,
                "empty": "Belum ada kandidat yang lolos kriteria atau terkirim.",
            },
            {
                "key": "review",
                "title": "Perlu ditinjau",
                "items": review_items,
                "empty": "Tidak ada kandidat yang perlu ditinjau.",
            },
            {
                "key": "near_miss",
                "title": f"Ditolak berskor cukup tinggi (≥{near_miss_threshold}/10)",
                "items": rejected_high,
                "empty": "Tidak ada kandidat ditolak dengan skor cukup tinggi.",
            },
        ],
        "files": {
            "markdown": f"laporan-lamaran-{suffix}.md" if include_all else f"{date_str}.md",
            "excel": f"laporan-lamaran-{suffix}.xlsx",
            "word": f"laporan-lamaran-{suffix}.docx",
            "detail": f"laporan-lengkap-{suffix}.md",
        },
    }
    summary["markdown"] = build_summary_markdown(summary)
    return summary


def build_summary_markdown(summary):
    """Markdown ringkas yang siap disampaikan setelah proses selesai."""
    counts = summary.get("counts") or {}
    latest = summary.get("latest_run")
    lines = [f"# Laporan JagaLamar - {summary.get('date_label', '')}", ""]
    detail = f"Mode {latest.get('mode_label')} pukul {latest.get('time')}, status {latest.get('status_label')}." if latest else "Belum ada sesi pemeriksaan."
    lines += [
        f"Diperbarui {summary.get('generated_label', '')} · {detail}",
        "",
        f"**{_num(counts.get('sent'))} terkirim** · {_num(counts.get('recommended'))} lolos kriteria · "
        f"{_num(counts.get('review'))} perlu ditinjau · {_num(counts.get('rejected'))} ditolak · "
        f"{_num(counts.get('unique_cards'))} lowongan unik · {_num(counts.get('detail_scanned'))} detail diperiksa",
        "",
    ]
    for section in summary.get("sections") or []:
        items = section.get("items") or []
        lines.append(f"## {section.get('title')} ({len(items)})")
        lines.append("")
        if not items:
            lines.append(section.get("empty") or "Tidak ada kandidat pada kelompok ini.")
            lines.append("")
            continue
        for number, item in enumerate(items, 1):
            title = _md_one_line(item.get("title")) or "(judul tidak tersedia)"
            company = _md_one_line(item.get("company")) or "(perusahaan tidak tersedia)"
            salary = _md_one_line(item.get("salary")) or "Tidak dicantumkan"
            reason = _md_one_line(item.get("reason")) or "Alasan tidak dicatat."
            lines.append(f"{number}. **{title}** - {company}  ")
            lines.append(
                f"   Gaji: {salary} · Skor: {_num(item.get('score'))}/10 · "
                f"Status: {_md_one_line(item.get('status_label')) or '-'}  "
            )
            lines.append(f"   Alasan: {reason}  ")
            if item.get("url"):
                lines.append(f"   [Lihat lowongan]({item.get('url')})")
            lines.append("")
        if section.get("key") == "near_miss" and _num(summary.get("near_miss_total")) > len(items):
            lines.append(f"Masih ada {_num(summary.get('near_miss_total')) - len(items)} kandidat lain di atas ambang skor yang tidak ditampilkan agar laporan tetap ringkas.")
            lines.append("")
    lines += [
        "Buka **JagaLamar → Laporan** untuk membuka laporan Excel atau Word dan melihat rincian lengkap.",
        "",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------- excel
HDR_FILL = PatternFill("solid", fgColor="1F4E79")
HDR_FONT = Font(color="FFFFFF", bold=True, size=10)
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="top", wrap_text=True)
THIN = Side(style="thin", color="C9D3E0")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
ALT_FILL = PatternFill("solid", fgColor="F2F6FB")


def _excel_block(ws, start_row, title, rows):
    ws.cell(row=start_row, column=1, value=title).font = Font(bold=True, size=12, color="1F4E79")
    ws.merge_cells(start_row=start_row, start_column=1, end_row=start_row, end_column=2)
    row = start_row + 1
    for label, value in rows:
        left = ws.cell(row=row, column=1, value=label)
        right = ws.cell(row=row, column=2, value=value)
        left.font = Font(bold=True)
        left.alignment = WRAP
        right.alignment = WRAP
        left.border = BORDER
        right.border = BORDER
        row += 1
    return row + 1


def _build_summary_sheet(wb, date_label, items, runs):
    latest = runs[-1] if runs else None
    ws = wb.active
    ws.title = "Ringkasan"
    ws.column_dimensions["A"].width = 62
    ws.column_dimensions["B"].width = 96
    ws["A1"] = f"Laporan JagaLamar - {date_label}"
    ws["A1"].font = Font(bold=True, size=16, color="1F4E79")
    ws["A2"] = (
        "Dokumen ini menggabungkan jumlah lowongan yang dilihat, hasil seleksi, alasan, "
        "dan detail lamaran yang berhasil terkirim. Gunakan sheet lain untuk data per lowongan."
    )
    ws["A2"].alignment = WRAP
    ws.merge_cells("A2:B2")
    row = 4
    top = [("Lamaran terkirim dalam laporan ini", len(items)), ("Sesi pemeriksaan tercatat", len(runs))]
    if latest:
        top += summary_counts(latest)
    row = _excel_block(ws, row, "Jumlah laporan dan sesi terakhir", top)
    if latest:
        row = _excel_block(ws, row, "Kriteria yang dipakai pada sesi terakhir", criteria_rows(latest))
        skips = skipped_card_rows(latest)
        if skips:
            row = _excel_block(ws, row, "Alasan lowongan dilewati sebelum detail", skips)
        outside_rows = outside_location_rows(latest)
        if outside_rows:
            row = _excel_block(ws, row, "Lokasi kartu di luar area (terbanyak)", outside_rows)
    else:
        ws.cell(row=row, column=1, value="Belum ada catatan sesi pemeriksaan untuk tanggal ini.").font = Font(italic=True)


def _build_activity_sheet(wb, runs):
    ws = wb.create_sheet("Aktivitas Sesi")
    headers = ["Waktu", "Mode", "Status", "Kartu unik", "Detail", "Direkomendasikan",
               "Perlu ditinjau", "Ditolak", "Terkirim", "Uji formulir", "Gagal", "Belum diproses", "Catatan"]
    for col, header in enumerate(headers, 1):
        ws.cell(row=1, column=col, value=header)
    style_header(ws, 1, len(headers))
    set_widths(ws, [20, 11, 24, 11, 10, 16, 14, 10, 10, 12, 10, 15, 50])
    ws.freeze_panes = "A2"
    for row_index, run in enumerate(runs, 2):
        counts = run.get("counts") or {}
        note = ""
        if run.get("paused"):
            note = "Dijeda di tengah proses"
        if run.get("error"):
            note = "Gagal: " + safe_text(run.get("error")).strip().splitlines()[-1][:240]
        values = [
            run.get("started_at", ""), run.get("mode", ""), _run_status(run),
            _num(counts.get("unique_cards")), _num(counts.get("detail_scanned")),
            _num(counts.get("recommended")), _num(counts.get("review")), _num(counts.get("rejected")),
            _num(counts.get("sent")), _num(counts.get("dry_run")), _num(counts.get("failed")),
            _num(counts.get("pending")), note,
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=row_index, column=col, value=value)
            cell.alignment = WRAP
            cell.border = BORDER
            if row_index % 2 == 0:
                cell.fill = ALT_FILL
    return ws


def _build_evaluation_sheet(wb, latest):
    ws = wb.create_sheet("Hasil Evaluasi")
    headers = ["No", "Posisi", "Perusahaan", "Lokasi", "Gaji", "Keputusan", "Skor",
               "Status", "Alasan", "Peringatan", "Data Belum Diketahui", "Tautan", "ID Lowongan", "Sumber"]
    widths = [5, 30, 28, 24, 20, 22, 8, 20, 80, 50, 28, 42, 14, 28]
    ws["A1"] = "Hasil evaluasi kandidat - sesi terakhir"
    ws["A1"].font = Font(bold=True, size=16, color="1F4E79")
    ws.merge_cells("A1:N1")
    for col, header in enumerate(headers, 1):
        ws.cell(row=3, column=col, value=header)
    style_header(ws, 3, len(headers))
    set_widths(ws, widths)
    ws.freeze_panes = "A4"
    evals = (latest or {}).get("evaluations") or []
    ws.auto_filter.ref = f"A3:N{3 + max(1, len(evals))}"
    for row_index, ev in enumerate(evals, 4):
        job_id = str(ev.get("job_id") or "")
        url = f"{BASE}/id/job/{job_id}" if job_id else ""
        reasons = "\n".join(_eval_reasons(ev))
        warnings = "\n".join(_eval_warnings(ev))
        missing = ", ".join(str(x) for x in (ev.get("missing") or []) if str(x).strip())
        values = [
            row_index - 3, ev.get("title", ""), ev.get("company", ""), ev.get("location", ""),
            ev.get("salary", "") or "Tidak dicantumkan", _decision_label(ev.get("decision")),
            _num(ev.get("score")), _eval_status(ev), reasons or "-", warnings or "-", missing or "-",
            url, job_id, ev.get("source", ""),
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=row_index, column=col, value=value)
            cell.alignment = CENTER if col in (1, 6, 7, 8) else WRAP
            cell.border = BORDER
            if row_index % 2 == 0:
                cell.fill = ALT_FILL
        link = ws.cell(row=row_index, column=12)
        if url:
            link.hyperlink = url
            link.font = Font(color="0563C1", underline="single", size=9)
        lines = 1
        for text, width in ((reasons, 80), (warnings, 50)):
            for line in str(text or "").split("\n"):
                lines = max(lines, max(1, math.ceil(len(line) / max(10, width * 1.05))))
        ws.row_dimensions[row_index].height = min(260, max(32, lines * 13 + 8))
    if not evals:
        ws.cell(row=4, column=1, value="Belum ada hasil evaluasi pada sesi terakhir.").font = Font(italic=True)
    return ws


def style_header(ws, row_idx, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row_idx, column=c)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.alignment = CENTER
        cell.border = BORDER


def set_widths(ws, widths):
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w


def build_excel(date_label, items, path, runs=None):
    runs = runs or []
    latest = runs[-1] if runs else None
    wb = Workbook()
    _build_summary_sheet(wb, date_label, items, runs)

    # ---------------- Daftar Lamaran
    ws = wb.create_sheet("Daftar Lamaran")
    ws.title = "Daftar Lamaran"
    ws["A1"] = f"Laporan Lamaran JobStreet - {date_label}"
    ws["A1"].font = Font(bold=True, size=16, color="1F4E79")
    ws.merge_cells("A1:P1")
    ws["A2"] = f"Jumlah lamaran terkirim: {len(items)}"
    ws["A2"].font = Font(bold=True, size=11)
    ws["A3"] = "Sumber: applied-log.csv dan halaman lowongan JobStreet. Isi kolom 'Kamu Suka?' dan 'Catatan Kamu' untuk evaluasi."
    ws["A3"].font = Font(italic=True, size=9, color="555555")
    ws.merge_cells("A3:P3")

    headers = ["No", "Tanggal", "Posisi", "Perusahaan", "Tipe Pekerjaan", "Klasifikasi",
               "Pengaturan Kerja", "Lokasi", "Gaji", "Skor Seleksi", "Alasan Seleksi",
               "Sumber Lowongan", "Varian Surat", "Tautan Lowongan", "Kamu Suka?", "Catatan Kamu"]
    widths = [5, 17, 30, 30, 15, 30, 14, 28, 22, 10, 28, 28, 12, 42, 14, 30]
    hdr_row = 5
    for i, h in enumerate(headers, 1):
        ws.cell(row=hdr_row, column=i, value=h)
    style_header(ws, hdr_row, len(headers))
    set_widths(ws, widths)
    ws.row_dimensions[hdr_row].height = 30
    ws.freeze_panes = f"A{hdr_row + 1}"
    ws.auto_filter.ref = f"A{hdr_row}:{get_column_letter(len(headers))}{hdr_row + max(1, len(items))}"

    for n, it in enumerate(items, 1):
        r = hdr_row + n
        reasons = "\n".join(it.get("fit_reasons") or []) or it["why"]
        vals = [n, it["ts"], it["title"], it["company"], it["work_type"], it["classification"],
                it["work_arrangement"], it["location"], it["salary"], it["score"], reasons,
                it["source"], it["variant"], it["url"], "", ""]
        for c, v in enumerate(vals, 1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.alignment = CENTER if c in (1, 2, 10, 13, 15) else WRAP
            cell.border = BORDER
            if n % 2 == 0:
                cell.fill = ALT_FILL
        link = ws.cell(row=r, column=14)
        link.hyperlink = it["url"]
        link.font = Font(color="0563C1", underline="single", size=9)
        ws.row_dimensions[r].height = 46

    if items:
        dv = DataValidation(type="list", formula1='"Ya,Tidak"', allow_blank=True)
        dv.error = "Isi dengan Ya atau Tidak"
        dv.errorTitle = "Pilihan tidak valid"
        dv.prompt = "Tandai apakah kamu suka lowongan ini"
        dv.promptTitle = "Kamu Suka?"
        ws.add_data_validation(dv)
        dv.add(f"O{hdr_row + 1}:O{hdr_row + len(items)}")

    # ---------------- Detail Lengkap
    ws2 = wb.create_sheet("Detail Lengkap")
    ws2["A1"] = f"Detail Lowongan - {date_label}"
    ws2["A1"].font = Font(bold=True, size=16, color="1F4E79")
    ws2.merge_cells("A1:S1")
    dheaders = ["No", "Posisi", "Perusahaan", "Tipe Pekerjaan", "Klasifikasi", "Pengaturan Kerja",
                "Lokasi", "Gaji", "Deskripsi dan Persyaratan", "Pertanyaan Perusahaan",
                "Jawaban Bot", "Profil Perusahaan", "Diposting", "Tanggal Lamaran",
                "Skor Seleksi", "Alasan Seleksi", "Sumber Lowongan", "Varian Surat", "Tautan"]
    dwidths = [5, 28, 30, 14, 30, 13, 26, 20, 95, 50, 50, 70, 20, 17, 9, 25, 25, 11, 40]
    drow = 4
    for i, h in enumerate(dheaders, 1):
        ws2.cell(row=drow, column=i, value=h)
    style_header(ws2, drow, len(dheaders))
    set_widths(ws2, dwidths)
    ws2.row_dimensions[drow].height = 30
    ws2.freeze_panes = f"A{drow + 1}"
    ws2.auto_filter.ref = f"A{drow}:{get_column_letter(len(dheaders))}{drow + max(1, len(items))}"

    for n, it in enumerate(items, 1):
        r = drow + n
        desc = it["description"] or it["detail_error"]
        reasons = "\n".join(it.get("fit_reasons") or []) or it["why"]
        vals = [n, it["title"], it["company"], it["work_type"], it["classification"],
                it["work_arrangement"], it["location"], it["salary"], desc,
                it["questions"] or "-", it["answers"] or "-",
                it["company_profile"] or "-", it["posted"] or "-", it["ts"],
                it["score"], reasons, it["source"], it["variant"], it["url"]]
        for c, v in enumerate(vals, 1):
            cell = ws2.cell(row=r, column=c, value=v)
            cell.alignment = CENTER if c in (1, 4, 15, 18) else WRAP
            cell.border = BORDER
            if n % 2 == 0:
                cell.fill = ALT_FILL
        link = ws2.cell(row=r, column=19)
        link.hyperlink = it["url"]
        link.font = Font(color="0563C1", underline="single", size=9)
        # perkiraan tinggi baris berdasarkan teks terpanjang
        lines = 1
        for txt, width in ((desc, 95), (it["questions"], 50), (it["company_profile"], 70)):
            if txt:
                nline = 0
                for ln in str(txt).split("\n"):
                    nline += max(1, math.ceil(len(ln) / max(10, width * 1.05)))
                lines = max(lines, nline)
        ws2.row_dimensions[r].height = min(409, max(70, lines * 13 + 10))

    _build_evaluation_sheet(wb, latest)
    _build_activity_sheet(wb, runs)

    # ---------------- Panduan
    ws3 = wb.create_sheet("Panduan")
    ws3.column_dimensions["A"].width = 32
    ws3.column_dimensions["B"].width = 120
    ws3["A1"] = "Panduan Laporan"
    ws3["A1"].font = Font(bold=True, size=16, color="1F4E79")
    guide = [
        ("Isi laporan", "Satu baris = satu lamaran yang berhasil terkirim. Data lengkap ada di sheet 'Detail Lengkap'."),
        ("Tipe Pekerjaan", "Jenis kontrak dari JobStreet: Full time, Kontrak/Temporer, dan lain-lain."),
        ("Klasifikasi", "Bidang dan subbidang pekerjaan menurut JobStreet."),
        ("Pengaturan Kerja", "Hibrid, remote, atau on-site jika lowongan mencantumkannya."),
        ("Skor Seleksi", "Skor bukti 0-10 dihitung setelah halaman detail dibaca. Kata kunci peran di deskripsi adalah bukti utama; judul, kategori, keterampilan profil, dan gaji menjadi penguat."),
        ("Alasan Seleksi", "Alasan lengkap dari penilai, termasuk kutipan deskripsi dan peringatan. Keputusan ada di sheet 'Hasil Evaluasi'."),
        ("Hasil Evaluasi", "Sheet 'Hasil Evaluasi' memuat semua kandidat yang dibuka halaman detailnya, termasuk yang ditolak atau perlu ditinjau."),
        ("Aktivitas Sesi", "Sheet 'Aktivitas Sesi' memuat jumlah kartu, detail, keputusan, dan hasil tiap sesi."),
        ("Sumber Lowongan", "Cara lowongan ditemukan: pencarian otomatis, job pilihan manual, atau rekomendasi email."),
        ("Varian Surat", "Varian templat surat yang dipakai untuk lamaran ini."),
        ("Kamu Suka?", "Pilih Ya atau Tidak dari daftar dropdown. Dipakai untuk evaluasi."),
        ("Catatan Kamu", "Tulis alasan, misalnya 'terlalu jauh', 'kurang cocok', atau 'mau lebih banyak seperti ini'."),
        ("Pertanyaan Perusahaan", "Pertanyaan yang muncul saat melamar. Jawaban yang berhasil direkam ditampilkan di sini."),
        ("Cara membuat ulang", "python report.py --date YYYY-MM-DD  atau  python report.py --all"),
    ]
    r = 3
    for k, v in guide:
        a = ws3.cell(row=r, column=1, value=k)
        b = ws3.cell(row=r, column=2, value=v)
        a.font = Font(bold=True)
        a.alignment = WRAP
        b.alignment = WRAP
        r += 1

    wb.save(path)


# ---------------------------------------------------------------- word
def set_cell_shading(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)


def add_hyperlink(paragraph, url, text):
    part = paragraph.part
    r_id = part.relate_to(url,
                          "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
                          is_external=True)
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)
    new_run = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "0563C1")
    rPr.append(color)
    u = OxmlElement("w:u")
    u.set(qn("w:val"), "single")
    rPr.append(u)
    new_run.append(rPr)
    t = OxmlElement("w:t")
    t.text = text
    new_run.append(t)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def cell_text(cell, text, size=8.5, bold=False, color=None):
    cell.text = ""
    p = cell.paragraphs[0]
    run = p.add_run(text or "")
    run.font.size = Pt(size)
    run.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)
    return p


def _docx_table(doc, headers, rows, widths=None, font_size=8.5):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    for index, header in enumerate(headers):
        cell = table.rows[0].cells[index]
        cell_text(cell, header, size=font_size, bold=True, color="FFFFFF")
        set_cell_shading(cell, "1F4E79")
    for row in rows:
        cells = table.add_row().cells
        for index, value in enumerate(row):
            cell_text(cells[index], str(value), size=font_size)
            if widths and index < len(widths):
                cells[index].width = widths[index]
    if widths:
        for row in table.rows:
            for index, cell in enumerate(row.cells):
                if index < len(widths):
                    cell.width = widths[index]
    return table


def _docx_run_overview(doc, runs, items):
    doc.add_heading("Ringkasan Pemeriksaan", level=1)
    if not runs:
        doc.add_paragraph("Belum ada catatan sesi pemeriksaan untuk tanggal ini.")
        return
    latest = runs[-1]
    doc.add_paragraph(
        f"Sesi terakhir: {latest.get('mode', '-')} pukul {_time_only(latest.get('started_at'))}, "
        f"status {_run_status(latest)}. Lamaran terkirim dalam laporan ini: {len(items)}."
    )
    _docx_table(
        doc, ["Tahap", "Jumlah"], [[label, value] for label, value in summary_counts(latest)],
        widths=[Cm(11.2), Cm(4.8)],
    )
    doc.add_heading("Kriteria yang Dipakai", level=2)
    _docx_table(
        doc, ["Kriteria", "Nilai"], [[label, value] for label, value in criteria_rows(latest)],
        widths=[Cm(6.0), Cm(10.0)],
    )
    skips = skipped_card_rows(latest)
    if skips:
        doc.add_heading("Alasan Lowongan Dilewati Sebelum Detail", level=2)
        _docx_table(doc, ["Alasan", "Jumlah"], [[label, value] for label, value in skips], widths=[Cm(12.4), Cm(3.6)])
    outside_rows = outside_location_rows(latest)
    if outside_rows:
        doc.add_heading("Lokasi Kartu di Luar Area", level=2)
        _docx_table(doc, ["Lokasi pada kartu", "Jumlah"], [[loc, count] for loc, count in outside_rows], widths=[Cm(12.4), Cm(3.6)])
    samples = [str(x) for x in latest.get("outside_area_samples") or [] if str(x).strip()]
    if samples and not outside_rows:
        doc.add_paragraph("Contoh lokasi kartu di luar area: " + "; ".join(samples) + ".")
    doc.add_heading("Hasil Evaluasi Kandidat", level=2)
    groups = evaluation_groups(latest)
    any_group = False
    for decision in DECISION_ORDER:
        group = groups.get(decision) or []
        if not group:
            continue
        any_group = True
        if decision == "rejected":
            ordered = group
        else:
            ordered = sorted(group, key=lambda item: -_num(item.get("score")))
        doc.add_heading(f"{_decision_label(decision)} ({len(group)})", level=3)
        for index, ev in enumerate(ordered, 1):
            title = safe_text(ev.get("title")) or "(judul tidak tersedia)"
            company = safe_text(ev.get("company")) or "(perusahaan tidak tersedia)"
            p = doc.add_paragraph()
            p.add_run(f"{index}. {title} - {company}").bold = True
            p.add_run(f" (skor {_num(ev.get('score'))}/10; {_eval_status(ev)})")
            for reason in _eval_reasons(ev):
                doc.add_paragraph(reason, style="List Bullet")
            for warning in _eval_warnings(ev):
                doc.add_paragraph(f"Peringatan: {warning}", style="List Bullet")
            missing = [str(x).strip() for x in (ev.get("missing") or []) if str(x).strip()]
            if missing:
                doc.add_paragraph("Belum diketahui: " + ", ".join(missing), style="List Bullet")
    if not any_group:
        doc.add_paragraph("Tidak ada kandidat yang mencapai tahap evaluasi detail pada sesi ini.")
    doc.add_heading("Aktivitas Sesi", level=2)
    rows = []
    for run in runs:
        counts = run.get("counts") or {}
        rows.append([
            _time_only(run.get("started_at")), run.get("mode", "-"), _run_status(run),
            _num(counts.get("unique_cards")), _num(counts.get("detail_scanned")),
            _num(counts.get("recommended")), _num(counts.get("review")), _num(counts.get("rejected")),
            _num(counts.get("sent")), _num(counts.get("dry_run")), _num(counts.get("failed")),
        ])
    _docx_table(
        doc,
        ["Waktu", "Mode", "Status", "Kartu unik", "Detail", "Rekomendasi", "Tinjau", "Tolak", "Terkirim", "Uji", "Gagal"],
        rows,
        widths=[Cm(1.3), Cm(1.6), Cm(2.2), Cm(1.4), Cm(1.2), Cm(1.8), Cm(1.3), Cm(1.2), Cm(1.5), Cm(1.0), Cm(1.2)],
        font_size=7.5,
    )


def build_docx(date_label, items, path, runs=None):
    runs = runs or []
    doc = Document()
    for sec in doc.sections:
        sec.top_margin = Cm(1.6)
        sec.bottom_margin = Cm(1.6)
        sec.left_margin = Cm(1.5)
        sec.right_margin = Cm(1.5)

    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10)
    style.paragraph_format.space_after = Pt(4)

    h = doc.add_heading(f"Laporan JagaLamar - {date_label}", level=0)
    for run in h.runs:
        run.font.color.rgb = RGBColor(0x1F, 0x4E, 0x79)
    doc.add_paragraph(
        f"{len(items)} lamaran berhasil terkirim. Ringkasan pemeriksaan, alasan seleksi, "
        "dan detail lowongan diambil dari halaman JobStreet."
    )

    _docx_run_overview(doc, runs, items)

    # tabel ringkasan lamaran terkirim
    doc.add_heading("Lamaran Terkirim", level=1)
    t = doc.add_table(rows=1, cols=6)
    t.style = "Table Grid"
    headers = ["No", "Posisi", "Perusahaan", "Tipe", "Lokasi", "Gaji"]
    widths = [Cm(0.8), Cm(3.6), Cm(3.4), Cm(2.2), Cm(3.2), Cm(3.4)]
    for i, htxt in enumerate(headers):
        c = t.rows[0].cells[i]
        cell_text(c, htxt, size=8.5, bold=True, color="FFFFFF")
        set_cell_shading(c, "1F4E79")
    for n, it in enumerate(items, 1):
        cells = t.add_row().cells
        vals = [str(n), it["title"], it["company"], it["work_type"], it["location"], it["salary"]]
        for i, v in enumerate(vals):
            cell_text(cells[i], v, size=8.5)
    for row in t.rows:
        for i, cell in enumerate(row.cells):
            cell.width = widths[i]

    # detail per lowongan
    for n, it in enumerate(items, 1):
        doc.add_page_break()
        doc.add_heading(f"{n}. {it['title']} - {it['company']}", level=1)
        reasons = "\n".join(it.get("fit_reasons") or []) or it["why"] or "-"
        fields = [
            ("Posisi", it["title"]),
            ("Perusahaan", it["company"]),
            ("Tipe pekerjaan", it["work_type"]),
            ("Klasifikasi", it["classification"]),
            ("Pengaturan kerja", it["work_arrangement"]),
            ("Lokasi", it["location"]),
            ("Gaji", it["salary"]),
            ("Diposting", it["posted"] or "Tidak disebutkan"),
            ("Tanggal lamaran", it["ts"]),
            ("Skor seleksi", it["score"] or "-"),
            ("Alasan seleksi", reasons),
            ("Sumber lowongan", it["source"] or "-"),
            ("Varian surat", it["variant"] or "-"),
        ]
        if it.get("fit_warnings"):
            fields.append(("Peringatan", "\n".join(it["fit_warnings"])))
        if it.get("fit_missing"):
            fields.append(("Data belum diketahui", ", ".join(it["fit_missing"])))
        ft = doc.add_table(rows=0, cols=2)
        ft.style = "Table Grid"
        for k, v in fields:
            cells = ft.add_row().cells
            cell_text(cells[0], k, size=9, bold=True)
            set_cell_shading(cells[0], "EAF0F8")
            cell_text(cells[1], v, size=9)
            cells[0].width = Cm(3.4)
            cells[1].width = Cm(14.0)

        p = doc.add_paragraph()
        p.add_run("Tautan lowongan: ").bold = True
        add_hyperlink(p, it["url"], it["url"])

        doc.add_heading("Deskripsi dan Persyaratan", level=2)
        desc = it["description"] or it["detail_error"]
        for line in (desc or "-").split("\n"):
            if line.strip():
                doc.add_paragraph(line.strip())
            else:
                doc.add_paragraph("")

        doc.add_heading("Pertanyaan Perusahaan", level=2)
        if it["questions"]:
            for q in it["questions"].split("\n"):
                if q.strip():
                    doc.add_paragraph(q.strip(), style="List Bullet")
        else:
            doc.add_paragraph("Tidak ada pertanyaan dari perusahaan.")

        doc.add_heading("Jawaban Bot", level=2)
        if it["answers"]:
            for part in [x.strip() for x in it["answers"].split(";") if x.strip()]:
                doc.add_paragraph(part, style="List Bullet")
        else:
            doc.add_paragraph("Belum ada jawaban tercatat untuk lamaran ini.")

        doc.add_heading("Profil Perusahaan", level=2)
        if it["company_profile"]:
            for para in it["company_profile"].split("\n\n"):
                if para.strip():
                    doc.add_paragraph(para.strip())
        else:
            doc.add_paragraph("Profil perusahaan tidak tersedia di halaman lowongan.")

    doc.core_properties.title = f"Laporan JagaLamar {date_label}"
    doc.save(path)


# ---------------------------------------------------------------- main
def generate_daily_report(date_str=None, refresh=False, include_all=False):
    if not date_str:
        date_str = datetime.now().strftime("%Y-%m-%d")
    runs = load_run_records(None if include_all else date_str, include_all=include_all)
    rows = sent_rows(date_str=date_str, include_all=include_all)
    if not rows and not runs:
        print("tidak ada catatan pencarian atau lamaran terkirim untuk dilaporkan", flush=True)
        return None, None
    try:
        ensure_details(rows, refresh=refresh)
    except engine_control.AutomationPaused as exc:
        print(f"pengambilan detail tambahan dijeda: {exc}. Laporan memakai detail yang sudah tersimpan.", flush=True)
    items = attach_evaluations([enrich(r) for r in rows], runs)
    REPORTS_DIR.mkdir(exist_ok=True)
    summary = build_report_summary(date_str, items, runs, include_all=include_all)
    markdown_path = REPORTS_DIR / (
        f"laporan-lamaran-sd-{date_str}.md" if include_all else f"{date_str}.md"
    )
    markdown_path.write_text(summary["markdown"], encoding="utf-8")
    print(f"Markdown: {markdown_path}", flush=True)
    suffix = f"sd-{date_str}" if include_all else date_str
    detail_path = REPORTS_DIR / f"laporan-lengkap-{suffix}.md"
    detail_path.write_text(
        build_markdown(date_str, items, runs, include_all=include_all),
        encoding="utf-8",
    )
    summary_path = REPORTS_DIR / f"summary-{suffix}.json"
    summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    xlsx = REPORTS_DIR / f"laporan-lamaran-{suffix}.xlsx"
    docx_path = REPORTS_DIR / f"laporan-lamaran-{suffix}.docx"
    build_excel(suffix, items, xlsx, runs=runs)
    build_docx(suffix, items, docx_path, runs=runs)
    return xlsx, docx_path


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=None, help="tanggal laporan YYYY-MM-DD (default hari ini)")
    ap.add_argument("--all", action="store_true", help="ambil semua lamaran yang berstatus sent")
    ap.add_argument("--refresh", action="store_true", help="ambil ulang detail lowongan dari situs")
    args = ap.parse_args(argv)
    try:
        xlsx, docx_path = generate_daily_report(args.date, refresh=args.refresh, include_all=args.all)
        if xlsx:
            print(f"Excel: {xlsx}")
            print(f"Word : {docx_path}")
    except engine_control.AutomationPaused as exc:
        print(f"DIJEDA: {exc} - pengambilan detail dihentikan di checkpoint aman.")
        return 0
    except Exception:
        traceback.print_exc()
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

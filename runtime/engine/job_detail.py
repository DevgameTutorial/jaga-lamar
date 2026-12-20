"""Ekstraksi satu halaman detail lowongan dari JobStreet.

Semua mode (preview, dry-run, apply) memakai kontrak yang sama. Hasilnya
disimpan ke ``details/<job_id>.json`` agar laporan bisa memakai bukti yang sama
tanpa membuka halaman dua kali.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from typing import Any

try:
    from . import runtime_paths
except ImportError:
    import runtime_paths


BASE = "https://id.jobstreet.com"
CAPTURE_VERSION = 2

DETAIL_JS = r"""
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
  const description = textOf('[data-automation="jobAdDetails"]');
  const lower = body.toLowerCase();
  const unavailable = !description && (
    lower.includes('lowongan ini sudah ditutup') ||
    lower.includes('lowongan ini tidak tersedia') ||
    lower.includes('no longer available') ||
    lower.includes('no longer accepting')
  );
  return {
    title: textOf('[data-automation="job-detail-title"]') || textOf('h1'),
    company: textOf('[data-automation="advertiser-name"]'),
    location: textOf('[data-automation="job-detail-location"]'),
    salary: textOf('[data-automation="job-detail-salary"]'),
    work_type: textOf('[data-automation="job-detail-work-type"]'),
    classification: textOf('[data-automation="job-detail-classifications"]'),
    description: description,
    questions: questions,
    company_profile: textOf('[data-automation="company-profile"]'),
    posted: posted,
    unavailable: unavailable
  };
}
"""


def _text(value: Any) -> str:
    return str(value or "").strip()


def _work_arrangement(location: str) -> str:
    found = re.findall(r"\(([^)]+)\)", location or "")
    return found[-1].strip() if found else "Tidak disebutkan"


def _content_hash(data: dict[str, Any]) -> str:
    body = {key: data.get(key) for key in (
        "title", "company", "location", "salary", "work_type", "classification",
        "description", "posted", "unavailable",
    )}
    raw = json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def fetch_detail(page: Any, job_id: Any, *, settle_ms: int = 2000) -> dict[str, Any]:
    """Buka halaman detail dan kembalikan observasi yang siap dinilai."""
    jid = _text(job_id)
    url = f"{BASE}/id/job/{jid}"
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(settle_ms)
    try:
        page.wait_for_selector('[data-automation="job-detail-title"]', timeout=10000)
    except Exception:
        pass
    try:
        page.wait_for_selector('[data-automation="jobAdDetails"]', timeout=6000)
    except Exception:
        pass
    raw = page.evaluate(DETAIL_JS) or {}
    data: dict[str, Any] = {
        "job_id": jid,
        "url": url,
        "title": _text(raw.get("title")),
        "company": _text(raw.get("company")),
        "location": _text(raw.get("location")),
        "salary": _text(raw.get("salary")),
        "work_type": _text(raw.get("work_type")),
        "classification": _text(raw.get("classification")),
        "description": _text(raw.get("description")),
        "questions": list(raw.get("questions") or []),
        "company_profile": _text(raw.get("company_profile")),
        "posted": _text(raw.get("posted")),
        "unavailable": bool(raw.get("unavailable")),
        "work_arrangement": _work_arrangement(_text(raw.get("location"))),
        "fetched_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "capture_version": CAPTURE_VERSION,
    }
    data["content_hash"] = _content_hash(data)
    return data


def detail_path(job_id: Any):
    safe = re.sub(r"[^\w.-]", "_", _text(job_id)) or "unknown"
    return runtime_paths.details_dir() / f"{safe}.json"


def save_detail(detail: dict[str, Any]) -> None:
    """Simpan observasi secara atomik; kegagalan cache tidak menghentikan run."""
    jid = _text((detail or {}).get("job_id"))
    if not jid:
        return
    target = detail_path(jid)
    if target.exists() and not _text((detail or {}).get("description")):
        try:
            previous = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            previous = {}
        if _text(previous.get("description")):
            return
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".json.tmp")
    temp.write_text(
        json.dumps(detail, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    temp.replace(target)

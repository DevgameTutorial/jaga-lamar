"""Mesin pelamaran JobStreet mandiri untuk JagaLamar.

Environment ``JAGALAMAR_DATA_DIR`` wajib menunjuk folder data dan
``JAGALAMAR_STATE_FILE`` menunjuk state.json milik plugin. Keduanya harus
diset sebelum modul ini diimpor karena CONFIG dibaca saat import.

Perintah:
    python bot.py                 # kirim lamaran sesuai kuota
    python bot.py --dry-run       # berhenti di halaman review, tidak kirim
    python bot.py --limit 1       # batasi jumlah lamaran
    python bot.py --job 96393260  # paksa satu lowongan tertentu
    python bot.py --login         # buka jendela Chrome dan tunggu login manual
"""

import argparse
import csv
import json
import os
import random
import re
import sys
import time
import traceback
from datetime import datetime
from urllib.parse import quote_plus, urlparse

from playwright.sync_api import sync_playwright

if __package__:
    from . import ai_client, apply_queue, engine_control, job_detail, job_eval, runtime_paths
    from .letters import build_letter, load_profile, pick_variant as pick_letter_variant
else:
    import ai_client
    import apply_queue
    import engine_control
    import job_detail
    import job_eval
    import runtime_paths
    from letters import build_letter, load_profile, pick_variant as pick_letter_variant

BASE = "https://id.jobstreet.com"
try:
    DATA_DIR = runtime_paths.data_dir()
except runtime_paths.RuntimeConfigError as exc:
    raise RuntimeError(str(exc)) from exc
CONFIG_PATH = DATA_DIR / "config.json"
DEFAULT_CONFIG_PATH = runtime_paths.DEFAULT_CONFIG_FILE
LOG_CSV = DATA_DIR / "applied-log.csv"
REPORT_DIR = DATA_DIR / "reports"
PROFILE = runtime_paths.browser_profile_dir()
BROWSER_CHANNEL = runtime_paths.browser_channel()


def _load_config() -> dict:
    defaults = json.loads(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8-sig"))
    if CONFIG_PATH.exists():
        source = CONFIG_PATH
    else:
        source = DEFAULT_CONFIG_PATH
    try:
        raw = json.loads(source.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as exc:
        raise RuntimeError(f"config.json tidak dapat dibaca: {exc}") from exc
    if not isinstance(raw, dict):
        raise RuntimeError("config.json harus berupa objek JSON.")
    merged = {**defaults, **raw}
    raw_selection = raw.get("selection")
    if raw_selection is not None and not isinstance(raw_selection, dict):
        raise RuntimeError("selection pada config.json harus berupa objek.")
    merged["selection"] = {**defaults["selection"], **(raw_selection or {})}
    return merged


CONFIG = _load_config()

ARGS = [
    "--disable-blink-features=AutomationControlled",
    "--no-default-browser-check",
    "--disable-features=Translate,OptimizationHints",
    "--start-minimized",
]

# Mode login sengaja tidak memakai --start-minimized: pengguna harus melihat
# jendela Chrome dan mendapat waktu untuk masuk manual.
LOGIN_URL = f"{BASE}/id/profile/me"
LOGIN_WAIT_SECONDS = 600
LOGIN_POLL_MS = 1000
LOGIN_ARGS = [arg for arg in ARGS if arg != "--start-minimized"]

MONTHS = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "mei": 5, "jun": 6,
          "jul": 7, "agu": 8, "sep": 9, "okt": 10, "nov": 11, "des": 12}

LOG_FIELDS = ["ts", "job_id", "title", "company", "location", "salary", "variant", "status",
              "note", "score", "why", "source", "answers"]

# JobStreet menyisipkan karakter tak terlihat (word joiner) di teks tombol.
INVISIBLE = dict.fromkeys(map(ord, "\u2060\u200b\u00a0\u2009\u202f"), None)


def clean(s):
    return (s or "").translate(INVISIBLE).strip()


def log(msg):
    print(f"[{datetime.now():%H:%M:%S}] {msg}", flush=True)


def nap(a=1.2, b=3.0):
    time.sleep(random.uniform(a, b))


def checkpoint():
    """Berhenti di titik aman kalau automation sedang dijeda."""
    engine_control.raise_if_paused()


# ---------------------------------------------------------------- credential
def launch(p, *, foreground=False):
    options = dict(headless=False, args=LOGIN_ARGS if foreground else ARGS,
                   locale="id-ID", timezone_id="Asia/Jakarta",
                   viewport={"width": 1366, "height": 900})
    if BROWSER_CHANNEL:
        try:
            return p.chromium.launch_persistent_context(str(PROFILE), channel=BROWSER_CHANNEL, **options)
        except Exception:
            # Chrome sistem tidak tersedia: pakai Chromium yang disiapkan pemasang plugin.
            pass
    return p.chromium.launch_persistent_context(str(PROFILE), **options)


def login_ready(page):
    """True hanya jika halaman memang sudah berada di akun JobStreet."""
    title = (page.title() or "").lower()
    if "cloudflare" in title or "attention required" in title or "just a moment" in title:
        return False
    parsed = urlparse(page.url or "")
    host = (parsed.hostname or "").lower()
    path = parsed.path or ""
    if host == "login.seek.com" or host.endswith(".login.seek.com") or "/login" in path or "/oauth" in path:
        return False
    if "/profile/me" in path:
        return True
    return page.locator("text=Profil Saya").count() > 0


def ensure_login(page):
    page.goto(LOGIN_URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    if "cloudflare" in page.title().lower() or "Attention Required" in page.title():
        raise RuntimeError("Cloudflare memblokir. Buka Chrome manual sekali lalu jalankan ulang.")
    if not login_ready(page):
        parsed = urlparse(page.url or "")
        shown = f"{parsed.scheme}://{parsed.netloc}{parsed.path}" if parsed.scheme else "halaman login JobStreet"
        raise RuntimeError(
            f"Belum masuk akun JobStreet ({shown}). Jalankan mode login JagaLamar "
            "(jagalamar_run mode=\"login\") untuk membuka jendela masuk yang menunggu sampai selesai."
        )
    log("login OK")


def login_session(wait_seconds=LOGIN_WAIT_SECONDS):
    """Buka jendela Chrome terlihat dan tunggu pengguna masuk sendiri.

    Mode ini tidak memeriksa status jeda, tidak mencari lowongan, tidak menulis
    lamaran, dan tidak membuat laporan pengiriman. Sesi tersimpan di profil
    browser plugin setelah login terdeteksi.
    """
    try:
        wait = float(wait_seconds)
    except (TypeError, ValueError):
        wait = float(LOGIN_WAIT_SECONDS)
    wait = max(0.0, wait)
    print("LOGIN: Jendela Chrome JagaLamar dibuka. Masuk ke akun JobStreet di jendela itu.", flush=True)
    print(f"LOGIN: Menunggu sampai login terdeteksi, paling lama {int(wait)} detik. Tidak ada lamaran yang dikirim.", flush=True)
    with sync_playwright() as p:
        ctx = launch(p, foreground=True)
        try:
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            try:
                page.bring_to_front()
            except Exception:
                pass
            page.goto(LOGIN_URL, wait_until="domcontentloaded", timeout=60000)
            page.wait_for_timeout(2500)
            started = time.monotonic()
            last_notice = started
            while True:
                for candidate in list(ctx.pages or []):
                    try:
                        if login_ready(candidate):
                            print("LOGIN_OK: Login JobStreet terdeteksi. Sesi tersimpan di profil browser JagaLamar.", flush=True)
                            return 0
                    except Exception:
                        continue
                now = time.monotonic()
                remaining = wait - (now - started)
                if remaining <= 0:
                    print("LOGIN_TIMEOUT: Login belum terdeteksi dan waktu tunggu habis. Jendela ditutup.", flush=True)
                    return 1
                if now - last_notice >= 60:
                    print(f"LOGIN: Masih menunggu login... sisa {int(remaining)} detik.", flush=True)
                    last_notice = now
                page.wait_for_timeout(LOGIN_POLL_MS)
        except Exception as exc:
            print(f"LOGIN_GAGAL: Jendela login berhenti sebelum selesai ({type(exc).__name__}: {str(exc)[:300]}).", flush=True)
            return 1
        finally:
            try:
                ctx.close()
            except Exception:
                pass


# ---------------------------------------------------------------- applied log
def load_log():
    if not LOG_CSV.exists():
        return []
    with LOG_CSV.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def append_log(row):
    new = not LOG_CSV.exists()
    with LOG_CSV.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=LOG_FIELDS)
        if new:
            w.writeheader()
        w.writerow(row)


def today_count(rows):
    today = datetime.now().strftime("%Y-%m-%d")
    return sum(1 for r in rows if str(r.get("ts", "")).startswith(today) and r.get("status") == "sent")


def key_of(title, company):
    t = re.sub(r"[^a-z0-9 ]+", " ", norm(title))
    c = re.sub(r"[^a-z0-9 ]+", " ", norm(company))
    return f"{re.sub(r' +', ' ', t).strip()}|{re.sub(r' +', ' ', c).strip()}"


def applied_keys(rows):
    return {key_of(r.get("title", ""), r.get("company", "")) for r in rows if r.get("status") == "sent"}


LEGAL = re.compile(r"\b(pt|cv|tbk|persero|ud|pd|firma|koperasi)\b")
ANON = "pengiklan anonim"


def company_key(name):
    """Nama perusahaan tanpa bentuk badan hukum dan tanda baca."""
    s = re.sub(r"[^a-z0-9 ]+", " ", norm(name))
    s = LEGAL.sub(" ", s)
    return re.sub(r" +", " ", s).strip()


def is_blocked_company(ck, blocked):
    if not ck or ck == ANON:
        return False
    for b in blocked:
        if ck == b:
            return True
        if len(b) >= 8 and (ck.startswith(b) or b.startswith(ck)):
            return True
    return False


def site_applied_items(page, max_pages=8):
    """Ambil seluruh riwayat lamaran. Halaman ini 20 per halaman lewat ?page=N."""
    out, seen = [], set()
    for p in range(1, max_pages + 1):
        checkpoint()
        url = f"{BASE}/id/my-activity/applied-jobs" + (f"?page={p}" if p > 1 else "")
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=45000)
            page.wait_for_timeout(3500)
        except Exception as exc:
            log(f"peringatan: gagal buka halaman lamaran {p}: {exc}")
            break
        items = page.eval_on_selector_all(
            "[data-automation^='job-item-']", "els => els.map(e => e.innerText)")
        if not items:
            break
        new = 0
        for txt in items:
            lines = [l.strip() for l in (txt or "").split("\n") if l.strip()]
            try:
                title = lines[lines.index("Posisi Pekerjaan") + 1]
                company = lines[lines.index("Perusahaan") + 1]
            except (ValueError, IndexError):
                continue
            k = key_of(title, company)
            if k in seen:
                continue
            seen.add(k)
            out.append({"title": title, "company": company})
            new += 1
        if new == 0:
            break
    return out


# ---------------------------------------------------------------- pencarian
CARD_JS = r"""
() => {
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const get = (root, sel) => {
    const el = root.querySelector(`[data-automation="${sel}"]`);
    return el ? norm(el.innerText) : '';
  };
    return [...document.querySelectorAll('article')].map(a => {
    const link = a.querySelector('a[href*="/job/"]');
    const m = link ? (link.getAttribute('href') || '').match(/\/job\/(\d+)/) : null;
    return {
      job_id: m ? m[1] : '',
      title: get(a, 'jobTitle'),
      company: get(a, 'jobCompany'),
      location: get(a, 'jobCardLocation') || get(a, 'jobLocation'),
      salary: get(a, 'jobSalary'),
      date: get(a, 'jobListingDate'),
      classification: get(a, 'jobClassification'),
      subclassification: get(a, 'jobSubClassification'),
      text: norm(a.innerText).slice(0, 400),
    };
  }).filter(c => c.job_id);
}
"""


def search(page, keyword, where, page_no=1):
    url = (f"{BASE}/id/jobs?keywords={quote_plus(str(keyword))}"
           f"&where={quote_plus(str(where))}&sort=date")
    if page_no > 1:
        url += f"&page={page_no}"
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(random.randint(2500, 4000))
    try:
        page.wait_for_selector("article", timeout=15000)
    except Exception:
        pass
    return page.evaluate(CARD_JS)


def in_area(location):
    # Kartu sering hanya menyebut kota induk. Longgarkan di tahap ini; halaman
    # detail yang memutuskan apakah kecamatannya benar-benar cocok.
    return job_eval.in_area(location, CONFIG.get("areas") or [], allow_parent=True)


def title_blocked(title):
    return job_eval.title_blocked(title, CONFIG.get("skip_title_keywords") or [])


def listing_stale(c):
    """Lowongan yang sudah tayang lebih dari 30 hari biasanya sudah mati."""
    d = norm(c.get("date"))
    return "thirty days" in d or "30 hari" in d


def _hit(text, kw):
    return job_eval.hit(text, kw)


def _hit_any(text, kw):
    """Kata biasa dicocokkan per kata utuh; 'c#', 'c++', '.net' apa adanya."""
    return job_eval.hit(text, kw)


def salary_value(salary):
    return job_eval.salary_value(salary)


def _score_legacy(c):
    """Penilaian lama untuk konfigurasi yang masih memiliki daftar tier kustom."""
    sel = CONFIG["selection"]
    title = norm(c.get("title"))
    cls = norm((c.get("classification") or "") + " " + (c.get("subclassification") or ""))
    both = f"{title} {cls}"

    for kw in sel["hard_exclude"] + sel.get("stack_block", []):
        if _hit_any(both, kw):
            return -99, f"buang:{kw}"

    is_it = any(_hit(title, kw) for kw in sel["tier_a"])
    if not is_it:
        comp = norm(c.get("company"))
        for kw in sel.get("retail_company_exclude", []):
            if _hit(comp, kw):
                return -99, f"buang-perusahaan:{kw}"

    sal = salary_value(c.get("salary"))
    if 0 < sal < sel.get("min_listed_salary", 0):
        return -99, "gaji-terlalu-kecil"

    score, why = 0, []
    for kw in sel["tier_a"]:
        if _hit(title, kw):
            score += 4
            why.append(f"IT:{kw}")
            break
    else:
        for kw in sel["tier_a"]:
            if _hit(cls, kw):
                score += 2
                why.append(f"IT-klas:{kw}")
                break

    if score == 0:
        for kw in sel["tier_b"]:
            if _hit(title, kw):
                score += 2
                why.append(f"kantor:{kw}")
                break

    for kw in sel.get("office_classification", []):
        if kw in cls:
            score += 1
            why.append("kantor-klas")
            break

    if "pengiklan anonim" in norm(c.get("company")):
        score -= sel["anon_company_penalty"]
        why.append("anonim")

    if salary_value(c.get("salary")) >= sel["salary_bonus_min"]:
        score += 1
        why.append("gaji-oke")

    return score, ",".join(why)


def pick_variant(title):
    """Pilih varian surat dari katalog DATA_DIR/letters.json."""
    return pick_letter_variant(title)


def score_job(c):
    """Nilai kecocokan umum 0–10 dari kata kunci milik pengguna.

    Nilai 0 berarti saringan skor tidak diaktifkan. Nilai 5 seimbang. Nilai 10
    hanya dapat dicapai lowongan dengan bukti kecocokan kuat di beberapa sinyal.
    Saringan wajib seperti lokasi, gaji tercantum minimum, dan pengecualian
    berlaku terlepas dari angka ini.
    """
    sel = CONFIG["selection"]
    if any(sel.get(key) for key in ("tier_a", "tier_b", "office_classification")):
        return _score_legacy(c)
    title = norm(c.get("title"))
    cls = norm((c.get("classification") or "") + " " + (c.get("subclassification") or ""))
    snippet = norm(c.get("text"))
    both = f"{title} {cls} {snippet}"
    for kw in sel.get("hard_exclude", []) + sel.get("stack_block", []):
        if _hit_any(both, kw):
            return -99, f"buang:{kw}"
    sal = salary_value(c.get("salary"))
    if 0 < sal < sel.get("min_listed_salary", 0):
        return -99, "gaji-terlalu-kecil"
    keywords = []
    for raw in CONFIG.get("keywords", []):
        kw = norm(raw)
        if kw and kw not in keywords:
            keywords.append(kw)
    title_hits = [kw for kw in keywords if _hit_any(title, kw)]
    cls_hits = [kw for kw in keywords if kw not in title_hits and _hit_any(cls, kw)]
    text_hits = [kw for kw in keywords if kw not in title_hits and kw not in cls_hits and _hit_any(snippet, kw)]
    score, why = 0, []
    if title_hits:
        score += 6
        why.append("judul:" + title_hits[0])
        if len(title_hits) > 1:
            score += min(2, len(title_hits) - 1)
            why.append("judul-lain")
    elif cls_hits:
        score += 2
        why.append("kategori:" + cls_hits[0])
    elif text_hits:
        score += 1
        why.append("teks:" + text_hits[0])
    if title_hits and cls_hits:
        score += 1
        why.append("kategori-cocok")
    if (title_hits or cls_hits) and text_hits:
        score += 1
        why.append("teks-cocok")
    expected = int(CONFIG.get("expected_salary", 0) or 0)
    if sal:
        if expected > 0 and sal >= expected:
            score += 2
            why.append("gaji>=harapan")
        elif expected <= 0:
            score += 1
            why.append("gaji-dicantumkan")
    if "pengiklan anonim" in norm(c.get("company")):
        score -= sel.get("anon_company_penalty", 1)
        why.append("anonim")
    return max(0, min(10, score)), ",".join(why)


# ---------------------------------------------------------------- form wizard
def visible_buttons(page):
    return page.eval_on_selector_all(
        "button", "els => els.filter(e => e.offsetParent !== null).map(e => (e.innerText || '').trim())")


def click_button(page, starts_with):
    loc = page.locator("button")
    for i in range(loc.count()):
        el = loc.nth(i)
        try:
            if not el.is_visible():
                continue
            text = clean(el.inner_text())
        except Exception:
            continue
        if text.startswith(starts_with):
            el.scroll_into_view_if_needed()
            el.click()
            return True
    return False


def wait_step(page, pattern, timeout=25000):
    try:
        page.wait_for_url(re.compile(pattern), timeout=timeout)
        page.wait_for_timeout(1200)
        return True
    except Exception:
        return False


def validation_text(page):
    for sel in ["[data-automation='error-message']", "[role='alert']", ".error", "[aria-invalid='true']"]:
        try:
            el = page.locator(sel).first
            if el.count() and el.is_visible():
                return (el.inner_text() or "").strip()[:200]
        except Exception:
            pass
    return ""


QUESTIONS_JS = r"""
() => {
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const qFor = el => {
    const scope = el.closest('fieldset') || el.closest('[role="radiogroup"]')
      || el.closest('[data-automation="question"]') || el.parentElement?.parentElement;
    if (!scope) return norm(el.getAttribute('aria-label'));
    let txt = norm(scope.innerText);
    const own = norm(el.getAttribute('aria-label'));
    if (own) return own;
    return txt.slice(0, 300);
  };
  const selects = [...document.querySelectorAll('select')].map((s, i) => ({
    idx: i,
    name: s.name,
    label: norm(s.getAttribute('aria-label') || (s.labels && s.labels[0] ? s.labels[0].innerText : '')),
    value: s.value,
    options: [...s.options].map(o => norm(o.text)).filter(t => t && !/^pilih|^select|^--/i.test(t)),
  }));
  const radios = [...document.querySelectorAll('input[type=radio]')].map(r => ({
    name: r.name,
    value: r.value,
    label: norm(r.getAttribute('aria-label') || (r.labels && r.labels[0] ? r.labels[0].innerText : '')),
    checked: r.checked,
    question: qFor(r),
  }));
  const texts = [...document.querySelectorAll('input[type=text], input[type=number], textarea')]
    .filter(e => e.offsetParent !== null)
    .map((e, i) => ({
      idx: i,
      id: e.id,
      type: e.type,
      label: norm(e.getAttribute('aria-label') || (e.labels && e.labels[0] ? e.labels[0].innerText : '')),
      placeholder: e.placeholder || '',
    }));
  return { selects, radios, texts };
}
"""


def norm(s):
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


def decide_select(label, options):
    q = norm(label)
    opts = [o for o in options if o]
    def has(*words):
        return any(w in q for w in words)
    def pick(*cands):
        for c in cands:
            for o in opts:
                if c.lower() in o.lower():
                    return o
        return None

    if has("current salary", "gaji saat ini", "gaji sekarang", "gaji bulanan saat ini"):
        return pick("Rp 1 million", "Rp 1 juta", "No experience", "Tidak berpengalaman")
    if has("right to work", "working rights", "work rights", "hakmu bekerja", "hak bekerja", "izin kerja"):
        for o in opts:
            t = o.lower()
            if "indonesia" in t and not any(b in t for b in ("sponsor", "visa", "require", "tidak")):
                return o
        return pick("Warga Negara Indonesia", "Indonesian citizen", "full working rights")
    if has("expected", "ekspektasi gaji", "expected salary", "berapa gaji",
           "gaji bulanan yang", "gaji yang kamu inginkan", "gaji yang di inginkan", "desired salary"):
        want = CONFIG["expected_salary"]
        best, best_gap = None, 1e18
        for o in opts:
            digits = re.sub(r"[^\d]", "", o.split("per")[0])
            if not digits:
                continue
            val = int(digits)
            if "juta" in o.lower() or "million" in o.lower():
                val *= 1_000_000
            if val <= 1000:            # "6" tanpa satuan
                val *= 1_000_000
            gap = abs(val - want)
            if gap < best_gap:
                best, best_gap = o, gap
        return best
    if has("qualification", "kualifikasi", "pendidikan", "education"):
        return pick("Bachelor Degree", "Sarjana", "S1", "Diploma 4")
    if has("years", "tahun") and has("experience", "pengalaman"):
        return pick("Less than 1 year", "Kurang dari 1 tahun", "No experience", "Tidak berpengalaman")
    if has("notice", "kapan bisa", "availability", "tersedia", "mulai kerja"):
        return pick("Immediately", "Segera", "1 week", "1 minggu", "2 weeks")
    if has("english", "bahasa inggris"):
        return pick("Basic", "Beginner", "Intermediate")
    return None


def decide_radio(question, options):
    q = norm(question)
    labels = [norm(o) for o in options if o]
    if not labels:
        return None
    yes = next((o for o in options if norm(o) in ("yes", "ya", "iya", "bersedia", "true")), None)
    no = next((o for o in options if norm(o) in ("no", "tidak", "false")), None)

    def has(*words):
        return any(w in q for w in words)

    if yes and no:
        if has("shift", "giliran"):
            return yes
        if has("administra", "data entry", "input data", "operator data"):
            return yes
        if has("supervis", "manager", "manajer", "lead", "kepala", "koordinator", "coordinator"):
            return no
        if has("driver", "sim ", "surat izin mengemudi", "mengemudi"):
            return no
        if has("bahasa inggris", "english"):
            return no
        if has("ditempatkan", "relokasi", "luar kota", "penempatan", "ditempatkan di"):
            return yes
        if has("lembur", "overtime", "weekend", "akhir pekan", "hari libur", "tanggal merah", "6 hari"):
            return yes
        if has("kendaraan", "motor", "mobil", "vehicle"):
            return yes
        if has("excel", "word", "office", "komputer", "computer", "google workspace"):
            return yes
        if has("pengarsipan", "arsip", "filing", "dokumen", "kearsipan"):
            return yes
        if has("audit", "cacat", "defect", "inspeksi", "quality"):
            return no
        if has("do you have experience", "apakah anda memiliki pengalaman", "pernah bekerja"):
            return yes if has("admin", "data", "it", "support", "monitoring", "cctv", "operator") else no
        if has("bersedia", "willing"):
            return yes
        # Klaim keahlian yang tidak ada di CV: jawab jujur tidak punya.
        if has("do you have", "apakah anda memiliki", "apakah anda punya", "apakah kamu memiliki",
               "apakah kamu punya", "pernahkah kamu", "pernahkah anda", "do you possess", "have you"):
            return no
        return None
    # skala selain Yes/No: pilih opsi tengah-atas yang aman
    return None


def answer_questions(page):
    data = page.evaluate(QUESTIONS_JS)
    detail = []

    # selects
    for s in data["selects"]:
        choice = decide_select(s["label"], s["options"])
        if not choice:
            return False, f"select tak dikenal: {s['label'][:90]}"
        try:
            page.locator("select").nth(s["idx"]).select_option(label=choice)
            detail.append(f"{s['label'][:40]} -> {choice}")
            nap(0.4, 1.1)
        except Exception as exc:
            return False, f"gagal pilih '{choice}' pada '{s['label'][:60]}': {exc}"

    # radio groups
    groups = {}
    for r in data["radios"]:
        groups.setdefault(r["name"], []).append(r)
    for name, items in groups.items():
        if any(i["checked"] for i in items):
            continue
        question = next((i["question"] for i in items if i.get("question")), "")
        options = [i["label"] for i in items]
        choice = decide_radio(question, options)
        if not choice:
            return False, f"pertanyaan pilihan tak dikenal: {question[:110]}"
        target = next(i for i in items if norm(i["label"]) == norm(choice))
        tgt = page.locator(f'input[type=radio][name="{name}"][value="{target["value"]}"]')
        tgt.check(force=True)
        detail.append(f"{question[:40]} -> {choice}")
        nap(0.4, 1.0)

    # teks
    for t in data["texts"]:
        lbl = norm(t["label"] + " " + t["placeholder"])
        val = None
        if "salary" in lbl or "gaji" in lbl:
            val = str(CONFIG["expected_salary"])
        if val is None:
            return False, f"input teks tak dikenal: {lbl[:90]}"
        sel = f"#{t['id']}" if t["id"] else f"input[type={t['type']}] >> nth={t['idx']}"
        page.locator(sel).first.fill(val)
        nap(0.4, 0.9)

    return True, "; ".join(detail)


# ---------------------------------------------------------------- lamar
def apply_job(page, cand, dry_run=False, trace=None):
    checkpoint()
    jid = cand["job_id"]
    variant = pick_variant(cand["title"])
    letter = build_letter(variant, cand["title"], cand["company"])

    page.goto(f"{BASE}/id/job/{jid}/apply", wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(random.randint(2500, 4000))
    host = urlparse(page.url).hostname or ""
    if not host.endswith("jobstreet.com"):
        return "skipped", variant, f"lamar lewat situs lain ({host})"
    try:
        page.wait_for_selector("text=Tulis surat lamaran", timeout=20000)
    except Exception:
        body = (page.inner_text("body") or "").lower()
        if "sudah melamar" in body or "already applied" in body:
            return "skipped", variant, "sudah pernah dilamar"
        if "tidak tersedia" in body or "no longer" in body or "closed" in body:
            return "skipped", variant, "lowongan tutup"
        return "failed", variant, f"halaman lamaran tidak muncul (url={page.url})"

    # step 1 - dokumen
    try:
        rb = page.get_by_role("radio", name=re.compile(r"Tulis surat lamaran", re.I))
        if rb.count() and not rb.first.is_checked():
            rb.first.check(force=True)
        ta = page.locator("textarea").first
        ta.fill(letter)
        nap(0.8, 1.6)
    except Exception as exc:
        return "failed", variant, f"gagal isi surat: {exc}"

    if not click_button(page, "Lanjut"):
        return "failed", variant, "tombol Lanjut tidak ada di langkah dokumen"

    if wait_step(page, r"role-requirements|/apply/profile"):
        if "role-requirements" in page.url:
            ok, detail = answer_questions(page)
            if trace is not None:
                trace["answers"] = detail
            if not ok:
                return "skipped", variant, detail
            nap(0.6, 1.3)
            if not click_button(page, "Lanjut"):
                return "failed", variant, "tombol Lanjut tidak ada di langkah pertanyaan"
            if not wait_step(page, r"/apply/profile|/apply/review"):
                return "failed", variant, f"tidak lanjut dari pertanyaan: {validation_text(page)[:120]}"

    if "/apply/profile" in page.url:
        if not click_button(page, "Lanjut"):
            return "failed", variant, "tombol Lanjut tidak ada di langkah profil"
        if not wait_step(page, r"/apply/review"):
            return "failed", variant, f"tidak sampai review: {validation_text(page)[:120]}"

    if "/apply/review" not in page.url:
        return "failed", variant, f"tidak sampai halaman review (url={page.url})"

    answered = page.locator("text=/Anda menjawab/").count()
    log(f"  review siap (jawaban: {'ada' if answered else 'tidak ada'})")

    if dry_run:
        return "dry-run", variant, "berhenti di review"

    checkpoint()
    nap(1.0, 2.0)
    if not click_button(page, "Kirim lamaran"):
        return "failed", variant, "tombol Kirim lamaran tidak ada"

    ok = False
    deadline = time.time() + 40
    while time.time() < deadline:
        page.wait_for_timeout(1500)
        try:
            body = (page.inner_text("body") or "").lower()
        except Exception:
            body = ""
        if any(k in body for k in ("lamaran berhasil", "berhasil dikirim", "lamaran terkirim", "application sent")):
            ok = True
            break
        if "/apply/review" not in page.url:
            ok = True
            break
    if not ok:
        return "failed", variant, f"tidak ada konfirmasi: {validation_text(page)[:120]}"
    return "sent", variant, ""


# ---------------------------------------------------------------- laporan
def write_report(sent_rows, skipped_rows, started, fatal="", paused_note=""):
    REPORT_DIR.mkdir(exist_ok=True)
    path = REPORT_DIR / f"{datetime.now():%Y-%m-%d}.md"
    lines = [f"# Lamaran JobStreet {datetime.now():%d %b %Y}", ""]
    times = sorted(r["ts"][11:16] for r in sent_rows if r.get("ts"))
    if times:
        lines.append(f"Terkirim: {len(sent_rows)} lamaran. Mulai {times[0]}, selesai {times[-1]}.")
    else:
        lines.append(f"Terkirim: 0 lamaran. Mulai {started:%H:%M}, selesai {datetime.now():%H:%M}.")
    lines.append("")
    if fatal:
        lines.append("## Gagal jalan")
        lines.append("")
        lines.append(f"```\n{fatal.strip()[:1500]}\n```")
        lines.append("")
    if paused_note:
        lines.append("## Dijeda")
        lines.append("")
        lines.append(
            f"Bot dihentikan di checkpoint aman pada {datetime.now():%H:%M}. "
            f"Alasan: {paused_note}"
        )
        lines.append("")
    if sent_rows:
        lines.append("| Posisi | Perusahaan | Lokasi | Gaji | Surat |")
        lines.append("|---|---|---|---|---|")
        for r in sent_rows:
            lines.append(f"| {r['title']} | {r['company']} | {r['location']} | {r['salary'] or '-'} | {r['variant']} |")
        lines.append("")
    if skipped_rows:
        lines.append("## Tidak jadi dilamar")
        lines.append("")
        for r in skipped_rows:
            lines.append(f"- {r['title']} ({r['company']}) — {r['status']}: {r['note']}")
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def _apply_detail_to_candidate(cand, detail, profile, ai_plan=None):
    """Nilai satu kandidat dengan deskripsi halaman detail yang sudah dibaca."""
    observation = job_eval.merge_observation(cand, detail or {})
    for field in ("title", "company", "location", "salary", "work_type", "classification"):
        if observation.get(field):
            cand[field] = observation[field]
    if ai_plan is not None:
        if (detail or {}).get("unavailable"):
            result = job_eval.rejected_result(
                "Lowongan sudah tidak tersedia menurut halaman detail.",
                tag="lowongan-tutup",
            )
            result["evaluator"] = "ai"
        else:
            ai_job = dict(observation)
            ai_job["questions"] = list((detail or {}).get("questions") or [])
            ai_job["company_profile"] = (detail or {}).get("company_profile", "")
            try:
                raw = ai_client.evaluate_job(ai_job)
                result = ai_client.build_fit(observation, raw, CONFIG)
            except ai_client.AiClientError as exc:
                result = job_eval.review_result(f"AI gagal menilai lowongan ini: {exc}")
                result["why"] = "tinjau:ai-gagal"
                result["evaluator"] = "ai-error"
                log(f"  tinjau: AI gagal menilai {cand.get('job_id', '')}: {exc}")
    else:
        result = job_eval.evaluate_job(observation, CONFIG, profile)
    cand["score"] = result["score"]
    cand["why"] = result["why"]
    cand["fit"] = result
    return result


def _skip_row_for_evaluation(cand):
    fit = cand.get("fit") or {}
    return {
        "ts": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "job_id": cand.get("job_id", ""), "title": cand.get("title", ""), "company": cand.get("company", ""),
        "location": cand.get("location", ""), "salary": cand.get("salary", ""),
        "variant": "-", "status": "skipped",
        "note": fit.get("note") or fit.get("why") or "tidak direkomendasikan",
        "score": cand.get("score", ""), "why": cand.get("why", ""),
        "source": cand.get("source", ""), "answers": "",
    }


def _preview_lines(cand):
    fit = cand.get("fit") or {}
    label = fit.get("label") or "Belum dinilai"
    lines = [
        f"[{label} | skor {cand.get('score', 0)}/10] {cand.get('title', '')} | "
        f"{cand.get('company', '')} | {cand.get('location', '')} | "
        f"{cand.get('salary') or 'Gaji tidak dicantumkan'}"
    ]
    for reason in (fit.get("reasons") or [])[:4]:
        lines.append(f"    + {reason}")
    for warning in (fit.get("warnings") or [])[:2]:
        lines.append(f"    ! {warning}")
    return lines


def _evaluation_record(cand):
    fit = cand.get("fit") or {}
    return {
        "job_id": str(cand.get("job_id", "")),
        "title": cand.get("title", ""),
        "company": cand.get("company", ""),
        "location": cand.get("location", ""),
        "salary": cand.get("salary", ""),
        "work_type": cand.get("work_type", ""),
        "classification": cand.get("classification", ""),
        "source": cand.get("source", ""),
        "discovery_score": cand.get("discovery_score", ""),
        "evaluator": fit.get("evaluator", "deterministik"),
        "decision": fit.get("decision", ""),
        "label": fit.get("label", ""),
        "score": fit.get("score", 0),
        "why": fit.get("why", ""),
        "note": fit.get("note", ""),
        "reasons": list(fit.get("reasons") or []),
        "warnings": list(fit.get("warnings") or []),
        "missing": list(fit.get("missing") or []),
        "evidence": list(fit.get("evidence") or []),
        "skill_hits": list(fit.get("skill_hits") or []),
        "role_hits": fit.get("role_hits") or {},
        "status": "",
        "status_note": "",
        "variant": "",
        "answers": "",
    }


def _sync_evaluation_record(rec, cand):
    fresh = _evaluation_record(cand)
    for key in (
        "title", "company", "location", "salary", "work_type", "classification",
        "discovery_score", "evaluator", "decision", "label", "score", "why", "note", "reasons",
        "warnings", "missing", "evidence", "skill_hits", "role_hits",
    ):
        rec[key] = fresh[key]


# ---------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--job", default=None)
    ap.add_argument("--preview", type=int, nargs="?", const=15, default=0,
                    help="tampilkan kandidat terpilih beserta skornya, tanpa melamar")
    ap.add_argument("--login", action="store_true",
                    help="buka jendela Chrome dan tunggu login manual tanpa mengirim lamaran")
    ap.add_argument("--login-wait", type=float, default=LOGIN_WAIT_SECONDS,
                    help="batas menunggu login dalam detik (bawaan 600)")
    args = ap.parse_args(argv)

    if args.login:
        return login_session(args.login_wait)

    if engine_control.is_paused():
        log(f"DIJEDA: {engine_control.pause_reason()} - bot tidak dijalankan.")
        return 0
    if args.limit is not None and args.limit < 0:
        log("--limit tidak boleh negatif.")
        return 2
    if args.preview < 0:
        log("--preview tidak boleh negatif.")
        return 2

    started = datetime.now()
    rows = load_log()
    run_mode = "preview" if args.preview else "dry_run" if args.dry_run else "apply"
    try:
        ai_plan = ai_client.load_plan()
    except ai_client.AiClientError as exc:
        log(f"AI gagal disiapkan: {exc}")
        return 1
    env_run_id = os.environ.get("JAGALAMAR_RUN_ID", "").strip()
    run_id = re.sub(r"[^A-Za-z0-9._-]+", "-", env_run_id or f"local-{started:%Y%m%d-%H%M%S}-{run_mode}")
    budget = args.limit if args.limit is not None else CONFIG["max_per_day"] - today_count(rows)
    if budget <= 0 and not args.preview:
        log("kuota hari ini sudah penuh, berhenti.")
        return 0

    results_today = []
    evaluations = []
    eval_by_id = {}
    fatal = ""
    paused_note = ""
    report_failed = False
    skipped_company = 0
    candidate_cap = max(1, int(CONFIG["selection"].get("max_candidates", 20) or 20))
    max_search_pages = max(1, int(CONFIG["selection"].get("max_pages", 5) or 5))
    discovery_pool_cap = max(candidate_cap, int(CONFIG["selection"].get("max_discovery_candidates", 120) or 120))
    cards_scanned = 0
    unique_cards = 0
    duplicate_cards = 0
    queue_dropped = 0
    card_skips = {
        "sudah-dilamar": 0, "perusahaan": 0, "luar-area": 0,
        "judul-diblokir": 0, "kedaluwarsa": 0, "kartu-ditolak": 0,
        "anonim": 0, "ai-card-skip": 0,
    }
    outside_area_samples = []
    outside_area_counts = {}
    recommended = []
    review = []
    rejected_count = 0
    log(f"target {budget} lamaran, profil {PROFILE}")
    if ai_plan is not None:
        log(
            "AI models: "
            f"{ai_plan.get('provider', '-')}/{ai_plan.get('model', '-')}; "
            f"arah: {ai_plan.get('intent', '')}"
        )
        log("AI search queries: " + " | ".join(ai_plan.get("search_queries") or []))
    else:
        log("AI tidak aktif di proses ini; memakai penilai lama (hanya untuk pengujian/CLI langsung).")

    def emit_reports():
        """Tulis catatan sesi terstruktur lalu bangun ulang laporan harian."""
        nonlocal report_failed
        finished = datetime.now()
        decision_counts = {"recommended": 0, "review": 0, "rejected": 0}
        status_counts = {}
        for item in evaluations:
            decision_counts[item.get("decision", "")] = decision_counts.get(item.get("decision", ""), 0) + 1
            status_counts[item.get("status", "")] = status_counts.get(item.get("status", ""), 0) + 1
        counts = {
            "cards_scanned": cards_scanned,
            "unique_cards": unique_cards,
            "duplicate_cards": duplicate_cards,
            "queue_dropped": queue_dropped,
            "detail_scanned": len(evaluations),
            "recommended": decision_counts.get("recommended", 0),
            "review": decision_counts.get("review", 0),
            "rejected": decision_counts.get("rejected", 0),
            "sent": status_counts.get("sent", 0),
            "dry_run": status_counts.get("dry-run", 0),
            "failed": status_counts.get("failed", 0),
            "recommended_skipped": sum(
                1 for item in evaluations
                if item.get("decision") == job_eval.DECISION_RECOMMENDED and item.get("status") == "skipped"
            ),
            "pending": status_counts.get("pending", 0),
        }
        record = {
            "kind": "jagalamar_run",
            "record_version": 1,
            "run_id": run_id,
            "mode": run_mode,
            "date": finished.strftime("%Y-%m-%d"),
            "started_at": started.strftime("%Y-%m-%d %H:%M:%S"),
            "finished_at": finished.strftime("%Y-%m-%d %H:%M:%S"),
            "duration_seconds": round((finished - started).total_seconds(), 1),
            "status": "failed" if fatal else "paused" if paused_note else "completed",
            "paused": bool(paused_note),
            "error": fatal[:2000] if fatal else "",
            "criteria": {
                "keywords": list(CONFIG.get("keywords") or []),
                "areas": list(CONFIG.get("areas") or []),
                "area_search_centers": list(CONFIG.get("area_search_centers") or []),
                "expected_salary": int(CONFIG.get("expected_salary", 0) or 0),
                "min_score": int(CONFIG["selection"].get("min_score", 0) or 0),
                "min_listed_salary": int(CONFIG["selection"].get("min_listed_salary", 0) or 0),
                "max_per_day": int(CONFIG.get("max_per_day", 0) or 0),
                "min_per_day": int(CONFIG.get("min_per_day", 0) or 0),
                "max_candidates": candidate_cap,
                "max_search_pages": max_search_pages,
                "max_discovery_candidates": discovery_pool_cap,
            },
            "ai": {
                "active": ai_plan is not None,
                "provider": ai_plan.get("provider", "") if ai_plan else "",
                "model": ai_plan.get("model", "") if ai_plan else "",
                "intent": ai_plan.get("intent", "") if ai_plan else "",
                "search_queries": list(ai_plan.get("search_queries") or []) if ai_plan else [],
            },
            "counts": counts,
            "card_skips": {key: value for key, value in card_skips.items() if value},
            "outside_area_samples": list(outside_area_samples),
            "outside_area_counts": dict(sorted(outside_area_counts.items(), key=lambda item: (-item[1], item[0]))[:40]),
            "evaluations": evaluations,
        }
        try:
            runs_dir = DATA_DIR / "runs"
            runs_dir.mkdir(exist_ok=True)
            run_path = runs_dir / f"{run_id}.json"
            temp = run_path.with_suffix(".json.tmp")
            temp.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            temp.replace(run_path)
            log(f"catatan sesi: {run_path}")
        except Exception as exc:
            report_failed = True
            log(f"gagal menyimpan catatan sesi: {exc}")
        report_date = finished.strftime("%Y-%m-%d")
        markdown_path = REPORT_DIR / f"{report_date}.md"
        try:
            stat_before = markdown_path.stat()
            before_state = (stat_before.st_mtime_ns, stat_before.st_size)
        except OSError:
            before_state = None
        try:
            if __package__:
                from . import report
            else:
                import report
            xlsx, docx_path = report.generate_daily_report(report_date)
            if markdown_path.exists():
                log(f"laporan: {markdown_path}")
            if xlsx:
                log(f"laporan Excel: {xlsx}")
                log(f"laporan Word: {docx_path}")
        except Exception:
            report_failed = True
            log("gagal membuat laporan lengkap:\n" + traceback.format_exc())
            try:
                try:
                    stat_after = markdown_path.stat()
                    after_state = (stat_after.st_mtime_ns, stat_after.st_size)
                except OSError:
                    after_state = None
                # Jangan menimpa Markdown lengkap yang sudah berhasil dibuat
                # sesi ini. Fallback hanya dipakai bila generator gagal total.
                if after_state == before_state:
                    sent_today = [r for r in load_log() if str(r.get("ts", "")).startswith(report_date) and r.get("status") == "sent"]
                    skipped_now = [r for r in results_today if r.get("status") != "sent"]
                    path = write_report(sent_today, skipped_now, started, fatal, paused_note)
                    log(f"laporan darurat: {path}")
            except Exception:
                log("laporan darurat juga gagal ditulis.")

    ctx = None
    try:
        checkpoint()
        with sync_playwright() as p:
            ctx = launch(p)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            try:
                ensure_login(page)
                history = site_applied_items(page)
                done = applied_keys(rows) | {key_of(i["title"], i["company"]) for i in history}
                blocked = {company_key(r.get("company", "")) for r in rows if r.get("status") == "sent"}
                blocked |= {company_key(i["company"]) for i in history}
                blocked.discard("")
                log(f"{len(history)} lamaran lama di situs, {len(blocked)} perusahaan ditandai sudah pernah dilamar")

                profile = {}
                try:
                    profile = load_profile()
                except Exception as exc:
                    log(f"profil keterampilan tidak dapat dibaca; evaluasi memakai kata kunci saja: {exc}")

                sent = 0
                attempts = 0
                claimed_job_ids = set()

                def record_queue_outcome(item, outcome, note=""):
                    last_exc = None
                    for retry in range(3):
                        try:
                            apply_queue.record_outcome(
                                item, outcome, note, consumed_by_run_id=run_id
                            )
                            return
                        except (apply_queue.QueueError, OSError) as exc:
                            last_exc = exc
                            time.sleep(0.2 * (retry + 1))
                    raise last_exc

                def store_evaluation(c, status):
                    rec = _evaluation_record(c)
                    rec["status"] = status
                    if c.get("queue_origin"):
                        rec["queue_origin"] = c.get("queue_origin")
                        rec["human_approved"] = bool(c.get("human_approved", True))
                        rec["original_decision"] = c.get("original_decision", "review")
                        rec["original_why"] = c.get("original_why", "")
                    evaluations.append(rec)
                    eval_by_id[str(rec["job_id"])] = rec
                    return rec

                def finalize_skipped(c, rec, queue_item=None):
                    _sync_evaluation_record(rec, c)
                    note = (c.get("fit") or {}).get("note") or c.get("why") or "Tidak dapat diproses."
                    rec["status"] = "skipped"
                    rec["status_note"] = note
                    row = _skip_row_for_evaluation(c)
                    append_log(row)
                    results_today.append(row)
                    log(f"  lewati: {c.get('title', '')[:45]} | {c.get('company', '')[:30]} | {note}")
                    if queue_item is not None:
                        record_queue_outcome(queue_item, "dropped", note)

                def apply_candidate(c, rec, queue_item=None, origin="new"):
                    nonlocal sent, attempts
                    if rec is None:
                        rec = store_evaluation(c, "pending")
                    if (key_of(c.get("title", ""), c.get("company", "")) in done
                            or is_blocked_company(company_key(c.get("company", "")), blocked)):
                        fit = job_eval.rejected_result(
                            "Judul dan perusahaan ini sudah tercatat pernah dilamar; lewati agar tidak dobel.",
                            tag="riwayat",
                        )
                        c["fit"] = fit
                        c["score"] = 0
                        c["why"] = fit["why"]
                        finalize_skipped(c, rec, queue_item)
                        if origin == "new":
                            nap(1.0, 2.0)
                        return
                    head = (f"[skor {c.get('score', '-')}/10] {c.get('title', '')[:45]} | "
                            f"{c.get('company', '')[:30]} | {c.get('location', '')[:28]}")
                    log(f"lamar: {head}")
                    trace = {}
                    attempts += 1
                    try:
                        status, variant, note = apply_job(page, c, dry_run=args.dry_run, trace=trace)
                    except engine_control.AutomationPaused:
                        raise
                    except Exception as exc:
                        status, variant, note = "failed", "-", f"exception: {exc}"
                        log(f"  error: {exc}")
                    row = {
                        "ts": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                        "job_id": c.get("job_id", ""), "title": c.get("title", ""), "company": c.get("company", ""),
                        "location": c.get("location", ""), "salary": c.get("salary", ""),
                        "variant": variant, "status": status, "note": note,
                        "score": c.get("score", ""), "why": c.get("why", ""),
                        "source": c.get("source", ""), "answers": trace.get("answers", ""),
                    }
                    append_log(row)
                    results_today.append(row)
                    _sync_evaluation_record(rec, c)
                    rec["status"] = status
                    rec["status_note"] = note
                    rec["variant"] = variant
                    rec["answers"] = trace.get("answers", "")
                    log(f"  -> {status} {note}")
                    if status == "sent":
                        sent += 1
                        done.add(key_of(c.get("title", ""), c.get("company", "")))
                        sent_company = company_key(c.get("company", ""))
                        if sent_company:
                            blocked.add(sent_company)
                    if queue_item is not None:
                        if status == "sent":
                            record_queue_outcome(queue_item, "sent", "")
                        elif status == "failed":
                            record_queue_outcome(
                                queue_item, "needs_check", note or "Hasil pengiriman tidak pasti."
                            )
                        else:
                            record_queue_outcome(queue_item, "dropped", note or "Tidak dikirim.")
                    nap(3.0, 6.0)

                def approved_candidate(item, origin):
                    return {
                        "job_id": str(item.get("job_id", "") or "").strip(),
                        "title": str(item.get("title", "") or ""),
                        "company": str(item.get("company", "") or ""),
                        "location": str(item.get("location", "") or ""),
                        "salary": str(item.get("salary", "") or ""),
                        "source": "antrean apply" if origin == "queue" else "lanjutan run sebelumnya",
                        "discovery_score": 0,
                        "approved_score": int(item.get("score", 0) or 0),
                        "approval_reason": str(
                            item.get("reason") or "Disetujui untuk antrean apply berikutnya."
                        ),
                        "queue_origin": origin,
                        "human_approved": origin == "queue",
                        "original_decision": item.get("decision") or (
                            "recommended" if origin == "carryover" else "review"
                        ),
                        "original_why": item.get("why") or "",
                        "location_override": bool(item.get("location_override")),
                    }

                def evaluate_approved(c, detail):
                    observation = job_eval.merge_observation(c, detail or {})
                    for field in ("title", "company", "location", "salary", "work_type", "classification"):
                        if observation.get(field):
                            c[field] = observation[field]
                    raw = {
                        "decision": job_eval.DECISION_RECOMMENDED,
                        "score": c.get("approved_score", 0),
                        "reasons": [c.get("approval_reason") or "Disetujui untuk antrean apply berikutnya."],
                        "warnings": [],
                        "missing": [],
                    }
                    fit = ai_client.build_fit(
                        observation, raw, CONFIG, approved_location=bool(c.get("location_override"))
                    )
                    c["fit"] = fit
                    c["score"] = fit.get("score", 0)
                    c["why"] = fit.get("why", "")
                    return fit

                def process_approved(item, origin, queue_item=None):
                    jid = str(item.get("job_id", "") or "").strip()
                    if not jid:
                        return
                    c = approved_candidate(item, origin)
                    if (key_of(c.get("title", ""), c.get("company", "")) in done
                            or is_blocked_company(company_key(c.get("company", "")), blocked)):
                        fit = job_eval.rejected_result(
                            "Judul dan perusahaan ini sudah tercatat pernah dilamar; lewati agar tidak dobel.",
                            tag="riwayat",
                        )
                        c["fit"] = fit
                        c["score"] = 0
                        c["why"] = fit["why"]
                        rec = store_evaluation(c, "skipped")
                        finalize_skipped(c, rec, queue_item)
                        return
                    try:
                        detail = job_detail.fetch_detail(page, jid)
                    except Exception as exc:
                        reason = f"Halaman detail gagal dibaca: {str(exc)[:160]}"
                        if origin == "queue":
                            fit = job_eval.rejected_result(reason, tag="antrean-gagal")
                            c["fit"] = fit
                            c["score"] = 0
                            c["why"] = fit["why"]
                            rec = store_evaluation(c, "skipped")
                            finalize_skipped(c, rec, queue_item)
                        else:
                            log(f"  lanjutan dilewati: {c.get('title', '')[:45]} | {reason}")
                        return
                    try:
                        job_detail.save_detail(detail)
                    except Exception as exc:
                        log(f"  gagal menyimpan detail {jid}: {exc}")
                    if (detail or {}).get("unavailable"):
                        fit = job_eval.rejected_result(
                            "Lowongan sudah tidak tersedia menurut halaman detail.",
                            tag="lowongan-tutup",
                        )
                        c["fit"] = fit
                        c["score"] = 0
                        c["why"] = fit["why"]
                        rec = store_evaluation(c, "skipped")
                        finalize_skipped(c, rec, queue_item)
                        return
                    fit = evaluate_approved(c, detail)
                    if (key_of(c.get("title", ""), c.get("company", "")) in done
                            or is_blocked_company(company_key(c.get("company", "")), blocked)):
                        fit = job_eval.rejected_result(
                            "Judul dan perusahaan ini sudah tercatat pernah dilamar; lewati agar tidak dobel.",
                            tag="riwayat",
                        )
                        c["fit"] = fit
                        c["score"] = 0
                        c["why"] = fit["why"]
                    if fit["decision"] == job_eval.DECISION_RECOMMENDED:
                        rec = store_evaluation(c, "pending")
                        apply_candidate(c, rec, queue_item=queue_item, origin=origin)
                    else:
                        rec = store_evaluation(c, "skipped")
                        finalize_skipped(c, rec, queue_item)

                def process_apply_queue():
                    if run_mode != "apply" or args.job:
                        return
                    try:
                        queued = apply_queue.prepare_queue()
                    except apply_queue.QueueError as exc:
                        # Antrean yang tidak dapat dibaca tidak boleh membuat mesin
                        # melompat ke pencarian baru: item yang disetujui pengguna
                        # bisa terlewat tanpa diketahui. Gagalkan run sebelum
                        # kandidat baru diproses.
                        log(f"antrean tidak dapat disiapkan; pencarian dan pengiriman baru dibatalkan: {exc}")
                        raise RuntimeError(f"Antrean apply tidak dapat disiapkan: {exc}") from exc
                    if queued:
                        log(f"antrean apply berikutnya: {len(queued)} lowongan")
                    queued_ids = {str(item.get("job_id", "") or "") for item in queued}
                    for item in queued:
                        if sent >= budget:
                            log("kuota tercapai; sisa antrean disimpan untuk apply berikutnya.")
                            break
                        checkpoint()
                        jid = str(item.get("job_id", "") or "").strip()
                        if not jid or jid in claimed_job_ids:
                            continue
                        try:
                            if not apply_queue.is_active(jid):
                                continue
                        except (apply_queue.QueueError, OSError) as exc:
                            # Jangan menebak item sudah dihapus pengguna saat berkas
                            # antrean justru tidak dapat dibaca. Hentikan run.
                            log(f"keadaan antrean tidak dapat dipastikan; run dihentikan: {exc}")
                            raise RuntimeError(f"Keadaan antrean tidak dapat dipastikan: {exc}") from exc
                        claimed_job_ids.add(jid)
                        log(f"antrean: [{item.get('score', '-')}/10] {item.get('title', '')[:45]} | {item.get('company', '')[:30]}")
                        process_approved(item, "queue", queue_item=item)
                    try:
                        carryover = apply_queue.carryover_items(run_id)
                    except apply_queue.QueueError as exc:
                        log(f"lanjutan run sebelumnya dilewati: {exc}")
                        carryover = []
                    for item in carryover:
                        if sent >= budget:
                            break
                        jid = str(item.get("job_id", "") or "").strip()
                        if not jid or jid in claimed_job_ids or jid in queued_ids:
                            continue
                        checkpoint()
                        claimed_job_ids.add(jid)
                        log(f"lanjutan: [{item.get('score', '-')}/10] {item.get('title', '')[:45]} | {item.get('company', '')[:30]}")
                        process_approved(item, "carryover", queue_item=None)

                process_apply_queue()

                if run_mode == "apply" and not args.job and sent >= budget:
                    cands = []
                    log("kuota tercapai oleh antrean/lanjutan; pencarian lowongan baru dilewati.")
                elif args.job:
                    detail = {}
                    try:
                        detail = job_detail.fetch_detail(page, args.job)
                    except Exception as exc:
                        log(f"halaman detail lowongan {args.job} gagal dibaca: {exc}")
                    meta = job_eval.merge_observation({}, detail)
                    if not meta.get("title") and not meta.get("description"):
                        log(f"lowongan {args.job} tidak ditemukan atau halamannya tidak terbaca")
                        cands = []
                    elif (key_of(meta.get("title", ""), meta.get("company", "")) in done
                          or is_blocked_company(company_key(meta.get("company", "")), blocked)):
                        log(f"lewati {meta.get('title', '')} | {meta.get('company')}: perusahaan sudah pernah dilamar")
                        cands = []
                    else:
                        meta["job_id"] = str(args.job)
                        meta["source"] = "job pilihan manual"
                        meta["discovery_score"] = 0
                        meta["_detail"] = detail
                        cards_scanned = 1
                        unique_cards = 1
                        cands = [meta]
                else:
                    cands = []
                    seen_cards = set()

                    def harvest(cards, source):
                        nonlocal skipped_company, cards_scanned, unique_cards, duplicate_cards
                        cards_scanned += len(cards)
                        fresh = 0
                        for c in cards:
                            if c["job_id"] in seen_cards:
                                duplicate_cards += 1
                                continue
                            seen_cards.add(c["job_id"])
                            if c["job_id"] in claimed_job_ids:
                                continue
                            unique_cards += 1
                            if key_of(c["title"], c["company"]) in done:
                                card_skips["sudah-dilamar"] += 1
                                continue
                            ck = company_key(c["company"])
                            if is_blocked_company(ck, blocked):
                                skipped_company += 1
                                card_skips["perusahaan"] += 1
                                continue
                            if not in_area(c["location"]):
                                card_skips["luar-area"] += 1
                                outside_area_counts[c["location"]] = outside_area_counts.get(c["location"], 0) + 1
                                if len(outside_area_samples) < 8 and c["location"] not in outside_area_samples:
                                    outside_area_samples.append(c["location"])
                                continue
                            if ai_plan is None and title_blocked(c["title"]):
                                card_skips["judul-diblokir"] += 1
                                continue
                            if listing_stale(c):
                                card_skips["kedaluwarsa"] += 1
                                continue
                            if ai_plan is None:
                                score, why = score_job(c)
                                if score < 0:
                                    card_skips["kartu-ditolak"] += 1
                                    continue
                            if CONFIG["selection"].get("skip_anonymous") and (
                                ck == ANON or job_eval.ANON_COMPANY in norm(c["company"])
                            ):
                                card_skips["anonim"] += 1
                                continue
                            if ai_plan is not None:
                                sal = salary_value(c.get("salary"))
                                floor = int(CONFIG["selection"].get("min_listed_salary", 0) or 0)
                                if sal and floor and sal < floor:
                                    card_skips["kartu-ditolak"] += 1
                                    continue
                                score, why = 0, ""
                            c["discovery_score"] = score
                            c["discovery_why"] = why
                            c["source"] = source
                            cands.append(c)
                            fresh += 1
                        return fresh

                    centers = CONFIG.get("area_search_centers") or []
                    where = str(centers[0]).strip() if centers else ""
                    search_keywords = (
                        list(ai_plan.get("search_queries") or [])
                        if ai_plan is not None
                        else list(CONFIG.get("keywords") or [])
                    )
                    keywords = search_keywords if where else []
                    search_goal = discovery_pool_cap if ai_plan is not None else candidate_cap
                    for kw in keywords:
                        if ai_plan is not None and len(cands) >= search_goal:
                            break
                        checkpoint()
                        try:
                            cards = search(page, kw, where, 1)
                        except Exception as exc:
                            log(f"  pencarian '{kw}' gagal: {exc}")
                            continue
                        fresh = harvest(cards, f"cari '{kw}' @ {where} hal.1")
                        log(f"  '{kw}' @ {where} hal.1: {len(cards)} kartu, {fresh} kandidat baru")
                        nap(1.5, 3.0)

                    for next_page in range(2, max_search_pages + 1):
                        if len(cands) >= search_goal:
                            break
                        for kw in keywords:
                            if len(cands) >= search_goal:
                                break
                            checkpoint()
                            try:
                                cards = search(page, kw, where, next_page)
                            except Exception:
                                continue
                            fresh = harvest(cards, f"cari '{kw}' @ {where} hal.{next_page}")
                            log(f"  '{kw}' @ {where} hal.{next_page}: {len(cards)} kartu, {fresh} kandidat baru")
                            nap(1.5, 3.0)

                # Skor kartu hanya menjadi urutan buka halaman detail. Keputusan
                # akhir dibuat setelah deskripsi lowongan dibaca.
                card_summary = ", ".join(f"{key}={value}" for key, value in card_skips.items() if value)
                log(
                    f"ringkasan kartu: dibaca={cards_scanned}, unik={unique_cards}, "
                    f"duplikat={duplicate_cards}" + (f", {card_summary}" if card_summary else "")
                )
                if outside_area_samples:
                    log(f"contoh lokasi kartu di luar area: {' | '.join(outside_area_samples)}")
                if ai_plan is not None and cands and not args.job:
                    log(f"AI menilai {len(cands)} judul/kartu untuk memilih antrean detail")
                    try:
                        ranked = ai_client.rank_cards(cands)
                    except ai_client.AiClientError as exc:
                        raise RuntimeError(f"AI gagal menilai kartu lowongan: {exc}") from exc
                    shortlisted = []
                    for c in cands:
                        row = ranked.get(str(c.get("job_id", "")), {})
                        try:
                            c["discovery_score"] = int(row.get("score", 0) or 0)
                        except (TypeError, ValueError):
                            c["discovery_score"] = 0
                        c["discovery_why"] = str(row.get("reason") or "")
                        if row.get("shortlist") is True:
                            shortlisted.append(c)
                        else:
                            card_skips["ai-card-skip"] += 1
                    log(
                        f"AI kartu: {len(shortlisted)} lolos triase, "
                        f"{len(cands) - len(shortlisted)} tidak diprioritaskan"
                    )
                    cands = shortlisted
                cands.sort(key=lambda c: (-int(c.get("discovery_score", 0) or 0), -salary_value(c.get("salary"))))
                queue_dropped = max(0, len(cands) - candidate_cap)
                if len(cands) > candidate_cap:
                    cands = cands[:candidate_cap]

                log(f"lowongan dilewati karena perusahaannya sudah pernah dilamar: {skipped_company}")
                log(f"halaman detail yang diperiksa: {len(cands)}")
                for c in cands:
                    checkpoint()
                    detail = c.pop("_detail", None)
                    if detail is None:
                        try:
                            detail = job_detail.fetch_detail(page, c["job_id"])
                        except Exception as exc:
                            c["score"] = 0
                            c["fit"] = job_eval.review_result(f"Halaman detail gagal dibaca: {str(exc)[:160]}")
                            c["why"] = c["fit"]["why"]
                            log(f"  tinjau: {c.get('title', '')[:45]} | {c.get('company', '')[:30]} | {c['fit']['note']}")
                            rec = _evaluation_record(c)
                            rec["status"] = "preview" if args.preview else "skipped"
                            rec["status_note"] = c["fit"].get("note", "")
                            evaluations.append(rec)
                            eval_by_id[rec["job_id"]] = rec
                            review.append(c)
                            if not args.preview:
                                row = _skip_row_for_evaluation(c)
                                append_log(row)
                                results_today.append(row)
                            continue
                    try:
                        job_detail.save_detail(detail)
                    except Exception as exc:
                        log(f"  gagal menyimpan detail {c['job_id']}: {exc}")
                    fit = _apply_detail_to_candidate(c, detail, profile, ai_plan)
                    if (key_of(c.get("title", ""), c.get("company", "")) in done
                            or is_blocked_company(company_key(c.get("company", "")), blocked)):
                        fit = job_eval.rejected_result(
                            "Judul dan perusahaan ini sudah tercatat pernah dilamar; lewati agar tidak dobel.",
                            tag="riwayat",
                        )
                        c["fit"] = fit
                        c["score"] = 0
                        c["why"] = fit["why"]
                    rec = _evaluation_record(c)
                    rec["status"] = (
                        "preview" if args.preview
                        else "pending" if fit["decision"] == job_eval.DECISION_RECOMMENDED
                        else "skipped"
                    )
                    rec["status_note"] = fit.get("note", "") if rec["status"] == "skipped" else ""
                    evaluations.append(rec)
                    eval_by_id[rec["job_id"]] = rec
                    if fit["decision"] == job_eval.DECISION_RECOMMENDED:
                        recommended.append(c)
                    elif fit["decision"] == job_eval.DECISION_REVIEW:
                        review.append(c)
                        log(f"  tinjau: {c.get('title', '')[:45]} | {c.get('company', '')[:30]} | {fit['note']}")
                        if not args.preview:
                            row = _skip_row_for_evaluation(c)
                            append_log(row)
                            results_today.append(row)
                    else:
                        rejected_count += 1
                        log(f"  lewati: {c.get('title', '')[:45]} | {c.get('company', '')[:30]} | {fit['note']}")
                        if not args.preview:
                            row = _skip_row_for_evaluation(c)
                            append_log(row)
                            results_today.append(row)

                recommended.sort(key=lambda c: (
                    -int(c.get("score", 0) or 0),
                    -salary_value(c.get("salary")),
                    -int(c.get("discovery_score", 0) or 0),
                ))
                review.sort(key=lambda c: (-int(c.get("score", 0) or 0), -salary_value(c.get("salary"))))
                log(
                    f"keputusan seleksi: {len(recommended)} direkomendasikan, "
                    f"{len(review)} perlu ditinjau, {rejected_count} tidak memenuhi syarat"
                )
                if args.preview:
                    shown = recommended[:args.preview]
                    remaining = args.preview - len(shown)
                    if remaining > 0:
                        shown = shown + review[:remaining]
                    if not shown:
                        print("Tidak ada kandidat yang direkomendasikan atau perlu ditinjau.")
                    for c in shown:
                        print("\n".join(_preview_lines(c)))
                        print()
                    log("mode preview: tidak ada lamaran dikirim")

                for c in ([] if args.preview else recommended):
                    if args.dry_run:
                        if attempts >= budget:
                            break
                    elif sent >= budget:
                        break
                    checkpoint()
                    rec = eval_by_id.get(str(c.get("job_id", "")))
                    apply_candidate(c, rec, queue_item=None, origin="new")
            finally:
                try:
                    ctx.close()
                except Exception:
                    pass
    except engine_control.AutomationPaused as exc:
        paused_note = str(exc)
        log(f"DIJEDA: {exc} - bot berhenti di checkpoint aman.")
    except Exception:
        fatal = traceback.format_exc()
        log(fatal)

    emit_reports()
    return 1 if fatal or report_failed else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except engine_control.AutomationPaused as exc:
        log(f"DIJEDA: {exc} - bot berhenti di checkpoint aman.")
        sys.exit(0)
    except Exception:
        traceback.print_exc()
        sys.exit(1)

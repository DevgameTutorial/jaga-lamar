"""Laporan harian lamaran JobStreet dalam Excel dan Word.

Data diambil dari ``JAGALAMAR_DATA_DIR/applied-log.csv`` (lamaran berstatus
sent) lalu dilengkapi detail dari ``JAGALAMAR_DATA_DIR/details/<job_id>.json``.
Semua lokasi data dibaca dari environment runtime plugin.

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
BASE = "https://id.jobstreet.com"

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
    }


# ---------------------------------------------------------------- excel
HDR_FILL = PatternFill("solid", fgColor="1F4E79")
HDR_FONT = Font(color="FFFFFF", bold=True, size=10)
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="top", wrap_text=True)
THIN = Side(style="thin", color="C9D3E0")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
ALT_FILL = PatternFill("solid", fgColor="F2F6FB")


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


def build_excel(date_label, items, path):
    wb = Workbook()

    # ---------------- Daftar Lamaran
    ws = wb.active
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
        vals = [n, it["ts"], it["title"], it["company"], it["work_type"], it["classification"],
                it["work_arrangement"], it["location"], it["salary"], it["score"], it["why"],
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
        vals = [n, it["title"], it["company"], it["work_type"], it["classification"],
                it["work_arrangement"], it["location"], it["salary"], desc,
                it["questions"] or "-", it["answers"] or "-",
                it["company_profile"] or "-", it["posted"] or "-", it["ts"],
                it["score"], it["why"], it["source"], it["variant"], it["url"]]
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
        ("Skor Seleksi", "Skor bot dihitung dari bobot kata kunci judul dan klasifikasi pada konfigurasi."),
        ("Alasan Seleksi", "Kata kunci yang membuat lowongan lolos filter."),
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


def build_docx(date_label, items, path):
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

    h = doc.add_heading(f"Laporan Lamaran JobStreet - {date_label}", level=0)
    for run in h.runs:
        run.font.color.rgb = RGBColor(0x1F, 0x4E, 0x79)
    doc.add_paragraph(f"{len(items)} lamaran berhasil terkirim. Detail diambil dari halaman lowongan JobStreet.")

    # tabel ringkasan
    doc.add_heading("Ringkasan", level=1)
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
            ("Alasan seleksi", it["why"] or "-"),
            ("Sumber lowongan", it["source"] or "-"),
            ("Varian surat", it["variant"] or "-"),
        ]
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

    doc.core_properties.title = f"Laporan Lamaran JobStreet {date_label}"
    doc.save(path)


# ---------------------------------------------------------------- main
def generate_daily_report(date_str=None, refresh=False, include_all=False):
    if not date_str:
        date_str = datetime.now().strftime("%Y-%m-%d")
    rows = sent_rows(date_str=date_str, include_all=include_all)
    if not rows:
        print("tidak ada lamaran terkirim untuk dilaporkan", flush=True)
        return None, None
    ensure_details(rows, refresh=refresh)
    items = [enrich(r) for r in rows]
    REPORTS_DIR.mkdir(exist_ok=True)
    suffix = f"sd-{date_str}" if include_all else date_str
    xlsx = REPORTS_DIR / f"laporan-lamaran-{suffix}.xlsx"
    docx_path = REPORTS_DIR / f"laporan-lamaran-{suffix}.docx"
    build_excel(suffix, items, xlsx)
    build_docx(suffix, items, docx_path)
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

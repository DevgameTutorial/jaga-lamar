"""Penilaian lowongan berdasarkan halaman detail dan profil terkonfirmasi.

Modul ini murni: tidak membuka browser, tidak menulis berkas, dan tidak memanggil
model. Semua bukti berasal dari ``observation`` yang dikirim pemanggil. Skor
0--10 di sini adalah skor bukti lowongan, bukan peluang diterima kerja.
"""

from __future__ import annotations

import re
from typing import Any


EVAL_VERSION = 2
MIN_DESCRIPTION_CHARS = 80
ANON_COMPANY = "pengiklan anonim"
EDUCATION_BLOCK_TERMS = ("pengajaran", "pendidikan", "pelatihan", "education", "teaching")

DECISION_RECOMMENDED = "recommended"
DECISION_REVIEW = "review"
DECISION_REJECTED = "rejected"

DECISION_LABELS = {
    DECISION_RECOMMENDED: "Direkomendasikan",
    DECISION_REVIEW: "Perlu ditinjau",
    DECISION_REJECTED: "Tidak memenuhi syarat",
}

# JobStreet sering hanya menampilkan kota/kabupaten di kartu dan terkadang di
# halaman detail. Peta kecil ini menghubungkan kecamatan yang umum dicari ke
# wilayah induknya agar lowongan tidak terbuang hanya karena tingkat geografis
# teksnya berbeda. Kecamatan di luar peta tetap dicocokkan persis.
AREA_REGIONS = {
    # Kabupaten Bogor dan Kota Bogor
    "gunung putri": ("bogor",),
    "kelapa nunggal": ("bogor",),
    "klapanunggal": ("bogor",),
    "cileungsi": ("bogor",),
    "cibinong": ("bogor",),
    "citeureup": ("bogor",),
    "bojonggede": ("bogor",),
    "tajurhalang": ("bogor",),
    "parung": ("bogor",),
    "sukaraja": ("bogor",),
    "sentul": ("bogor",),
    "babakan madang": ("bogor",),
    "ciawi": ("bogor",),
    "cisarua": ("bogor",),
    "megamendung": ("bogor",),
    "caringin": ("bogor",),
    "cigombong": ("bogor",),
    "cijeruk": ("bogor",),
    "tamansari": ("bogor",),
    "ciomas": ("bogor",),
    "dramaga": ("bogor",),
    "ciampea": ("bogor",),
    "leuwiliang": ("bogor",),
    "cibungbulang": ("bogor",),
    "rumpin": ("bogor",),
    "ciseeng": ("bogor",),
    "gunung sindur": ("bogor",),
    "gunungsindur": ("bogor",),
    "kemang": ("bogor",),
    "parung panjang": ("bogor",),
    "tenjo": ("bogor",),
    "jonggol": ("bogor",),
    "cariu": ("bogor",),
    "tanjungsari": ("bogor",),
    "sukajaya": ("bogor",),
    "jasinga": ("bogor",),
    "nanggung": ("bogor",),
    "cigudeg": ("bogor",),
    "bogor tengah": ("bogor",),
    "bogor selatan": ("bogor",),
    "bogor utara": ("bogor",),
    "bogor timur": ("bogor",),
    "bogor barat": ("bogor",),
    "tanah sareal": ("bogor",),
    # Depok
    "beji": ("depok",),
    "bojongsari": ("depok",),
    "cilodong": ("depok",),
    "cimanggis": ("depok",),
    "cinere": ("depok",),
    "limo": ("depok",),
    "pancoran mas": ("depok",),
    "sawangan": ("depok",),
    "sukmajaya": ("depok",),
    "tapos": ("depok",),
    "margonda": ("depok",),
}
AREA_ALIASES = {
    "kelapa nunggal": ("klapanunggal",),
    "klapanunggal": ("kelapa nunggal",),
}

_SKILL_LEAD = re.compile(
    r"^(?:menguasai|memahami|mahir(?:\s+dalam)?|terbiasa(?:\s+dengan)?|"
    r"mampu(?:\s+menggunakan)?|bisa(?:\s+menggunakan)?|"
    r"familiar(?:\s+with)?|proficient(?:\s+in)?|pengalaman(?:\s+dalam)?)\s+",
    re.I,
)
_NUMBER = re.compile(r"(?<![\d])(\d+(?:[.,]\d+)*)")
_UNIT_WORDS = {
    "juta": 1_000_000,
    "jt": 1_000_000,
    "million": 1_000_000,
    "mio": 1_000_000,
    "miliar": 1_000_000_000,
    "milyar": 1_000_000_000,
    "ribu": 1_000,
    "rb": 1_000,
    "thousand": 1_000,
    "k": 1_000,
}
_UNIT_PATTERN = "|".join(sorted(map(re.escape, _UNIT_WORDS), key=len, reverse=True))
_UNIT_AFTER = re.compile(rf"^\s*({_UNIT_PATTERN})\b")


def text_of(value: Any) -> str:
    return str(value or "").strip()


def fold(value: Any) -> str:
    return re.sub(r"\s+", " ", text_of(value)).casefold().strip()


def hit(text: Any, keyword: Any) -> bool:
    """Cocokkan kata utuh; tanda seperti C# dan C++ dicocokkan apa adanya."""
    needle = fold(keyword)
    haystack = fold(text)
    if not needle or not haystack:
        return False
    if re.search(r"[^a-z0-9 ]", needle):
        return needle in haystack
    return re.search(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", haystack) is not None


def first_hit(text: Any, keywords: Any) -> str:
    for keyword in keywords or []:
        if hit(text, keyword):
            return text_of(keyword)
    return ""


_ROLE_KEYWORD = re.compile(
    r"^(full stack|fullstack|backend|frontend|web|software)\s+(developer|engineer|programmer)$"
)


def _keyword_variants(keyword: Any) -> list[str]:
    """Varian sederhana untuk frasa peran, tanpa melonggarkan daftar blokir."""
    base = fold(keyword)
    if not base:
        return []
    match = _ROLE_KEYWORD.match(base)
    if not match:
        return [base]
    modifier = match.group(1)
    return [f"{modifier} {noun}" for noun in ("developer", "engineer", "programmer")]


def keyword_hit(text: Any, keyword: Any) -> bool:
    return any(hit(text, variant) for variant in _keyword_variants(keyword))


def _numeric_value(token: str, unit: str) -> float:
    raw = token.strip()
    if not raw:
        return 0.0
    if unit:
        if "," in raw and "." in raw:
            decimal = "," if raw.rfind(",") > raw.rfind(".") else "."
            thousands = "." if decimal == "," else ","
            raw = raw.replace(thousands, "")
            raw = raw.replace(decimal, ".")
        elif "," in raw:
            parts = raw.split(",")
            if len(parts) == 2 and len(parts[1]) <= 2:
                raw = raw.replace(",", ".")
            else:
                raw = raw.replace(",", "")
        elif "." in raw:
            parts = raw.split(".")
            if not (len(parts) == 2 and len(parts[1]) <= 2):
                raw = raw.replace(".", "")
    else:
        if "," in raw and "." in raw:
            last = max(raw.rfind(","), raw.rfind("."))
            tail = raw[last + 1:]
            if len(tail) <= 2:
                head = raw[:last].replace(".", "").replace(",", "")
                raw = f"{head}.{tail}"
            else:
                raw = raw.replace(".", "").replace(",", "")
        elif "," in raw:
            parts = raw.split(",")
            if len(parts) == 2 and len(parts[1]) != 3:
                raw = raw.replace(",", ".")
            else:
                raw = raw.replace(",", "")
        elif "." in raw:
            parts = raw.split(".")
            if len(parts) > 1 and all(len(part) == 3 for part in parts[1:]):
                raw = raw.replace(".", "")
    try:
        number = float(raw)
    except ValueError:
        return 0.0
    return number * _UNIT_WORDS.get(unit, 1)


def _looks_like_full_amount(token: str) -> bool:
    """True untuk angka rupiah penuh, bukan angka singkat seperti '5' pada '5-7 juta'."""
    raw = token.strip(".,")
    if not raw:
        return False
    if not any(sep in raw for sep in ".,"):
        return len(raw) >= 4
    if "," in raw and "." in raw:
        return True
    sep = "." if "." in raw else ","
    parts = raw.split(sep)
    return len(parts) >= 2 and all(len(part) == 3 for part in parts[1:])


def salary_value(salary: Any) -> int:
    """Ambil batas bawah gaji bulanan dalam rupiah; teks kosong menjadi 0.

    Mendukung format Indonesia dan Inggris yang umum: ``Rp 5.500.000``,
    ``Rp 5,5 juta``, ``Rp 3.5 juta``, ``Rp 4-6 juta``, ``6 million``. Nilai
    0 selalu berarti gaji tidak diketahui, bukan gaji nol rupiah.
    """
    raw = text_of(salary).lower().replace("\u00a0", " ")
    if not raw:
        return 0
    numbers = list(_NUMBER.finditer(raw))
    if not numbers:
        return 0
    entries: list[list[Any]] = []
    for match in numbers:
        tail = raw[match.end():match.end() + 24]
        unit_match = _UNIT_AFTER.match(tail)
        entries.append([match.group(1), unit_match.group(1) if unit_match else ""])
    fallback_unit = next((entry[1] for entry in entries if entry[1]), "")
    values: list[float] = []
    for token, unit in entries:
        use_unit = unit
        if not use_unit and fallback_unit and not _looks_like_full_amount(token):
            use_unit = fallback_unit
        number = _numeric_value(token, use_unit)
        if number > 0:
            values.append(number)
    if not values:
        return 0
    value = min(values)
    if re.search(r"per\s*tahun|per\s*year|/\s*tahun|/\s*year|annual|yearly|tahunan", raw):
        value /= 12
    return int(round(value))


def profile_skills(profile: dict[str, Any] | None) -> list[str]:
    """Ambil daftar keterampilan yang ditulis pemilik di profil.

    Profil tetap sumber kebenaran. Fungsi ini hanya memecah teks menjadi frasa;
    tidak menambah atau menyimpulkan keterampilan baru.
    """
    raw = text_of((profile or {}).get("keterampilan"))
    if not raw:
        return []
    raw = re.sub(r"[()]", ",", raw)
    skills: list[str] = []
    seen: set[str] = set()
    for chunk in re.split(r"[\n\r,;•●|]+", raw):
        cleaned = re.sub(r"^[\s\-–—*]+", "", chunk).strip(" .:—-")
        cleaned = _SKILL_LEAD.sub("", cleaned).strip()
        pieces = re.split(r"\s+(?:dan|serta|&)\s+", cleaned, flags=re.I)
        for piece in pieces:
            piece = piece.strip(" .:—-")
            key = fold(piece)
            if len(key) < 2 or key in {"dan", "atau", "dll", "lainnya", "sebagainya", "etc"}:
                continue
            if key in seen:
                continue
            seen.add(key)
            skills.append(piece)
    return skills


def area_match_kind(location: Any, areas: Any) -> str:
    """Kembalikan ``direct``, ``region``, ``parent``, atau kosong untuk lokasi lowongan.

    ``region`` berarti pengguna secara eksplisit menerima nama kota/kabupaten
    (misalnya "Kabupaten Bogor") sehingga label kota tanpa awalan di lowongan
    tetap dianggap cocok. ``parent`` hanya dugaan dari kecamatan dan diterima
    untuk membuka detail, bukan untuk meloloskan lokasi di tahap akhir.
    """
    loc = fold(location)
    if not loc:
        return ""
    active = [fold(area) for area in (areas or []) if fold(area)]
    for area in active:
        if area in loc:
            return "direct"
        for alias in AREA_ALIASES.get(area, ()):
            if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", loc):
                return "direct"
    for area in active:
        prefix = re.match(r"^(?:kota|kabupaten|kab\.?|kecamatan|kec\.?)\s+", area)
        if prefix:
            base = area[prefix.end():].strip()
            if base and re.search(rf"(?<![a-z0-9]){re.escape(base)}(?![a-z0-9])", loc):
                return "region"
    for area in active:
        prefix = re.match(r"^(?:kota|kabupaten|kab\.?|kecamatan|kec\.?)\s+", area)
        base = area[prefix.end():].strip() if prefix else area
        for parent in AREA_REGIONS.get(base, ()) or AREA_REGIONS.get(area, ()):
            if re.search(rf"(?<![a-z]){re.escape(parent)}(?![a-z])", loc):
                return "parent"
    return ""


def in_area(location: Any, areas: Any, *, allow_parent: bool = False) -> bool:
    kind = area_match_kind(location, areas)
    return kind in ("direct", "region") or (allow_parent and kind == "parent")


def title_blocked(title: Any, blocked: Any) -> bool:
    clean = re.sub(r"\s+", " ", re.sub(r"[()\[\]/,\-]", " ", fold(title)))
    return any(fold(keyword) in clean for keyword in (blocked or []) if fold(keyword))


def _quote(text: str, keyword: str, limit: int = 220) -> str:
    chunks = re.split(r"(?<=[.!?])\s+|\n+", text_of(text))
    for chunk in chunks:
        clean = re.sub(r"\s+", " ", chunk).strip(" -•●|")
        if clean and keyword_hit(clean, keyword):
            return clean[:limit] + ("..." if len(clean) > limit else "")
    clean = re.sub(r"\s+", " ", text_of(text))
    return clean[:limit] + ("..." if len(clean) > limit else "")


_HEADING_STOP = {"a", "an", "and", "dan", "di", "for", "ke", "of", "the", "untuk", "yang"}


def _heading_key(text: Any) -> str:
    words = re.findall(r"[a-z0-9]+", fold(text).replace("&", " and "))
    return " ".join(word for word in words if word not in _HEADING_STOP)


def _description_body(description: str, title: str) -> str:
    """Buang baris pembuka yang hanya mengulang judul lowongan.

    Sebagian halaman JobStreet menyalin judul ke awal ``jobAdDetails``. Baris
    itu bukan bukti isi pekerjaan; tanpa dibuang, judul palsu bisa lolos dua
    kali sebagai judul dan sebagai deskripsi.
    """
    title_key = _heading_key(title)
    if not title_key:
        return description
    lines = description.splitlines()
    kept: list[str] = []
    for index, line in enumerate(lines):
        if index < 3 and line.strip() and _heading_key(line) == title_key:
            continue
        kept.append(line)
    return "\n".join(kept).strip()


def _matched(text: str, keywords: list[str]) -> list[str]:
    return [keyword for keyword in keywords if keyword_hit(text, keyword)]


def _keywords(config: dict[str, Any]) -> list[str]:
    keywords: list[str] = []
    for raw in config.get("keywords") or []:
        keyword = text_of(raw)
        if keyword and fold(keyword) not in {fold(item) for item in keywords}:
            keywords.append(keyword)
    return keywords


def _empty_result(
    decision: str,
    *,
    score: int = 0,
    why: str = "",
    reasons: list[str] | None = None,
    warnings: list[str] | None = None,
    evidence: list[dict[str, Any]] | None = None,
    missing: list[str] | None = None,
    title_hits: list[str] | None = None,
    classification_hits: list[str] | None = None,
    description_hits: list[str] | None = None,
    skill_hits: list[str] | None = None,
    salary: int = 0,
) -> dict[str, Any]:
    reasons = list(reasons or [])
    return {
        "version": EVAL_VERSION,
        "decision": decision,
        "label": DECISION_LABELS.get(decision, decision),
        "score": max(0, min(10, int(score))),
        "why": why,
        "note": reasons[0] if reasons else why,
        "reasons": reasons,
        "warnings": list(warnings or []),
        "evidence": list(evidence or []),
        "missing": list(missing or []),
        "role_hits": {
            "title": list(title_hits or []),
            "classification": list(classification_hits or []),
            "description": list(description_hits or []),
        },
        "skill_hits": list(skill_hits or []),
        "salary_value": int(salary or 0),
    }


def review_result(reason: str) -> dict[str, Any]:
    """Hasil aman ketika halaman detail tidak dapat dipercaya atau dibaca."""
    return _empty_result(
        DECISION_REVIEW,
        why="tinjau:halaman-detail-tidak-terbaca",
        reasons=[reason],
        missing=["deskripsi", "halaman detail"],
    )


def rejected_result(reason: str, *, tag: str = "tidak-layak") -> dict[str, Any]:
    """Hasil tolak untuk pemeriksaan di luar isi lowongan, misalnya riwayat lamaran."""
    return _empty_result(
        DECISION_REJECTED,
        why=f"tolak:{tag}",
        reasons=[reason],
    )


def merge_observation(card: dict[str, Any] | None, detail: dict[str, Any] | None) -> dict[str, Any]:
    """Gabungkan kartu dan detail; nilai detail yang tidak kosong menang."""
    merged = {
        key: "" for key in (
            "job_id", "title", "company", "location", "salary", "work_type",
            "classification", "subclassification", "description", "posted", "company_profile",
        )
    }
    merged.update({key: value for key, value in (card or {}).items() if value is not None})
    for key, value in (detail or {}).items():
        if key in {"title", "company", "location", "salary", "work_type", "classification",
                   "subclassification", "description", "posted", "company_profile"} and text_of(value):
            merged[key] = value
    if detail and not text_of(merged.get("description")):
        merged["description"] = ""
    return merged


def evaluate_job(
    observation: dict[str, Any] | None,
    config: dict[str, Any] | None,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Nilai satu lowongan dari detail lengkap yang sudah dibaca.

    Aturan keputusan:
    - Konflik dengan syarat objektif atau daftar blokir: ``rejected``.
    - Deskripsi tidak terbaca, terlalu pendek, atau tidak ada kata kunci: ``review``.
    - Kata kunci peran tidak muncul di deskripsi: ``rejected`` (judul saja tidak cukup).
    - Skor bukti di bawah ``min_score``: ``rejected``.
    - Selain itu: ``recommended``.
    """
    obs = observation or {}
    config = config or {}
    sel = config.get("selection") or {}
    title = text_of(obs.get("title"))
    company = text_of(obs.get("company"))
    location = text_of(obs.get("location"))
    salary_text = text_of(obs.get("salary"))
    classification = " ".join(part for part in (text_of(obs.get("classification")), text_of(obs.get("subclassification"))) if part)
    description = text_of(obs.get("description"))
    body = _description_body(description, title)
    keywords = _keywords(config)
    skills = profile_skills(profile)
    min_score = int(sel.get("min_score", 5) or 0)
    expected = int(config.get("expected_salary", 0) or 0)
    floor = int(sel.get("min_listed_salary", 0) or 0)
    salary = salary_value(salary_text)

    title_hits = _matched(title, keywords)
    classification_hits = _matched(classification, keywords)
    description_hits = _matched(body, keywords)
    skill_hits = [skill for skill in skills if hit(body, skill)]
    role_text = f"{title} {classification} {body}"

    evidence: list[dict[str, Any]] = []
    for keyword in description_hits[:3]:
        evidence.append({"source": "description", "keyword": keyword, "quote": _quote(body, keyword)})
    for keyword in title_hits[:2]:
        evidence.append({"source": "title", "keyword": keyword, "quote": title})
    for skill in skill_hits[:2]:
        evidence.append({"source": "profile_skill", "skill": skill, "quote": _quote(body, skill)})

    hard: list[tuple[str, str]] = []
    blocked_title = first_hit(title, sel.get("skip_title_keywords") or []) or (
        next((kw for kw in (config.get("skip_title_keywords") or []) if title_blocked(title, [kw])), "")
    )
    if blocked_title:
        hard.append((f"judul-diblokir:{blocked_title}", f"Judul mengandung istilah yang diblokir: {blocked_title}."))

    hidden_terms = (sel.get("hard_exclude") or []) + (sel.get("stack_block") or [])
    blocked = first_hit(role_text, hidden_terms)
    if blocked:
        hard.append((f"buang:{blocked}", f"Lowongan menyebut istilah yang dikecualikan: {blocked}."))

    description_blocked = first_hit(role_text, sel.get("description_block") or [])
    if description_blocked:
        hard.append((f"deskripsi-buang:{description_blocked}", f"Deskripsi menyebut hal yang dikecualikan: {description_blocked}."))

    education = first_hit(classification, EDUCATION_BLOCK_TERMS)
    if education:
        hard.append(("kategori-pendidikan", f"Kategori pendidikan atau pelatihan tidak diproses otomatis ({classification[:100]})."))

    if salary and floor and salary < floor:
        hard.append((f"gaji-terlalu-kecil:{salary}", f"Gaji tercantum {salary_text} di bawah batas minimum Rp{floor:,.0f}.".replace(",", ".")))

    areas = config.get("areas") or []
    location_kind = area_match_kind(location, areas) if areas and location else ""
    if areas and location and not location_kind:
        hard.append(("lokasi-di-luar-area", f"Lokasi {location} tidak termasuk area yang diterima."))

    if sel.get("skip_anonymous") and ANON_COMPANY in fold(company):
        hard.append(("pengiklan-anonim", "Lowongan berasal dari pengiklan anonim yang dikecualikan."))

    warnings: list[str] = []
    missing: list[str] = []
    if areas and not location:
        missing.append("lokasi")
        warnings.append("Lokasi tidak tercantum di lowongan; area tidak dapat dipastikan.")
    if not salary:
        missing.append("gaji tercantum")
        warnings.append("Gaji tidak dicantumkan; batas minimum hanya berlaku untuk gaji yang tersedia.")
    elif floor and salary < floor:
        pass
    elif expected and salary < expected:
        warnings.append(f"Gaji tercantum di bawah harapan Rp{expected:,.0f}.".replace(",", "."))

    score = 0
    if description_hits:
        score += 5
        if len(description_hits) >= 2:
            score += 1
    if title_hits:
        score += 2
        if len(title_hits) >= 2:
            score += 1
    if classification_hits:
        score += 1
    score += min(2, len(skill_hits))
    if salary and (expected <= 0 or salary >= expected):
        score += 1
    score = max(0, min(10, score))

    positive_reasons: list[str] = []
    for keyword in description_hits[:3]:
        positive_reasons.append(f'Deskripsi menyebut "{keyword}": "{_quote(body, keyword)}"')
    for skill in skill_hits[:2]:
        positive_reasons.append(f'Keterampilan profil "{skill}" disebut di lowongan.')
    for keyword in title_hits[:2]:
        positive_reasons.append(f'Judul memuat "{keyword}".')
    if classification_hits:
        positive_reasons.append(f'Kategori lowongan cocok: "{classification_hits[0]}".')
    if salary and expected > 0 and salary >= expected:
        positive_reasons.append(f"Gaji tercantum Rp{salary:,.0f} memenuhi harapan Rp{expected:,.0f}.".replace(",", "."))

    why_tags: list[str] = []
    for prefix, values in (("deskripsi", description_hits), ("judul", title_hits), ("kategori", classification_hits)):
        for value in values[:3]:
            why_tags.append(f"{prefix}:{value}")
        if len(values) > 3:
            why_tags.append(f"{prefix}+{len(values) - 3}")
    for skill in skill_hits[:3]:
        why_tags.append(f"keterampilan:{skill}")
    if salary and (expected <= 0 or salary >= expected):
        why_tags.append("gaji>=harapan")

    hard_tags = [tag for tag, _ in hard]
    hard_reasons = [reason for _, reason in hard]

    if hard:
        return _empty_result(
            DECISION_REJECTED,
            score=score,
            why=",".join([f"tolak:{tag}" for tag in hard_tags[:3]] + why_tags[:6]),
            reasons=hard_reasons + positive_reasons[:3],
            warnings=warnings,
            evidence=evidence,
            missing=missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )

    compact_description = re.sub(r"\s+", " ", body).strip()
    if len(compact_description) < MIN_DESCRIPTION_CHARS:
        return _empty_result(
            DECISION_REVIEW,
            score=score,
            why="tinjau:deskripsi-terlalu-pendek",
            reasons=["Deskripsi lowongan kosong atau terlalu pendek untuk dinilai dengan aman."],
            warnings=warnings,
            evidence=evidence,
            missing=["deskripsi yang dapat dibaca"] + missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )
    if not keywords:
        return _empty_result(
            DECISION_REVIEW,
            score=score,
            why="tinjau:tanpa-kata-kunci",
            reasons=["Kata kunci pekerjaan belum diatur, jadi kecocokan tidak dapat dinilai."],
            warnings=warnings,
            evidence=evidence,
            missing=["kata kunci pekerjaan"] + missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )
    evidence_groups = sum(bool(group) for group in (
        description_hits, title_hits, classification_hits, skill_hits,
    ))
    # Judul saja, atau satu kata kunci yang muncul sendirian, belum cukup.
    # Lowongan boleh lolos bila buktinya datang dari dua kelompok berbeda
    # (misalnya judul + keterampilan profil, atau kategori + keterampilan
    # profil), atau bila deskripsi menyebut dua kata kunci peran berbeda.
    sufficient_evidence = evidence_groups >= 2 or len(description_hits) >= 2
    if not sufficient_evidence:
        found = []
        if description_hits:
            found.append("deskripsi menyebut " + ", ".join(f'"{item}"' for item in description_hits[:2]))
        if title_hits:
            found.append("judul memuat " + ", ".join(f'"{item}"' for item in title_hits[:2]))
        if classification_hits:
            found.append("kategori cocok " + ", ".join(f'"{item}"' for item in classification_hits[:2]))
        if skill_hits:
            found.append("keterampilan profil muncul: " + ", ".join(skill_hits[:2]))
        proof = "; ".join(found) if found else "tidak ada sinyal yang cocok"
        return _empty_result(
            DECISION_REJECTED,
            score=score,
            why="tolak:bukti-tidak-cukup," + ",".join(why_tags[:5]),
            reasons=[
                f"Bukti lowongan belum cukup: {proof}. Diperlukan sedikitnya dua sinyal bukti "
                "yang berbeda (deskripsi, judul, kategori, keterampilan profil), atau dua kata kunci peran di deskripsi.",
                *positive_reasons[:3],
            ],
            warnings=warnings,
            evidence=evidence,
            missing=missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )
    if not description_hits:
        # Bukan gagal, tetapi beri tahu pembaca bahwa bukti utamanya bukan
        # kecocokan frasa di deskripsi.
        support = []
        if title_hits:
            support.append("judul")
        if classification_hits:
            support.append("kategori")
        if skill_hits:
            support.append("keterampilan profil")
        if support:
            positive_reasons.insert(
                0,
                "Deskripsi tidak menyebut kata kunci peran; kecocokan bersandar pada "
                + ", ".join(support[:3]) + ", bukan judul semata.",
            )
    if score < min_score:
        return _empty_result(
            DECISION_REJECTED,
            score=score,
            why=",".join([f"skor-kurang:{score}<{min_score}"] + why_tags[:7]),
            reasons=[f"Skor bukti {score}/10 masih di bawah nilai kecocokan minimum {min_score}.", *positive_reasons[:3]],
            warnings=warnings,
            evidence=evidence,
            missing=missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )
    if location_kind == "parent":
        return _empty_result(
            DECISION_REVIEW,
            score=score,
            why="tinjau:lokasi-kota-induk",
            reasons=[
                f"Lokasi hanya menyebut wilayah induk ({location}), jadi kecamatannya belum dapat dipastikan. "
                "Tambahkan nama kota ke lokasi yang diterima bila seluruh kota itu boleh, atau tinjau manual."
            ],
            warnings=warnings,
            evidence=evidence,
            missing=["kecamatan yang dapat dipastikan"] + missing,
            title_hits=title_hits,
            classification_hits=classification_hits,
            description_hits=description_hits,
            skill_hits=skill_hits,
            salary=salary,
        )

    return _empty_result(
        DECISION_RECOMMENDED,
        score=score,
        why=",".join([f"skor:{score}"] + why_tags[:8]),
        reasons=positive_reasons,
        warnings=warnings,
        evidence=evidence,
        missing=missing,
        title_hits=title_hits,
        classification_hits=classification_hits,
        description_hits=description_hits,
        skill_hits=skill_hits,
        salary=salary,
    )

"""Renderer surat generik milik mesin JagaLamar.

Templat dan profil dibaca dari berkas data plugin, bukan dari kode. Tidak ada
teks atau identitas pribadi yang disimpan di modul ini.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

try:
    from . import runtime_paths
except ImportError:  # dijalankan sebagai modul top-level dari folder engine
    import runtime_paths


class LetterTemplateError(RuntimeError):
    """Templat, varian, placeholder, atau profil surat tidak valid."""


PLACEHOLDER_RE = re.compile(r"{{\s*([A-Za-z_][A-Za-z0-9_]*)\s*}}")

PROFILE_FIELDS: dict[str, tuple[str, ...]] = {
    "nama": ("nama", "name", "full_name", "fullname"),
    "kota": ("kota", "city", "domisili", "location"),
    "email": ("email", "email_address"),
    "telepon": ("telepon", "phone", "telephone", "telp", "no_hp"),
    "ringkasan": ("ringkasan", "summary", "about", "about_me"),
    "pendidikan": ("pendidikan", "education"),
    "pengalaman": ("pengalaman", "experience"),
    "keterampilan": ("keterampilan", "skills", "skill"),
    "sertifikasi": ("sertifikasi", "certifications", "certification"),
    "portofolio": ("portofolio", "portfolio"),
    "ketersediaan": ("ketersediaan", "availability"),
}

GENERATED_FIELDS = ("nama_posisi", "nama_perusahaan")


def _read_json(path: Path, label: str) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError as exc:
        raise LetterTemplateError(f"{label} tidak ditemukan: {path.name}") from exc
    except (OSError, ValueError) as exc:
        raise LetterTemplateError(f"{label} tidak dapat dibaca: {exc}") from exc


def _data_dir() -> Path:
    try:
        return runtime_paths.data_dir()
    except runtime_paths.RuntimeConfigError as exc:
        raise LetterTemplateError(str(exc)) from exc


def load_letters() -> dict[str, Any]:
    """Muat katalog surat dari DATA_DIR/letters.json.

    Bila berkas data belum ada, templat generik bawaan paket dipakai. Berkas
    yang ada tetapi rusak atau tidak lengkap selalu menghasilkan error jelas.
    """
    data_path = _data_dir() / "letters.json"
    source = data_path if data_path.exists() else runtime_paths.DEFAULT_LETTERS_FILE
    data = _read_json(source, "Katalog surat")
    if not isinstance(data, dict):
        raise LetterTemplateError("Katalog surat harus berupa objek JSON.")

    default_variant = data.get("defaultVariant")
    if not isinstance(default_variant, str) or not default_variant.strip():
        raise LetterTemplateError("Katalog surat memerlukan 'defaultVariant' berupa teks.")
    default_variant = default_variant.strip()

    raw_variants = data.get("variants")
    if not isinstance(raw_variants, list) or not raw_variants:
        raise LetterTemplateError("Katalog surat memerlukan daftar 'variants' yang tidak kosong.")
    variants: dict[str, dict[str, str]] = {}
    for index, item in enumerate(raw_variants):
        if not isinstance(item, dict):
            raise LetterTemplateError(f"Varian surat ke-{index + 1} harus berupa objek.")
        variant_id = item.get("id")
        body = item.get("body")
        if not isinstance(variant_id, str) or not variant_id.strip():
            raise LetterTemplateError(f"Varian surat ke-{index + 1} memerlukan 'id' berupa teks.")
        if not isinstance(body, str) or not body.strip():
            raise LetterTemplateError(f"Varian surat '{variant_id.strip()}' memerlukan 'body' berupa teks.")
        key = variant_id.strip()
        if key in variants:
            raise LetterTemplateError(f"Id varian surat duplikat: {key}.")
        label = item.get("label", key)
        if not isinstance(label, str):
            raise LetterTemplateError(f"Label varian surat '{key}' harus berupa teks.")
        variants[key] = {"id": key, "label": label, "body": body}

    if default_variant not in variants:
        raise LetterTemplateError(
            f"Varian default '{default_variant}' tidak ada dalam daftar 'variants'."
        )

    raw_rules = data.get("rules", [])
    if raw_rules is None:
        raw_rules = []
    if not isinstance(raw_rules, list):
        raise LetterTemplateError("'rules' pada katalog surat harus berupa daftar.")
    rules: list[dict[str, Any]] = []
    for index, rule in enumerate(raw_rules):
        if not isinstance(rule, dict):
            raise LetterTemplateError(f"Aturan surat ke-{index + 1} harus berupa objek.")
        matches = rule.get("match")
        variant_id = rule.get("variant")
        if not isinstance(matches, list) or any(not isinstance(word, str) for word in matches):
            raise LetterTemplateError(f"Aturan surat ke-{index + 1} memerlukan 'match' berupa daftar teks.")
        if not isinstance(variant_id, str) or not variant_id.strip():
            raise LetterTemplateError(f"Aturan surat ke-{index + 1} memerlukan 'variant' berupa teks.")
        variant_id = variant_id.strip()
        if variant_id not in variants:
            raise LetterTemplateError(
                f"Aturan surat ke-{index + 1} merujuk varian yang tidak ada: '{variant_id}'."
            )
        rules.append({"match": list(matches), "variant": variant_id})

    return {
        "defaultVariant": default_variant,
        "variants": variants,
        "rules": rules,
    }


def _normalise_key(key: str) -> str:
    return re.sub(r"[\s-]+", "_", str(key).strip().lower())


def _format_profile_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, (list, tuple)):
        parts = [_format_profile_value(item) for item in value]
        return "\n".join(part for part in parts if part)
    if isinstance(value, bool):
        return "Ya" if value else "Tidak"
    return str(value).strip()


def _profile_values(profile: dict[str, Any]) -> dict[str, str]:
    normalised = {_normalise_key(key): value for key, value in profile.items()}
    values: dict[str, str] = {}
    for placeholder, aliases in PROFILE_FIELDS.items():
        found: Any = None
        for alias in aliases:
            if alias in normalised:
                found = normalised[alias]
                break
        values[placeholder] = _format_profile_value(found)
    return values


def load_profile() -> dict[str, str]:
    """Muat profil placeholder dari DATA_DIR/profile.json bila tersedia."""
    path = _data_dir() / "profile.json"
    if not path.exists():
        return _profile_values({})
    data = _read_json(path, "Profil surat")
    if not isinstance(data, dict):
        raise LetterTemplateError("Profil surat harus berupa objek JSON.")
    return _profile_values(data)


def pick_variant(title: str, catalog: dict[str, Any] | None = None) -> str:
    """Pilih varian dari aturan katalog; selain cocok, pakai defaultVariant."""
    active = catalog or load_letters()
    lowered = (title or "").lower()
    for rule in active["rules"]:
        if any(word and word.lower() in lowered for word in rule["match"]):
            return rule["variant"]
    return active["defaultVariant"]


def _render(body: str, values: dict[str, str]) -> str:
    missing: set[str] = set()

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if key not in values:
            missing.add(key)
            return match.group(0)
        return values[key]

    rendered = PLACEHOLDER_RE.sub(replace, body)
    if missing:
        names = ", ".join(sorted(missing))
        raise LetterTemplateError(f"Placeholder surat tidak dikenal: {names}.")
    return rendered.strip()


def build_letter(variant: str | None, position: str, company: str) -> str:
    """Render surat untuk posisi dan perusahaan tertentu.

    Varian yang tidak ada jatuh ke ``defaultVariant``. Bila katalog tidak dapat
    dipakai, ``LetterTemplateError`` dilempar dengan pesan yang menyebut sebabnya.
    """
    catalog = load_letters()
    chosen = variant if variant in catalog["variants"] else catalog["defaultVariant"]
    if chosen not in catalog["variants"]:
        raise LetterTemplateError(
            f"Varian surat '{variant}' tidak ditemukan dan varian default "
            f"'{catalog['defaultVariant']}' juga tidak tersedia."
        )
    values = load_profile()
    values["nama_posisi"] = (position or "").strip()
    values["nama_perusahaan"] = (company or "").strip()
    return _render(catalog["variants"][chosen]["body"], values)

"""Resolusi lokasi data runtime untuk mesin JagaLamar.

Berkas data pengguna selalu berada di bawah ``JAGALAMAR_DATA_DIR``. Folder
``defaults`` hanya berisi konfigurasi umum dan templat surat generik.
"""

from __future__ import annotations

import os
from pathlib import Path


PACKAGE_DIR = Path(__file__).resolve().parent
DEFAULTS_DIR = PACKAGE_DIR / "defaults"
DEFAULT_CONFIG_FILE = DEFAULTS_DIR / "config.json"
DEFAULT_LETTERS_FILE = DEFAULTS_DIR / "letters.json"


class RuntimeConfigError(RuntimeError):
    """Environment runtime wajib tidak tersedia atau tidak valid."""


def data_dir() -> Path:
    raw = os.environ.get("JAGALAMAR_DATA_DIR", "").strip()
    if not raw:
        raise RuntimeConfigError(
            "JAGALAMAR_DATA_DIR wajib diset ke folder data JagaLamar sebelum mesin dijalankan."
        )
    return Path(raw).expanduser().resolve()


def config_file() -> Path:
    return data_dir() / "config.json"


def letters_file() -> Path:
    return data_dir() / "letters.json"


def profile_file() -> Path:
    return data_dir() / "profile.json"


def applied_log_file() -> Path:
    return data_dir() / "applied-log.csv"


def reports_dir() -> Path:
    return data_dir() / "reports"


def details_dir() -> Path:
    return data_dir() / "details"


def browser_profile_dir() -> Path:
    override = os.environ.get("JAGALAMAR_BROWSER_PROFILE", "").strip()
    if override:
        return Path(override).expanduser().resolve()
    return data_dir() / "browser-profile"


def browser_channel() -> str:
    return os.environ.get("JAGALAMAR_BROWSER_CHANNEL", "").strip() or "chrome"

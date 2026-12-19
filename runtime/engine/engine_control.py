"""Gerbang pause milik mesin JagaLamar.

Mesin hanya membaca state milik plugin. State yang hilang, rusak, atau tidak
memiliki ``paused`` bernilai boolean ``false`` dianggap dijeda.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any


DEFAULT_PAUSE_REASON = "Pelamaran otomatis sedang dijeda."


class AutomationPaused(RuntimeError):
    """Dilempar saat state plugin menyatakan pelamaran otomatis dijeda."""


def _state_path() -> Path | None:
    raw = os.environ.get("JAGALAMAR_STATE_FILE", "").strip()
    if not raw:
        return None
    return Path(raw).expanduser()


def _paused_state(reason: str) -> dict[str, Any]:
    return {
        "paused": True,
        "updatedAt": None,
        "reason": reason,
        "source": "fail-safe",
    }


def load_state() -> dict[str, Any]:
    """Baca state.json plugin tanpa menulis atau mengubahnya."""
    path = _state_path()
    if path is None:
        return _paused_state(
            "JAGALAMAR_STATE_FILE belum diset; default aman: dijeda."
        )
    try:
        raw = path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
    except FileNotFoundError:
        return _paused_state(
            "Berkas state plugin belum ada; default aman: dijeda."
        )
    except (OSError, ValueError) as exc:
        return _paused_state(
            f"Berkas state plugin tidak dapat dibaca ({exc}); default aman: dijeda."
        )
    if not isinstance(data, dict):
        return _paused_state(
            "Berkas state plugin tidak valid; default aman: dijeda."
        )

    updated_at = data.get("updatedAt")
    reason_raw = data.get("reason")
    reason = reason_raw.strip() if isinstance(reason_raw, str) else ""
    paused = data.get("paused")
    if paused is not False:
        if paused is True and reason:
            return _paused_state(reason)
        if paused is True:
            return _paused_state(DEFAULT_PAUSE_REASON)
        return _paused_state(
            "Berkas state plugin tidak valid karena 'paused' bukan false; default aman: dijeda."
        )
    return {
        "paused": False,
        "updatedAt": updated_at if isinstance(updated_at, str) else None,
        "reason": reason,
        "source": "state.json",
    }


def is_paused() -> bool:
    return bool(load_state()["paused"])


def pause_reason() -> str:
    state = load_state()
    return str(state.get("reason") or DEFAULT_PAUSE_REASON)


def raise_if_paused() -> None:
    state = load_state()
    if state["paused"]:
        raise AutomationPaused(str(state.get("reason") or DEFAULT_PAUSE_REASON))

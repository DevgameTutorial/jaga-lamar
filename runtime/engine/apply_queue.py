"""Antrean apply berikutnya untuk JagaLamar.

Berkas ``apply-queue.json`` dimiliki bersama oleh Host (tambah/hapus dari
Ruang Kendali) dan mesin ini (mengonsumsi item serta mencatat hasil). Semua
penulisan memakai kunci ``apply-queue.lock`` yang sama dengan sisi Node.
"""

from __future__ import annotations

import json
import os
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

if __package__:
    from . import runtime_paths
else:
    import runtime_paths


QUEUE_VERSION = 1
QUEUE_FILENAME = "apply-queue.json"
LOCK_FILENAME = "apply-queue.lock"
LOCK_TIMEOUT_SECONDS = 3.0
LOCK_STALE_SECONDS = 20.0
HISTORY_LIMIT = 50
RETENTION_DAYS = 7
RUN_KIND = "jagalamar_run"


class QueueError(RuntimeError):
    """Antrean tidak dapat dibaca atau ditulis."""


class QueueLocked(QueueError):
    """Berkas antrean sedang diubah proses lain."""


class QueueFormatError(QueueError):
    """Isi berkas antrean tidak sesuai format."""


def queue_path() -> Path:
    return runtime_paths.data_dir() / QUEUE_FILENAME


def lock_path() -> Path:
    return runtime_paths.data_dir() / LOCK_FILENAME


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _parse_iso(value: Any) -> datetime | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _text(value: Any) -> str:
    return str(value or "").strip()


def _score(value: Any) -> int:
    try:
        return max(0, min(10, int(round(float(value)))))
    except (TypeError, ValueError):
        return 0


def empty_queue() -> dict[str, Any]:
    return {"version": QUEUE_VERSION, "updated_at": None, "items": [], "history": []}


def _normalize_queue(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise QueueFormatError("Isi antrean harus berupa objek JSON.")
    items = data.get("items", [])
    history = data.get("history", [])
    if not isinstance(items, list) or not isinstance(history, list):
        raise QueueFormatError("Daftar item dan riwayat antrean tidak valid.")
    normalized_items = []
    for raw in items:
        if not isinstance(raw, dict):
            continue
        item = dict(raw)
        item["job_id"] = _text(item.get("job_id"))
        if not item["job_id"]:
            continue
        item["score"] = _score(item.get("score", 0))
        normalized_items.append(item)
    normalized_history = [dict(row) for row in history if isinstance(row, dict)]
    return {
        "version": QUEUE_VERSION,
        "updated_at": data.get("updated_at"),
        "items": normalized_items,
        "history": normalized_history[-HISTORY_LIMIT:],
    }


def read_queue() -> dict[str, Any]:
    """Baca antrean tanpa menulis. Berkas hilang dianggap kosong."""
    path = queue_path()
    if not path.exists():
        return empty_queue()
    try:
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as exc:
        raise QueueFormatError(f"Berkas antrean tidak dapat dibaca: {exc}") from exc
    return _normalize_queue(raw)


def write_queue(data: dict[str, Any], *, now: datetime | None = None) -> None:
    path = queue_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized = _normalize_queue(data)
    normalized["updated_at"] = _iso(now or _now())
    temp = path.with_name(f"{path.name}.tmp-{os.getpid()}-{time.time_ns()}")
    temp.write_text(json.dumps(normalized, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


@contextmanager
def queue_lock(*, timeout: float = LOCK_TIMEOUT_SECONDS) -> Iterator[None]:
    """Kunci lintas-proses yang sama dengan sisi Host (Node)."""
    path = lock_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    fd: int | None = None
    while True:
        try:
            fd = os.open(str(path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            break
        except FileExistsError:
            try:
                age = time.time() - path.stat().st_mtime
            except FileNotFoundError:
                continue
            if age > LOCK_STALE_SECONDS:
                try:
                    path.unlink()
                except FileNotFoundError:
                    pass
                continue
            if time.monotonic() - started >= timeout:
                raise QueueLocked("Antrean sedang diubah proses lain. Coba lagi sebentar lagi.")
            time.sleep(0.05)
        except OSError as exc:
            raise QueueError(f"Kunci antrean tidak dapat dibuat: {exc}") from exc
    try:
        os.write(fd, f"{os.getpid()} {time.time():.3f}\n".encode("ascii"))
        yield
    finally:
        try:
            os.close(fd)
        except OSError:
            pass
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


def sort_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        items,
        key=lambda item: (
            -_score(item.get("score", 0)),
            _text(item.get("added_at")),
            _text(item.get("job_id")),
        ),
    )


def _history_entry(item: dict[str, Any], outcome: str, note: str, run_id: str, now: datetime) -> dict[str, Any]:
    return {
        "job_id": _text(item.get("job_id")),
        "title": _text(item.get("title")),
        "company": _text(item.get("company")),
        "run_id": _text(item.get("run_id")),
        "url": _text(item.get("url")),
        "outcome": outcome,
        "note": _text(note)[:320],
        "at": _iso(now),
        "consumed_by_run_id": run_id,
    }


def _prune_expired(data: dict[str, Any], now: datetime) -> bool:
    keep = []
    changed = False
    for item in data["items"]:
        expires = _parse_iso(item.get("expires_at"))
        if expires is not None and expires <= now:
            data["history"].append(_history_entry(item, "expired", "Kedaluwarsa sebelum sempat diproses.", "", now))
            changed = True
        else:
            keep.append(item)
    if changed:
        data["items"] = keep
        data["history"] = data["history"][-HISTORY_LIMIT:]
    return changed


def prepare_queue(*, now: datetime | None = None) -> list[dict[str, Any]]:
    """Ambil item aktif, buang yang sudah kedaluwarsa, dan kembalikan urut prioritas."""
    moment = now or _now()
    try:
        with queue_lock():
            data = read_queue()
            expired = _prune_expired(data, moment)
            if expired:
                write_queue(data, now=moment)
            return sort_items(data["items"])
    except QueueError:
        raise
    except OSError as exc:
        raise QueueError(f"Antrean tidak dapat diakses: {exc}") from exc


def active_items() -> list[dict[str, Any]]:
    return sort_items(read_queue()["items"])


def is_active(job_id: Any) -> bool:
    jid = _text(job_id)
    if not jid:
        return False
    try:
        data = read_queue()
    except QueueError:
        return False
    return any(_text(item.get("job_id")) == jid for item in data["items"])


def record_outcome(
    item: dict[str, Any],
    outcome: str,
    note: str = "",
    *,
    consumed_by_run_id: str = "",
    now: datetime | None = None,
) -> bool:
    """Catat hasil satu item antrean dan keluarkan dari daftar aktif.

    Hanya item dengan ``job_id`` yang sama yang dihapus. Item lain yang
    ditambahkan pengguna selama run tetap utuh.
    """
    normalized_outcome = _text(outcome)
    if normalized_outcome not in {"sent", "dropped", "expired", "needs_check"}:
        raise ValueError(f"outcome antrean tidak dikenal: {outcome}")
    jid = _text(item.get("job_id"))
    if not jid:
        return False
    moment = now or _now()
    with queue_lock():
        data = read_queue()
        before = len(data["items"])
        data["items"] = [row for row in data["items"] if _text(row.get("job_id")) != jid]
        snapshot = dict(item)
        snapshot["job_id"] = jid
        data["history"].append(_history_entry(snapshot, normalized_outcome, note, _text(consumed_by_run_id), moment))
        data["history"] = data["history"][-HISTORY_LIMIT:]
        write_queue(data, now=moment)
        return len(data["items"]) < before


def _parse_local_started(raw: Any) -> datetime | None:
    text = _text(raw)
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(text[:19], fmt)
        except ValueError:
            continue
    return None


def carryover_items(exclude_run_id: str = "", *, now: datetime | None = None) -> list[dict[str, Any]]:
    """Rekomendasi ``pending``/``dry-run`` dari run apply/dry-run sebelumnya.

    Hanya evaluasi terbaru per lowongan (dari run yang eligible membawa
    lamaran) yang dipakai. Run preview tidak membatalkan antrean lama.
    """
    runs_dir = runtime_paths.data_dir() / "runs"
    if not runs_dir.exists():
        return []
    if now is None:
        moment = datetime.now()
    elif now.tzinfo is not None:
        moment = now.astimezone().replace(tzinfo=None)
    else:
        moment = now
    cutoff = moment - timedelta(days=RETENTION_DAYS)
    records: list[tuple[str, int, str, dict[str, Any]]] = []
    for path in runs_dir.glob("*.json"):
        if path.name.endswith(".ai-plan.json"):
            continue
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(record, dict) or record.get("kind") != RUN_KIND:
            continue
        if record.get("mode") not in {"apply", "dry_run"}:
            continue
        run_id = _text(record.get("run_id")) or path.stem
        if run_id == _text(exclude_run_id):
            continue
        started = _parse_local_started(record.get("started_at"))
        if started is None or started < cutoff:
            continue
        try:
            mtime_ns = path.stat().st_mtime_ns
        except OSError:
            mtime_ns = 0
        records.append((_text(record.get("started_at")), mtime_ns, run_id, record))
    records.sort(key=lambda entry: (entry[0], entry[1], entry[2]), reverse=True)
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for _started, _mtime_ns, run_id, record in records:
        for raw in record.get("evaluations") or []:
            if not isinstance(raw, dict):
                continue
            jid = _text(raw.get("job_id"))
            if not jid or jid in seen:
                continue
            seen.add(jid)
            if raw.get("decision") != "recommended" or raw.get("status") not in {"pending", "dry-run"}:
                continue
            reasons = [str(part).strip() for part in (raw.get("reasons") or []) if str(part).strip()]
            out.append(
                {
                    "job_id": jid,
                    "title": _text(raw.get("title")),
                    "company": _text(raw.get("company")),
                    "location": _text(raw.get("location")),
                    "salary": _text(raw.get("salary")),
                    "score": _score(raw.get("score", 0)),
                    "decision": "recommended",
                    "why": _text(raw.get("why")),
                    "evaluator": _text(raw.get("evaluator")),
                    "reason": (reasons[0] if reasons else _text(raw.get("note")))[:320],
                    "run_id": run_id,
                    "mode": _text(record.get("mode")),
                    "status": _text(raw.get("status")),
                    "source": "lanjutan",
                    "human_approved": True,
                    "location_override": False,
                }
            )
    return out


__all__ = [
    "QueueError",
    "QueueLocked",
    "QueueFormatError",
    "queue_path",
    "read_queue",
    "write_queue",
    "queue_lock",
    "prepare_queue",
    "active_items",
    "is_active",
    "record_outcome",
    "carryover_items",
    "sort_items",
]

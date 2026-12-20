#!/usr/bin/env python3
"""Allow-listed bridge between the JagaLamar DSH plugin and a jobstreet-auto engine.

Commands:
  status  Read-only. Never opens a browser, changes the legacy gate, or sends.
  run     Executes the existing bot.py under a plugin-scoped gate after proving
          that the legacy automation is fully paused and its Windows Task is
          disabled. The legacy state file and task are never modified.

The plugin's own paused/active gate is enforced in Node before ``run`` starts.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from datetime import datetime
from pathlib import Path


def emit(payload: dict, code: int = 0) -> int:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    return code


def error(code: str, message: str, exit_code: int = 1) -> int:
    return emit({"ok": False, "error": {"code": code, "message": message}}, exit_code)


def enter_engine(engine_dir: str) -> Path:
    folder = Path(engine_dir).resolve()
    if not (folder / "bot.py").exists() or not (folder / "automation_control.py").exists():
        raise FileNotFoundError("engine directory lacks bot.py or automation_control.py")
    os.chdir(folder)
    sys.path.insert(0, str(folder))
    return folder


def load_config(folder: Path) -> dict:
    return json.loads((folder / "config.json").read_text(encoding="utf-8-sig"))


def count_sent_today(folder: Path) -> tuple[int, int]:
    log = folder / "applied-log.csv"
    if not log.exists():
        return 0, 0
    today = datetime.now().strftime("%Y-%m-%d")
    sent = 0
    total = 0
    with log.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            total += 1
            if str(row.get("ts", "")).startswith(today) and row.get("status") == "sent":
                sent += 1
    return sent, total


def project_legacy(status: dict) -> dict:
    state = status.get("state", {}) if isinstance(status, dict) else {}
    task = status.get("task", {}) if isinstance(status, dict) else {}
    running = status.get("running", []) if isinstance(status, dict) else []
    paused = state.get("paused") is True
    task_enabled = task.get("enabled") is True
    pids = []
    for item in running if isinstance(running, list) else []:
        if isinstance(item, dict) and isinstance(item.get("pid"), int):
            pids.append(item["pid"])
    return {
        "paused": paused,
        "updatedAt": state.get("updated_at"),
        "reason": state.get("reason", ""),
        "task": {
            "exists": bool(task.get("exists")),
            "enabled": task_enabled,
            "state": task.get("state"),
            "nextRun": task.get("next_run") if task_enabled else None,
            "lastRun": task.get("last_run"),
            "lastResult": task.get("last_result"),
        },
        "runningPids": pids,
        "warnings": [w for w in status.get("warnings", []) if isinstance(w, str)]
        if isinstance(status, dict)
        else [],
        "quiescent": paused and not task_enabled and len(pids) == 0,
    }


def reports_snapshot(folder: Path) -> list[dict]:
    reports = folder / "reports"
    if not reports.exists():
        return []
    entries = []
    for item in reports.iterdir():
        if not item.is_file() or item.suffix.lower() not in (".md", ".xlsx", ".docx"):
            continue
        try:
            stat = item.stat()
            entries.append((stat.st_mtime, item.name, stat.st_size))
        except OSError:
            continue
    entries.sort(reverse=True)
    return [{"name": name, "bytes": size} for _, name, size in entries[:8]]


def status_payload(engine_dir: str) -> dict:
    folder = enter_engine(engine_dir)
    import automation_control as ac  # type: ignore

    raw_status = ac.status_data()
    legacy = project_legacy(raw_status)
    config = load_config(folder)
    sent, total = count_sent_today(folder)
    max_per_day = config.get("max_per_day", 0)
    min_per_day = config.get("min_per_day", 0)
    try:
        max_per_day = int(max_per_day)
    except (TypeError, ValueError):
        max_per_day = 0
    try:
        min_per_day = int(min_per_day)
    except (TypeError, ValueError):
        min_per_day = 0
    selection = config.get("selection", {}) if isinstance(config.get("selection"), dict) else {}
    return {
        "ok": True,
        "now": datetime.now().astimezone().isoformat(timespec="seconds"),
        "engine": {
            "directory": str(folder),
            "python": sys.version.split()[0],
        },
        "legacy": legacy,
        "config": {
            "maxPerDay": max_per_day,
            "minPerDay": min_per_day,
            "expectedSalary": config.get("expected_salary"),
            "keywordsCount": len(config.get("keywords", []) if isinstance(config.get("keywords"), list) else []),
            "areasCount": len(config.get("areas", []) if isinstance(config.get("areas"), list) else []),
            "areaSearchCenters": config.get("area_search_centers", []) if isinstance(config.get("area_search_centers"), list) else [],
            "minScore": selection.get("min_score"),
            "minListedSalary": selection.get("min_listed_salary"),
            "maxCandidates": selection.get("max_candidates"),
            "defaultLetterVariant": config.get("default_letter_variant"),
        },
        "quota": {
            "sentToday": sent,
            "logRows": total,
            "date": datetime.now().strftime("%Y-%m-%d"),
            "configuredMaxPerDay": max_per_day,
            "targetMinPerDay": min_per_day,
            "targetReached": sent >= min_per_day if min_per_day else True,
            "shortfall": max(0, min_per_day - sent) if min_per_day else 0,
        },
        "reports": reports_snapshot(folder),
    }


def plugin_gate(state_file: str) -> dict:
    """Read the plugin-owned gate. Missing or unreadable means paused."""
    try:
        data = json.loads(Path(state_file).read_text(encoding="utf-8"))
        paused = data.get("paused", True) is not False
        reason = str(data.get("reason", "") or "plugin gate")
    except Exception:
        paused, reason = True, "plugin state unreadable; fail-safe paused"
    return {"paused": paused, "reason": reason}


def run_payload(engine_dir: str, mode: str, limit: int, state_file: str) -> int:
    folder = enter_engine(engine_dir)
    import automation_control as ac  # type: ignore

    status = project_legacy(ac.status_data())
    if not status["quiescent"]:
        sys.stderr.write(
            "JagaLamar refused the run: the legacy automation is not fully quiescent. "
            "Its state must be paused, its Windows Task disabled, and no legacy bot process running.\n"
        )
        return 12

    # The legacy gate stays paused on disk and its Windows Task stays disabled.
    # Only this Python process replaces its in-process gate with the plugin's
    # own state file. Pausing that gate makes bot.py raise at its next safe
    # checkpoint, so in-flight work can stop without touching the legacy gate.
    def paused() -> bool:
        return bool(plugin_gate(state_file)["paused"])

    def reason() -> str:
        return str(plugin_gate(state_file)["reason"])

    def raise_if_paused() -> None:
        if paused():
            raise ac.AutomationPaused(reason())

    ac.is_paused = paused
    ac.pause_reason = reason
    ac.raise_if_paused = raise_if_paused

    import bot  # type: ignore

    flags = {
        "preview": ["--preview", str(limit)],
        "dry_run": ["--dry-run", "--limit", str(limit)],
        "apply": ["--limit", str(limit)],
        "login": ["--login"],
    }[mode]
    sys.argv = ["bot.py", *flags]
    print(f"JagaLamar: engine run mode={mode} limit={limit}", flush=True)
    try:
        rc = bot.main()
        return int(rc) if isinstance(rc, int) else 0
    except ac.AutomationPaused as exc:
        print(f"DIJEDA: {exc} - bridge berhenti di checkpoint aman.", flush=True)
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(add_help=False)
    sub = parser.add_subparsers(dest="command")
    status_parser = sub.add_parser("status")
    status_parser.add_argument("--engine-dir", required=True)
    run_parser = sub.add_parser("run")
    run_parser.add_argument("--engine-dir", required=True)
    run_parser.add_argument("--mode", required=True, choices=["preview", "dry_run", "apply", "login"])
    run_parser.add_argument("--limit", required=True, type=int)
    run_parser.add_argument("--state-file", required=True)
    try:
        args = parser.parse_args()
    except SystemExit:
        return error("INVALID_ARGUMENTS", "Bridge arguments are invalid.", 2)
    if args.command == "status":
        try:
            return emit(status_payload(args.engine_dir))
        except Exception as exc:  # noqa: BLE001
            return error(type(exc).__name__, str(exc))
    if args.command == "run":
        try:
            return run_payload(args.engine_dir, args.mode, args.limit, args.state_file)
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"JagaLamar bridge error: {type(exc).__name__}: {exc}\n")
            return 1
    return error("INVALID_ARGUMENTS", "Unknown bridge command.", 2)


if __name__ == "__main__":
    raise SystemExit(main())

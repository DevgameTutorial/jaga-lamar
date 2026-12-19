"""Tiny fake of the jobstreet-auto control surface for plugin tests only."""

import os


class AutomationPaused(RuntimeError):
    pass


def status_data():
    mode = os.environ.get("FAKE_LEGACY_MODE", "quiescent")
    if mode == "active_state":
        paused, enabled, running = False, False, []
    elif mode == "task_enabled":
        paused, enabled, running = True, True, []
    elif mode == "running":
        paused, enabled, running = True, False, [{"pid": os.getpid()}]
    else:
        paused, enabled, running = True, False, []
    return {
        "state": {"paused": paused, "updated_at": "2026-12-19T00:00:00+07:00", "reason": "fake legacy gate"},
        "task": {"exists": True, "enabled": enabled, "state": "Disabled" if not enabled else "Ready",
                 "next_run": None, "last_run": "2026-12-18 11:07:34", "last_result": 0},
        "running": running,
        "warnings": [],
    }


def is_paused():
    return status_data()["state"]["paused"]


def pause_reason():
    return "fake legacy gate"


def raise_if_paused():
    if is_paused():
        raise AutomationPaused(pause_reason())

"""Verifikasi read-only: bandingkan log hari ini dengan riwayat JobStreet.

Lokasi log, state gate, dan profil browser mengikuti environment runtime
plugin. Tidak ada pencatatan lamaran yang diubah dan tidak ada pengiriman.
"""

from __future__ import annotations

import csv
import sys
from datetime import datetime
from typing import Any

if __package__:
    from . import engine_control, runtime_paths
else:
    import engine_control
    import runtime_paths


BASE = "https://id.jobstreet.com"
LIST_URL = f"{BASE}/id/my-activity/applied-jobs"
ITEM_SELECTOR = "[data-automation^='job-item-']"


def _utf8_stdout() -> None:
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if callable(reconfigure):
        try:
            reconfigure(encoding="utf-8", errors="replace")
        except (OSError, ValueError):
            pass


def load_today_rows(today: str | None = None) -> list[dict[str, str]]:
    path = runtime_paths.applied_log_file()
    if not path.exists():
        return []
    day = today or datetime.now().strftime("%Y-%m-%d")
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return [
            row for row in csv.DictReader(handle)
            if row.get("status") == "sent" and str(row.get("ts", "")).startswith(day)
        ]


def compare_titles(rows: list[dict[str, Any]], items: list[str]) -> list[dict[str, Any]]:
    """Cocokkan judul lamaran dengan teks kartu riwayat di situs."""
    haystacks = [(item or "").lower() for item in items]
    results = []
    for row in rows:
        title = str(row.get("title", "")).strip().lower()
        hit = bool(title) and any(title in haystack for haystack in haystacks)
        results.append({"hit": hit, "row": row})
    return results


def main(argv: list[str] | None = None) -> int:
    del argv
    _utf8_stdout()
    try:
        runtime_paths.applied_log_file()
    except runtime_paths.RuntimeConfigError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if engine_control.is_paused():
        print(f"DIJEDA: {engine_control.pause_reason()} - verifikasi tidak dijalankan.")
        return 0

    today = load_today_rows()
    print(f"log hari ini: {len(today)}")
    for row in today:
        print(f"  - {row.get('title', '')} | {row.get('company', '')} | {row.get('location', '')}")
    if not today:
        print("\nlamaran di situs: tidak diperiksa karena log hari ini kosong")
        print("\n0/0 lamaran hari ini terverifikasi di situs")
        return 0

    try:
        if __package__:
            from . import bot
        else:
            import bot

        engine_control.raise_if_paused()
        with bot.sync_playwright() as p:
            ctx = bot.launch(p)
            try:
                page = ctx.pages[0] if ctx.pages else ctx.new_page()
                page.goto(LIST_URL, wait_until="domcontentloaded", timeout=60000)
                page.wait_for_timeout(5000)
                engine_control.raise_if_paused()
                items = page.eval_on_selector_all(
                    ITEM_SELECTOR, "els => els.map(e => e.innerText)"
                )
                print(f"\nlamaran di situs: {len(items)}")
                results = compare_titles(today, items)
                ok = 0
                for result in results:
                    row = result["row"]
                    ok += int(result["hit"])
                    label = "OK  " if result["hit"] else "MISS"
                    print(f"  {label} {row.get('title', '')} | {row.get('company', '')}")
                print(f"\n{ok}/{len(today)} lamaran hari ini terverifikasi di situs")
            finally:
                try:
                    ctx.close()
                except Exception:
                    pass
    except engine_control.AutomationPaused as exc:
        print(f"DIJEDA: {exc} - verifikasi dihentikan di checkpoint aman.")
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

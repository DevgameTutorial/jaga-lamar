"""Tiny fake bot.py used only to test the plugin bridge without a browser."""

import csv
import sys
from datetime import datetime
from pathlib import Path

import automation_control


def main():
    if automation_control.is_paused():
        print("FAKE LEGACY GATE BLOCKED RUN")
        return 13
    args = sys.argv[1:]
    mode = "preview" if "--preview" in args else "dry_run" if "--dry-run" in args else "apply"
    limit = 1
    if "--limit" in args:
        limit = int(args[args.index("--limit") + 1])
    elif "--preview" in args and args.index("--preview") + 1 < len(args):
        limit = int(args[args.index("--preview") + 1])
    print(f"FAKE_ENGINE_OK mode={mode} limit={limit}")
    if mode == "apply":
        log = Path("applied-log.csv")
        new = not log.exists()
        with log.open("a", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=["ts", "job_id", "title", "company", "location", "salary", "variant", "status", "note", "score", "why", "source", "answers"])
            if new:
                writer.writeheader()
            for index in range(limit):
                writer.writerow({"ts": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "job_id": f"fake-{index}", "title": "Fake Role", "company": "Fake Co", "location": "Bogor", "salary": "Rp 6 juta", "variant": "generic", "status": "sent", "note": "", "score": 5, "why": "fake", "source": "plugin test", "answers": ""})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

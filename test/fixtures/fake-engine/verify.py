"""Tiny fake verify.py for plugin tests; no browser is opened."""

import os
import sys
import time

print("log hari ini: 0")
print("lamaran di situs: 0")
if os.environ.get("FAKE_VERIFY_LONG") == "1":
    for index in range(200):
        print(f"FAKE_VERIFY_TICK {index}", flush=True)
        time.sleep(0.05)
print("0/0 lamaran hari ini terverifikasi di situs")
sys.exit(int(os.environ.get("FAKE_VERIFY_EXIT", "0")))

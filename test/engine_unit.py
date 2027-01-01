"""Tes unit dan fake-browser untuk mesin mandiri JagaLamar.

Tidak ada tes di berkas ini yang membuka Chrome, Playwright, atau jaringan.
Semua berkas data ditulis ke direktori temporer sistem.
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import unittest
from contextlib import ExitStack, redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch


ENGINE_DIR = Path(__file__).resolve().parents[1] / "runtime" / "engine"
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

_TEMP = tempfile.TemporaryDirectory(prefix="jagalamar-engine-tests-")
DATA_DIR = Path(_TEMP.name).resolve()

_ENV_KEYS = (
    "JAGALAMAR_DATA_DIR",
    "JAGALAMAR_STATE_FILE",
    "JAGALAMAR_BROWSER_CHANNEL",
    "JAGALAMAR_BROWSER_PROFILE",
)
_ORIGINAL_ENV = {key: os.environ.get(key) for key in _ENV_KEYS}
os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)
os.environ["JAGALAMAR_STATE_FILE"] = str(DATA_DIR / "state.json")
os.environ["JAGALAMAR_BROWSER_CHANNEL"] = "chrome"
os.environ.pop("JAGALAMAR_BROWSER_PROFILE", None)


def _write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _write_fixtures() -> None:
    config = json.loads(
        (ENGINE_DIR / "defaults" / "config.json").read_text(encoding="utf-8")
    )
    config.update({
        "expected_salary": 7_000_000,
        "max_per_day": 5,
        "min_per_day": 0,
        "areas": ["Kota Uji"],
        "area_search_centers": ["Kota Uji"],
        "keywords": ["developer"],
        "letter_rules": [],
        "default_letter_variant": "generic",
        "skip_title_keywords": ["sales", "magang"],
    })
    config["selection"].update({
        "min_score": 1,
        "max_candidates": 5,
        "hard_exclude": ["sales"],
        "description_block": ["bahasa asing"],
        "stack_block": ["php"],
        "retail_company_exclude": ["ritel terlarang"],
        "tier_a": ["developer"],
        "tier_b": ["administrasi"],
        "office_classification": ["administrasi"],
        "anon_company_penalty": 2,
        "skip_anonymous": False,
        "salary_bonus_min": 1,
        "min_listed_salary": 1_000_000,
    })
    _write_json(DATA_DIR / "config.json", config)

    letters = {
        "defaultVariant": "umum",
        "variants": [
            {
                "id": "umum",
                "label": "Umum",
                "body": (
                    "Kepada {{nama_perusahaan}}\n\n"
                    "Saya {{nama}}, {{kota}}, {{email}}, {{telepon}}.\n"
                    "Ringkasan: {{ringkasan}}\n"
                    "Pendidikan: {{pendidikan}}\n"
                    "Pengalaman: {{pengalaman}}\n"
                    "Keterampilan: {{keterampilan}}\n"
                    "Sertifikasi: {{sertifikasi}}\n"
                    "Portofolio: {{portofolio}}\n"
                    "Ketersediaan: {{ketersediaan}}\n"
                    "Posisi: {{nama_posisi}} di {{nama_perusahaan}}"
                ),
            },
            {
                "id": "teknis",
                "label": "Teknis",
                "body": "Halo {{nama_posisi}} di {{nama_perusahaan}} dari {{nama}}. {{keterampilan}}",
            },
        ],
        "rules": [{"match": ["developer", "engineer"], "variant": "teknis"}],
    }
    _write_json(DATA_DIR / "letters.json", letters)

    profile = {
        "nama": "Kandidat Uji",
        "kota": "Kota Uji",
        "email": "kandidat@example.invalid",
        "telepon": "000-0000",
        "ringkasan": "Ringkasan profil uji.",
        "pendidikan": ["S1 Uji", "D2 Uji"],
        "pengalaman": ["Pengalaman A", "Pengalaman B"],
        "keterampilan": ["Python", "SQL"],
        "sertifikasi": "Sertifikat Uji",
        "portofolio": "https://example.invalid/portofolio",
        "ketersediaan": "Segera",
    }
    _write_json(DATA_DIR / "profile.json", profile)


_write_fixtures()

import bot  # noqa: E402
import apply_queue  # noqa: E402
import engine_control  # noqa: E402
import job_detail  # noqa: E402
import job_eval  # noqa: E402
import letters  # noqa: E402
import report  # noqa: E402
import runtime_paths  # noqa: E402
import verify  # noqa: E402


def tearDownModule() -> None:
    for key, value in _ORIGINAL_ENV.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value
    _TEMP.cleanup()


class GateTests(unittest.TestCase):
    def test_missing_environment_defaults_to_paused(self):
        with patch.dict(os.environ, {"JAGALAMAR_STATE_FILE": ""}):
            self.assertTrue(engine_control.is_paused())
            self.assertIn("belum diset", engine_control.pause_reason())
            with self.assertRaises(engine_control.AutomationPaused):
                engine_control.raise_if_paused()

    def test_missing_and_corrupt_files_default_to_paused(self):
        with tempfile.TemporaryDirectory(prefix="jagalamar-gate-") as folder:
            state = Path(folder) / "state.json"
            with patch.dict(os.environ, {"JAGALAMAR_STATE_FILE": str(state)}):
                self.assertTrue(engine_control.is_paused())
                state.write_text("{bukan json", encoding="utf-8")
                self.assertTrue(engine_control.is_paused())
                self.assertIn("tidak dapat dibaca", engine_control.pause_reason())
                state.write_text("[]", encoding="utf-8")
                self.assertTrue(engine_control.is_paused())

    def test_only_boolean_false_is_active(self):
        with tempfile.TemporaryDirectory(prefix="jagalamar-gate-") as folder:
            state = Path(folder) / "state.json"
            with patch.dict(os.environ, {"JAGALAMAR_STATE_FILE": str(state)}):
                for value in (True, "false", 0, None):
                    _write_json(state, {"paused": value, "reason": "uji"})
                    self.assertTrue(engine_control.is_paused(), repr(value))
                    with self.assertRaises(engine_control.AutomationPaused):
                        engine_control.raise_if_paused()
                _write_json(state, {"paused": False, "updatedAt": None, "reason": ""})
                self.assertFalse(engine_control.is_paused())
                engine_control.raise_if_paused()

    def test_pause_is_read_fresh_at_each_checkpoint(self):
        with tempfile.TemporaryDirectory(prefix="jagalamar-gate-") as folder:
            state = Path(folder) / "state.json"
            with patch.dict(os.environ, {"JAGALAMAR_STATE_FILE": str(state)}):
                _write_json(state, {"paused": False, "reason": ""})
                engine_control.raise_if_paused()
                _write_json(state, {"paused": True, "reason": "Dijeda saat uji"})
                self.assertEqual(engine_control.pause_reason(), "Dijeda saat uji")
                with self.assertRaises(engine_control.AutomationPaused):
                    engine_control.raise_if_paused()


class LetterTests(unittest.TestCase):
    def setUp(self):
        os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)

    def test_all_placeholders_render_from_profile_and_arguments(self):
        text = letters.build_letter("umum", " Developer Uji ", " PT Contoh ")
        self.assertIn("Kepada PT Contoh", text)
        self.assertIn("Saya Kandidat Uji, Kota Uji, kandidat@example.invalid, 000-0000.", text)
        self.assertIn("Ringkasan: Ringkasan profil uji.", text)
        self.assertIn("Pendidikan: S1 Uji\nD2 Uji", text)
        self.assertIn("Pengalaman: Pengalaman A\nPengalaman B", text)
        self.assertIn("Keterampilan: Python\nSQL", text)
        self.assertIn("Sertifikasi: Sertifikat Uji", text)
        self.assertIn("Portofolio: https://example.invalid/portofolio", text)
        self.assertIn("Ketersediaan: Segera", text)
        self.assertIn("Posisi: Developer Uji di PT Contoh", text)
        self.assertNotIn("{{", text)

    def test_rules_and_fallback_variant(self):
        self.assertEqual(letters.pick_variant("Senior Developer"), "teknis")
        self.assertEqual(bot.pick_variant("Senior Developer"), "teknis")
        self.assertEqual(letters.pick_variant("Peran Lain"), "umum")
        self.assertEqual(
            letters.build_letter("tidak-ada", "Peran Uji", "Perusahaan Uji"),
            letters.build_letter("umum", "Peran Uji", "Perusahaan Uji"),
        )
        self.assertIn("Halo Peran Uji di Perusahaan Uji", letters.build_letter("teknis", "Peran Uji", "Perusahaan Uji"))

    def test_unknown_placeholder_and_broken_catalog_raise_clear_error(self):
        with tempfile.TemporaryDirectory(prefix="jagalamar-letter-") as folder:
            target = Path(folder)
            with patch.dict(os.environ, {"JAGALAMAR_DATA_DIR": str(target)}):
                _write_json(target / "letters.json", {
                    "defaultVariant": "x",
                    "variants": [{"id": "x", "body": "Halo {{placeholder_rahasia}}"}],
                    "rules": [],
                })
                with self.assertRaisesRegex(letters.LetterTemplateError, "tidak dikenal"):
                    letters.build_letter("x", "Posisi", "Perusahaan")
                _write_json(target / "letters.json", {
                    "defaultVariant": "hilang",
                    "variants": [{"id": "x", "body": "Halo"}],
                    "rules": [],
                })
                with self.assertRaisesRegex(letters.LetterTemplateError, "Varian default"):
                    letters.build_letter("x", "Posisi", "Perusahaan")

    def test_bundled_default_is_generic_when_data_files_absent(self):
        with tempfile.TemporaryDirectory(prefix="jagalamar-letter-") as folder:
            with patch.dict(os.environ, {"JAGALAMAR_DATA_DIR": folder}):
                text = letters.build_letter("apa saja", "Posisi Uji", "Perusahaan Uji")
                self.assertIn("Posisi Uji", text)
                self.assertNotIn("{{", text)
                catalog = letters.load_letters()
                self.assertEqual(catalog["defaultVariant"], "generic")
                self.assertEqual(catalog["rules"], [])


class ScoringTests(unittest.TestCase):
    def test_salary_value_handles_rupiah_and_juta(self):
        self.assertEqual(bot.salary_value("Rp 5.500.000"), 5_500_000)
        self.assertEqual(bot.salary_value("Rp 5,5 juta"), 5_500_000)
        self.assertEqual(bot.salary_value("6 million"), 6_000_000)
        self.assertEqual(bot.salary_value("Rp 3.5 juta"), 3_500_000)
        self.assertEqual(bot.salary_value("Rp 4-6 juta"), 4_000_000)
        self.assertEqual(bot.salary_value("Rp 4.500.000 - Rp 6.000.000"), 4_500_000)
        self.assertEqual(bot.salary_value("Rp 5.000.000 - Rp 7 juta"), 5_000_000)
        self.assertEqual(bot.salary_value("Rp 6.000.000 - 8 juta"), 6_000_000)
        self.assertEqual(bot.salary_value("Rp 6.000.000,00"), 6_000_000)
        self.assertEqual(bot.salary_value("Rp 72.000.000 per tahun"), 6_000_000)
        self.assertEqual(bot.salary_value(""), 0)
        self.assertEqual(bot.salary_value("tidak disebutkan"), 0)

    def test_score_job_rewards_it_title_and_salary(self):
        score, why = bot.score_job({
            "title": "Senior Developer",
            "company": "PT Contoh Uji",
            "classification": "",
            "salary": "Rp 8 juta",
        })
        self.assertEqual(score, 5)
        self.assertEqual(why, "IT:developer,gaji-oke")

    def test_score_job_hard_exclude_and_small_salary(self):
        self.assertEqual(
            bot.score_job({"title": "Sales Developer", "company": "PT Uji", "salary": "Rp 8 juta"}),
            (-99, "buang:sales"),
        )
        self.assertEqual(
            bot.score_job({"title": "Developer", "company": "PT Uji", "salary": "Rp 500.000"}),
            (-99, "gaji-terlalu-kecil"),
        )

    def test_anonymous_penalty_and_filters(self):
        score, why = bot.score_job({
            "title": "Developer",
            "company": "Pengiklan Anonim",
            "salary": "Rp 8 juta",
        })
        self.assertEqual(score, 3)
        self.assertIn("anonim", why)
        self.assertEqual(bot.salary_value("Rp 6.000.000"), 6_000_000)
        self.assertTrue(bot.in_area("Kota Uji"))
        self.assertFalse(bot.in_area("Kota Lain"))
        self.assertTrue(bot.title_blocked("Program Magang Developer"))
        self.assertFalse(bot.title_blocked("Senior Developer"))
        self.assertTrue(bot.listing_stale({"date": "Ditayangkan 30 hari yang lalu"}))
        self.assertFalse(bot.listing_stale({"date": "Baru saja"}))
        self.assertTrue(bot.is_blocked_company("contoh", {"contoh"}))
        self.assertEqual(bot.company_key("PT Contoh, Tbk."), "contoh")


class FakeLocator:
    def __init__(self, page: "FakePage", selector: str = "", role: str | None = None, index: int = 0):
        self.page = page
        self.selector = selector
        self.role = role
        self.index = index

    @property
    def first(self) -> "FakeLocator":
        return FakeLocator(self.page, self.selector, self.role, 0)

    def nth(self, index: int) -> "FakeLocator":
        return FakeLocator(self.page, self.selector, self.role, index)

    def count(self) -> int:
        if self.role == "radio":
            return 1
        if self.selector == "button":
            return len(self.page.buttons)
        if self.selector == "textarea":
            return 1
        if self.selector == "text=Profil Saya":
            return 1 if getattr(self.page, "logged_in", True) else 0
        return 0

    def is_visible(self) -> bool:
        return True

    def inner_text(self) -> str:
        if self.role == "radio":
            return "Tulis surat lamaran"
        if self.selector == "button":
            return self.page.buttons[self.index]
        return ""

    def scroll_into_view_if_needed(self) -> None:
        return None

    def click(self) -> None:
        self.page.click_button(self.inner_text())

    def is_checked(self) -> bool:
        return self.page.letter_radio_checked

    def check(self, force: bool = False) -> None:
        del force
        self.page.letter_radio_checked = True

    def fill(self, value: str) -> None:
        self.page.filled_letters.append(value)

    def select_option(self, label: str | None = None) -> None:
        self.page.selected_options.append(label)


class FakePage:
    """Permukaan Playwright minimal yang dipakai alur formulir bot."""

    def __init__(self, cards: list[dict] | None = None):
        self.cards = [dict(card) for card in (cards or [])]
        self.url = ""
        self.logged_in = True
        self.buttons = ["Lanjut", "Kirim lamaran"]
        self.filled_letters: list[str] = []
        self.buttons_clicked: list[str] = []
        self.selected_options: list[str | None] = []
        self.visited: list[str] = []
        self.applied_items: list[str] = []
        self.fail_title = False
        self.submitted = False
        self.confirmed = False
        self.letter_radio_checked = False
        self.stage = ""
        self.current_jid = ""
        self.job_meta = {
            card["job_id"]: {
                "title": card["title"],
                "company": card["company"],
                "location": card["location"],
                "salary": card["salary"],
                "classification": card.get("classification", ""),
                "work_type": "Penuh waktu",
                "description": (
                    f"Kami mencari {card['title']} untuk mengembangkan aplikasi internal. "
                    "Kandidat diharapkan memahami Python dan SQL serta siap bekerja di kantor."
                ),
            }
            for card in self.cards
        }

    def goto(self, url: str, wait_until: str | None = None, timeout: int | None = None) -> None:
        del wait_until, timeout
        self.url = url
        self.visited.append(url)
        match = re.search(r"/id/job/([^/?]+)", url)
        if match:
            self.current_jid = match.group(1)
            if "/apply" in url:
                self.stage = "apply"
                self.letter_radio_checked = False
                self.submitted = False
                self.confirmed = False
            else:
                self.stage = "detail"

    def title(self) -> str:
        if self.fail_title:
            raise RuntimeError("kegagalan fatal buatan")
        if "/profile/me" in self.url:
            return "Profil Saya - JobStreet"
        return "JobStreet"

    def wait_for_timeout(self, ms: int) -> None:
        del ms

    def wait_for_selector(self, selector: str, timeout: int | None = None) -> bool:
        del selector, timeout
        return True

    def wait_for_url(self, pattern: re.Pattern[str], timeout: int | None = None) -> bool:
        del timeout
        if pattern.search(self.url):
            return True
        raise TimeoutError("URL belum sesuai")

    def locator(self, selector: str) -> FakeLocator:
        return FakeLocator(self, selector=selector)

    def get_by_role(self, role: str, name: object = None) -> FakeLocator:
        del name
        return FakeLocator(self, role=role)

    def eval_on_selector_all(self, selector: str, script: str) -> list:
        del script
        if selector.startswith("[data-automation^='job-item-']"):
            return list(self.applied_items)
        if selector == "button":
            return list(self.buttons)
        return []

    def evaluate(self, script: str, arg: object = None) -> object:
        del arg
        if script == bot.CARD_JS:
            return [dict(card) for card in self.cards]
        if script == job_detail.DETAIL_JS:
            meta = self.job_meta.get(self.current_jid, {})
            return {
                "title": meta.get("title", ""),
                "company": meta.get("company", ""),
                "location": meta.get("location", ""),
                "salary": meta.get("salary", ""),
                "work_type": meta.get("work_type", ""),
                "classification": meta.get("classification", ""),
                "description": meta.get("description", ""),
                "questions": [],
                "company_profile": "",
                "posted": "Diposting hari ini",
                "unavailable": False,
            }
        if script == bot.QUESTIONS_JS:
            return {"selects": [], "radios": [], "texts": []}
        raise AssertionError("Script yang tidak dikenal dipanggil oleh fake page")

    def inner_text(self, selector: str) -> str:
        del selector
        if self.confirmed:
            return "Lamaran berhasil dikirim."
        return "Review lamaran"

    def click_button(self, label: str) -> None:
        self.buttons_clicked.append(label)
        if label == "Lanjut":
            if self.stage == "apply":
                self.stage = "role-requirements"
                self.url = f"{bot.BASE}/id/job/{self.current_jid}/apply/role-requirements"
            elif self.stage == "role-requirements":
                self.stage = "review"
                self.url = f"{bot.BASE}/id/job/{self.current_jid}/apply/review"
        elif label == "Kirim lamaran":
            self.submitted = True
            self.confirmed = True
            self.url = f"{bot.BASE}/id/my-activity/applied-jobs?terkirim=1"


class FakeLoginPage(FakePage):
    """Halaman login palsu yang baru siap setelah beberapa kali polling."""

    def __init__(self, ready_after: int = 3):
        super().__init__()
        self.logged_in = False
        self.ready_after = ready_after
        self.polls = 0
        self.brought_to_front = False

    def goto(self, url: str, wait_until: str | None = None, timeout: int | None = None) -> None:
        del wait_until, timeout
        self.visited.append(url)
        if "/profile/me" in url and not self.logged_in:
            self.url = "https://login.seek.com/login?state=rahasia-uji"
        else:
            self.url = url

    def bring_to_front(self) -> None:
        self.brought_to_front = True

    def wait_for_timeout(self, ms: int) -> None:
        del ms
        if self.logged_in:
            return
        self.polls += 1
        if self.polls >= self.ready_after:
            self.logged_in = True
            self.url = f"{bot.BASE}/id/profile/me"


class FakeBrowserContext:
    def __init__(self, page: FakePage, profile: str, kwargs: dict):
        self.page = page
        self.profile = profile
        self.kwargs = kwargs
        self.closed = False

    @property
    def pages(self) -> list[FakePage]:
        return [self.page]

    def new_page(self) -> FakePage:
        return self.page

    def close(self) -> None:
        self.closed = True


class FakeChromium:
    def __init__(self, page: FakePage):
        self.page = page
        self.context: FakeBrowserContext | None = None

    def launch_persistent_context(self, profile: str, **kwargs: object) -> FakeBrowserContext:
        self.context = FakeBrowserContext(self.page, profile, dict(kwargs))
        return self.context


class FakePlaywright:
    def __init__(self, page: FakePage):
        self.chromium = FakeChromium(page)
        self.closed = False

    def __enter__(self) -> SimpleNamespace:
        return SimpleNamespace(chromium=self.chromium)

    def __exit__(self, exc_type: object, exc: object, tb: object) -> bool:
        del exc_type, exc, tb
        self.closed = True
        return False


def _fake_cards() -> list[dict]:
    return [
        {
            "job_id": f"J10{index}",
            "title": f"Developer Uji {index}",
            "company": f"PT Uji {index}",
            "location": "Kota Uji",
            "salary": "Rp 8 juta",
            "date": "Baru saja",
            "classification": "Teknologi",
            "subclassification": "Software",
            "text": "Lowongan uji",
        }
        for index in range(1, 4)
    ]


class EngineRunTests(unittest.TestCase):
    def setUp(self):
        for name in ("applied-log.csv", "state.json"):
            (DATA_DIR / name).unlink(missing_ok=True)
        for name in ("reports", "details", "runs"):
            shutil.rmtree(DATA_DIR / name, ignore_errors=True)
        os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)
        os.environ["JAGALAMAR_STATE_FILE"] = str(DATA_DIR / "state.json")
        os.environ["JAGALAMAR_BROWSER_CHANNEL"] = "chrome"
        os.environ.pop("JAGALAMAR_BROWSER_PROFILE", None)
        _write_json(DATA_DIR / "state.json", {
            "paused": False,
            "updatedAt": "2026-01-01T00:00:00.000Z",
            "reason": "aktif untuk uji",
        })

    def test_dry_run_stops_after_requested_attempts_without_submit(self):
        page = FakePage(_fake_cards())
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), patch.object(bot, "nap", lambda *_: None):
            with redirect_stdout(io.StringIO()):
                rc = bot.main(["--dry-run", "--limit", "2"])

        self.assertEqual(rc, 0)
        self.assertEqual(len(page.filled_letters), 2)
        self.assertEqual(page.buttons_clicked.count("Lanjut"), 4)
        self.assertNotIn("Kirim lamaran", page.buttons_clicked)
        self.assertFalse(page.submitted)
        rows = bot.load_log()
        self.assertEqual(len(rows), 2)
        self.assertEqual([row["status"] for row in rows], ["dry-run", "dry-run"])
        self.assertEqual([row["job_id"] for row in rows], ["J101", "J102"])
        self.assertFalse(any(row["status"] == "sent" for row in rows))

        context = playwright.chromium.context
        self.assertIsNotNone(context)
        self.assertTrue(context.closed)
        self.assertTrue(playwright.closed)
        self.assertEqual(Path(context.profile), DATA_DIR / "browser-profile")
        self.assertEqual(context.kwargs.get("channel"), "chrome")
        self.assertEqual(context.kwargs.get("headless"), False)

        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("3 lolos kriteria", summary)
        self.assertIn("3 lowongan unik · 3 detail diperiksa", summary)
        self.assertIn("Status: Uji formulir", summary)
        self.assertIn("[Lihat lowongan](https://id.jobstreet.com/id/job/J101)", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("## Ringkasan", detail)
        self.assertIn("Lowongan unik dilihat | 3", detail)
        self.assertIn("Direkomendasikan (cocok dengan kriteria) | 3", detail)
        self.assertIn("Uji formulir (dry-run) | 2", detail)
        self.assertIn("Status: Uji formulir, berhenti di tinjauan", detail)
        self.assertTrue((DATA_DIR / "reports" / f"laporan-lamaran-{datetime.now():%Y-%m-%d}.xlsx").exists())
        self.assertTrue((DATA_DIR / "reports" / f"laporan-lamaran-{datetime.now():%Y-%m-%d}.docx").exists())

    def test_login_mode_waits_for_manual_sign_in_while_paused(self):
        _write_json(DATA_DIR / "state.json", {
            "paused": True,
            "updatedAt": "2026-01-01T00:00:00.000Z",
            "reason": "Dijeda untuk uji login",
        })
        page = FakeLoginPage(ready_after=3)
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright):
            with redirect_stdout(output):
                rc = bot.main(["--login", "--login-wait", "5"])

        self.assertEqual(rc, 0)
        self.assertIn("LOGIN_OK", output.getvalue())
        self.assertTrue(page.brought_to_front)
        self.assertGreaterEqual(page.polls, 2)
        context = playwright.chromium.context
        self.assertIsNotNone(context)
        self.assertTrue(context.closed)
        args = context.kwargs.get("args") or []
        self.assertIn("--disable-blink-features=AutomationControlled", args)
        self.assertNotIn("--start-minimized", args)
        self.assertFalse((DATA_DIR / "applied-log.csv").exists())
        self.assertFalse((DATA_DIR / "reports").exists())
        state = json.loads((DATA_DIR / "state.json").read_text(encoding="utf-8"))
        self.assertTrue(state["paused"])

    def test_login_mode_closes_and_fails_when_wait_times_out(self):
        page = FakeLoginPage(ready_after=999999)
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright):
            with redirect_stdout(output):
                rc = bot.main(["--login", "--login-wait", "0.2"])

        self.assertEqual(rc, 1)
        self.assertIn("LOGIN_TIMEOUT", output.getvalue())
        self.assertTrue(playwright.chromium.context.closed)
        self.assertFalse((DATA_DIR / "applied-log.csv").exists())
        self.assertFalse((DATA_DIR / "reports").exists())

    def test_missing_login_message_points_to_login_mode_without_exposing_oauth_url(self):
        page = FakeLoginPage(ready_after=999999)
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright):
            with redirect_stdout(io.StringIO()):
                rc = bot.main(["--limit", "1"])

        self.assertEqual(rc, 1)
        report = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("mode login", report)
        self.assertNotIn("rahasia-uji", report)

    def test_paused_run_returns_zero_without_opening_browser(self):
        _write_json(DATA_DIR / "state.json", {
            "paused": True,
            "updatedAt": "2026-01-01T00:00:00.000Z",
            "reason": "Dijeda oleh tes",
        })
        with patch.object(bot, "sync_playwright", side_effect=AssertionError("browser tidak boleh dibuka")):
            output = io.StringIO()
            with redirect_stdout(output):
                rc = bot.main(["--dry-run", "--limit", "1"])
        self.assertEqual(rc, 0)
        self.assertIn("DIJEDA: Dijeda oleh tes", output.getvalue())

    def test_fatal_failure_returns_nonzero_and_writes_failure_summary(self):
        page = FakePage()
        page.fail_title = True
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), patch.object(bot, "nap", lambda *_: None):
            with redirect_stdout(io.StringIO()):
                rc = bot.main(["--limit", "1"])
        self.assertNotEqual(rc, 0)
        self.assertEqual(rc, 1)
        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("status Gagal", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("Gagal jalan", detail)
        self.assertIn("kegagalan fatal buatan", detail)
        self.assertEqual(bot.load_log(), [])

    def test_apply_success_writes_sent_log_and_office_reports_without_refetch(self):
        cards = _fake_cards()[:1]
        page = FakePage(cards)
        playwright = FakePlaywright(page)
        today = datetime.now().strftime("%Y-%m-%d")
        _write_json(DATA_DIR / "details" / "J101.json", {
            "job_id": "J101",
            "title": "Developer Uji 1",
            "company": "PT Uji 1",
            "location": "Kota Uji (Hibrid)",
            "salary": "Rp 8 juta",
            "work_type": "Penuh waktu",
            "classification": "Teknologi",
            "description": "Deskripsi lowongan uji.",
            "questions": ["Pertanyaan uji?"],
            "company_profile": "Profil perusahaan uji.",
            "posted": "Diposting hari ini",
            "work_arrangement": "Hibrid",
        })
        with patch.object(bot, "sync_playwright", return_value=playwright), patch.object(bot, "nap", lambda *_: None):
            with redirect_stdout(io.StringIO()):
                rc = bot.main(["--limit", "1"])
        self.assertEqual(rc, 0)
        self.assertTrue(page.submitted)
        rows = bot.load_log()
        self.assertEqual([row["status"] for row in rows], ["sent"])
        xlsx = DATA_DIR / "reports" / f"laporan-lamaran-{today}.xlsx"
        docx = DATA_DIR / "reports" / f"laporan-lamaran-{today}.docx"
        self.assertTrue(xlsx.exists())
        self.assertTrue(docx.exists())
        self.assertGreater(xlsx.stat().st_size, 1000)
        self.assertGreater(docx.stat().st_size, 1000)
        markdown = (DATA_DIR / "reports" / f"{today}.md").read_text(encoding="utf-8")
        self.assertIn("**1 terkirim**", markdown)
        self.assertIn("## Lolos kriteria / terkirim (1)", markdown)
        self.assertIn("1. **Developer Uji 1** - PT Uji 1", markdown)
        self.assertIn("Gaji: Rp 8 juta", markdown)
        self.assertIn("Status: Terkirim", markdown)
        self.assertIn("Alasan: Deskripsi menyebut", markdown)
        self.assertIn("[Lihat lowongan](https://id.jobstreet.com/id/job/J101)", markdown)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{today}.md").read_text(encoding="utf-8")
        self.assertIn("## Ringkasan", detail)
        self.assertIn("Direkomendasikan (cocok dengan kriteria) | 1", detail)
        self.assertIn("#### Deskripsi dan persyaratan", detail)
        self.assertIn("mengembangkan aplikasi internal", detail)
        run_files = list((DATA_DIR / "runs").glob("*.json"))
        self.assertEqual(len(run_files), 1)
        record = json.loads(run_files[0].read_text(encoding="utf-8"))
        self.assertEqual(record["kind"], "jagalamar_run")
        self.assertEqual(record["mode"], "apply")
        self.assertEqual(record["counts"]["sent"], 1)
        self.assertEqual(record["counts"]["detail_scanned"], 1)
        self.assertEqual(record["evaluations"][0]["status"], "sent")
        from openpyxl import load_workbook
        workbook = load_workbook(xlsx, read_only=True)
        self.assertIn("Ringkasan", workbook.sheetnames)
        self.assertIn("Hasil Evaluasi", workbook.sheetnames)
        self.assertIn("Aktivitas Sesi", workbook.sheetnames)
        self.assertIn("Detail Lengkap", workbook.sheetnames)
        workbook.close()
        from docx import Document
        word_text = "\n".join(p.text for p in Document(docx).paragraphs)
        self.assertIn("Ringkasan Pemeriksaan", word_text)
        self.assertIn("mengembangkan aplikasi internal", word_text)

    def test_preview_opens_detail_pages_without_clicking_apply(self):
        page = FakePage(_fake_cards())
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(output):
            rc = bot.main(["--preview", "5"])
        self.assertEqual(rc, 0)
        detail_visits = [url for url in page.visited if re.search(r"/id/job/J\d+$", url)]
        self.assertEqual(len(detail_visits), 3)
        self.assertEqual(page.filled_letters, [])
        self.assertFalse(page.submitted)
        self.assertEqual(page.buttons_clicked, [])
        self.assertFalse((DATA_DIR / "applied-log.csv").exists())
        self.assertIn("Direkomendasikan", output.getvalue())
        self.assertIn("Deskripsi menyebut", output.getvalue())
        self.assertIn("mode preview: tidak ada lamaran dikirim", output.getvalue())
        for jid in ("J101", "J102", "J103"):
            self.assertTrue((DATA_DIR / "details" / f"{jid}.json").exists())
        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("3 lolos kriteria", summary)
        self.assertIn("3 lowongan unik · 3 detail diperiksa", summary)
        self.assertIn("## Lolos kriteria / terkirim (3)", summary)
        self.assertIn("Status: Pratinjau", summary)
        self.assertIn("[Lihat lowongan](https://id.jobstreet.com/id/job/J101)", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("Lowongan unik dilihat | 3", detail)
        self.assertIn("Direkomendasikan (cocok dengan kriteria) | 3", detail)
        self.assertIn("### Direkomendasikan (3)", detail)
        self.assertIn("Status: Pratinjau, tidak dikirim", detail)
        self.assertIn("Belum ada lamaran berstatus terkirim", detail)
        run_files = list((DATA_DIR / "runs").glob("*.json"))
        self.assertEqual(len(run_files), 1)
        record = json.loads(run_files[0].read_text(encoding="utf-8"))
        self.assertEqual(record["mode"], "preview")
        self.assertEqual(record["counts"]["recommended"], 3)
        self.assertEqual(record["counts"]["sent"], 0)
        self.assertEqual(record["counts"]["detail_scanned"], 3)
        self.assertEqual([ev["status"] for ev in record["evaluations"]], ["preview"] * 3)
        self.assertTrue((DATA_DIR / "reports" / f"laporan-lamaran-{datetime.now():%Y-%m-%d}.xlsx").exists())
        self.assertTrue((DATA_DIR / "reports" / f"laporan-lamaran-{datetime.now():%Y-%m-%d}.docx").exists())

    def test_preview_reports_review_for_short_description(self):
        page = FakePage(_fake_cards()[:1])
        page.job_meta["J101"]["description"] = "Developer singkat."
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(output):
            rc = bot.main(["--preview", "3"])
        self.assertEqual(rc, 0)
        self.assertIn("Perlu ditinjau", output.getvalue())
        self.assertNotIn("Direkomendasikan |", output.getvalue())
        self.assertFalse(page.submitted)

    def test_preview_report_counts_cards_skipped_before_detail(self):
        cards = _fake_cards()[:1]
        outside = dict(cards[0])
        outside.update({"job_id": "J104", "title": "Developer Luar", "company": "PT Luar", "location": "Jakarta Selatan"})
        cards.append(outside)
        page = FakePage(cards)
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(io.StringIO()):
            rc = bot.main(["--preview", "3"])
        self.assertEqual(rc, 0)
        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("2 lowongan unik · 1 detail diperiksa", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("Lowongan unik dilihat | 2", detail)
        self.assertIn("Halaman detail diperiksa | 1", detail)
        self.assertIn("Lokasi di luar area yang diterima | 1", detail)
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["counts"]["unique_cards"], 2)
        self.assertEqual(record["counts"]["detail_scanned"], 1)
        self.assertEqual(record["card_skips"], {"luar-area": 1})
        self.assertEqual(record["outside_area_counts"], {"Jakarta Selatan": 1})
        self.assertIn("## Lokasi kartu di luar area", detail)
        self.assertIn("Jakarta Selatan | 1", detail)

    def test_preview_turns_detail_fetch_failure_into_review(self):
        page = FakePage(_fake_cards()[:1])
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), \
                patch.object(job_detail, "fetch_detail", side_effect=RuntimeError("jaringan putus")), \
                redirect_stdout(output):
            rc = bot.main(["--preview", "3"])
        self.assertEqual(rc, 0)
        self.assertIn("Perlu ditinjau", output.getvalue())
        self.assertNotIn("Direkomendasikan |", output.getvalue())
        self.assertFalse(page.submitted)
        self.assertEqual(page.filled_letters, [])

    def test_preview_search_encodes_special_character_keywords(self):
        page = FakePage([])
        with patch.object(bot, "nap", lambda *_: None):
            bot.search(page, "C++", "Kota Uji")
        self.assertIn("keywords=C%2B%2B", page.url)
        self.assertIn("where=Kota+Uji", page.url)

    def test_apply_skips_title_bait_before_opening_application_form(self):
        page = FakePage(_fake_cards()[:1])
        page.job_meta["J101"]["description"] = (
            "Kami mencari staf administrasi untuk mengelola dokumen dan data keuangan "
            "perusahaan setiap hari dengan teliti serta rapi."
        )
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(io.StringIO()):
            rc = bot.main(["--limit", "1"])
        self.assertEqual(rc, 0)
        self.assertFalse(page.submitted)
        self.assertEqual(page.filled_letters, [])
        self.assertFalse(any("/apply" in url for url in page.visited))
        rows = bot.load_log()
        self.assertEqual([row["status"] for row in rows], ["skipped"])
        self.assertIn("Bukti lowongan belum cukup", rows[0]["note"])
        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("1 ditolak", summary)
        self.assertIn("Ditolak berskor cukup tinggi", summary)
        self.assertIn("Bukti lowongan belum cukup", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("Tidak memenuhi syarat (1)", detail)
        self.assertIn("Tidak memenuhi syarat | 1", detail)
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["counts"]["rejected"], 1)
        self.assertEqual(record["evaluations"][0]["status"], "skipped")
        self.assertIn("Bukti lowongan belum cukup", record["evaluations"][0]["reasons"][0])

    def test_manual_job_without_optional_fields_does_not_crash(self):
        page = FakePage([])
        page.job_meta["J999"] = {
            "title": "Developer Mini",
            "company": "PT Mini",
            "location": "Kota Uji",
            "classification": "Teknologi",
            "work_type": "",
            "salary": "",
            "description": (
                "Kami mencari Developer untuk mengembangkan aplikasi internal. "
                "Kandidat diharapkan memahami Python dan SQL serta siap bekerja di kantor."
            ),
        }
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(io.StringIO()):
            rc = bot.main(["--job", "J999", "--dry-run", "--limit", "1"])
        self.assertEqual(rc, 0)
        self.assertEqual(len(page.filled_letters), 1)
        rows = bot.load_log()
        self.assertEqual([row["status"] for row in rows], ["dry-run"])
        self.assertIn("skor", rows[0]["why"])

    def test_detail_company_mismatch_is_blocked_after_detail(self):
        cards = _fake_cards()[:1]
        cards[0]["company"] = "PT Kartu"
        page = FakePage(cards)
        page.job_meta["J101"]["company"] = "PT Riwayat"
        page.applied_items = [
            "Posisi Pekerjaan\nDeveloper Lama\nPerusahaan\nPT Riwayat\nKota Uji"
        ]
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(output):
            rc = bot.main(["--preview", "2"])
        self.assertEqual(rc, 0)
        self.assertIn("pernah dilamar", output.getvalue())
        self.assertNotIn("Direkomendasikan |", output.getvalue())
        self.assertFalse(page.submitted)

    def test_second_job_at_same_company_is_skipped_after_first_send(self):
        cards = _fake_cards()[:2]
        for card in cards:
            card["company"] = "PT Sama"
        page = FakePage(cards)
        for meta in page.job_meta.values():
            meta["company"] = "PT Sama"
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(io.StringIO()):
            rc = bot.main(["--limit", "2"])
        self.assertEqual(rc, 0)
        rows = bot.load_log()
        self.assertEqual([row["status"] for row in rows], ["sent", "skipped"])
        self.assertIn("pernah dilamar", rows[1]["note"])
        self.assertIn("tolak:riwayat", rows[1]["why"])
        self.assertEqual(len(page.filled_letters), 1)

    def test_recommended_job_skipped_at_apply_is_reported_as_skipped(self):
        page = FakePage(_fake_cards()[:1])
        playwright = FakePlaywright(page)
        with patch.object(bot, "sync_playwright", return_value=playwright), \
                patch.object(bot, "nap", lambda *_: None), \
                patch.object(bot, "apply_job", return_value=("skipped", "generic", "lowongan tutup")), \
                redirect_stdout(io.StringIO()):
            rc = bot.main(["--limit", "1"])
        self.assertEqual(rc, 0)
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["counts"]["recommended"], 1)
        self.assertEqual(record["counts"]["recommended_skipped"], 1)
        self.assertEqual(record["counts"]["sent"], 0)
        self.assertEqual(record["evaluations"][0]["status"], "skipped")
        summary = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("0 terkirim", summary)
        self.assertIn("Status: Dilewati", summary)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
        self.assertIn("Direkomendasikan tetapi dilewati saat proses | 1", detail)


class ReportAndVerifyTests(unittest.TestCase):
    def setUp(self):
        for name in ("applied-log.csv", "state.json"):
            (DATA_DIR / name).unlink(missing_ok=True)
        for name in ("reports", "details", "runs"):
            shutil.rmtree(DATA_DIR / name, ignore_errors=True)
        os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)
        os.environ["JAGALAMAR_STATE_FILE"] = str(DATA_DIR / "state.json")
        _write_json(DATA_DIR / "state.json", {"paused": False, "reason": ""})

    def _write_log(self, rows: list[dict]) -> None:
        with (DATA_DIR / "applied-log.csv").open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=bot.LOG_FIELDS)
            writer.writeheader()
            writer.writerows(rows)

    def test_report_uses_cached_details_without_browser(self):
        today = datetime.now().strftime("%Y-%m-%d")
        row = {field: "" for field in bot.LOG_FIELDS}
        row.update({
            "ts": f"{today} 09:00:00",
            "job_id": "J900",
            "title": "Developer Uji 900",
            "company": "PT Uji 900",
            "location": "Kota Uji",
            "salary": "Rp 8 juta",
            "variant": "teknis",
            "status": "sent",
            "score": 5,
            "why": "uji",
            "source": "uji",
            "answers": "Pertanyaan uji -> Ya",
        })
        self._write_log([row])
        _write_json(DATA_DIR / "details" / "J900.json", {
            "job_id": "J900",
            "title": "Developer Uji 900",
            "company": "PT Uji 900",
            "location": "Kota Uji (Hibrid)",
            "salary": "Rp 8 juta",
            "work_type": "Penuh waktu",
            "classification": "Teknologi",
            "description": "Deskripsi uji.",
            "questions": ["Pertanyaan uji?"],
            "company_profile": "Profil uji.",
            "posted": "Diposting hari ini",
            "work_arrangement": "Hibrid",
        })
        with patch("playwright.sync_api.sync_playwright", side_effect=AssertionError("browser tidak boleh dibuka")):
            with redirect_stdout(io.StringIO()):
                xlsx, docx = report.generate_daily_report(today)
        self.assertEqual(xlsx.name, f"laporan-lamaran-{today}.xlsx")
        self.assertEqual(docx.name, f"laporan-lamaran-{today}.docx")
        self.assertTrue(xlsx.exists() and docx.exists())

    def test_report_survives_malformed_run_record_and_control_characters(self):
        today = datetime.now().strftime("%Y-%m-%d")
        _write_json(DATA_DIR / "runs" / "run-rusak.json", {
            "kind": "jagalamar_run",
            "run_id": "run-rusak",
            "mode": "preview",
            "date": today,
            "started_at": f"{today} 10:00:00",
            "finished_at": f"{today} 10:00:05",
            "status": "completed",
            "error": "   ",
            "counts": "bukan angka",
            "criteria": {"keywords": [1, 2, "ok"]},
            "evaluations": [
                None,
                "rusak",
                {
                    "job_id": "J1", "title": "Judul\x0bAneh", "company": "PT Uji",
                    "decision": "rejected", "score": "x", "status": "skipped",
                    "reasons": ["alasan\x0bjelek", 5, None], "warnings": 5,
                    "missing": "bukan daftar",
                },
            ],
        })
        with patch("playwright.sync_api.sync_playwright", side_effect=AssertionError("browser tidak boleh dibuka")):
            with redirect_stdout(io.StringIO()):
                xlsx, docx = report.generate_daily_report(today)
        self.assertTrue(xlsx.exists() and docx.exists())
        text = (DATA_DIR / "reports" / f"{today}.md").read_text(encoding="utf-8")
        self.assertNotIn("\x0b", text)
        detail = (DATA_DIR / "reports" / f"laporan-lengkap-{today}.md").read_text(encoding="utf-8")
        self.assertIn("alasanjelek", detail)
        summary_data = json.loads((DATA_DIR / "reports" / f"summary-{today}.json").read_text(encoding="utf-8"))
        self.assertEqual(summary_data["sections"][2]["items"], [])
        from openpyxl import load_workbook
        workbook = load_workbook(xlsx, read_only=True)
        self.assertIn("Hasil Evaluasi", workbook.sheetnames)
        workbook.close()
        from docx import Document
        Document(docx)

    def test_sent_item_keeps_its_sent_evaluation_not_a_later_rejection(self):
        runs = [
            {"evaluations": [{"job_id": "J1", "decision": "recommended", "status": "sent", "reasons": ["cocok"]}]},
            {"evaluations": [{"job_id": "J1", "decision": "rejected", "status": "skipped", "reasons": ["sudah dilamar"]}]},
        ]
        items = report.attach_evaluations([{"job_id": "J1"}], runs)
        self.assertEqual(items[0]["decision"], "recommended")
        self.assertEqual(items[0]["fit_reasons"], ["cocok"])

    def test_summary_ordered_priority_groups_and_links(self):
        today = datetime.now().strftime("%Y-%m-%d")
        runs = [{
            "criteria": {"min_score": 5},
            "counts": {"unique_cards": 12, "detail_scanned": 6, "recommended": 2, "review": 1, "rejected": 3, "sent": 1, "failed": 1},
            "evaluations": [
                {"job_id": "J1", "title": "Recommended Pending", "company": "PT A", "salary": "Rp 7 juta", "decision": "recommended", "score": 7, "status": "pending", "reasons": ['Deskripsi menyebut "x": "kutipan panjang"']},
                {"job_id": "J2", "title": "Recommended Sent", "company": "PT B", "salary": "", "decision": "recommended", "score": 9, "status": "pending", "reasons": ['Keterampilan profil "PHP" disebut di lowongan.']},
                {"job_id": "J3", "title": "Review One", "company": "PT C", "salary": "Rp 5 juta", "decision": "review", "score": 6, "status": "skipped", "reasons": ["Lokasi hanya kota induk."]},
                {"job_id": "J4", "title": "Near Miss", "company": "PT D", "salary": "Rp 4 juta", "decision": "rejected", "score": 5, "status": "skipped", "reasons": ['Judul memuat "x": "kutipan panjang"']},
                {"job_id": "J5", "title": "Low Reject", "company": "PT E", "salary": "", "decision": "rejected", "score": 4, "status": "skipped", "reasons": ["Skor bukti 4/10 masih di bawah nilai kecocokan minimum 5."]},
            ],
        }]
        items = [{"job_id": "J2", "title": "Recommended Sent", "company": "PT B", "salary": "", "score": 9, "fit_reasons": ["Keterampilan profil PHP cocok."], "url": "https://id.jobstreet.com/id/job/J2"}]
        summary = report.build_report_summary(today, items, runs)
        self.assertEqual([section["key"] for section in summary["sections"]], ["recommended", "review", "near_miss"])
        recommended = summary["sections"][0]["items"]
        self.assertEqual(recommended[0]["job_id"], "J2")
        self.assertEqual(recommended[0]["status_label"], "Terkirim")
        self.assertEqual(recommended[1]["job_id"], "J1")
        self.assertTrue(all(item["url"].startswith("https://id.jobstreet.com/id/job/") for item in recommended))
        self.assertEqual([item["job_id"] for item in summary["sections"][1]["items"]], ["J3"])
        self.assertEqual([item["job_id"] for item in summary["sections"][2]["items"]], ["J4"])
        self.assertEqual(summary["near_miss_threshold"], 5)
        self.assertNotIn("Low Reject", summary["markdown"])
        self.assertIn("Recommended Sent", summary["markdown"])
        self.assertIn("https://id.jobstreet.com/id/job/J4", summary["markdown"])
        self.assertNotIn("kutipan panjang", summary["markdown"])

    def test_summary_merges_same_day_runs_and_keeps_review_items(self):
        today = "2026-12-28"
        earlier = {
            "run_id": "run-pagi", "mode": "apply", "started_at": f"{today} 09:00:00",
            "criteria": {"min_score": 3},
            "counts": {"unique_cards": 120, "detail_scanned": 2, "failed": 0, "pending": 0},
            "evaluations": [
                {"job_id": "J1", "title": "IT Officer", "company": "PT A", "location": "Jakarta",
                 "salary": "", "decision": "review", "score": 4, "status": "skipped",
                 "why": "ai:review,skor:4", "evaluator": "ai", "reasons": ["Sesuai kriteria."]},
                {"job_id": "J2", "title": "Web Developer", "company": "PT B", "location": "Jakarta",
                 "salary": "Rp 8 juta", "decision": "review", "score": 3, "status": "skipped",
                 "why": "ai:review,skor:3", "evaluator": "ai", "reasons": ["Perlu dicoba."]},
            ],
        }
        later = {
            "run_id": "run-sore", "mode": "apply", "started_at": f"{today} 19:00:00",
            "criteria": {"min_score": 3},
            "counts": {"unique_cards": 0, "detail_scanned": 1, "failed": 0, "pending": 0},
            "evaluations": [
                {"job_id": "J1", "title": "IT Officer", "company": "PT A", "location": "Jakarta",
                 "salary": "", "decision": "recommended", "score": 4, "status": "sent",
                 "why": "ai:recommended,skor:4", "evaluator": "ai",
                 "reasons": ["Disetujui dari antrean."], "queue_origin": "queue"},
            ],
        }
        items = [{"job_id": "J1", "title": "IT Officer", "company": "PT A", "salary": "", "score": 4,
                  "why": "ai:recommended,skor:4", "url": "https://id.jobstreet.com/id/job/J1"}]
        summary = report.build_report_summary(today, items, [earlier, later])
        self.assertEqual(summary["counts"]["sent"], 1)
        self.assertEqual(summary["counts"]["review"], 1)
        self.assertEqual(summary["counts"]["recommended"], 1)
        self.assertEqual(summary["counts"]["unique_cards"], 120)
        review = summary["sections"][1]["items"]
        self.assertEqual([item["job_id"] for item in review], ["J2"])
        self.assertEqual(review[0]["run_id"], "run-pagi")
        self.assertEqual(review[0]["why"], "ai:review,skor:3")
        recommended = summary["sections"][0]["items"]
        self.assertEqual([item["job_id"] for item in recommended], ["J1"])
        self.assertEqual(recommended[0]["status"], "sent")
        self.assertEqual(recommended[0]["run_id"], "run-sore")
        self.assertEqual(recommended[0]["evaluator"], "ai")

    def test_verify_loads_today_sent_and_compares_titles(self):
        today = datetime.now().strftime("%Y-%m-%d")
        rows = [
            {"ts": f"{today} 09:00:00", "title": "Developer Uji", "company": "PT Uji", "status": "sent"},
            {"ts": f"{today} 10:00:00", "title": "Belum Ada", "company": "PT Lain", "status": "sent"},
            {"ts": f"{today} 11:00:00", "title": "Developer Uji", "company": "PT Gagal", "status": "failed"},
            {"ts": "2020-01-01 09:00:00", "title": "Developer Uji", "company": "PT Lama", "status": "sent"},
        ]
        with (DATA_DIR / "applied-log.csv").open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=["ts", "title", "company", "status"])
            writer.writeheader()
            writer.writerows(rows)
        today_rows = verify.load_today_rows(today)
        self.assertEqual(len(today_rows), 2)
        results = verify.compare_titles(today_rows, ["Developer Uji\nPT Uji\nKota Uji"])
        self.assertEqual([item["hit"] for item in results], [True, False])
        page = FakePage()
        page.applied_items = ["Developer Uji\nPT Uji\nKota Uji"]
        playwright = FakePlaywright(page)
        output = io.StringIO()
        with patch.object(bot, "sync_playwright", return_value=playwright), redirect_stdout(output):
            self.assertEqual(verify.main([]), 0)
        self.assertIn("log hari ini: 2", output.getvalue())
        self.assertIn("lamaran di situs: 1", output.getvalue())
        self.assertIn("1/2 lamaran hari ini terverifikasi di situs", output.getvalue())
        self.assertTrue(playwright.chromium.context.closed)

    def test_verify_paused_returns_zero_without_browser(self):
        _write_json(DATA_DIR / "state.json", {"paused": True, "reason": "Jeda verifikasi"})
        with patch("playwright.sync_api.sync_playwright", side_effect=AssertionError("browser tidak boleh dibuka")):
            output = io.StringIO()
            with redirect_stdout(output):
                rc = verify.main([])
        self.assertEqual(rc, 0)
        self.assertIn("DIJEDA: Jeda verifikasi", output.getvalue())


class DefaultsAndIndependenceTests(unittest.TestCase):
    def test_default_config_is_generic_and_safe(self):
        config = json.loads((ENGINE_DIR / "defaults" / "config.json").read_text(encoding="utf-8"))
        self.assertEqual(config["keywords"], [])
        self.assertEqual(config["areas"], [])
        self.assertEqual(config["area_search_centers"], [])
        self.assertEqual(config["expected_salary"], 0)
        self.assertEqual(config["max_per_day"], 5)
        self.assertEqual(config["min_per_day"], 0)
        self.assertEqual(config["letter_rules"], [])
        self.assertEqual(config["selection"]["min_listed_salary"], 0)
        self.assertNotIn("identity", config)
        self.assertNotIn("current_employer", config)
        default_letters = json.loads((ENGINE_DIR / "defaults" / "letters.json").read_text(encoding="utf-8"))
        self.assertEqual(default_letters["defaultVariant"], "generic")
        self.assertEqual(default_letters["rules"], [])
        self.assertIn("{{nama}}", default_letters["variants"][0]["body"])

    def test_engine_has_no_legacy_runtime_dependencies(self):
        forbidden = (
            "automation_control",
            "jobstreet-auto",
            ".blade",
            "USERPROFILE",
            "Get-ScheduledTask",
            "schtasks.exe",
            "taskkill",
        )
        for path in ENGINE_DIR.rglob("*"):
            if not path.is_file() or path.suffix.lower() not in (".py", ".json", ".txt"):
                continue
            text = path.read_text(encoding="utf-8")
            for token in forbidden:
                self.assertNotIn(token, text, f"{token} ditemukan di {path.name}")


class GenericMatchScoreTests(unittest.TestCase):
    """Skor 0–10 harus benar-benar berasal dari kata kunci milik pengguna."""

    def _score(self, config, candidate):
        with patch.object(bot, "CONFIG", config):
            return bot.score_job(candidate)

    def _config(self, selection=None, **overrides):
        config = {
            "keywords": ["perawat", "rawat inap", "kesehatan", "icu"],
            "expected_salary": 6_000_000,
            "selection": {
                "hard_exclude": [], "stack_block": [], "min_listed_salary": 1_000_000,
                "anon_company_penalty": 1, "tier_a": [], "tier_b": [], "office_classification": [],
            },
        }
        config["selection"].update(selection or {})
        config.update(overrides)
        return config

    def test_default_fresh_install_uses_balanced_score_five(self):
        config = json.loads((ENGINE_DIR / "defaults" / "config.json").read_text(encoding="utf-8"))
        self.assertEqual(config["selection"]["min_score"], 5)

    def test_zero_means_no_score_filter_but_required_filters_still_apply(self):
        config = self._config(selection={"hard_exclude": ["sales"], "min_listed_salary": 3_000_000})
        score, why = self._score(config, {"title": "Staf Gudang", "company": "PT Uji", "classification": "Logistik", "text": ""})
        self.assertEqual(score, 0)
        self.assertEqual(why, "")
        self.assertEqual(self._score(config, {"title": "Sales Lapangan", "company": "PT Uji"}), (-99, "buang:sales"))
        self.assertEqual(self._score(config, {"title": "Perawat", "company": "PT Uji", "salary": "Rp 2 juta"}), (-99, "gaji-terlalu-kecil"))

    def test_single_title_keyword_scores_six_and_salary_adds_two_not_ten(self):
        config = self._config()
        score, why = self._score(config, {"title": "Perawat Klinik", "company": "RS Uji", "salary": "Rp 8.000.000", "classification": "", "text": ""})
        # Satu kecocokan judul memberi enam; gaji di atas harapan menambah dua.
        self.assertEqual(score, 8)
        self.assertIn("judul:perawat", why)
        self.assertIn("gaji>=harapan", why)
        without_salary, _ = self._score(config, {"title": "Perawat Klinik", "company": "RS Uji", "salary": "", "classification": "", "text": ""})
        self.assertEqual(without_salary, 6)
        self.assertGreaterEqual(without_salary, 5)
        self.assertLess(without_salary, 10)

    def test_score_ten_needs_strong_evidence_across_signals(self):
        config = self._config()
        candidate = {"title": "Perawat Rawat Inap", "company": "RS Uji", "classification": "Kesehatan", "text": "Tim ICU profesional", "salary": "Rp 8 juta"}
        score, why = self._score(config, candidate)
        self.assertEqual(score, 10)
        for token in ("judul:perawat", "judul-lain", "kategori-cocok", "teks-cocok", "gaji>=harapan"):
            self.assertIn(token, why)
        title_only, _ = self._score(config, {"title": "Perawat Rawat Inap", "company": "RS Uji", "classification": "", "text": "", "salary": ""})
        self.assertEqual(title_only, 7)
        self.assertLess(title_only, 10)

    def test_other_professions_use_their_own_keywords_not_title_tiers(self):
        akuntan = self._config(keywords=["akuntan", "pajak", "rekonsiliasi"])
        score, why = self._score(akuntan, {"title": "Akuntan Pajak", "company": "PT Uji", "salary": "Rp 7 juta", "text": "Rekonsiliasi bulanan"})
        self.assertEqual(score, 10)
        self.assertIn("judul:akuntan", why)
        unrelated, _ = self._score(akuntan, {"title": "Perawat Klinik", "company": "RS Uji", "salary": "Rp 8 juta"})
        self.assertLess(unrelated, 5)

    def test_expected_salary_below_target_no_bonus_and_anonymous_penalized(self):
        config = self._config()
        low, why = self._score(config, {"title": "Perawat Klinik", "company": "RS Uji", "salary": "Rp 4 juta", "classification": "", "text": ""})
        self.assertEqual(low, 6)
        self.assertNotIn("gaji>=harapan", why)
        anon, why = self._score(config, {"title": "Perawat Klinik", "company": "Pengiklan Anonim", "salary": "", "classification": "", "text": ""})
        self.assertEqual(anon, 5)
        self.assertIn("anonim", why)


class JobDescriptionEvaluationTests(unittest.TestCase):
    """Keputusan akhir harus lahir dari halaman detail, bukan hanya kartu."""

    def _config(self, **overrides):
        config = {
            "keywords": ["IT Support", "Helpdesk"],
            "expected_salary": 6_000_000,
            "areas": ["Gunung Putri"],
            "skip_title_keywords": ["sales", "magang"],
            "selection": {
                "min_score": 6,
                "min_listed_salary": 4_500_000,
                "description_block": ["bahasa asing"],
                "hard_exclude": [],
                "stack_block": [],
                "skip_anonymous": False,
            },
        }
        config.update(overrides)
        return config

    def _observation(self, **overrides):
        observation = {
            "title": "Staf Teknis",
            "company": "PT Contoh Uji",
            "location": "Gunung Putri, Bogor",
            "salary": "Rp 6.000.000",
            "classification": "Teknologi",
            "description": (
                "Kami membutuhkan IT Support untuk memberikan dukungan teknis harian, "
                "menangani jaringan kantor, dan membantu pengguna komputer di lokasi."
            ),
        }
        observation.update(overrides)
        return observation

    def test_title_keyword_alone_is_rejected_when_description_does_not_support_it(self):
        result = job_eval.evaluate_job(
            self._observation(
                title="IT Support",
                description=(
                    "Kami mencari staf administrasi untuk mengelola dokumen dan data "
                    "keuangan perusahaan setiap hari dengan teliti serta rapi."
                ),
            ),
            self._config(),
            {"keterampilan": "Windows"},
        )
        self.assertEqual(result["decision"], "rejected")
        self.assertIn("bukti-tidak-cukup", result["why"])
        self.assertIn("Bukti lowongan belum cukup", result["reasons"][0])

    def test_heading_that_repeats_title_is_not_description_evidence(self):
        result = job_eval.evaluate_job(
            self._observation(
                title="STAFF PURCHASING & IT SUPPORT",
                description=(
                    "STAFF PURCHASING DAN IT SUPPORT\n\n"
                    "Mencari supplier, membuat purchase order, dan mengelola pembelian "
                    "barang untuk kebutuhan proyek setiap minggu dengan teliti."
                ),
            ),
            self._config(keywords=["IT Support", "Helpdesk"]),
            {"keterampilan": "IT support"},
        )
        self.assertEqual(result["decision"], "rejected")
        self.assertIn("bukti-tidak-cukup", result["why"])
        self.assertEqual(result["role_hits"]["description"], [])
        self.assertEqual(result["skill_hits"], [])

    def test_description_can_carry_candidate_even_without_title_keyword(self):
        result = job_eval.evaluate_job(
            self._observation(title="Staf Teknis"),
            self._config(),
            {"keterampilan": "Windows, Jaringan"},
        )
        self.assertEqual(result["decision"], "recommended")
        self.assertIn("deskripsi:IT Support", result["why"])
        self.assertEqual(result["role_hits"]["title"], [])
        self.assertEqual(result["role_hits"]["description"], ["IT Support"])
        self.assertGreaterEqual(result["score"], 6)
        self.assertTrue(any(item["source"] == "description" for item in result["evidence"]))

    def test_empty_or_short_description_is_review_not_recommended(self):
        for description in ("", "IT Support singkat."):
            result = job_eval.evaluate_job(
                self._observation(description=description),
                self._config(),
                {"keterampilan": "Windows"},
            )
            self.assertEqual(result["decision"], "review")
            self.assertIn("terlalu pendek", result["note"])

    def test_hard_blocks_salary_and_unknown_salary_are_clear(self):
        blocked = job_eval.evaluate_job(
            self._observation(
                description=(
                    "Kami membutuhkan IT Support yang bersedia menggunakan bahasa asing "
                    "untuk mendukung pengguna dan jaringan kantor setiap hari."
                )
            ),
            self._config(),
            {"keterampilan": "Windows"},
        )
        self.assertEqual(blocked["decision"], "rejected")
        self.assertIn("deskripsi-buang:bahasa asing", blocked["why"])

        underpaid = job_eval.evaluate_job(
            self._observation(salary="Rp 4.000.000"),
            self._config(),
            {"keterampilan": "Windows"},
        )
        self.assertEqual(underpaid["decision"], "rejected")
        self.assertIn("gaji-terlalu-kecil", underpaid["why"])

        unknown = job_eval.evaluate_job(
            self._observation(salary=""),
            self._config(selection={**self._config()["selection"], "min_listed_salary": 4_500_000}),
            {"keterampilan": "Jaringan"},
        )
        self.assertEqual(unknown["decision"], "recommended")
        self.assertTrue(any("Gaji tidak dicantumkan" in item for item in unknown["warnings"]))
        self.assertIn("gaji tercantum", unknown["missing"])

    def test_single_description_keyword_alone_is_not_enough(self):
        result = job_eval.evaluate_job(
            self._observation(salary="", classification="Administrasi"),
            self._config(),
            {"keterampilan": ""},
        )
        self.assertEqual(result["role_hits"]["description"], ["IT Support"])
        self.assertEqual(result["score"], 5)
        self.assertEqual(result["decision"], "rejected")
        self.assertIn("bukti-tidak-cukup", result["why"])

    def test_score_threshold_still_applies_after_evidence_gate(self):
        result = job_eval.evaluate_job(
            self._observation(salary="", classification="Administrasi"),
            self._config(selection={**self._config()["selection"], "min_score": 7}),
            {"keterampilan": "Jaringan"},
        )
        self.assertEqual(result["role_hits"]["description"], ["IT Support"])
        self.assertEqual(result["score"], 6)
        self.assertEqual(result["decision"], "rejected")
        self.assertIn("skor-kurang:6<7", result["why"])

    def test_title_plus_profile_skill_can_recommend_without_literal_body_keyword(self):
        config = self._config(selection={**self._config()["selection"], "min_score": 3})
        result = job_eval.evaluate_job(
            self._observation(
                title="IT Support",
                description=(
                    "Kami mencari orang yang terbiasa menggunakan Windows untuk membantu "
                    "operasional kantor, merapikan berkas, dan melayani kebutuhan staf setiap hari."
                ),
            ),
            config,
            {"keterampilan": "Windows"},
        )
        self.assertEqual(result["decision"], "recommended")
        self.assertIn("judul:IT Support", result["why"])
        self.assertIn("keterampilan:Windows", result["why"])
        self.assertIn("bukan judul semata", result["reasons"][0])

    def test_classification_plus_profile_skills_can_recommend_developer_role(self):
        config = self._config(
            keywords=["Programmer", "Backend Developer"],
            selection={**self._config()["selection"], "min_score": 3},
        )
        result = job_eval.evaluate_job(
            self._observation(
                title="IT Software Developer (.NET & SQL Specialist)",
                classification="Programmer",
                salary="",
                description=(
                    "Kami mencari pengembang perangkat lunak yang terbiasa dengan JavaScript, "
                    "SQL Server, dan Git untuk membangun aplikasi internal serta memperbaiki bug."
                ),
            ),
            config,
            {"keterampilan": "JavaScript, SQL Server, Git"},
        )
        self.assertEqual(result["decision"], "recommended")
        self.assertIn("kategori:Programmer", result["why"])
        self.assertEqual(result["role_hits"]["description"], [])
        self.assertGreaterEqual(len(result["skill_hits"]), 2)

    def test_role_phrase_matches_engineer_title_variant(self):
        config = self._config(
            keywords=["Backend Developer"],
            selection={**self._config()["selection"], "min_score": 3},
        )
        result = job_eval.evaluate_job(
            self._observation(
                title="IT DOPT Backend Engineer",
                classification="Teknologi",
                salary="",
                description=(
                    "Kami membutuhkan insinyur perangkat lunak untuk mengelola layanan data "
                    "MySQL internal, membuat API, dan menjaga keandalan sistem setiap hari."
                ),
            ),
            config,
            {"keterampilan": "MySQL"},
        )
        self.assertEqual(result["decision"], "recommended")
        self.assertEqual(result["role_hits"]["title"], ["Backend Developer"])
        self.assertIn("judul:Backend Developer", result["why"])

    def test_profile_skills_add_supporting_evidence_at_most_two_points(self):
        observation = self._observation(
            title="Staf Teknis",
            salary="",
            description=(
                "Kami membutuhkan IT Support yang terbiasa memakai Windows, jaringan, "
                "dan aplikasi perkantoran untuk membantu pengguna setiap hari."
            ),
        )
        bare = job_eval.evaluate_job(observation, self._config(), {"keterampilan": ""})
        one = job_eval.evaluate_job(observation, self._config(), {"keterampilan": "Windows"})
        two = job_eval.evaluate_job(observation, self._config(), {"keterampilan": "Windows, Jaringan"})
        self.assertEqual(one["score"] - bare["score"], 1)
        self.assertEqual(two["score"] - bare["score"], 2)
        self.assertEqual(two["skill_hits"], ["Windows", "Jaringan"])

    def test_review_result_cannot_be_recommended(self):
        result = job_eval.review_result("Halaman detail gagal dibaca.")
        self.assertEqual(result["decision"], "review")
        self.assertNotEqual(result["label"], "Direkomendasikan")

    def test_city_level_locations_match_known_parent_with_warning(self):
        self.assertTrue(job_eval.in_area("Bogor, Jawa Barat", ["Cileungsi"], allow_parent=True))
        self.assertTrue(job_eval.in_area("Depok, Jawa Barat", ["Cimanggis"], allow_parent=True))
        self.assertFalse(job_eval.in_area("Bogor, Jawa Barat", ["Cileungsi"]))
        self.assertFalse(job_eval.in_area("Jakarta Selatan, Jakarta Raya", ["Cimanggis"]))
        self.assertFalse(job_eval.in_area("Bekasi, Jawa Barat", ["Cileungsi"]))
        self.assertEqual(job_eval.area_match_kind("Gunung Putri, Bogor", ["Gunung Putri"]), "direct")
        self.assertEqual(job_eval.area_match_kind("Klapanunggal, Jawa Barat", ["Kelapa Nunggal"]), "direct")
        result = job_eval.evaluate_job(
            self._observation(location="Bogor, Jawa Barat"),
            self._config(areas=["Cileungsi"]),
            {"keterampilan": "Jaringan"},
        )
        self.assertEqual(result["decision"], "review")
        self.assertIn("lokasi-kota-induk", result["why"])
        self.assertIn("wilayah induk", result["reasons"][0])
        direct = job_eval.evaluate_job(
            self._observation(location="Cileungsi, Jawa Barat"),
            self._config(areas=["Cileungsi"]),
            {"keterampilan": "Jaringan"},
        )
        self.assertEqual(direct["decision"], "recommended")

    def test_explicit_kabupaten_accepts_city_level_detail_location(self):
        self.assertEqual(job_eval.area_match_kind("Bogor, Jawa Barat", ["Kabupaten Bogor"]), "region")
        self.assertTrue(job_eval.in_area("Bogor, Jawa Barat", ["Kabupaten Bogor"]))
        result = job_eval.evaluate_job(
            self._observation(location="Bogor, Jawa Barat"),
            self._config(areas=["Kabupaten Bogor", "Cimanggis"]),
            {"keterampilan": "Jaringan"},
        )
        self.assertEqual(result["decision"], "recommended")
        self.assertNotIn("lokasi-kota-induk", result["why"])


class AiSelectionTests(unittest.TestCase):
    """Jalur AI tidak boleh kembali ke pencocokan kata kunci saat AI aktif."""

    def setUp(self):
        for name in ("applied-log.csv", "state.json"):
            (DATA_DIR / name).unlink(missing_ok=True)
        for name in ("reports", "details", "runs"):
            shutil.rmtree(DATA_DIR / name, ignore_errors=True)
        _write_fixtures()
        os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)
        os.environ["JAGALAMAR_STATE_FILE"] = str(DATA_DIR / "state.json")
        _write_json(DATA_DIR / "state.json", {"paused": False, "reason": "uji AI"})

    def test_ai_preview_uses_plan_queries_and_ai_description_evaluation(self):
        page = FakePage(_fake_cards())
        playback = {}
        plan = {
            "intent": "Mencari developer yang sesuai profil.",
            "search_queries": ["Developer Uji"],
            "role_families": ["developer"],
            "must_have": ["Lokasi Kota Uji"],
            "nice_to_have": ["Python"],
            "avoid": [],
            "provider": "provider-uji",
            "model": "model-uji",
        }

        def fake_rank(cards):
            playback["ids"] = [card["job_id"] for card in cards]
            return {
                card["job_id"]: {
                    "job_id": card["job_id"],
                    "score": 9,
                    "shortlist": True,
                    "reason": "Judul searah dengan rencana.",
                }
                for card in cards
            }

        def fake_evaluate(job):
            playback["job"] = job
            return {
                "decision": "recommended",
                "score": 9,
                "reasons": ["Tugas dan profil cocok.", "Pemahaman Python relevan."],
                "warnings": [],
                "missing": [],
                "evidence": [],
            }

        output = io.StringIO()
        with patch.object(bot.ai_client, "load_plan", return_value=plan), \
                patch.object(bot.ai_client, "rank_cards", side_effect=fake_rank), \
                patch.object(bot.ai_client, "evaluate_job", side_effect=fake_evaluate), \
                patch.object(bot, "sync_playwright", return_value=FakePlaywright(page)), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(output):
            rc = bot.main(["--preview", "3"])
        self.assertEqual(rc, 0)
        self.assertEqual(playback["ids"], ["J101", "J102", "J103"])
        self.assertIn("developer", playback["job"]["description"].lower())
        self.assertTrue(any("keywords=Developer+Uji" in url for url in page.visited))
        self.assertIn("Tugas dan profil cocok.", output.getvalue())
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["ai"]["active"], True)
        self.assertEqual(record["ai"]["search_queries"], ["Developer Uji"])
        self.assertEqual(record["evaluations"][0]["evaluator"], "ai")
        self.assertEqual(record["evaluations"][0]["score"], 9)
        self.assertEqual(record["counts"]["recommended"], 3)
        self.assertEqual(record["counts"]["sent"], 0)
        self.assertFalse(page.submitted)

    def test_ai_shortlist_false_cards_never_open_detail(self):
        page = FakePage(_fake_cards())
        with patch.object(bot.ai_client, "load_plan", return_value={
            "intent": "uji", "search_queries": ["Developer Uji"],
            "role_families": [], "must_have": [], "nice_to_have": [], "avoid": [],
        }), patch.object(bot.ai_client, "rank_cards", return_value={
            "J101": {"job_id": "J101", "score": 9, "shortlist": True, "reason": "cocok"},
            "J102": {"job_id": "J102", "score": 1, "shortlist": False, "reason": "tidak searah"},
            "J103": {"job_id": "J103", "score": 0, "shortlist": False, "reason": "tidak searah"},
        }), patch.object(bot.ai_client, "evaluate_job", return_value={
            "decision": "recommended", "score": 9,
            "reasons": ["cocok"], "warnings": [], "missing": [], "evidence": [],
        }), patch.object(bot, "sync_playwright", return_value=FakePlaywright(page)), \
                patch.object(bot, "nap", lambda *_: None), redirect_stdout(io.StringIO()):
            rc = bot.main(["--preview", "3"])
        self.assertEqual(rc, 0)
        detail_visits = [url for url in page.visited if re.search(r"/id/job/J\d+$", url)]
        self.assertEqual(len(detail_visits), 1)
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["card_skips"].get("ai-card-skip"), 2)
        self.assertEqual(record["counts"]["detail_scanned"], 1)


class AiGuardTests(unittest.TestCase):
    def _fit(self, **overrides):
        observation = {
            "title": "Web Developer",
            "company": "PT Uji",
            "location": "Kota Uji",
            "salary": "Rp 6.000.000",
            "description": "Membangun aplikasi Laravel.",
        }
        observation.update(overrides.pop("observation", {}))
        config = {
            "expected_salary": 5_500_000,
            "areas": ["Kota Uji"],
            "selection": {"min_score": 3, "min_listed_salary": 4_500_000},
        }
        config.update(overrides.pop("config", {}))
        raw = {
            "decision": "recommended",
            "score": 8,
            "reasons": ["Profil dan tugas cocok."],
            "warnings": [],
            "missing": [],
            "evidence": [
                {"requirement": "Laravel", "job_quote": "Membangun aplikasi Laravel.", "profile_fact": "Menguasai Laravel."}
            ],
        }
        raw.update(overrides.pop("raw", {}))
        from ai_client import build_fit
        return build_fit(observation, raw, config)

    def test_ai_fit_is_preserved_when_explicit_limits_pass(self):
        result = self._fit()
        self.assertEqual(result["decision"], "recommended")
        self.assertEqual(result["score"], 8)
        self.assertEqual(result["evaluator"], "ai")
        self.assertEqual(result["evidence"][0]["requirement"], "Laravel")

    def test_ai_cannot_override_salary_floor_and_area(self):
        low_salary = self._fit(observation={"salary": "Rp 4.000.000"})
        self.assertEqual(low_salary["decision"], "rejected")
        self.assertTrue(any("batas minimum" in reason for reason in low_salary["reasons"]))
        outside = self._fit(observation={"location": "Jakarta Selatan"})
        self.assertEqual(outside["decision"], "rejected")
        self.assertTrue(any("tidak termasuk area" in reason for reason in outside["reasons"]))
        parent = self._fit(observation={"location": "Kota Uji"})
        self.assertEqual(parent["decision"], "recommended")

    def test_ai_score_below_threshold_is_not_recommended(self):
        result = self._fit(raw={"score": 2})
        self.assertEqual(result["decision"], "rejected")
        self.assertTrue(any("di bawah nilai kecocokan minimum" in reason for reason in result["reasons"]))


class ApplyQueueTests(unittest.TestCase):
    def setUp(self):
        for name in ("applied-log.csv", "state.json", "apply-queue.json", "apply-queue.lock"):
            (DATA_DIR / name).unlink(missing_ok=True)
        for name in ("reports", "details", "runs"):
            shutil.rmtree(DATA_DIR / name, ignore_errors=True)
        os.environ["JAGALAMAR_DATA_DIR"] = str(DATA_DIR)
        os.environ["JAGALAMAR_STATE_FILE"] = str(DATA_DIR / "state.json")
        _write_json(DATA_DIR / "state.json", {"paused": False, "reason": "aktif untuk uji antrean"})

    def tearDown(self):
        for name in ("apply-queue.json", "apply-queue.lock"):
            (DATA_DIR / name).unlink(missing_ok=True)

    def _iso(self, offset_minutes=0):
        moment = datetime.now(timezone.utc) + timedelta(minutes=offset_minutes)
        return moment.isoformat(timespec="seconds").replace("+00:00", "Z")

    def _item(self, job_id="J901", **overrides):
        item = {
            "job_id": job_id,
            "run_id": "run-uji",
            "mode": "apply",
            "title": "Developer Antrean",
            "company": "PT Antrean",
            "location": "Kota Uji",
            "salary": "Rp 8 juta",
            "url": f"https://id.jobstreet.com/id/job/{job_id}",
            "score": 3,
            "decision": "review",
            "why": "ai:review,skor:3",
            "evaluator": "ai",
            "reason": "Perlu dicoba pada apply berikutnya.",
            "source": "manual",
            "human_approved": True,
            "location_override": False,
            "location_confirmed_at": None,
            "added_at": self._iso(),
            "expires_at": self._iso(60 * 24 * 7),
        }
        item.update(overrides)
        return item

    def _write_queue(self, items, history=None):
        _write_json(DATA_DIR / "apply-queue.json", {
            "version": 1,
            "updated_at": self._iso(),
            "items": items,
            "history": history or [],
        })

    def _read_queue(self):
        return json.loads((DATA_DIR / "apply-queue.json").read_text(encoding="utf-8"))

    def _page_with(self, page, job_id, **overrides):
        meta = {
            "title": "Developer Antrean",
            "company": "PT Antrean",
            "location": "Kota Uji",
            "salary": "Rp 8 juta",
            "classification": "Teknologi",
            "work_type": "Penuh waktu",
            "description": "Lowongan uji untuk antrean apply berikutnya.",
        }
        meta.update(overrides)
        page.job_meta[job_id] = meta

    def _run_with(self, args, page, fetch_detail=None, apply_job=None, search=None):
        playwright = FakePlaywright(page)
        with ExitStack() as stack:
            stack.enter_context(patch.object(bot, "sync_playwright", return_value=playwright))
            stack.enter_context(patch.object(bot, "nap", lambda *_: None))
            stack.enter_context(redirect_stdout(io.StringIO()))
            if fetch_detail is not None:
                stack.enter_context(patch.object(job_detail, "fetch_detail", fetch_detail))
            if apply_job is not None:
                stack.enter_context(patch.object(bot, "apply_job", apply_job))
            if search is not None:
                stack.enter_context(patch.object(bot, "search", search))
            return bot.main(args)

    def test_queue_module_sorts_prunes_and_preserves_concurrent_items(self):
        self._write_queue([
            self._item("J2", score=3, added_at=self._iso(1)),
            self._item("J1", score=4, added_at=self._iso(1)),
            self._item("JEXP", score=9, expires_at=self._iso(-1)),
            self._item("J3", score=4, added_at=self._iso(0)),
        ])
        queued = apply_queue.prepare_queue()
        self.assertEqual([item["job_id"] for item in queued], ["J3", "J1", "J2"])
        data = self._read_queue()
        self.assertNotIn("JEXP", [item["job_id"] for item in data["items"]])
        self.assertEqual(data["history"][-1]["job_id"], "JEXP")
        self.assertEqual(data["history"][-1]["outcome"], "expired")
        # A user adds another item while a run is in flight. Recording J1's
        # outcome must not erase the newly added J4.
        data["items"].append(self._item("J4", score=2))
        _write_json(DATA_DIR / "apply-queue.json", data)
        removed = apply_queue.record_outcome(queued[1], "sent", "", consumed_by_run_id="run-baru")
        self.assertTrue(removed)
        after = self._read_queue()
        self.assertIn("J4", [item["job_id"] for item in after["items"]])
        self.assertNotIn("J1", [item["job_id"] for item in after["items"]])
        self.assertEqual(after["history"][-1]["outcome"], "sent")
        self.assertEqual(after["history"][-1]["consumed_by_run_id"], "run-baru")

    def test_carryover_ignores_preview_and_keeps_newest_evaluation(self):
        base = datetime.now()
        older = (base - timedelta(hours=3)).strftime("%Y-%m-%d %H:%M:%S")
        middle = (base - timedelta(hours=2)).strftime("%Y-%m-%d %H:%M:%S")
        newer = (base - timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:%S")
        _write_json(DATA_DIR / "runs" / "run-lama-preview.json", {
            "kind": "jagalamar_run", "run_id": "run-lama-preview", "mode": "preview",
            "started_at": older,
            "evaluations": [{"job_id": "JP", "decision": "recommended", "status": "pending", "score": 5}],
        })
        _write_json(DATA_DIR / "runs" / "run-lama-apply.json", {
            "kind": "jagalamar_run", "run_id": "run-lama-apply", "mode": "apply",
            "started_at": middle,
            "evaluations": [
                {"job_id": "J1", "decision": "recommended", "status": "pending", "score": 4, "title": "Satu", "reasons": ["cocok"]},
                {"job_id": "J2", "decision": "recommended", "status": "pending", "score": 3, "title": "Dua", "reasons": ["cocok"]},
            ],
        })
        _write_json(DATA_DIR / "runs" / "run-baru-apply.json", {
            "kind": "jagalamar_run", "run_id": "run-baru-apply", "mode": "apply",
            "started_at": newer,
            "evaluations": [
                {"job_id": "J1", "decision": "rejected", "status": "skipped", "score": 2, "title": "Satu"},
                {"job_id": "J3", "decision": "recommended", "status": "sent", "score": 5, "title": "Tiga"},
            ],
        })
        carry = apply_queue.carryover_items("run-sekarang")
        self.assertEqual([item["job_id"] for item in carry], ["J2"])

    def test_queued_item_is_sent_before_new_search_and_consumes_budget(self):
        self._write_queue([self._item("J901", score=3)])
        page = FakePage(_fake_cards())
        self._page_with(page, "J901")
        rc = self._run_with(["--limit", "1"], page)
        self.assertEqual(rc, 0)
        self.assertTrue(page.submitted)
        self.assertEqual(len(page.filled_letters), 1)
        self.assertFalse(any("/job/J101" in url and "/apply" in url for url in page.visited))
        rows = bot.load_log()
        self.assertEqual([row["job_id"] for row in rows], ["J901"])
        self.assertEqual(rows[0]["status"], "sent")
        queue = self._read_queue()
        self.assertEqual(queue["items"], [])
        self.assertEqual(queue["history"][-1]["job_id"], "J901")
        self.assertEqual(queue["history"][-1]["outcome"], "sent")
        records = [json.loads(p.read_text(encoding="utf-8")) for p in (DATA_DIR / "runs").glob("*.json")]
        record = records[0]
        self.assertEqual(record["counts"]["sent"], 1)
        evaluation = record["evaluations"][0]
        self.assertEqual(evaluation["job_id"], "J901")
        self.assertEqual(evaluation["status"], "sent")
        self.assertEqual(evaluation["queue_origin"], "queue")
        self.assertTrue(evaluation["human_approved"])
        summary = json.loads((DATA_DIR / "reports" / f"summary-{datetime.now():%Y-%m-%d}.json").read_text(encoding="utf-8"))
        item = summary["sections"][0]["items"][0]
        self.assertEqual(item["job_id"], "J901")
        self.assertEqual(item["run_id"], record["run_id"])
        self.assertEqual(item["mode"], "apply")
        self.assertIn("why", item)
        self.assertEqual(item["evaluator"], "ai")
        self.assertIn("missing", item)

    def test_queue_is_applied_before_new_job_search_starts(self):
        self._write_queue([self._item("J901", score=3)])
        page = FakePage(_fake_cards())
        self._page_with(page, "J901")
        applied = []
        search_started_after = []
        real_apply = bot.apply_job
        real_search = bot.search

        def spy_apply(target_page, cand, dry_run=False, trace=None):
            applied.append(cand["job_id"])
            return real_apply(target_page, cand, dry_run=dry_run, trace=trace)

        def spy_search(*args, **kwargs):
            search_started_after.append(list(applied))
            return real_search(*args, **kwargs)

        rc = self._run_with(["--limit", "2"], page, apply_job=spy_apply, search=spy_search)
        self.assertEqual(rc, 0)
        self.assertTrue(search_started_after, "pencarian lowongan baru harus dimulai setelah antrean selesai")
        self.assertEqual(search_started_after[0], ["J901"], "item antrean harus dikirim sebelum pencarian baru")
        self.assertEqual(applied, ["J901", "J101"])
        rows = bot.load_log()
        self.assertEqual([row["job_id"] for row in rows], ["J901", "J101"])
        self.assertEqual([row["status"] for row in rows], ["sent", "sent"])
        queue = self._read_queue()
        self.assertEqual(queue["items"], [])
        self.assertEqual(queue["history"][-1]["job_id"], "J901")
        self.assertEqual(queue["history"][-1]["outcome"], "sent")

    def test_unreadable_queue_aborts_before_any_new_job_search(self):
        self._write_queue([self._item("J901", score=3)])
        queue_file = DATA_DIR / "apply-queue.json"
        queue_file.write_text("{rusak", encoding="utf-8")
        page = FakePage(_fake_cards())
        self._page_with(page, "J901")
        search_calls = []

        def spy_search(*_args, **_kwargs):
            search_calls.append(True)
            raise AssertionError("pencarian lowongan baru tidak boleh dimulai saat antrean rusak")

        rc = self._run_with(["--limit", "2"], page, search=spy_search)
        self.assertNotEqual(rc, 0)
        self.assertFalse(page.submitted)
        self.assertFalse(any("/apply" in url for url in page.visited))
        self.assertEqual(search_calls, [])
        self.assertEqual(queue_file.read_text(encoding="utf-8"), "{rusak")
        self.assertEqual(bot.load_log(), [])
        with self.assertRaises(apply_queue.QueueFormatError):
            apply_queue.is_active("J901")

    def test_locked_queue_aborts_before_any_new_job_search(self):
        self._write_queue([self._item("J901", score=3)])
        lock = DATA_DIR / "apply-queue.lock"
        lock.write_text("999999 0.000\n", encoding="ascii")
        before = (DATA_DIR / "apply-queue.json").read_text(encoding="utf-8")
        page = FakePage(_fake_cards())
        self._page_with(page, "J901")
        search_calls = []

        def spy_search(*_args, **_kwargs):
            search_calls.append(True)
            return []

        started = time.monotonic()
        rc = self._run_with(["--limit", "2"], page, search=spy_search)
        self.assertGreaterEqual(time.monotonic() - started, 2.5)
        self.assertNotEqual(rc, 0)
        self.assertFalse(page.submitted)
        self.assertFalse(any("/apply" in url for url in page.visited))
        self.assertEqual(search_calls, [])
        self.assertEqual((DATA_DIR / "apply-queue.json").read_text(encoding="utf-8"), before)
        self.assertTrue(lock.exists(), "kunci milik proses lain tidak boleh dihapus")

    def test_dry_run_does_not_consume_queued_item(self):
        self._write_queue([self._item("J901", score=3)])
        page = FakePage(_fake_cards())
        self._page_with(page, "J901")
        rc = self._run_with(["--dry-run", "--limit", "1"], page)
        self.assertEqual(rc, 0)
        self.assertFalse(page.submitted)
        self.assertFalse(any("/job/J901" in url for url in page.visited))
        queue = self._read_queue()
        self.assertEqual([item["job_id"] for item in queue["items"]], ["J901"])
        self.assertEqual(queue["history"], [])

    def test_fresh_salary_guard_drops_queue_item_without_submitting(self):
        self._write_queue([self._item("J902", score=5)])
        page = FakePage([])
        self._page_with(page, "J902", salary="Rp 500.000")
        rc = self._run_with(["--limit", "1"], page)
        self.assertEqual(rc, 0)
        self.assertFalse(page.submitted)
        queue = self._read_queue()
        self.assertEqual(queue["items"], [])
        self.assertEqual(queue["history"][-1]["outcome"], "dropped")
        self.assertIn("batas minimum", queue["history"][-1]["note"])
        rows = bot.load_log()
        self.assertEqual(rows[0]["status"], "skipped")
        self.assertEqual(rows[0]["job_id"], "J902")
        record = json.loads(next((DATA_DIR / "runs").glob("*.json")).read_text(encoding="utf-8"))
        self.assertEqual(record["evaluations"][0]["decision"], "rejected")
        self.assertEqual(record["evaluations"][0]["status"], "skipped")

    def test_location_parent_guard_needs_explicit_override(self):
        page = FakePage([])
        self._page_with(page, "J903", location="Bogor, Jawa Barat", title="Developer Lokasi", company="PT Lokasi")
        with patch.dict(bot.CONFIG, {"areas": ["Cileungsi"]}):
            self._write_queue([self._item("J903", score=4, title="Developer Lokasi", company="PT Lokasi", location="Bogor, Jawa Barat")])
            rc = self._run_with(["--limit", "1"], page)
            self.assertEqual(rc, 0)
            self.assertFalse(page.submitted)
            history = self._read_queue()["history"][-1]
            self.assertEqual(history["outcome"], "dropped")
            self.assertIn("wilayah induk", history["note"])
        with patch.dict(bot.CONFIG, {"areas": ["Cileungsi"]}):
            page2 = FakePage([])
            self._page_with(page2, "J904", location="Bogor, Jawa Barat", title="Developer Lokasi", company="PT Lokasi")
            self._write_queue([self._item(
                "J904", score=4, title="Developer Lokasi", company="PT Lokasi",
                location="Bogor, Jawa Barat", location_override=True,
                location_confirmed_at=self._iso(),
            )])
            rc = self._run_with(["--limit", "1"], page2)
            self.assertEqual(rc, 0)
            self.assertTrue(page2.submitted)
            self.assertEqual(self._read_queue()["history"][-1]["outcome"], "sent")

    def test_pending_recommendation_carries_over_and_is_sent(self):
        now_text = (datetime.now() - timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:%S")
        _write_json(DATA_DIR / "runs" / "run-lama-apply.json", {
            "kind": "jagalamar_run", "run_id": "run-lama-apply", "mode": "apply",
            "date": datetime.now().strftime("%Y-%m-%d"), "started_at": now_text,
            "counts": {"sent": 0},
            "evaluations": [{
                "job_id": "J904", "title": "Developer Lanjutan", "company": "PT Lanjutan",
                "location": "Kota Uji", "salary": "Rp 8 juta", "decision": "recommended",
                "score": 4, "status": "pending", "why": "ai:recommended,skor:4",
                "evaluator": "ai", "reasons": ["Cocok untuk dilanjutkan."],
            }],
        })
        page = FakePage([])
        self._page_with(page, "J904", title="Developer Lanjutan", company="PT Lanjutan")
        rc = self._run_with(["--limit", "1"], page)
        self.assertEqual(rc, 0)
        self.assertTrue(page.submitted)
        rows = bot.load_log()
        self.assertEqual([row["job_id"] for row in rows], ["J904"])
        self.assertEqual(rows[0]["status"], "sent")
        records = []
        for path in (DATA_DIR / "runs").glob("*.json"):
            data = json.loads(path.read_text(encoding="utf-8"))
            if data.get("run_id") != "run-lama-apply":
                records.append(data)
        self.assertEqual(len(records), 1)
        evaluation = records[0]["evaluations"][0]
        self.assertEqual(evaluation["queue_origin"], "carryover")
        self.assertEqual(evaluation["status"], "sent")
        self.assertEqual(apply_queue.carryover_items("run-berikutnya"), [])

    def test_failed_submission_marks_needs_check_and_removes_from_queue(self):
        self._write_queue([self._item("J905", score=4)])
        page = FakePage([])
        self._page_with(page, "J905")

        def fake_apply(_page, _cand, dry_run=False, trace=None):
            self.assertFalse(dry_run)
            return "failed", "-", "tidak ada konfirmasi pengiriman"

        rc = self._run_with(["--limit", "1"], page, apply_job=fake_apply)
        self.assertEqual(rc, 0)
        queue = self._read_queue()
        self.assertEqual(queue["items"], [])
        self.assertEqual(queue["history"][-1]["outcome"], "needs_check")
        self.assertIn("tidak ada konfirmasi", queue["history"][-1]["note"])
        self.assertFalse(page.submitted)
        rows = bot.load_log()
        self.assertEqual(rows[0]["status"], "failed")

    def test_missing_detail_after_queueing_is_dropped_not_retried(self):
        self._write_queue([self._item("J906", score=4)])
        page = FakePage([])

        def fail_fetch(*_args, **_kwargs):
            raise RuntimeError("jaringan putus")

        rc = self._run_with(["--limit", "1"], page, fetch_detail=fail_fetch)
        self.assertEqual(rc, 0)
        self.assertFalse(page.submitted)
        queue = self._read_queue()
        self.assertEqual(queue["items"], [])
        self.assertEqual(queue["history"][-1]["outcome"], "dropped")
        self.assertIn("Halaman detail gagal dibaca", queue["history"][-1]["note"])


if __name__ == "__main__":
    unittest.main(verbosity=2)

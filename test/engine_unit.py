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
import unittest
from contextlib import redirect_stdout
from datetime import datetime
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
import engine_control  # noqa: E402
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
        if script == bot.JOB_META_JS:
            return dict(self.job_meta.get(self.current_jid, {}))
        if script == bot.PRECHECK_JS:
            meta = self.job_meta.get(self.current_jid, {})
            return {
                "title": meta.get("title", ""),
                "company": meta.get("company", ""),
                "location": meta.get("location", ""),
                "salary": meta.get("salary", ""),
                "work_type": meta.get("work_type", ""),
                "classification": meta.get("classification", ""),
                "description": "Deskripsi lowongan uji.",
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
        for name in ("reports", "details"):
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
        self.assertIn("Tidak jadi dilamar", summary)
        self.assertIn("dry-run", summary)
        self.assertFalse((DATA_DIR / "reports" / f"laporan-lamaran-{datetime.now():%Y-%m-%d}.xlsx").exists())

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
        report = (DATA_DIR / "reports" / f"{datetime.now():%Y-%m-%d}.md").read_text(encoding="utf-8")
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
        self.assertIn("Gagal jalan", summary)
        self.assertIn("kegagalan fatal buatan", summary)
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


class ReportAndVerifyTests(unittest.TestCase):
    def setUp(self):
        for name in ("applied-log.csv", "state.json"):
            (DATA_DIR / name).unlink(missing_ok=True)
        for name in ("reports", "details"):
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


if __name__ == "__main__":
    unittest.main(verbosity=2)

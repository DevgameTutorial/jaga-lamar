"""Klien loopback untuk penilaian lowongan dengan AI dari plugin Host.

Python tidak menyimpan kunci API dan tidak memanggil penyedia model langsung.
Plugin Host menyediakan dua endpoint lokal yang dijaga token acak:
``/rank-cards`` dan ``/evaluate``. Bila variabel lingkungan ini tidak ada,
mesin memakai penilai lama; jalur plugin biasa selalu mengaktifkan AI dan gagal
tertutup bila model tidak tersedia.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

try:
    from . import job_eval
except ImportError:
    import job_eval


class AiClientError(RuntimeError):
    """Permintaan ke jembatan AI gagal atau balasannya tidak dapat dipercaya."""


EVAL_VERSION = 3
DECISION_LABELS = {
    job_eval.DECISION_RECOMMENDED: "Direkomendasikan",
    job_eval.DECISION_REVIEW: "Perlu ditinjau",
    job_eval.DECISION_REJECTED: "Tidak memenuhi syarat",
}


def configured() -> bool:
    return bool(
        str(os.environ.get("JAGALAMAR_AI_URL", "")).strip()
        and str(os.environ.get("JAGALAMAR_AI_TOKEN", "")).strip()
    )


def _strings(value: Any, limit: int = 50) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        text = str(item or "").strip()
        if text and text not in out:
            out.append(text)
        if len(out) >= limit:
            break
    return out


def load_plan() -> dict[str, Any] | None:
    """Baca rencana yang ditulis Host. ``None`` berarti jalur lama/tes."""
    if not configured():
        return None
    source = str(os.environ.get("JAGALAMAR_AI_PLAN", "")).strip()
    if not source:
        raise AiClientError("Berkas rencana AI tidak diberikan kepada mesin.")
    try:
        record = json.loads(open(source, encoding="utf-8").read())
    except (OSError, ValueError) as exc:
        raise AiClientError(f"Rencana pencarian AI tidak dapat dibaca: {exc}") from exc
    plan = record.get("plan") if isinstance(record, dict) else None
    if not isinstance(plan, dict):
        plan = record if isinstance(record, dict) else {}
    queries = _strings(plan.get("search_queries"), 12)
    if not queries:
        raise AiClientError("Rencana pencarian AI tidak berisi search_queries.")
    return {
        **plan,
        "search_queries": queries,
        "role_families": _strings(plan.get("role_families"), 12),
        "must_have": _strings(plan.get("must_have"), 12),
        "nice_to_have": _strings(plan.get("nice_to_have"), 12),
        "avoid": _strings(plan.get("avoid"), 12),
        "provider": str(record.get("provider") or ""),
        "model": str(record.get("model") or ""),
    }


def _request(path: str, payload: dict[str, Any]) -> dict[str, Any]:
    base = str(os.environ.get("JAGALAMAR_AI_URL", "")).rstrip("/")
    token = str(os.environ.get("JAGALAMAR_AI_TOKEN", ""))
    if not base or not token:
        raise AiClientError("Jembatan AI lokal tidak dikonfigurasi.")
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        f"{base}{path}",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    )
    try:
        timeout = float(os.environ.get("JAGALAMAR_AI_TIMEOUT_SECONDS", "1200"))
    except ValueError:
        timeout = 1200.0
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(request, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        try:
            detail = exc.read().decode("utf-8", "replace")[:600]
        except Exception:
            detail = ""
        raise AiClientError(f"AI Host menolak permintaan ({exc.code}): {detail}") from exc
    except Exception as exc:  # noqa: BLE001
        raise AiClientError(f"Jembatan AI lokal tidak dapat dihubungi: {exc}") from exc
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except ValueError as exc:
        raise AiClientError("Balasan jembatan AI bukan JSON yang valid.") from exc
    if not isinstance(parsed, dict) or parsed.get("ok") is not True:
        detail = parsed.get("error") if isinstance(parsed, dict) else parsed
        raise AiClientError(f"AI Host gagal menilai: {detail}")
    return parsed


def rank_cards(cards: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    payload = {"cards": cards}
    reply = _request("/rank-cards", payload)
    results = reply.get("results")
    if not isinstance(results, list):
        raise AiClientError("Balasan triase kartu tidak berisi results.")
    by_id: dict[str, dict[str, Any]] = {}
    for item in results:
        if not isinstance(item, dict):
            continue
        job_id = str(item.get("job_id") or "")
        if job_id:
            by_id[job_id] = item
    expected = [str(card.get("job_id") or "") for card in cards if card.get("job_id")]
    missing = [job_id for job_id in expected if job_id not in by_id]
    if missing:
        raise AiClientError(f"AI tidak menilai {len(missing)} kartu: {', '.join(missing[:4])}.")
    return by_id


def evaluate_job(job: dict[str, Any]) -> dict[str, Any]:
    reply = _request("/evaluate", {"job": job})
    result = reply.get("result")
    if not isinstance(result, dict):
        raise AiClientError("Balasan penilaian AI tidak berisi result.")
    return result


def _without_duplicate(values: list[str], extra: str) -> list[str]:
    return [extra] + [value for value in values if value != extra]


def _override(result: dict[str, Any], decision: str, reason: str, tag: str) -> dict[str, Any]:
    updated = dict(result)
    updated["decision"] = decision
    updated["label"] = DECISION_LABELS[decision]
    updated["why"] = f"ai-guard:{tag}" + (f",{result.get('why', '')}" if result.get("why") else "")
    updated["note"] = reason[:320]
    updated["reasons"] = _without_duplicate(list(result.get("reasons") or []), reason)
    return updated


def build_fit(
    observation: dict[str, Any],
    raw: dict[str, Any],
    config: dict[str, Any],
    *,
    approved_location: bool = False,
) -> dict[str, Any]:
    """Ubah balasan AI menjadi bentuk hasil yang sudah dipakai laporan.

    AI menilai kecocokan bermakna. Batas numerik dan lokasi eksplisit tetap
    dijaga di sini supaya model tidak dapat meloloskan pelanggaran objektif.
    """
    decision = str(raw.get("decision") or "")
    if decision not in DECISION_LABELS:
        raise AiClientError("Keputusan AI tidak dikenal.")
    try:
        score = max(0, min(10, int(round(float(raw.get("score", 0))))))
    except (TypeError, ValueError) as exc:
        raise AiClientError("Skor AI bukan angka.") from exc
    reasons = _strings(raw.get("reasons"), 12)
    if not reasons:
        raise AiClientError("AI tidak memberi alasan penilaian.")
    warnings = _strings(raw.get("warnings"), 12)
    missing = _strings(raw.get("missing"), 16)
    evidence = raw.get("evidence") if isinstance(raw.get("evidence"), list) else []
    salary = job_eval.salary_value(observation.get("salary"))
    why_bits = [f"ai:{decision}", f"skor:{score}"]
    labels = {
        "recommended": "Direkomendasikan",
        "review": "Perlu ditinjau",
        "rejected": "Tidak memenuhi syarat",
    }
    result: dict[str, Any] = {
        "version": EVAL_VERSION,
        "evaluator": "ai",
        "decision": decision,
        "label": labels[decision],
        "score": score,
        "why": ",".join(why_bits),
        "note": reasons[0][:320],
        "reasons": reasons,
        "warnings": warnings,
        "missing": missing,
        "evidence": evidence,
        "role_hits": {"title": [], "classification": [], "description": []},
        "skill_hits": [],
        "salary_value": salary,
    }

    selection = config.get("selection") if isinstance(config.get("selection"), dict) else {}
    floor = int(selection.get("min_listed_salary", 0) or 0)
    min_score = int(selection.get("min_score", 0) or 0)
    areas = config.get("areas") or []
    location = str(observation.get("location") or "").strip()
    company = str(observation.get("company") or "").strip().casefold()

    if selection.get("skip_anonymous") and "pengiklan anonim" in company:
        return _override(result, job_eval.DECISION_REJECTED, "Lowongan berasal dari pengiklan anonim yang dikecualikan.", "pengiklan-anonim")

    if salary and floor and salary < floor:
        reason = f"Gaji tercantum di bawah batas minimum Rp{floor:,.0f}.".replace(",", ".")
        return _override(result, job_eval.DECISION_REJECTED, reason, "gaji-terlalu-kecil")

    if areas and location:
        kind = job_eval.area_match_kind(location, areas)
        if not kind:
            reason = f"Lokasi {location} tidak termasuk area yang diterima."
            return _override(result, job_eval.DECISION_REJECTED, reason, "lokasi-di-luar-area")
        if kind == "parent":
            if approved_location:
                return result
            reason = (
                f"Lokasi hanya menyebut wilayah induk ({location}); kecamatannya belum dapat dipastikan. "
                "Perlu ditinjau manusia."
            )
            reviewed = _override(result, job_eval.DECISION_REVIEW, reason, "lokasi-kota-induk")
            reviewed["missing"] = _strings(list(reviewed.get("missing") or []) + ["kecamatan yang dapat dipastikan"], 16)
            return reviewed
    elif areas and not location:
        if approved_location:
            return result
        reason = "Lokasi tidak tercantum di lowongan; kecocokannya dengan area yang diterima belum dapat dipastikan."
        reviewed = _override(result, job_eval.DECISION_REVIEW, reason, "lokasi-kosong")
        reviewed["missing"] = _strings(list(reviewed.get("missing") or []) + ["lokasi"], 16)
        return reviewed

    if decision == job_eval.DECISION_RECOMMENDED and score < min_score:
        reason = f"Skor AI {score}/10 masih di bawah nilai kecocokan minimum {min_score}."
        return _override(result, job_eval.DECISION_REJECTED, reason, f"skor-kurang:{score}<{min_score}")

    return result

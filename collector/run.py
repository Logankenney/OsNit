"""OsNit collector: runs every agent and writes the snapshots the site serves from data/.

    python3 collector/run.py                 # all agents, into data/
    python3 collector/run.py --only tle neo  # some agents
    python3 collector/run.py --out /tmp/x    # somewhere else

Run by .github/workflows/pages.yml before each Pages build (about every hour, on push to main and on demand).

Each agent has a time budget (BUDGET) and the whole run has one (RUN_BUDGET), so a publisher that hangs cannot get the
build cancelled. An agent that fails, or that the run has no time left for, first takes back the file the site
published last time (PREVIOUS, marked "stale": true with the reason) so a bad hour at one publisher does not blank a
panel; only when there is no earlier file does it write {"status": "unavailable", "note": ...}. One failure never
stops the others or the build. data/status.json holds each agent's result for the Sources tab, and api.py then writes
the integration API (data/api/v1/). Keys come only from the environment (Actions secrets), never from a file.
"""
from __future__ import annotations

import argparse
import gzip
import importlib
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import api  # noqa: E402
from common import Ctx, Unavailable, iso  # noqa: E402

AGENTS = ["tle", "satcat", "last30", "launches", "neo", "aircraft", "quakes", "kp", "solarwind", "vessels", "vessels_no", "vessels_world", "ports", "trucks", "trucks_us", "cameras", "patents", "news"]
BUDGET = {"tle": 150, "satcat": 200, "last30": 100, "aircraft": 200, "patents": 150, "news": 240, "vessels_no": 150, "ports": 120, "vessels_world": 120, "cameras": 150}   # seconds; others DEFAULT
DEFAULT_BUDGET = 90
RUN_BUDGET = 13 * 60   # the workflow allows 20 minutes; the collector stops starting agents well before that
PREVIOUS = "https://logankenney.github.io/OsNit/data/"   # the last published snapshots (public, same files)


def write(out: Path, name: str, value) -> None:
    p = out / name
    tmp = p.with_suffix(p.suffix + ".tmp")
    if isinstance(value, str):
        tmp.write_text(value, encoding="utf-8")
    else:
        tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(p)


def previous(ctx: Ctx, fname: str, why: str):
    """The file the site published last time, marked stale, or None. Never raises."""
    try:
        raw = ctx.get(ctx.env.get("OSNIT_PREVIOUS", PREVIOUS) + fname, timeout=25, tries=1)
        raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
        if not fname.endswith(".json"):
            text = raw.decode("utf-8")
            return text if len(text) > 200 and "<html" not in text[:300].lower() else None
        d = json.loads(raw.decode("utf-8"))
        if not isinstance(d, dict) or d.get("status") in ("unavailable", "needs_key"):
            return None
        d.update(stale=True, stale_note=why[:200])
        return d
    except Exception:
        return None


def fall_back(ctx: Ctx, out: Path, mod, row: dict, now: str) -> None:
    """Fill an agent's files from the last published copies; write the unavailable marker where there is none."""
    kept = 0
    for fname in mod.FILES:
        old = previous(ctx, fname, row["error"])
        if old is not None:
            write(out, fname, old)
            kept += 1
        elif fname.endswith(".json") and not (out / fname).exists():
            write(out, fname, {"status": "unavailable", "note": row["error"], "built": now})
    if kept == len(mod.FILES):
        row.update(status="stale", stale=True)


def run(names, out: Path, ctx: Ctx | None = None, build_api: bool = True) -> dict:
    ctx = ctx or Ctx()
    out.mkdir(parents=True, exist_ok=True)
    now, start = iso(ctx.now), time.time()
    report = {"built": now, "agents": []}
    for name in names:
        mod = importlib.import_module(f"agents.{name}")
        t0 = time.time()
        row = {"agent": name, "source": mod.SOURCE, "files": list(mod.FILES), "ok": False, "status": "", "error": "", "rows": 0}
        ctx.deadline = None
        if t0 - start > RUN_BUDGET:
            row.update(status="unavailable", error="skipped: the run was out of time")
            fall_back(ctx, out, mod, row, now)
        else:
            ctx.deadline = t0 + min(BUDGET.get(name, DEFAULT_BUDGET), max(30, RUN_BUDGET - (t0 - start)))
            try:
                outputs, rows = mod.run(ctx)
                for fname, value in outputs.items():
                    write(out, fname, value)
                row.update(ok=True, status="ok", rows=rows)
            except Unavailable as e:
                row.update(status=e.status, error=e.note)
                for fname in mod.FILES:
                    if fname.endswith(".json"):
                        write(out, fname, {"status": e.status, "note": e.note, "built": now})
            except Exception as e:  # one agent's failure never stops the build
                row.update(status="unavailable", error=f"{type(e).__name__}: {str(e)[:160]}")
                ctx.deadline = None
                fall_back(ctx, out, mod, row, now)
        ctx.deadline = None
        row["seconds"] = round(time.time() - t0, 1)
        report["agents"].append(row)
        print(f"{name:10} {row['status']:12} rows={row['rows']:<6} {row['seconds']}s {row['error']}", flush=True)
    write(out, "status.json", report)
    if build_api:
        try:
            n = api.build(out, report, ctx.now)
            print(f"api v{api.VERSION}: {n} events", flush=True)
        except Exception as e:  # the API is built from the snapshots; a fault there never stops the site
            print(f"api        failed       {type(e).__name__}: {e}", flush=True)
    return report


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--only", nargs="*", default=None, help="agents to run (default: all)")
    ap.add_argument("--out", default=str(HERE.parent / "data"))
    a = ap.parse_args(argv)
    names = a.only or AGENTS
    bad = [n for n in names if n not in AGENTS]
    if bad:
        ap.error(f"unknown agent(s): {', '.join(bad)}")
    run(names, Path(a.out))
    return 0   # the build goes on; the site shows what failed


if __name__ == "__main__":
    sys.exit(main())

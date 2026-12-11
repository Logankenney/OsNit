"""OsNit collector: runs every agent and writes the snapshots the site serves from data/.

    python3 collector/run.py                 # all agents, into data/
    python3 collector/run.py --only tle neo  # some agents
    python3 collector/run.py --out /tmp/x    # somewhere else

Run by .github/workflows/pages.yml before each Pages build (every three hours, on push to main and on demand). An agent
that fails writes {"status": "unavailable", "note": ...} in place of each JSON file it owns, so the site says so and
falls back to its live source where it has one; one failure never stops the others or the build. data/status.json holds
each agent's result for the Sources tab. Keys come only from the environment (Actions secrets), never from a file.
"""
from __future__ import annotations

import argparse
import importlib
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from common import Ctx, Unavailable, iso  # noqa: E402

AGENTS = ["tle", "satcat", "last30", "launches", "neo", "aircraft", "solarwind", "vessels", "patents", "news"]


def write(out: Path, name: str, value) -> None:
    p = out / name
    tmp = p.with_suffix(p.suffix + ".tmp")
    if isinstance(value, str):
        tmp.write_text(value, encoding="utf-8")
    else:
        tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(p)


def run(names, out: Path, ctx: Ctx | None = None) -> dict:
    ctx = ctx or Ctx()
    out.mkdir(parents=True, exist_ok=True)
    report = {"built": iso(ctx.now), "agents": []}
    for name in names:
        mod = importlib.import_module(f"agents.{name}")
        t0 = time.time()
        row = {"agent": name, "source": mod.SOURCE, "ok": False, "status": "", "error": "", "rows": 0}
        try:
            outputs, rows = mod.run(ctx)
            for fname, value in outputs.items():
                write(out, fname, value)
            row.update(ok=True, status="ok", rows=rows)
        except Unavailable as e:
            row.update(status=e.status, error=e.note)
            for fname in mod.FILES:
                if fname.endswith(".json"):
                    write(out, fname, {"status": e.status, "note": e.note, "built": iso(ctx.now)})
        except Exception as e:  # one agent's failure never stops the build
            row.update(status="unavailable", error=f"{type(e).__name__}: {str(e)[:160]}")
            for fname in mod.FILES:
                if fname.endswith(".json") and not (out / fname).exists():
                    write(out, fname, {"status": "unavailable", "note": row["error"], "built": iso(ctx.now)})
        row["seconds"] = round(time.time() - t0, 1)
        report["agents"].append(row)
        print(f"{name:10} {row['status']:12} rows={row['rows']:<6} {row['seconds']}s {row['error']}", flush=True)
    write(out, "status.json", report)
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

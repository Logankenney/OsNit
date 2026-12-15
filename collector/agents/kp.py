"""Geomagnetic agent: the planetary K index (NOAA SWPC), the number the aurora and HF radio follow, for the
integration API. SWPC changed this file in 2026 from a header row plus string rows to objects (NWS SCN 26-21), so both
shapes are read."""
from common import Ctx, iso

NAME = "kp"
FILES = ["kp.json"]
SOURCE = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"


def rows(data: list) -> list[dict]:
    if data and isinstance(data[0], list):   # old shape: header row, then value rows
        head = data[0]
        data = [dict(zip(head, r)) for r in data[1:]]
    out = []
    for r in data:
        if not isinstance(r, dict):
            continue
        v = r.get("Kp", r.get("kp", r.get("kp_index")))
        try:
            out.append({"time": r.get("time_tag"), "kp": round(float(v), 2)})
        except (TypeError, ValueError):
            continue
    return sorted(out, key=lambda r: r["time"] or "")


def g_scale(kp: float) -> int:
    return 0 if kp < 5 else min(5, int(kp) - 4)


def run(ctx: Ctx):
    r = rows(ctx.json(SOURCE, timeout=45))
    if not r:
        raise ValueError("no Kp rows")
    latest = dict(r[-1], g=g_scale(r[-1]["kp"]))
    return {"kp.json": {"built": iso(ctx.now), "latest": latest, "max_24h": max(x["kp"] for x in r[-8:]), "series": r[-24:]}}, len(r)

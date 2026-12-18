"""Seismic agent: earthquakes of M4.5 and above in the last day from the USGS feed, so the integration API
(data/api/v1/events.json) carries them without a browser. The page itself still reads USGS live for the full list."""
from common import Ctx, iso

NAME = "quakes"
FILES = ["quakes.json"]
SOURCE = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson"


def run(ctx: Ctx):
    out = []
    for f in ctx.json(SOURCE, timeout=45).get("features") or []:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or []
        if p.get("mag") is None or len(g) < 2:
            continue
        out.append({"id": f.get("id"), "mag": round(float(p["mag"]), 1), "place": p.get("place") or "", "t": p.get("time"),
                    "lon": round(g[0], 3), "lat": round(g[1], 3), "depth": None if len(g) < 3 or g[2] is None else round(g[2], 1),
                    "tsunami": bool(p.get("tsunami")), "alert": p.get("alert"), "url": p.get("url") or ""})
    out.sort(key=lambda q: -(q["t"] or 0))
    return {"quakes.json": {"built": iso(ctx.now), "window": "last 24 hours, M4.5+", "quakes": out}}, len(out)

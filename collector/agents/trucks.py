"""Road agent: the latest GPS positions of the road maintenance trucks working Finland's state roads and city streets
(snowploughs, salting and sanding trucks, graders, sweepers, road inspection vans) from Fintraffic's open Digitraffic
road API (CC BY 4.0). The page reads the same feed live each minute; this snapshot is its fallback and feeds the API.

Each truck is one row: [id, lon, lat, heading deg or None, time ms, [task codes], domain, trail [[lon, lat], ...]].
The trail is the truck's last reported route segment, thinned to at most TRAIL points, so the page can draw where it went.
"""
from datetime import datetime

from common import Ctx, iso

NAME = "trucks"
FILES = ["trucks.json"]
SOURCE = "https://tie.digitraffic.fi/api/maintenance/v1/tracking/routes/latest?domain=all"
HEADERS = {"Digitraffic-User": "OsNit/1.0", "Accept-Encoding": "gzip"}   # Digitraffic refuses uncompressed requests
TRAIL = 12


def ms(t):
    """Epoch milliseconds from an ISO 8601 string or a number (Digitraffic sends ISO instants)."""
    if t is None:
        return None
    if isinstance(t, (int, float)):
        return int(t if t > 1e11 else t * 1000)
    try:
        return int(datetime.fromisoformat(str(t).replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return None


def points(geom):
    """[[lon, lat], ...] from a GeoJSON Point or LineString (a third value, height, is dropped)."""
    g = geom or {}
    c = g.get("coordinates") or []
    if g.get("type") == "Point":
        c = [c]
    elif g.get("type") == "MultiLineString":
        c = [p for line in c for p in line]
    return [[round(p[0], 5), round(p[1], 5)] for p in c if isinstance(p, (list, tuple)) and len(p) >= 2
            and p[0] is not None and p[1] is not None and abs(p[1]) <= 90]


def thin(pts, n=TRAIL):
    if len(pts) <= n:
        return pts
    step = (len(pts) - 1) / (n - 1)
    return [pts[round(i * step)] for i in range(n)]


def run(ctx: Ctx):
    fc = ctx.json(SOURCE, headers=HEADERS, timeout=60)
    rows, tasks, domains = [], {}, {}
    for f in fc.get("features") or []:
        p, pts = f.get("properties") or {}, points(f.get("geometry"))
        if not pts:
            continue
        lon, lat = pts[-1]
        tk = sorted(set(p.get("tasks") or [])) or ["OTHER"]
        dom = p.get("domain") or "state-roads"
        d = p.get("direction")
        rows.append([p.get("id"), lon, lat, None if d is None else round(float(d)), ms(p.get("time")), tk, dom, thin(pts) if len(pts) > 1 else []])
        for t in tk:
            tasks[t] = tasks.get(t, 0) + 1
        domains[dom] = domains.get(dom, 0) + 1
    rows.sort(key=lambda r: -(r[4] or 0))
    return {"trucks.json": {"built": iso(ctx.now), "source": "Fintraffic Digitraffic road maintenance tracking",
                            "window": "routes completed in the last hour", "trucks": rows,
                            "tasks": dict(sorted(tasks.items(), key=lambda kv: -kv[1])), "domains": domains}}, len(rows)

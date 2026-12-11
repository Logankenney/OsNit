"""Near-Earth agent: asteroid close approaches for the next 7 days (NASA NeoWs), in the shape js/feeds/neo.js (N.norm)
uses. NASA_API_KEY (an Actions secret) if set, else NASA's shared DEMO_KEY."""
from datetime import timedelta

from common import Ctx, iso

NAME = "neo"
FILES = ["neo.json"]
SOURCE = "https://api.nasa.gov/neo/rest/v1/feed"


def norm(d: dict) -> list:
    out = []
    for day in (d.get("near_earth_objects") or {}).values():
        for o in day:
            ca = (o.get("close_approach_data") or [None])[0]
            if not ca:
                continue
            dia = (o.get("estimated_diameter") or {}).get("meters") or {}
            out.append({"name": o.get("name"), "id": o.get("id"), "t": ca.get("epoch_date_close_approach"),
                        "ld": float(ca["miss_distance"]["lunar"]), "km": float(ca["miss_distance"]["kilometers"]),
                        "v": float(ca["relative_velocity"]["kilometers_per_second"]),
                        "dmin": dia.get("estimated_diameter_min"), "dmax": dia.get("estimated_diameter_max"),
                        "haz": bool(o.get("is_potentially_hazardous_asteroid")), "url": o.get("nasa_jpl_url")})
    return sorted(out, key=lambda x: x["ld"])


def run(ctx: Ctx):
    key = ctx.env.get("NASA_API_KEY") or "DEMO_KEY"
    d0, d1 = ctx.now.strftime("%Y-%m-%d"), (ctx.now + timedelta(days=7)).strftime("%Y-%m-%d")
    objs = norm(ctx.json(f"{SOURCE}?start_date={d0}&end_date={d1}&api_key={key}", timeout=60))
    return {"neo.json": {"built": iso(ctx.now), "objects": objs}}, len(objs)

"""Space weather agent: the solar wind at L1 (speed, density, and the Bz the aurora depends on) from NOAA SWPC's
real-time products, which a browser cannot read cross-origin."""
from common import Ctx, iso

NAME = "solarwind"
FILES = ["solarwind.json"]
PLASMA = "https://services.swpc.noaa.gov/products/solar-wind/plasma-1-day.json"
MAG = "https://services.swpc.noaa.gov/products/solar-wind/mag-1-day.json"
SOURCE = "https://services.swpc.noaa.gov/products/solar-wind/"


def table(rows: list) -> list[dict]:
    """SWPC products are a header row then string rows."""
    head = rows[0]
    return [dict(zip(head, r)) for r in rows[1:]]


def f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def run(ctx: Ctx):
    plasma, mag = table(ctx.json(PLASMA, timeout=60)), table(ctx.json(MAG, timeout=60))
    p = next((r for r in reversed(plasma) if f(r.get("speed")) is not None), {})
    m = next((r for r in reversed(mag) if f(r.get("bz_gsm")) is not None), {})
    hourly = {}
    for r in plasma:
        t = (r.get("time_tag") or "")[:13]
        if f(r.get("speed")) is not None:
            hourly[t] = f(r["speed"])
    latest = {"time": p.get("time_tag"), "speed": f(p.get("speed")), "density": f(p.get("density")),
              "temperature": f(p.get("temperature")), "bz": f(m.get("bz_gsm")), "bt": f(m.get("bt"))}
    return {"solarwind.json": {"built": iso(ctx.now), "latest": latest, "speed_hourly": sorted(hourly.items())[-24:]}}, len(plasma)

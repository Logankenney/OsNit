"""Space weather agent: the solar wind at L1 (speed, density, and the Bz the aurora depends on) from NOAA SWPC's
real-time solar wind (RTSW) files, which a browser cannot read cross-origin.

SWPC retired products/solar-wind/ (plasma-1-day, mag-1-day) in 2026 (NWS Service Change Notice 26-21). The RTSW files
that replace them are arrays of objects, one row per spacecraft per minute, with numeric values and an "active" flag:
only the active spacecraft's rows are the live feed, so this agent reads those and falls back to every row only when
no row is marked active."""
from common import Ctx, iso

NAME = "solarwind"
FILES = ["solarwind.json"]
WIND = "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"
MAG = "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"
SOURCE = "https://services.swpc.noaa.gov/json/rtsw/"


def f(v):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return None if v <= -9999 else v


def live(rows: list, key: str) -> list[dict]:
    """The active spacecraft's rows that carry `key`, oldest first (all rows when none is marked active)."""
    rows = [r for r in rows if isinstance(r, dict) and f(r.get(key)) is not None]
    act = [r for r in rows if r.get("active") is True]
    return sorted(act or rows, key=lambda r: r.get("time_tag") or "")


def run(ctx: Ctx):
    wind = live(ctx.json(WIND, timeout=60), "proton_speed")
    mag = live(ctx.json(MAG, timeout=60), "bz_gsm")
    p, m = (wind[-1] if wind else {}), (mag[-1] if mag else {})
    hourly = {}
    for r in wind:
        hourly[(r.get("time_tag") or "")[:13]] = f(r["proton_speed"])
    latest = {"time": p.get("time_tag"), "speed": f(p.get("proton_speed")), "density": f(p.get("proton_density")),
              "temperature": f(p.get("proton_temperature")), "bz": f(m.get("bz_gsm")), "bt": f(m.get("bt")),
              "spacecraft": p.get("source")}
    return {"solarwind.json": {"built": iso(ctx.now), "latest": latest, "speed_hourly": sorted(hourly.items())[-24:]}}, len(wind)

"""Satellite usage agent: the whole CelesTrak satellite catalogue (SATCAT), summarised: totals, operators, orbit regimes,
launches per year, launch sites and per-satellite metadata for the active payloads. The site's S.summarise
(js/feeds/satellites.js) does the same in the browser when there is no snapshot; keep the two in step."""
import csv
import io
from datetime import timedelta

from common import Ctx, iso

NAME = "satcat"
FILES = ["satcat-summary.json", "satcat-meta.json"]
SOURCE = "https://celestrak.org/pub/satcat.csv"
ACTIVE = {"+", "P", "B", "S", "X"}   # operational, partly, backup, spare, extended mission


def regime(period: float, apogee: float, perigee: float) -> str:
    if apogee and apogee < 2000:
        return "LEO"
    if 1400 < period < 1480 and apogee - perigee < 2000:
        return "GEO"
    if apogee - perigee > 10000:
        return "HEO"
    return "MEO" if apogee else "Other"


def num(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def summarise(text: str, now):
    T = dict.fromkeys(["catalogued", "on_orbit", "payloads_on_orbit", "active_payloads", "debris_on_orbit", "rocket_bodies_on_orbit", "decayed"], 0)
    owners, regimes, years, pay_years, sites, meta = {}, {}, {}, {}, {}, {}
    cut = (now - timedelta(days=365)).strftime("%Y-%m-%d")
    for r in csv.DictReader(io.StringIO(text)):
        T["catalogued"] += 1
        typ, st, own, ld, dd, oid = (r.get(k, "") or "" for k in ("OBJECT_TYPE", "OPS_STATUS_CODE", "OWNER", "LAUNCH_DATE", "DECAY_DATE", "OBJECT_ID"))
        if dd:
            T["decayed"] += 1
        else:
            T["on_orbit"] += 1
            T["payloads_on_orbit"] += typ == "PAY"
            T["debris_on_orbit"] += typ == "DEB"
            T["rocket_bodies_on_orbit"] += typ == "R/B"
        y = int(ld[:4]) if ld[:4].isdigit() else 0
        if y and len(oid) == 9 and oid.endswith("A") and oid[4] == "-":   # one launch = its "A" object
            years[y] = years.get(y, 0) + 1
        if y and typ == "PAY":
            pay_years[y] = pay_years.get(y, 0) + 1
        if typ == "PAY" and ld and ld > cut:
            s = r.get("LAUNCH_SITE", "")
            sites[s] = sites.get(s, 0) + 1
        if not dd and typ == "PAY" and st in ACTIVE:
            T["active_payloads"] += 1
            owners[own] = owners.get(own, 0) + 1
            rg = regime(num(r.get("PERIOD")), num(r.get("APOGEE")), num(r.get("PERIGEE")))
            regimes[rg] = regimes.get(rg, 0) + 1
            meta[r.get("NORAD_CAT_ID", "")] = [r.get("OBJECT_NAME", ""), oid, own, ld, r.get("LAUNCH_SITE", ""), typ, st]

    def top(d, n):
        return [[k, v] for k, v in sorted(d.items(), key=lambda kv: (-kv[1], kv[0]))[:n]]

    y_now = now.year
    summary = {"built": iso(now), "source": SOURCE, "totals": T, "owners_active": top(owners, 30), "regimes_active": top(regimes, 6),
               "launches_by_year": [[y, years.get(y, 0), pay_years.get(y, 0)] for y in range(y_now - 29, y_now + 1)],
               "sites_last_365": top(sites, 12)}
    return summary, meta


def run(ctx: Ctx):
    summary, meta = summarise(ctx.text(SOURCE, timeout=180), ctx.now)
    if summary["totals"]["catalogued"] < 1000:
        raise ValueError("the catalogue came back nearly empty")
    return {"satcat-summary.json": summary, "satcat-meta.json": {"built": summary["built"], "objects": meta}}, summary["totals"]["catalogued"]

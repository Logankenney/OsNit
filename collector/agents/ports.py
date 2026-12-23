"""Worldwide shipping agent: the IMF PortWatch picture of world seaborne trade, read from its public ArcGIS feature
services (no key; IMF PortWatch, built with Oxford University from satellite AIS). PortWatch counts every port call
and every transit through the world's maritime chokepoints (Suez, Panama, Hormuz, Malacca, Bab el-Mandeb, the Bosporus,
Gibraltar, the Cape of Good Hope and the rest), split by vessel type, and estimates the cargo carried. Its daily rows
are published about weekly and run a few days behind, so this is the worldwide trend, not live positions.

data/ports.json:
  chokepoints: [{id, name, lat, lon, latest: date, days: [[date, total, tanker, container, dry bulk, cargo, capacity t]],
                 avg7, prev28, change_pct}]   newest 60 days, change = last 7 days against the 28 days before them
  ports:       [[id, name, country ISO3, lon, lat, vessels a year, container, tanker, dry bulk]]  the busiest MAX_PORTS"""
import urllib.parse
from datetime import datetime, timedelta, timezone

from common import Ctx, iso

NAME = "ports"
FILES = ["ports.json"]
ROOT = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/"
DAILY = ROOT + "Daily_Chokepoints_Data/FeatureServer/0/query"
CHOKES = ROOT + "PortWatch_chokepoints_database/FeatureServer/0/query"
PORTS = ROOT + "PortWatch_ports_database/FeatureServer/0/query"
SOURCE = DAILY
DAYS = 60
MAX_PORTS = 1500
PAGE = 1000


def query(ctx: Ctx, url: str, **params) -> list:
    """Every row of an ArcGIS query, paging with resultOffset (the services return at most PAGE rows a call)."""
    rows, off = [], 0
    base = {"outFields": "*", "returnGeometry": "false", "f": "json"}
    base.update(params)
    while True:
        d = ctx.json(url + "?" + urllib.parse.urlencode(dict(base, resultOffset=off, resultRecordCount=PAGE)), timeout=60)
        if d.get("error"):
            raise ValueError(f"PortWatch: {d['error'].get('message') or d['error']}")
        got = [f.get("attributes") or {} for f in d.get("features") or []]
        rows += got
        if len(got) < PAGE and not d.get("exceededTransferLimit"):
            return rows
        off += len(got)
        if not got or off > 50_000:
            return rows


def day(v) -> str | None:
    """PortWatch dates are epoch milliseconds (date field) or 'YYYY-MM-DD' text; either becomes 'YYYY-MM-DD'."""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return datetime.fromtimestamp(v / 1000, tz=timezone.utc).strftime("%Y-%m-%d")
    return str(v)[:10]


def num(v):
    try:
        return round(float(v)) if v is not None else None
    except (TypeError, ValueError):
        return None


def run(ctx: Ctx):
    start = ctx.now - timedelta(days=DAYS + 10)
    since = start.strftime("%Y-%m-%d")
    # filter on the numeric year field (no date syntax to get wrong), then keep the last DAYS + 10 days here
    daily = [r for r in query(ctx, DAILY, where=f"year >= {start.year}", orderByFields="ObjectId ASC") if (day(r.get("date")) or "") >= since]
    meta = {r.get("portid"): r for r in query(ctx, CHOKES, where="1=1")}
    by = {}
    for r in daily:
        d, pid = day(r.get("date")), r.get("portid")
        if d and pid:
            by.setdefault(pid, {})[d] = [d, num(r.get("n_total")), num(r.get("n_tanker")), num(r.get("n_container")), num(r.get("n_dry_bulk")),
                                         num(r.get("n_cargo")), num(r.get("capacity"))]
            meta.setdefault(pid, {}).setdefault("portname", r.get("portname"))
    chokes = []
    for pid, days in by.items():
        rows = [days[k] for k in sorted(days)][-DAYS:]
        tot = [r[1] or 0 for r in rows]
        avg7 = round(sum(tot[-7:]) / max(1, len(tot[-7:])), 1)
        before = tot[-35:-7]
        prev = round(sum(before) / len(before), 1) if before else None
        m = meta.get(pid, {})
        chokes.append({"id": pid, "name": m.get("portname") or pid, "lat": m.get("lat"), "lon": m.get("lon"), "latest": rows[-1][0], "days": rows,
                       "avg7": avg7, "prev28": prev, "change_pct": round(100 * (avg7 - prev) / prev, 1) if prev else None})
    if not chokes:
        raise ValueError(f"no chokepoint rows since {since}")
    chokes.sort(key=lambda c: -(c["avg7"] or 0))
    ports = []
    for p in query(ctx, PORTS, where="1=1", outFields="portid,portname,ISO3,lat,lon,vessel_count_total,vessel_count_container,vessel_count_tanker,vessel_count_dry_bulk"):
        if p.get("lat") is None or p.get("lon") is None:
            continue
        ports.append([p.get("portid"), p.get("portname") or "", p.get("ISO3") or "", round(float(p["lon"]), 4), round(float(p["lat"]), 4),
                      num(p.get("vessel_count_total")) or 0, num(p.get("vessel_count_container")) or 0, num(p.get("vessel_count_tanker")) or 0,
                      num(p.get("vessel_count_dry_bulk")) or 0])
    ports.sort(key=lambda r: -r[5])
    return {"ports.json": {"built": iso(ctx.now), "source": "IMF PortWatch (portwatch.imf.org), from satellite AIS; daily rows run a few days behind",
                           "latest": max(c["latest"] for c in chokes), "chokepoints": chokes, "ports": ports[:MAX_PORTS]}}, len(chokes) + len(ports[:MAX_PORTS])

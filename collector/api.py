"""OsNit integration API, version 1: the machine-readable face of the site, for other systems (Jarvis departments
first) to read. Built from the snapshots after every collector run and served as static JSON by GitHub Pages
(Access-Control-Allow-Origin: *), so a consumer needs no key, no account and no code from this repository.

    data/api/v1/index.json    what exists: every feed with its file, status, age, rows, source and licence
    data/api/v1/events.json   one normalized list of things that happened or are about to (see EVENT below)
    data/api/v1/brief.json    the ranked brief as data: counts and the lines a reader should see first

The contract (docs/API.md): fields are only ever added inside version 1; a change that removes or renames one makes
version 2 in a new folder and version 1 stays served. Read-only by construction: nothing here accepts input.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

VERSION = "1.2"
BASE = "https://logankenney.github.io/OsNit/"
LEVELS = ("hi", "md", "lo")   # priority, watch, routine: the same three the site's brief uses
KINDS = ("earthquake", "geomagnetic", "solar_wind", "aircraft_emergency", "launch", "near_earth_object", "orbit", "patent", "news", "shipping", "collector")

# file -> (feed id, title, publisher, licence)
FEEDS = {
    "tle-active.txt": ("tle", "Orbital elements of active satellites", "CelesTrak", "CelesTrak, free with credit"),
    "satcat-summary.json": ("satcat", "Satellite catalogue: who operates what", "CelesTrak SATCAT", "CelesTrak, free with credit"),
    "satcat-meta.json": ("satcat_meta", "Satellite catalogue: per-object details", "CelesTrak SATCAT", "CelesTrak, free with credit"),
    "last30.json": ("last30", "Objects launched in the last 30 days", "CelesTrak", "CelesTrak, free with credit"),
    "launches.json": ("launches", "Upcoming and recent orbital launches", "The Space Devs, Launch Library 2", "Launch Library 2, free with credit"),
    "neo.json": ("neo", "Near-Earth object close approaches, 7 days", "NASA NeoWs", "NASA, public domain"),
    "aircraft.json": ("aircraft", "Aircraft snapshot (ADS-B)", "OpenSky Network or adsb.lol", "OpenSky (research, non-commercial) or adsb.lol (ODbL)"),
    "quakes.json": ("quakes", "Earthquakes M4.5+, last 24 hours", "USGS", "USGS, public domain"),
    "kp.json": ("kp", "Planetary K index", "NOAA SWPC", "NOAA, public domain"),
    "solarwind.json": ("solarwind", "Solar wind at L1", "NOAA SWPC", "NOAA, public domain"),
    "vessels-meta.json": ("vessels", "Vessel names and types, Finnish coastal AIS", "Fintraffic Digitraffic", "CC BY 4.0"),
    "trucks.json": ("trucks", "Road maintenance trucks, Finland, latest positions", "Fintraffic Digitraffic", "CC BY 4.0"),
    "vessels-no.json": ("vessels_no", "Ships in Norwegian waters, snapshot", "Kystverket open AIS", "NLOD"),
    "trucks-us.json": ("trucks_us", "Iowa DOT snowploughs, latest positions", "Iowa DOT AVL", "CC BY 4.0"),
    "vessels-world.json": ("vessels_world", "Ships worldwide, latest positions (needs an AISHub account)", "AISHub", "AISHub terms, non-commercial"),
    "ports.json": ("ports", "World chokepoint transits (daily) and the busiest ports", "IMF PortWatch", "IMF PortWatch, free with credit"),
    "cameras.json": ("cameras", "Public street and road cameras: positions and picture links", "State DOTs, cities, 511 systems and transport agencies (US, Canada, UK, Finland, Singapore, Hong Kong, New Zealand)", "each publisher's open terms"),
    "patents.json": ("patents", "Recent US patents on watched topics", "USPTO Open Data Portal", "USPTO, public domain"),
    "news.json": ("news", "News pulse, last 24 hours", "GDELT Project", "GDELT, open with credit; headlines link to publishers"),
}
# EVENT: {"id", "kind" (KINDS), "level" (LEVELS), "time" (ISO 8601 UTC, when it happened or will), "title", "detail",
#         "lat", "lon" (numbers or null), "source" (publisher), "feed" (feed id), "url" (https or "")}


def load(out: Path, name: str):
    try:
        d = json.loads((out / name).read_text(encoding="utf-8"))
        return d if isinstance(d, dict) and d.get("status") not in ("unavailable", "needs_key") else None
    except (OSError, ValueError):
        return None


def iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def from_ms(ms) -> str | None:
    try:
        return iso(datetime.fromtimestamp(float(ms) / 1000, tz=timezone.utc))
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def utc(t) -> str:
    """Any of the publishers' time spellings as ISO 8601 UTC with a Z (they all publish UTC)."""
    try:
        d = datetime.fromisoformat(str(t).strip().replace("Z", "+00:00").replace(" ", "T", 1))
        return iso(d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d.astimezone(timezone.utc))
    except ValueError:
        return str(t)


def ev(kind, level, time, title, detail="", lat=None, lon=None, source="", feed="", url="", key="") -> dict:
    time = utc(time)
    eid = hashlib.sha1(f"{kind}|{key or title}|{time}".encode()).hexdigest()[:16]
    return {"id": eid, "kind": kind, "level": level, "time": time, "title": title, "detail": detail,
            "lat": lat, "lon": lon, "source": source, "feed": feed, "url": url if str(url).startswith("https://") else ""}


def events(out: Path, report: dict, now: datetime) -> list[dict]:
    e, t_now = [], iso(now)
    d = load(out, "quakes.json")
    for q in (d or {}).get("quakes", []):
        lvl = "hi" if q["mag"] >= 6 or q.get("tsunami") else "md" if q["mag"] >= 5 else "lo"
        e.append(ev("earthquake", lvl, from_ms(q.get("t")) or t_now, f"M{q['mag']:.1f} earthquake, {q.get('place') or 'location not given'}",
                    ("Tsunami flag set. " if q.get("tsunami") else "") + (f"Depth {q['depth']} km." if q.get("depth") is not None else ""),
                    q.get("lat"), q.get("lon"), "USGS", "quakes", q.get("url", ""), key=str(q.get("id"))))
    d = load(out, "kp.json")
    if d and d.get("latest"):
        k, g = d["latest"]["kp"], d["latest"].get("g", 0)
        lvl = "hi" if k >= 5 else "md" if k >= 4 else "lo"
        title = f"Geomagnetic storm, Kp {k:.1f} (G{g})" if k >= 5 else f"Active geomagnetic field, Kp {k:.1f}" if k >= 4 else f"Geomagnetic field quiet, Kp {k:.1f}"
        e.append(ev("geomagnetic", lvl, d["latest"].get("time") or t_now, title, f"Highest in the last 24 hours: Kp {d.get('max_24h')}.", source="NOAA SWPC", feed="kp",
                    url="https://www.swpc.noaa.gov/products/planetary-k-index", key="kp"))
    d = load(out, "solarwind.json")
    w = (d or {}).get("latest") or {}
    if w.get("speed") is not None:
        fast, south = w["speed"] >= 600, w.get("bz") is not None and w["bz"] <= -10
        lvl = "hi" if fast and south else "md" if fast or south else "lo"
        bz = "" if w.get("bz") is None else f", Bz {w['bz']:.1f} nT"
        e.append(ev("solar_wind", lvl, w.get("time") or t_now, f"Solar wind {w['speed']:.0f} km/s{bz}",
                    "Fast wind and a strongly southward Bz together favour aurora and geomagnetic storms." if lvl != "lo" else "",
                    source="NOAA SWPC" + (f" ({w['spacecraft']})" if w.get("spacecraft") else ""), feed="solarwind",
                    url="https://www.swpc.noaa.gov/products/real-time-solar-wind", key="solarwind"))
    d = load(out, "aircraft.json")
    if d:
        names = {"7700": "general emergency", "7600": "radio failure", "7500": "unlawful interference"}
        t = from_ms((d.get("time") or 0) * 1000) or t_now
        for s in d.get("states", []):
            if len(s) > 10 and s[10] in names:
                e.append(ev("aircraft_emergency", "md", t, f"Aircraft {s[1] or s[0]} squawking {s[10]} ({names[s[10]]})",
                            "Self-reported transponder code in one snapshot; it can be a test or a mistake.", s[4], s[3], d.get("source") or "ADS-B", "aircraft", key=str(s[0])))
    d = load(out, "launches.json")
    for la in (d or {}).get("upcoming", []):
        try:
            net = datetime.fromisoformat(str(la.get("net", "")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if now - timedelta(hours=2) <= net <= now + timedelta(hours=72):
            e.append(ev("launch", "md" if net <= now + timedelta(hours=24) else "lo", iso(net), f"Launch: {la.get('name')}",
                        ", ".join(x for x in (la.get("provider"), la.get("site"), la.get("status")) if x), la.get("lat"), la.get("lon"),
                        "Launch Library 2", "launches", la.get("url", ""), key=str(la.get("name"))))
    d = load(out, "neo.json")
    for o in (d or {}).get("objects", []):
        if o.get("ld") is None or (o["ld"] >= 5 and not o.get("haz")):
            continue
        lvl = "md" if o["ld"] < 1 else "lo"
        e.append(ev("near_earth_object", lvl, from_ms(o.get("t")) or t_now, f"Asteroid {o.get('name')} passes at {o['ld']:.2f} lunar distances",
                    ("Classed potentially hazardous by NASA (an orbit class, not a prediction). " if o.get("haz") else "") + (f"About {o['dmin']:.0f} to {o['dmax']:.0f} m across." if o.get("dmin") and o.get("dmax") else ""),
                    source="NASA NeoWs", feed="neo", url=o.get("url", ""), key=str(o.get("id"))))
    d = load(out, "last30.json")
    if d and d.get("objects"):
        e.append(ev("orbit", "lo", d.get("built") or t_now, f"{len(d['objects'])} object{'' if len(d['objects']) == 1 else 's'} catalogued from launches in the last 30 days", source="CelesTrak", feed="last30", url="https://celestrak.org/", key="last30"))
    d = load(out, "patents.json")
    for t in (d or {}).get("topics", []):
        for p in (t.get("items") or [])[:2]:
            e.append(ev("patent", "lo", (p.get("date") or t_now[:10]) + "T00:00:00Z", f"US patent {p.get('number')}: {p.get('title')}",
                        ", ".join(p.get("assignees") or []), source="USPTO", feed="patents", key=str(p.get("number"))))
    d = load(out, "news.json")
    for t in (d or {}).get("topics", []):
        for a in (t.get("items") or [])[:2]:
            s = str(a.get("seen") or "")
            when = f"{s[0:4]}-{s[4:6]}-{s[6:8]}T{s[9:11]}:{s[11:13]}:{s[13:15]}Z" if len(s) >= 15 else t_now
            e.append(ev("news", "lo", when, a.get("title", ""), f"{t.get('label')}. Reported by {a.get('domain')}; a lead, not a verified fact.", source="GDELT", feed="news", url=a.get("url", "")))
    d = load(out, "ports.json")
    for c in (d or {}).get("chokepoints", []):
        ch = c.get("change_pct")
        if ch is None or abs(ch) < 15 or (c.get("prev28") or 0) < 5:   # small chokepoints swing a lot on a few ships
            continue
        lvl = "md" if ch <= -30 else "lo"
        e.append(ev("shipping", lvl, (c.get("latest") or t_now[:10]) + "T00:00:00Z",
                    f"{c['name']}: transits {'down' if ch < 0 else 'up'} {abs(ch):.0f}% ({c['avg7']:.0f} a day, last 7 days)",
                    f"Against {c['prev28']:.0f} a day in the 28 days before. IMF PortWatch estimate from satellite AIS; it runs a few days behind.",
                    c.get("lat"), c.get("lon"), "IMF PortWatch", "ports", "https://portwatch.imf.org/", key=str(c.get("id"))))
    for a in report.get("agents", []):
        if not a.get("ok") and a.get("status") != "needs_key":
            e.append(ev("collector", "lo", t_now, f"OsNit feed '{a['agent']}' is {a.get('status') or 'unavailable'}", a.get("error", ""), source="OsNit collector", feed=a["agent"], key=a["agent"]))
    seen, uniq = set(), []
    for x in e:   # one event per id: the same aircraft, headline or patent can arrive more than once
        if x["id"] not in seen:
            seen.add(x["id"])
            uniq.append(x)
    e = uniq
    rank = {l: i for i, l in enumerate(LEVELS)}
    e.sort(key=lambda x: x["time"], reverse=True)   # newest first inside each level (the sort is stable)
    e.sort(key=lambda x: rank[x["level"]])
    return e


def index(out: Path, report: dict, now: datetime) -> dict:
    by_file = {f: a for a in report.get("agents", []) for f in a.get("files", [])}
    feeds = []
    for fname, (fid, title, publisher, licence) in FEEDS.items():
        a, p = by_file.get(fname, {}), out / fname
        d = load(out, fname) if fname.endswith(".json") else None
        status = a.get("status") or ("ok" if p.exists() else "missing")
        if fname.endswith(".json") and p.exists() and d is None and status in ("ok", "stale"):
            status = "unavailable"
        feeds.append({"id": fid, "title": title, "file": "data/" + fname, "url": BASE + "data/" + fname, "format": "json" if fname.endswith(".json") else "text",
                      "status": status, "stale": bool((d or {}).get("stale") or a.get("stale")), "built": (d or {}).get("built") or (report.get("built") if p.exists() else None),
                      "rows": a.get("rows", 0), "bytes": p.stat().st_size if p.exists() else 0, "publisher": publisher, "licence": licence, "agent": a.get("agent", "")})
    return {"api": "osnit", "version": VERSION, "built": iso(now), "base": BASE, "docs": BASE + "docs/API.md",
            "read_only": True, "quarantined_in_jarvis": True, "refresh": "about every hour",
            "endpoints": {"index": BASE + "data/api/v1/index.json", "events": BASE + "data/api/v1/events.json", "brief": BASE + "data/api/v1/brief.json", "status": BASE + "data/status.json"},
            "levels": list(LEVELS), "kinds": list(KINDS), "feeds": feeds,
            "use": "Information and research only. Not for navigation, safety-of-life or emergency decisions. Positions are self-reported and can be late, wrong or spoofed."}


def brief(evts: list[dict], idx: dict, now: datetime) -> dict:
    counts = {l: sum(1 for x in evts if x["level"] == l) for l in LEVELS}
    kinds = {}
    for x in evts:
        kinds[x["kind"]] = kinds.get(x["kind"], 0) + 1
    ok = sum(1 for f in idx["feeds"] if f["status"] == "ok")
    top = [x for x in evts if x["level"] != "lo"][:12] or evts[:5]
    return {"api": "osnit", "version": VERSION, "built": iso(now), "counts": counts, "by_kind": kinds,
            "feeds": {"ok": ok, "stale": sum(1 for f in idx["feeds"] if f["stale"]), "total": len(idx["feeds"])},
            "headline": (f"{counts['hi']} priority, {counts['md']} watch and {counts['lo']} routine items; {ok} of {len(idx['feeds'])} feeds fresh."),
            "lines": [{"level": x["level"], "kind": x["kind"], "text": x["title"], "time": x["time"], "id": x["id"]} for x in top]}


def build(out: Path, report: dict, now: datetime) -> int:
    dst = out / "api" / "v1"
    dst.mkdir(parents=True, exist_ok=True)
    evts, idx = events(out, report, now), index(out, report, now)
    files = {"index.json": idx, "events.json": {"api": "osnit", "version": VERSION, "built": iso(now), "count": len(evts), "events": evts}, "brief.json": brief(evts, idx, now)}
    for name, value in files.items():
        tmp = dst / (name + ".tmp")
        tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(dst / name)
    return len(evts)

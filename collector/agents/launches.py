"""Launch agent: the orbital launch manifest and the latest results (The Space Devs, Launch Library 2), normalised to the
shape js/feeds/launches.js (L.norm) uses. The free tier allows 15 calls an hour; this agent makes two a run (about one run an hour)."""
from common import Ctx, iso

NAME = "launches"
FILES = ["launches.json"]
BASE = "https://ll.thespacedevs.com/2.3.0/launches/"
SOURCE = BASE


def norm(r: dict) -> dict:
    pad, mis, st = r.get("pad") or {}, r.get("mission") or {}, r.get("status") or {}
    loc = pad.get("location") or {}
    try:
        lat, lon = float(pad.get("latitude")), float(pad.get("longitude"))
    except (TypeError, ValueError):
        lat = lon = None
    return {"name": r.get("name", ""), "net": r.get("net", ""), "status": st.get("abbrev") or st.get("name") or "", "statusName": st.get("name") or "",
            "provider": (r.get("launch_service_provider") or {}).get("name", ""),
            "rocket": ((r.get("rocket") or {}).get("configuration") or {}).get("full_name", ""),
            "pad": pad.get("name", ""), "site": loc.get("name", ""), "lat": lat, "lon": lon,
            "country": loc.get("country_code") or (pad.get("country") or {}).get("alpha_3_code", "") or "",
            "mission": mis.get("name", ""), "type": mis.get("type", ""), "orbit": (mis.get("orbit") or {}).get("abbrev", ""),
            "desc": (mis.get("description") or "")[:600], "url": r.get("url", ""), "webcast": bool(r.get("webcast_live"))}


def run(ctx: Ctx):
    up = ctx.json(BASE + "upcoming/?limit=30&mode=normal&hide_recent_previous=true", timeout=60).get("results", [])
    prev = ctx.json(BASE + "previous/?limit=15&mode=normal", timeout=60).get("results", [])
    data = {"built": iso(ctx.now), "upcoming": [norm(r) for r in up], "previous": [norm(r) for r in prev]}
    return {"launches.json": data}, len(up) + len(prev)

"""Norway maritime agent: a snapshot of the ships in Norwegian waters (the economic zone and the zones off Svalbard and
Jan Mayen) from the Norwegian Coastal Administration's open AIS stream (Kystverket, NLOD open licence, no key). The agent
listens to the raw NMEA feed for LISTEN seconds and keeps each ship's latest position with whatever name, type and
voyage it also heard. Kystverket leaves out fishing vessels under 15 m and leisure craft under 45 m.

Each ship is one row: [mmsi, lon, lat, sog kn, cog deg, heading deg, nav status, name, AIS type, destination, call sign,
IMO, draught dm]. Ships that report only every few minutes (moored or at anchor) may be missed by a short listen."""
from ais import decode_lines
from common import Ctx, iso

NAME = "vessels_no"
FILES = ["vessels-no.json"]
HOST, PORT = "153.44.253.27", 5631
SOURCE = f"tcp://{HOST}:{PORT} (Kystverket open AIS)"
LISTEN = 110   # seconds; the runner gives this agent BUDGET 150


def run(ctx: Ctx):
    secs = max(20, min(LISTEN, ctx.left() - 15))
    raw = ctx.stream(HOST, PORT, secs).decode("ascii", "replace")
    pos, static = {}, {}
    for kind, mmsi, f in decode_lines(raw.splitlines()):
        if kind == "pos":
            pos[mmsi] = f
            if f.get("name") or f.get("type"):
                static.setdefault(mmsi, {}).update({k: f[k] for k in ("name", "type") if f.get(k)})
        else:
            static.setdefault(mmsi, {}).update({k: v for k, v in f.items() if v not in (None, "")})
    rows = []
    for mmsi, p in pos.items():
        s = static.get(mmsi, {})
        rows.append([mmsi, p["lon"], p["lat"], p["sog"], p["cog"], p["hdg"], p.get("nav"), s.get("name", ""), s.get("type"),
                     s.get("dest", ""), s.get("call", ""), s.get("imo"), s.get("draught")])
    if not rows:
        raise ValueError(f"no AIS positions in {round(secs)} s ({len(raw)} bytes)")
    rows.sort(key=lambda r: r[0])
    return {"vessels-no.json": {"built": iso(ctx.now), "source": "Kystverket (Norwegian Coastal Administration) open AIS, NLOD",
                                "listened_s": round(secs), "vessels": rows}}, len(rows)

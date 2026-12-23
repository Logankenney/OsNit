"""Norway maritime agent: a snapshot of the ships in Norwegian waters (the economic zone and the zones off Svalbard and
Jan Mayen), from the Norwegian Coastal Administration's open AIS (Kystverket; fishing vessels under 15 m and leisure
craft under 45 m are left out).

Two ways in, tried in this order:
  1. the BarentsWatch Live AIS API (live.ais.barentswatch.no, latest position of every ship), when the Actions secrets
     BARENTSWATCH_CLIENT_ID and BARENTSWATCH_CLIENT_SECRET hold a free self-registered "AIS client"
     (barentswatch.no/minside). The secret goes only in the token request and is never written or logged.
  2. Kystverket's raw NMEA stream (TCP 153.44.253.27:5631), only when KYSTVERKET_TCP=1: it timed out on every GitHub
     Actions run from 2026-12-21 to 2026-12-23 (it does not answer GitHub's servers), but works from an ordinary connection.
With neither, the agent writes {"status": "needs_key"} and the Maritime tab says how to turn it on.

Each ship is one row: [mmsi, lon, lat, sog kn, cog deg, heading deg, nav status, name, AIS type, destination, call sign,
IMO, draught dm]."""
import json
import urllib.parse
from datetime import timedelta

from ais import decode_lines
from common import Ctx, Unavailable, iso

NAME = "vessels_no"
FILES = ["vessels-no.json"]
TOKEN = "https://id.barentswatch.no/connect/token"
LATEST = "https://live.ais.barentswatch.no/v1/latest/combined"
HOST, PORT = "153.44.253.27", 5631
SOURCE = LATEST + " (BarentsWatch, needs BARENTSWATCH_CLIENT_ID and BARENTSWATCH_CLIENT_SECRET)"
LISTEN = 110   # seconds for the TCP way; the runner gives this agent BUDGET 150
MAX_AGE_H = 2


def num(v, bad=None):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return None if v == bad else v


def barentswatch(ctx: Ctx, cid: str, secret: str) -> list:
    form = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": cid, "client_secret": secret, "scope": "ais"}).encode()
    try:
        tok = json.loads(ctx.body(TOKEN, data=form, headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=30))["access_token"]
    except Exception as e:   # never let the form (it holds the secret) or the reply reach the log
        raise RuntimeError(f"BarentsWatch sign-in failed: {type(e).__name__}") from None
    since = (ctx.now - timedelta(hours=MAX_AGE_H)).strftime("%Y-%m-%dT%H:%M:%SZ")
    url = LATEST + "?" + urllib.parse.urlencode({"since": since, "modelType": "Full", "modelFormat": "Json"})
    try:
        arr = json.loads(ctx.body(url, headers={"Authorization": "Bearer " + tok, "Accept": "application/json"}, timeout=90))
    except Exception as e:
        raise RuntimeError(f"BarentsWatch latest positions failed: {type(e).__name__}: {str(e)[:80]}") from None
    rows = []
    for v in arr if isinstance(arr, list) else []:
        lat, lon = num(v.get("latitude"), 91), num(v.get("longitude"), 181)
        if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180 or not v.get("mmsi"):
            continue
        hdg, dr = num(v.get("trueHeading"), 511), num(v.get("draught"), 0)
        rows.append([int(v["mmsi"]), round(lon, 5), round(lat, 5), num(v.get("speedOverGround"), 102.3), num(v.get("courseOverGround"), 360),
                     None if hdg is None else int(hdg), v.get("navigationalStatus"), (v.get("name") or "").strip(), v.get("shipType"),
                     (v.get("destination") or "").strip(), (v.get("callSign") or "").strip(), v.get("imoNumber") or None,
                     None if dr is None else round(dr * 10)])   # BarentsWatch gives draught in metres; rows hold decimetres
    return rows


def tcp(ctx: Ctx) -> tuple:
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
    return rows, secs


def run(ctx: Ctx):
    cid, secret = (ctx.env.get("BARENTSWATCH_CLIENT_ID") or "").strip(), (ctx.env.get("BARENTSWATCH_CLIENT_SECRET") or "").strip()
    extra = {}
    if cid and secret:
        rows, src = barentswatch(ctx, cid, secret), "BarentsWatch Live AIS (Norwegian Coastal Administration data)"
        if not rows:
            raise ValueError("BarentsWatch returned no positions")
    elif ctx.env.get("KYSTVERKET_TCP") == "1":
        rows, secs = tcp(ctx)
        src, extra = "Kystverket (Norwegian Coastal Administration) open AIS, NLOD", {"listened_s": round(secs)}
    else:
        raise Unavailable("needs_key", "Norwegian ships need a free BarentsWatch AIS client: register one at barentswatch.no/minside, then store "
                                       "its id and secret as the Actions secrets BARENTSWATCH_CLIENT_ID and BARENTSWATCH_CLIENT_SECRET.")
    rows.sort(key=lambda r: r[0])
    return {"vessels-no.json": dict({"built": iso(ctx.now), "source": src, "vessels": rows}, **extra)}, len(rows)

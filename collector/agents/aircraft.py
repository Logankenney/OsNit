"""Air agent: one snapshot of the aircraft in the air (ADS-B), as compact rows for js/feeds/aircraft.js:
[icao24, callsign, origin country, lon, lat, baro alt m, on ground, velocity m/s, track deg, vertical rate m/s, squawk].

First The OpenSky Network's state vectors (OAuth client credentials OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET if set as
Actions secrets, else anonymous); if OpenSky refuses (it limits anonymous and cloud callers), the open adsb.lol network
(ODbL) around the busiest regions, one call a second. Positions are self-reported and for information only."""
import json
import urllib.parse

from common import Ctx, iso

NAME = "aircraft"
FILES = ["aircraft.json"]
SOURCE = "https://opensky-network.org/api/states/all"
TOKEN = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
ADSBLOL = "https://api.adsb.lol/v2/point/{lat}/{lon}/250"   # 250 nm is the largest radius adsb.lol allows
# about 250 nm around the world's busiest airspace, then the emergency squawks worldwide
POINTS = [(51.5, -0.5), (50.0, 8.6), (48.9, 2.4), (52.3, 13.0), (41.0, 28.8), (25.2, 55.4), (40.6, -73.8), (41.9, -87.9),
          (33.9, -118.4), (33.6, -84.4), (32.9, -97.0), (47.5, -122.3), (35.6, 139.8), (37.5, 126.8), (22.3, 113.9),
          (31.2, 121.5), (1.4, 104.0), (-33.9, 151.2), (19.4, -99.1), (-23.4, -46.5), (28.6, 77.1), (60.2, 24.9),
          # wider coverage: every inhabited continent and the main ocean crossings
          (59.6, 17.9), (55.9, 37.4), (40.5, -3.6), (41.8, 12.3), (45.5, 9.3), (30.1, 31.4), (-26.1, 28.2), (6.6, 3.3), (-1.3, 36.9),
          (19.1, 72.9), (13.7, 100.7), (-6.1, 106.7), (14.5, 121.0), (40.1, 116.6), (-37.0, 174.8), (61.2, -149.9), (21.3, -157.9),
          (43.7, -79.6), (49.2, -123.2), (4.7, -74.1), (-12.0, -77.1), (-34.8, -58.5), (-33.4, -70.8), (53.0, -30.0), (45.0, -45.0),
          (64.1, -21.9), (25.8, -80.3), (39.9, -105.0), (24.7, 46.7), (35.7, 51.4)]
FT, KT, FPM = 0.3048, 0.514444, 0.00508


def from_opensky(d: dict) -> list:
    out = []
    for s in d.get("states") or []:
        if s[5] is None or s[6] is None:
            continue
        out.append([s[0], (s[1] or "").strip(), s[2], round(s[5], 4), round(s[6], 4), s[7] if s[7] is None else round(s[7]),
                    bool(s[8]), s[9] if s[9] is None else round(s[9], 1), s[10] if s[10] is None else round(s[10]),
                    s[11] if s[11] is None else round(s[11], 1), s[14]])
    return out


def from_adsblol(ac: dict) -> list:
    alt = ac.get("alt_baro")
    ground = alt == "ground"
    return [ac.get("hex", ""), (ac.get("flight") or "").strip(), "", round(ac["lon"], 4), round(ac["lat"], 4),
            None if ground or alt is None else round(alt * FT), ground, None if ac.get("gs") is None else round(ac["gs"] * KT, 1),
            None if ac.get("track") is None else round(ac["track"]), None if ac.get("baro_rate") is None else round(ac["baro_rate"] * FPM, 1),
            ac.get("squawk")]


def opensky(ctx: Ctx):
    headers = {}
    cid, sec = ctx.env.get("OPENSKY_CLIENT_ID"), ctx.env.get("OPENSKY_CLIENT_SECRET")
    if cid and sec:
        body = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": cid, "client_secret": sec}).encode()
        tok = json.loads(ctx.get(TOKEN, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=30))
        headers["Authorization"] = "Bearer " + tok["access_token"]
    d = ctx.json(SOURCE, headers=headers, timeout=60)
    return d.get("time"), from_opensky(d)


def adsblol(ctx: Ctx):
    seen = {}
    for lat, lon in POINTS:
        try:
            for ac in ctx.json(ADSBLOL.format(lat=lat, lon=lon), timeout=30).get("ac") or []:
                if ac.get("lat") is not None and ac.get("lon") is not None and ac.get("hex"):
                    seen[ac["hex"]] = from_adsblol(ac)
        except Exception:   # one region failing leaves the rest
            pass
        ctx.sleep(1.1)
    return int(ctx.now.timestamp()), list(seen.values())


def run(ctx: Ctx):
    src = "The OpenSky Network"
    try:
        t, rows = opensky(ctx)
        if len(rows) < 100:
            raise ValueError("too few aircraft")
    except Exception as e:
        first = f"OpenSky: {type(e).__name__}"
        t, rows = adsblol(ctx)
        src = f"adsb.lol (ODbL), {len(POINTS)} regions; {first}"
        if not rows:
            raise ValueError(first + "; adsb.lol: nothing")
    return {"aircraft.json": {"built": iso(ctx.now), "time": t, "source": src, "states": rows}}, len(rows)

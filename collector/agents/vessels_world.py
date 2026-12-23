"""Worldwide ships agent: the latest position of every ship the AISHub network hears, worldwide (aishub.net, a free AIS
data-sharing co-operative: each member feeds one receiving station and gets the whole network's data back, refreshed
each minute). Off until Logan joins AISHub and stores his AISHub user name as the Actions secret AISHUB_USERNAME; until
then it writes {"status": "needs_key"} and the Maritime tab says how to turn it on. The user name goes only in the
request and is never written to a file or a log (errors are reported without the address).

Each ship is one row in the shape of vessels-no.json: [mmsi, lon, lat, sog kn, cog deg, heading deg, nav status, name,
AIS type, destination, call sign, IMO, draught dm]."""
import json
import urllib.parse

from common import Ctx, Unavailable, iso

NAME = "vessels_world"
FILES = ["vessels-world.json"]
API = "https://data.aishub.net/ws.php"
SOURCE = API + " (AISHub, needs AISHUB_USERNAME)"
MAX_AGE_MIN = 60
MAX_ROWS = 60_000


def clean(v, bad):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return None if v == bad else v


def run(ctx: Ctx):
    user = (ctx.env.get("AISHUB_USERNAME") or "").strip()
    if not user:
        raise Unavailable("needs_key", "Worldwide ships need an AISHub account: share one AIS receiving station at aishub.net, then store the "
                                       "AISHub user name as the Actions secret AISHUB_USERNAME.")
    url = API + "?" + urllib.parse.urlencode({"username": user, "format": 1, "output": "json", "compress": 0, "interval": MAX_AGE_MIN})
    try:
        d = json.loads(ctx.body(url, timeout=90))
    except Exception as e:   # never let the address (it holds the user name) reach the log
        raise RuntimeError(f"AISHub request failed: {type(e).__name__}") from None
    head = d[0] if isinstance(d, list) and d else {}
    if head.get("ERROR"):
        raise RuntimeError("AISHub refused the request: " + str(head.get("ERROR_MESSAGE") or "error")[:120].replace(user, "***"))
    rows = []
    for v in (d[1] if len(d) > 1 else [])[:MAX_ROWS]:
        lat, lon = clean(v.get("LATITUDE"), 91), clean(v.get("LONGITUDE"), 181)
        if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180:
            continue
        hdg, sog, cog = clean(v.get("HEADING"), 511), clean(v.get("SOG"), 102.3), clean(v.get("COG"), 360)
        dr = clean(v.get("DRAUGHT"), 0)
        rows.append([int(v.get("MMSI") or 0), round(lon, 5), round(lat, 5), sog, cog, None if hdg is None else int(hdg), v.get("NAVSTAT"),
                     (v.get("NAME") or "").strip(), v.get("TYPE"), (v.get("DEST") or "").strip(), (v.get("CALLSIGN") or "").strip(),
                     v.get("IMO") or None, None if dr is None else round(dr * 10)])
    if not rows:
        raise ValueError("AISHub returned no positions")
    rows.sort(key=lambda r: r[0])
    return {"vessels-world.json": {"built": iso(ctx.now), "source": "AISHub AIS data-sharing network", "vessels": rows}}, len(rows)

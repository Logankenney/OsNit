"""Iowa road agent: the snowploughs and road maintenance trucks of the Iowa Department of Transportation, from its public
AVL feature service (positions every two minutes, trucks moving faster than 3 mph; CC BY 4.0). The page reads the same
service live; this snapshot is its fallback and feeds the API.

Each truck is one row in the shape of trucks.json: [id, lon, lat, heading deg, time ms, [task codes], "iowa-dot", []],
plus a dict of extras {route, garage, material, speed_mph, air_f, road_f}."""
import urllib.parse

from common import Ctx, iso

NAME = "trucks_us"
FILES = ["trucks-us.json"]
BASE = "https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/AVL_Direct_View/FeatureServer/0/query"
FIELDS = ["LABEL", "HEADING", "VELOCITY", "LOGDT", "ACTIVE_MATERIAL", "ROUTE_NAME", "GARAGE_NAME", "FRONTPLOWSTATE",
          "RIGHTWINGPLOWSTATE", "LEFTWINGPLOWSTATE", "UNDERBELLYPLOWSTATE", "SOLIDRATE", "LIQUIDRATE", "AIRTEMP", "ROADTEMP"]
SOURCE = BASE + "?" + urllib.parse.urlencode({"where": "1=1", "outFields": ",".join(FIELDS), "outSR": 4326, "f": "geojson",
                                              "resultRecordCount": 2000})


def tasks(p: dict) -> list:
    t = []
    if any((p.get(k) or 0) > 0 for k in ("FRONTPLOWSTATE", "RIGHTWINGPLOWSTATE", "LEFTWINGPLOWSTATE", "UNDERBELLYPLOWSTATE")):
        t.append("PLOUGHING_AND_SLUSH_REMOVAL")
    if (p.get("SOLIDRATE") or 0) > 0 or (p.get("LIQUIDRATE") or 0) > 0:
        t.append("SALTING")
    return sorted(t) or ["OTHER"]


def run(ctx: Ctx):
    fc = ctx.json(SOURCE, timeout=60)
    rows = []
    for f in fc.get("features") or []:
        p, c = f.get("properties") or {}, ((f.get("geometry") or {}).get("coordinates") or [])
        if len(c) < 2 or c[0] is None or c[1] is None or abs(c[1]) > 90:
            continue
        h = p.get("HEADING")
        rows.append([p.get("LABEL") or "", round(c[0], 5), round(c[1], 5), None if h is None else round(float(h)), p.get("LOGDT"), tasks(p), "iowa-dot", [],
                     {"route": p.get("ROUTE_NAME") or "", "garage": p.get("GARAGE_NAME") or "", "material": p.get("ACTIVE_MATERIAL") or "",
                      "speed_mph": p.get("VELOCITY"), "air_f": p.get("AIRTEMP"), "road_f": p.get("ROADTEMP")}])
    rows.sort(key=lambda r: -(r[4] or 0))
    return {"trucks-us.json": {"built": iso(ctx.now), "source": "Iowa DOT snowplow AVL (CC BY 4.0)", "trucks": rows}}, len(rows)

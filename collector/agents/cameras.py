"""Cameras agent: the street and road cameras that transport agencies publish openly for anyone to watch, with where each
one stands and where its latest picture is. Only official, public traffic camera programmes are used: never private,
unsecured or "found" cameras.

    NYC DOT traffic cameras (New York City intersections)      webcams.nyctmc.org            NYC DOT, open with credit
    TfL JamCams (London streets, with 10 s video clips)         api.tfl.gov.uk                TfL open data, OGL v2 terms
    Caltrans CCTV (California highways, many with live video)   cwwp2.dot.ca.gov  d1-d12      Caltrans, public
    Digitraffic weather cameras (Finland's roads)               tie.digitraffic.fi            Fintraffic, CC BY 4.0
    LTA traffic images (Singapore expressways)                  api.data.gov.sg               Singapore Open Data Licence

Camera positions barely change, so the page reads this snapshot and loads each picture straight from its publisher when
you open a camera (Singapore's picture links expire within minutes, so the page asks data.gov.sg for a fresh one).

cameras.json: {"sources": [[key, name, publisher, licence, image prefix, page url, refresh s], ...],
               "cameras": [[id, lon, lat, name, area, source index, image (or list of images), video or ""], ...]}
An image that starts with its source's prefix is stored without it. One publisher failing leaves the others in place;
only when every one fails does the agent fail (and the runner keeps the last published file).
"""
import re

from common import iso

NAME = "cameras"
FILES = ["cameras.json"]
SOURCE = "https://webcams.nyctmc.org/api/cameras ; https://api.tfl.gov.uk/Place/Type/JamCam ; https://cwwp2.dot.ca.gov/data/ ; https://tie.digitraffic.fi/api/weathercam/v1/stations ; https://api.data.gov.sg/v1/transport/traffic-images"
DIGI = {"Digitraffic-User": "OsNit/1.0", "Accept-Encoding": "gzip"}

SOURCES = [
    ["nyc", "New York City", "NYC DOT traffic cameras", "NYC DOT, open with credit",
     "https://webcams.nyctmc.org/api/cameras/", "https://webcams.nyctmc.org/", 5],
    ["tfl", "London", "Transport for London JamCams", "Powered by TfL Open Data (OGL v2)",
     "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/", "https://tfl.gov.uk/traffic/status/", 60],
    ["caltrans", "California", "Caltrans CCTV", "Caltrans, public",
     "https://cwwp2.dot.ca.gov/data/", "https://quickmap.dot.ca.gov/", 60],
    ["digitraffic", "Finland", "Fintraffic Digitraffic weather cameras", "Fintraffic / digitraffic.fi, CC BY 4.0",
     "https://weathercam.digitraffic.fi/", "https://liikennetilanne.fintraffic.fi/", 300],
    ["lta", "Singapore", "LTA traffic images (data.gov.sg)", "Singapore Open Data Licence",
     "https://images.data.gov.sg/api/traffic-images/", "https://onemotoring.lta.gov.sg/content/onemotoring/home/driving/traffic_information/traffic-cameras.html", 60],
]
SI = {s[0]: i for i, s in enumerate(SOURCES)}
CALTRANS_DISTRICTS = range(1, 13)
ROADS = {"vt": "Highway", "kt": "Road", "st": "Road", "mt": "Road", "yt": "Road", "tie": "Road"}


def num(v):
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def ok_pos(lon, lat):
    return lon is not None and lat is not None and -180 <= lon <= 180 and -90 <= lat <= 90 and (lon or lat)


def short(url, key):
    pre = SOURCES[SI[key]][4]
    return url[len(pre):] if isinstance(url, str) and url.startswith(pre) else (url or "")


def nyc(ctx):
    out = []
    for c in ctx.json("https://webcams.nyctmc.org/api/cameras", timeout=40) or []:
        lon, lat = num(c.get("longitude")), num(c.get("latitude"))
        if str(c.get("isOnline")).lower() != "true" or not ok_pos(lon, lat) or not c.get("id"):
            continue
        img = c.get("imageUrl") or f"https://webcams.nyctmc.org/api/cameras/{c['id']}/image"
        out.append([c["id"], lon, lat, (c.get("name") or "").strip(), c.get("area") or "New York City", SI["nyc"], short(img, "nyc"), ""])
    return out


def tfl(ctx):
    out = []
    for c in ctx.json("https://api.tfl.gov.uk/Place/Type/JamCam", timeout=40) or []:
        p = {a.get("key"): a.get("value") for a in c.get("additionalProperties") or []}
        lon, lat = num(c.get("lon")), num(c.get("lat"))
        if str(p.get("available", "true")).lower() != "true" or not ok_pos(lon, lat) or not p.get("imageUrl"):
            continue
        view = p.get("view")
        out.append([c.get("id", "").replace("JamCams_", ""), lon, lat, (c.get("commonName") or "").strip(),
                    "London" + (f" · looking {view}" if view else ""), SI["tfl"], short(p["imageUrl"], "tfl"), p.get("videoUrl") or ""])
    return out


def caltrans(ctx):
    out, errors = [], []
    for d in CALTRANS_DISTRICTS:
        if ctx.left() < 8:
            errors.append(f"d{d}: out of time")
            continue
        try:
            data = ctx.json(f"https://cwwp2.dot.ca.gov/data/d{d}/cctv/cctvStatusD{d:02d}.json", timeout=40, tries=2)
        except Exception as e:
            errors.append(f"d{d}: {type(e).__name__}")
            continue
        for row in data.get("data") or []:
            c = row.get("cctv") or {}
            loc, im = c.get("location") or {}, c.get("imageData") or {}
            lon, lat = num(loc.get("longitude")), num(loc.get("latitude"))
            img = (im.get("static") or {}).get("currentImageURL") or ""
            if str(c.get("inService")).lower() != "true" or not ok_pos(lon, lat) or not img.startswith("https://"):
                continue
            place = ", ".join(x for x in [loc.get("nearbyPlace"), f"District {loc.get('district') or d}"] if x)
            vid = im.get("streamingVideoURL") or ""
            out.append([f"D{d}-{c.get('index')}", lon, lat, (loc.get("locationName") or "").strip(), place + ", California",
                        SI["caltrans"], short(img, "caltrans"), vid if vid.startswith("https://") else ""])
    if not out and errors:
        raise RuntimeError("; ".join(errors[:4]))
    return out


def fi_name(raw, muni=""):
    """kt51_Inkoo -> Road 51, Inkoo; vt4_Oulu_Kempele -> Highway 4, Oulu Kempele."""
    s = (raw or "").replace("_", " ").strip()
    m = re.match(r"^(vt|kt|st|mt|yt|tie)\s*(\d+)\s*(.*)$", s, re.I)
    if m:
        s = f"{ROADS[m.group(1).lower()]} {m.group(2)}" + (f", {m.group(3).strip()}" if m.group(3).strip() else "")
    return s or muni


def digitraffic(ctx):
    out = []
    fc = ctx.json("https://tie.digitraffic.fi/api/weathercam/v1/stations", headers=DIGI, timeout=40)
    for f in fc.get("features") or []:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or []
        if len(g) < 2 or (p.get("collectionStatus") or "GATHERING") != "GATHERING":
            continue
        lon, lat = num(g[0]), num(g[1])
        views = [f"{v['id']}.jpg" for v in p.get("presets") or [] if v.get("id") and v.get("inCollection", True)]
        if not ok_pos(lon, lat) or not views:
            continue
        out.append([p.get("id") or f.get("id"), lon, lat, fi_name(p.get("name")), "Finland", SI["digitraffic"],
                    views[0] if len(views) == 1 else views, ""])
    return out


def lta(ctx):
    out = []
    d = ctx.json("https://api.data.gov.sg/v1/transport/traffic-images", timeout=30)
    for item in d.get("items") or []:
        for c in item.get("cameras") or []:
            loc = c.get("location") or {}
            lon, lat = num(loc.get("longitude")), num(loc.get("latitude"))
            if not ok_pos(lon, lat) or not c.get("camera_id"):
                continue
            # the picture link expires, so none is kept: the page asks data.gov.sg for the current one
            out.append([str(c["camera_id"]), lon, lat, f"Camera {c['camera_id']}", "Singapore", SI["lta"], "", ""])
    return out


AGENCIES = [("nyc", nyc), ("tfl", tfl), ("caltrans", caltrans), ("digitraffic", digitraffic), ("lta", lta)]


def run(ctx):
    cams, counts, errors = [], {}, {}
    for key, fn in AGENCIES:
        try:
            rows = fn(ctx)
        except Exception as e:   # one publisher down never blanks the others
            errors[key] = f"{type(e).__name__}: {str(e)[:120]}"
            rows = []
        for r in rows:
            r[1], r[2] = round(r[1], 5), round(r[2], 5)
        counts[key] = len(rows)
        cams.extend(rows)
    if not cams:
        raise RuntimeError("no camera publisher answered: " + "; ".join(f"{k} {v}" for k, v in errors.items()))
    return {"cameras.json": {"built": iso(ctx.now), "sources": SOURCES, "cameras": cams, "counts": counts, "errors": errors,
                             "note": "Official public traffic cameras only; pictures load from each publisher."}}, len(cams)

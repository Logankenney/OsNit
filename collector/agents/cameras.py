"""Cameras agent: the street and road cameras that transport agencies publish openly for anyone to watch, with where each
one stands and where its latest picture (or live stream) is. Only official, public traffic camera programmes, published
by the agency that runs them (or its state's own open-data service): never private, unsecured or "found" cameras.

North America, no key needed:
    NYC DOT (New York City)               webcams.nyctmc.org                     open with credit
    Caltrans (California, d1-d12)         cwwp2.dot.ca.gov                       public
    ALERTCalifornia wildfire cameras      CalOES open GIS layer (UC San Diego)   public
    WSDOT (Washington State)              data.wsdot.wa.gov ArcGIS               public
    Seattle DOT (city streets)            web.seattle.gov                        public
    ODOT TripCheck (Oregon)               Oregon OEM open GIS layer              public
    Iowa DOT                              Iowa DOT open GIS layer                public
    Maryland CHART (live video)           chartimap1.sha.maryland.gov ArcGIS     public
    DelDOT (Delaware, live video)         tmc.deldot.gov                         public
    Louisiana DOTD (511LA)                GOHSEP open GIS layer                  public
    ALDOT (Alabama, ALGO Traffic)         public GIS layer                       public
    City of Austin                        Austin Transportation open GIS layer   public
    DriveBC (British Columbia)            drivebc.ca                             Open Government Licence - BC
    City of Toronto                       Toronto open data                      Open Government Licence - Toronto
    City of Calgary                       data.calgary.ca                        Open Government Licence - Calgary
    Québec 511 (MTMD)                     ws.mapserver.transports.gouv.qc.ca     CC BY 4.0 (link to the live view)
North America, with a free developer key (Actions secret OSNIT_511_<XX>_KEY; skipped until it is set):
    511 systems of Georgia, Wisconsin, Arizona, Nevada, Idaho, Alaska, North Carolina, New York, Alberta, Ontario,
    Prince Edward Island and Yukon (the shared "511 v2" developer API; New York's own getcameras API)
Rest of the world:
    TfL JamCams (London) · Fintraffic weather cameras (Finland) · LTA (Singapore) · Transport Department (Hong Kong) ·
    NZ Transport Agency (New Zealand)

Camera positions barely change, so the page reads this snapshot and loads each picture straight from its publisher when
you open a camera (Singapore's picture links expire within minutes, so the page asks data.gov.sg for a fresh one).

cameras.json: {"sources": [[key, region, publisher, licence, image prefix, page url, refresh s], ...],
               "cameras": [[id, lon, lat, name, area, source index, image (or list of images), video, page], ...]}
An image that starts with its source's prefix is stored without it; video is an HLS (.m3u8) or clip (.mp4) link or "";
page is a link to the publisher's own view of that camera or "". One publisher failing leaves the others in place;
only when every one fails does the agent fail (and the runner keeps the last published file).
"""
import concurrent.futures as cf
import csv
import io
import json
import re
import time
import xml.etree.ElementTree as ET
from urllib.parse import quote, urlencode

from common import iso

NAME = "cameras"
FILES = ["cameras.json"]
SOURCE = "official public traffic camera lists of about 45 agencies (see collector/agents/cameras.py)"
DIGI = {"Digitraffic-User": "OsNit/1.0", "Accept-Encoding": "gzip"}

# key, region, publisher, licence, image prefix, page, refresh seconds (how often the page reloads an open picture)
SOURCES = [
    ["nyc", "New York City", "NYC DOT traffic cameras", "NYC DOT, open with credit", "https://webcams.nyctmc.org/api/cameras/", "https://webcams.nyctmc.org/", 5],
    ["tfl", "London", "Transport for London JamCams", "Powered by TfL Open Data (OGL v2)", "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/", "https://tfl.gov.uk/traffic/status/", 60],
    ["caltrans", "California", "Caltrans CCTV", "Caltrans, public", "https://cwwp2.dot.ca.gov/data/", "https://quickmap.dot.ca.gov/", 60],
    ["digitraffic", "Finland", "Fintraffic Digitraffic weather cameras", "Fintraffic / digitraffic.fi, CC BY 4.0", "https://weathercam.digitraffic.fi/", "https://liikennetilanne.fintraffic.fi/", 300],
    ["lta", "Singapore", "LTA traffic images (data.gov.sg)", "Singapore Open Data Licence", "https://images.data.gov.sg/api/traffic-images/", "https://onemotoring.lta.gov.sg/content/onemotoring/home/driving/traffic_information/traffic-cameras.html", 60],
    ["alertca", "California wildfire", "ALERTCalifornia cameras (UC San Diego, via Cal OES)", "ALERTCalifornia, public", "https://cameras.alertcalifornia.org/public-camera-data/", "https://cameras.alertcalifornia.org/", 60],
    ["wsdot", "Washington State", "WSDOT travel cameras", "WSDOT, public", "https://images.wsdot.wa.gov/", "https://wsdot.com/travel/real-time/map/", 60],
    ["seattle", "Seattle", "Seattle DOT traffic cameras", "City of Seattle, public", "https://www.seattle.gov/trafficcams/images/", "https://web.seattle.gov/travelers/", 60],
    ["oregon", "Oregon", "ODOT TripCheck road cameras", "ODOT TripCheck, public", "https://tripcheck.com/RoadCams/cams/", "https://tripcheck.com/", 120],
    ["iowa", "Iowa", "Iowa DOT traffic cameras", "Iowa DOT, public", "https://atmsqf.iowadot.gov/SNAPSHOTS/PUBLIC/", "https://511ia.org/", 60],
    ["maryland", "Maryland", "MDOT SHA CHART traffic video", "Maryland CHART, public", "", "https://chart.maryland.gov/TrafficCameras/GetTrafficCameras", 0],
    ["delaware", "Delaware", "DelDOT traffic cameras", "DelDOT, public", "", "https://deldot.gov/map/", 0],
    ["louisiana", "Louisiana", "Louisiana DOTD (511LA)", "LA DOTD, public", "https://511la.org/map/Cctv/", "https://511la.org/", 60],
    ["alabama", "Alabama", "ALDOT ALGO Traffic cameras", "ALDOT, public", "https://api.algotraffic.com/v4/Cameras/", "https://algotraffic.com/", 60],
    ["austin", "Austin", "City of Austin traffic cameras", "City of Austin, public", "https://cctv.austinmobility.io/image/", "https://data.mobility.austin.gov/", 60],
    ["drivebc", "British Columbia", "DriveBC highway cameras", "Open Government Licence - British Columbia", "https://www.drivebc.ca/images/", "https://www.drivebc.ca/", 120],
    ["toronto", "Toronto", "City of Toronto traffic cameras", "Open Government Licence - Toronto", "https://opendata.toronto.ca/transportation/tmc/rescucameraimages/", "https://www.toronto.ca/services-payments/streets-parking-transportation/road-restrictions-closures/restrictions-map/?camera=true", 60],
    ["calgary", "Calgary", "City of Calgary traffic cameras", "Open Government Licence - City of Calgary", "https://trafficcam.calgary.ca/", "https://data.calgary.ca/Transportation-Transit/Traffic-Camera-Locations/k7p9-kppz", 60],
    ["quebec", "Québec", "Québec 511 (Ministère des Transports)", "Gouvernement du Québec, CC BY 4.0", "", "https://www.quebec511.info/", 0],
    ["hongkong", "Hong Kong", "Transport Department traffic snapshots", "DATA.GOV.HK terms of use", "https://tdcctv.data.one.gov.hk/", "https://www.hkemobility.gov.hk/", 120],
    ["nz", "New Zealand", "NZ Transport Agency traffic cameras", "NZTA, CC BY 4.0", "https://www.trafficnz.info/camera/", "https://www.journeys.nzta.govt.nz/", 60],
    ["ottawa", "Ottawa", "City of Ottawa traffic cameras", "City of Ottawa, public", "https://traffic.ottawa.ca/camera?id=", "https://traffic.ottawa.ca/en/traffic-map-data-lists-and-resources/traffic-camera-locations", 60],
    ["kentucky", "Kentucky", "KYTC and TRIMARC traffic cameras", "KYTC, public", "https://www.trimarc.org/images/", "https://goky.ky.gov/", 60],
    ["illinois", "Illinois", "IDOT traffic cameras (Getting Around Illinois, Travel Midwest)", "IDOT, public", "https://cctv.travelmidwest.com/snapshots/", "https://www.gettingaroundillinois.com/", 60],
    ["missouri", "Missouri", "MoDOT traveler cameras", "MoDOT, public", "", "https://traveler.modot.org/map/", 0],
    ["southdakota", "South Dakota", "SD511 road cameras (SDDOT)", "SDDOT, public", "https://sd.cdn.iteris-atis.com/camera_images/", "https://www.sd511.org/", 300],
]
# The shared "511 v2" developer API: region key -> (host, region, publisher). Each needs its own free developer key.
KEYED = {
    "GA": ("511ga.org", "Georgia", "Georgia 511 (GDOT)"), "WI": ("511wi.gov", "Wisconsin", "Wisconsin 511 (WisDOT)"),
    "AZ": ("az511.com", "Arizona", "AZ511 (ADOT)"), "NV": ("nvroads.com", "Nevada", "NV Roads (NDOT)"),
    "ID": ("511.idaho.gov", "Idaho", "Idaho 511 (ITD)"), "AK": ("511.alaska.gov", "Alaska", "Alaska 511 (DOT&PF)"),
    "NC": ("drivenc.gov", "North Carolina", "DriveNC (NCDOT)"), "AB": ("511.alberta.ca", "Alberta", "511 Alberta"),
    "ON": ("511on.ca", "Ontario", "Ontario 511 (MTO)"), "PE": ("511.gov.pe.ca", "Prince Edward Island", "511 PEI"),
    "YT": ("511yukon.ca", "Yukon", "511 Yukon"), "NY": ("511ny.org", "New York State", "511NY (NYSDOT)"),
    "FL": ("fl511.com", "Florida", "FL511 (FDOT)"), "UT": ("udottraffic.utah.gov", "Utah", "UDOT Traffic"),
    "NE": ("newengland511.org", "New England", "New England 511 (VT, NH, ME)"), "CT": ("ctroads.org", "Connecticut", "CTroads (CTDOT)"),
    "TN": ("www.tdot.tn.gov", "Tennessee", "TDOT SmartWay"), "OH": ("publicapi.ohgo.com", "Ohio", "OHGO (ODOT)"),
}
V1 = {"NY", "CT"}   # sites that keep only the older /api/getcameras; the others try /api/v2 first, then that
for k, (host, region, pub) in KEYED.items():
    SOURCES.append([f"k{k.lower()}", region, pub, f"{pub}, developer API terms", f"https://{host}/map/Cctv/", f"https://{host}/", 60])
SI = {s[0]: i for i, s in enumerate(SOURCES)}
CALTRANS_DISTRICTS = range(1, 13)
ROADS = {"vt": "Highway", "kt": "Road", "st": "Road", "mt": "Road", "yt": "Road", "tie": "Road"}
ARCGIS = {
    "alertca": "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/CalOES_California_Webcams/FeatureServer/0",
    "wsdot": "https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoCamerasWeather/FeatureServer/0",
    "oregon": "https://services.arcgis.com/uUvqNMGPm7axC2dD/arcgis/rest/services/TripCheck_Cameras/FeatureServer/0",
    "iowa": "https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras_View/FeatureServer/0",
    "maryland": "https://chartimap1.sha.maryland.gov/arcgis/rest/services/CHART/Cameras/MapServer/0",
    "louisiana": "https://services1.arcgis.com/fXHQyq63u0UsTeSM/arcgis/rest/services/DOTD_Traffic_Cameras/FeatureServer/0",
    "kentucky": "https://services2.arcgis.com/CcI36Pduqd0OR4W9/arcgis/rest/services/trafficCamerasCur_Prd/FeatureServer/0",
    "austin": "https://services.arcgis.com/0L95CJ0VTaxqcmED/ArcGIS/rest/services/TRANSPORTATION_traffic_cameras/FeatureServer/0",
}


def num(v):
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def ok_pos(lon, lat):
    return lon is not None and lat is not None and -180 <= lon <= 180 and -90 <= lat <= 90 and bool(lon or lat)


def https(u):
    """An https link, or "" (a page served over https cannot show http pictures or streams)."""
    u = (u or "").strip()
    return u if u.startswith("https://") else ""


def short(url, key):
    pre = SOURCES[SI[key]][4]
    return url[len(pre):] if pre and isinstance(url, str) and url.startswith(pre) else (url or "")


def row(key, cid, lon, lat, name, area, img="", video="", page=""):
    if isinstance(img, list):
        img = [short(u, key) for u in img if u]
        img = img[0] if len(img) == 1 else (img or "")
    else:
        img = short(img, key)
    return [str(cid), lon, lat, (name or "").strip() or f"Camera {cid}", area, SI[key], img, video or "", page or ""]


# ---- the original five ----

def nyc(ctx):
    out = []
    for c in ctx.json("https://webcams.nyctmc.org/api/cameras", timeout=40) or []:
        lon, lat = num(c.get("longitude")), num(c.get("latitude"))
        if str(c.get("isOnline")).lower() != "true" or not ok_pos(lon, lat) or not c.get("id"):
            continue
        out.append(row("nyc", c["id"], lon, lat, c.get("name"), c.get("area") or "New York City",
                       c.get("imageUrl") or f"https://webcams.nyctmc.org/api/cameras/{c['id']}/image"))
    return out


def tfl(ctx):
    out = []
    for c in ctx.json("https://api.tfl.gov.uk/Place/Type/JamCam", timeout=40) or []:
        p = {a.get("key"): a.get("value") for a in c.get("additionalProperties") or []}
        lon, lat = num(c.get("lon")), num(c.get("lat"))
        if str(p.get("available", "true")).lower() != "true" or not ok_pos(lon, lat) or not p.get("imageUrl"):
            continue
        view = p.get("view")
        out.append(row("tfl", c.get("id", "").replace("JamCams_", ""), lon, lat, c.get("commonName"),
                       "London" + (f" · looking {view}" if view else ""), p["imageUrl"], https(p.get("videoUrl"))))
    return out


def caltrans_district(ctx, d):
    data = ctx.json(f"https://cwwp2.dot.ca.gov/data/d{d}/cctv/cctvStatusD{d:02d}.json", timeout=40, tries=2)
    out = []
    for r in data.get("data") or []:
        c = r.get("cctv") or {}
        loc, im = c.get("location") or {}, c.get("imageData") or {}
        lon, lat = num(loc.get("longitude")), num(loc.get("latitude"))
        img = https((im.get("static") or {}).get("currentImageURL"))
        if str(c.get("inService")).lower() != "true" or not ok_pos(lon, lat) or not img:
            continue
        place = ", ".join(x for x in [loc.get("nearbyPlace"), f"District {loc.get('district') or d}"] if x)
        out.append(row("caltrans", f"D{d}-{c.get('index')}", lon, lat, loc.get("locationName"), place + ", California",
                       img, https(im.get("streamingVideoURL"))))
    return out


def caltrans(ctx):
    out, errors = [], []
    with cf.ThreadPoolExecutor(4) as ex:
        futs = {ex.submit(caltrans_district, ctx, d): d for d in CALTRANS_DISTRICTS}
        for f in cf.as_completed(futs):
            try:
                out.extend(f.result())
            except Exception as e:
                errors.append(f"d{futs[f]}: {type(e).__name__}")
    if not out and errors:
        raise RuntimeError("; ".join(sorted(errors)[:4]))
    return sorted(out, key=lambda r: r[0])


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
        views = [f"https://weathercam.digitraffic.fi/{v['id']}.jpg" for v in p.get("presets") or [] if v.get("id") and v.get("inCollection", True)]
        if not ok_pos(lon, lat) or not views:
            continue
        out.append(row("digitraffic", p.get("id") or f.get("id"), lon, lat, fi_name(p.get("name")), "Finland", views))
    return out


def lta(ctx):
    out = []
    d = ctx.json("https://api.data.gov.sg/v1/transport/traffic-images", timeout=30)
    for item in d.get("items") or []:
        for c in item.get("cameras") or []:
            loc = c.get("location") or {}
            lon, lat = num(loc.get("longitude")), num(loc.get("latitude"))
            if ok_pos(lon, lat) and c.get("camera_id"):
                # the picture link expires, so none is kept: the page asks data.gov.sg for the current one
                out.append(row("lta", c["camera_id"], lon, lat, f"Camera {c['camera_id']}", "Singapore"))
    return out


# ---- ArcGIS feature and map services (the state's own open-data layers) ----

def arcgis(ctx, url, where="1=1", page=1000):
    """Every feature of a layer as (attributes, lon, lat), page by page, in WGS 84."""
    feats, off = [], 0
    while True:
        q = urlencode({"where": where, "outFields": "*", "outSR": 4326, "f": "json", "resultOffset": off, "resultRecordCount": page})
        d = ctx.json(f"{url}/query?{q}", timeout=60, tries=2)
        if d.get("error"):
            raise RuntimeError(f"ArcGIS error {d['error'].get('code')}: {d['error'].get('message')}")
        got = d.get("features") or []
        for f in got:
            g = f.get("geometry") or {}
            feats.append((f.get("attributes") or {}, num(g.get("x")), num(g.get("y"))))
        off += len(got)
        if not got or not d.get("exceededTransferLimit") or off > 20000:
            return feats


def alertca(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["alertca"], "CameraType LIKE '%ALERTCalifornia%'"):
        img = https(a.get("Thumbnail_Url"))
        if ok_pos(lon, lat) and img:
            out.append(row("alertca", a.get("Camera_ID") or a.get("OBJECTID"), lon, lat, a.get("Location"),
                           ", ".join(x for x in [(a.get("County") or "").title(), "California wildfire camera"] if x), img, "", https(a.get("Webcam_URL"))))
    return out


def wsdot(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["wsdot"]):
        img = https(a.get("ImageURL"))
        if ok_pos(lon, lat) and img:
            d = a.get("CompassDirection")
            out.append(row("wsdot", a.get("OBJECTID"), lon, lat, a.get("CameraTitle"), "Washington State" + (f" · looking {d}" if d else ""), img))
    return out


def seattle(ctx):
    out = []
    d = ctx.json("https://web.seattle.gov/Travelers/api/Map/Data?zoomId=13&type=2", timeout=40)
    for f in d.get("Features") or []:
        pc = f.get("PointCoordinate") or [None, None]
        lat, lon = num(pc[0]), num(pc[1])
        for c in f.get("Cameras") or []:
            if c.get("Type") != "sdot" or not c.get("ImageUrl") or not ok_pos(lon, lat):
                continue   # WSDOT's cameras in Seattle come with WSDOT's own list
            out.append(row("seattle", c.get("Id"), lon, lat, c.get("Description"), "Seattle",
                           "https://www.seattle.gov/trafficcams/images/" + quote(c["ImageUrl"])))
    return out


def oregon(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["oregon"]):
        fn = https(a.get("attributes_filename"))
        lon = lon if lon is not None else num(a.get("attributes_longitude"))
        lat = lat if lat is not None else num(a.get("attributes_latitude"))
        if ok_pos(lon, lat) and fn:
            out.append(row("oregon", a.get("attributes_publishedImageId") or a.get("ObjectId"), lon, lat, a.get("attributes_title"),
                           "Oregon" + (f" · {a['attributes_route'].strip()}" if (a.get("attributes_route") or "").strip() else ""), quote(fn, safe=":/?=&%")))
    return out


def iowa(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["iowa"]):
        img = https(a.get("ImageURL"))
        if ok_pos(lon, lat) and img:
            out.append(row("iowa", a.get("COMMON_ID") or a.get("device_id"), lon, lat, a.get("Desc_"), ", ".join(x for x in [a.get("REGION"), "Iowa"] if x),
                           img, https(a.get("VideoURL"))))
    return out


def maryland(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["maryland"]):
        vid = https(a.get("hlsurl"))
        if ok_pos(lon, lat) and vid:
            out.append(row("maryland", a.get("ID"), lon, lat, a.get("location"), "Maryland", "", vid, https(a.get("CCTVPublicURL"))))
    return out


def delaware(ctx):
    out = []
    d = ctx.json("https://tmc.deldot.gov/json/videocamera.json", timeout=40)
    for c in d.get("videoCameras") or []:
        lon, lat = num(c.get("lon")), num(c.get("lat"))
        vid = https((c.get("urls") or {}).get("m3u8s"))
        if c.get("enabled") and str(c.get("status", "Active")).lower() == "active" and ok_pos(lon, lat) and vid:
            out.append(row("delaware", c.get("id"), lon, lat, (c.get("title") or "").title(), ", ".join(x for x in [c.get("county"), "Delaware"] if x),
                           "", vid, "https://deldot.gov/map/"))
    return out


def louisiana(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["louisiana"]):
        img = https(a.get("Url"))
        if ok_pos(lon, lat) and img and str(a.get("Status", "Enabled")).lower() == "enabled":
            out.append(row("louisiana", a.get("Id"), lon, lat, a.get("Name"), ", ".join(x for x in [a.get("RoadwayName"), "Louisiana"] if x), img, https(a.get("VideoUrl"))))
    return out


def alabama(ctx):
    """ALGO Traffic's own camera list (the old ArcGIS copy's links went dead in December 2026)."""
    out = []
    for c in ctx.json("https://api.algotraffic.com/v4.0/Cameras", timeout=60) or []:
        loc = c.get("location") or {}
        lon, lat = num(loc.get("longitude")), num(loc.get("latitude"))
        if c.get("accessLevel") != "Public" or not ok_pos(lon, lat):
            continue
        img, vid = https(c.get("snapshotImageUrl")), https((c.get("playbackUrls") or {}).get("hls"))
        if img or vid:
            road = loc.get("displayRouteDesignator") or loc.get("routeDesignator")
            name = " at ".join(x for x in [road, loc.get("displayCrossStreet")] if x)
            out.append(row("alabama", c.get("id"), lon, lat, name, ", ".join(x for x in [loc.get("city"), "Alabama"] if x), img, vid,
                           https(c.get("permLink"))))
    return out


def austin(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["austin"]):
        img = https(a.get("SCREENSHOT_ADDRESS"))
        if ok_pos(lon, lat) and img and a.get("CAMERA_STATUS") == "TURNED_ON":
            out.append(row("austin", a.get("CAMERA_ID"), lon, lat, re.sub(r"\s+", " ", a.get("LOCATION_NAME") or "").strip(), "Austin, Texas", img))
    return out


# ---- Canada ----

def drivebc(ctx):
    out = []
    for c in ctx.json("https://www.drivebc.ca/api/webcams/", timeout=60) or []:
        g = (c.get("location") or {}).get("coordinates") or [None, None]
        lon, lat = num(g[0]), num(g[1])
        if not (c.get("is_on") and c.get("should_appear")) or not ok_pos(lon, lat) or not c.get("id"):
            continue
        out.append(row("drivebc", c["id"], lon, lat, c.get("name"), ", ".join(x for x in [c.get("region_name"), "British Columbia"] if x),
                       f"https://www.drivebc.ca/images/{c['id']}.jpg"))
    return out


TORONTO = "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/824d2986-2fe0-4513-bdfb-e37e2499e7a9"


def toronto(ctx):
    out = []
    for r in csv.DictReader(io.StringIO(ctx.text(TORONTO, timeout=40))):
        try:
            lon, lat = json.loads(r.get("geometry") or "{}").get("coordinates")[:2]
        except (TypeError, ValueError):
            continue
        main = https(r.get("IMAGEURL"))
        if not ok_pos(num(lon), num(lat)) or not main:
            continue
        views = [main] + [(r.get(f"REFURL{i}") or "").replace("http://", "https://", 1) for i in range(1, 5) if (r.get(f"REFURL{i}") or "").startswith("http")]
        name = " at ".join(x.strip().title() for x in [r.get("MAINROAD"), r.get("CROSSROAD")] if x and x.strip())
        out.append(row("toronto", r.get("REC_ID"), num(lon), num(lat), name, "Toronto", views))
    return out


def calgary(ctx):
    out = []
    for c in ctx.json("https://data.calgary.ca/resource/k7p9-kppz.json?$limit=5000", timeout=40) or []:
        g = (c.get("point") or {}).get("coordinates") or [None, None]
        img = https((c.get("camera_url") or {}).get("url"))
        if ok_pos(num(g[0]), num(g[1])) and img:
            cid = re.sub(r"\D", "", (c.get("camera_url") or {}).get("description") or "") or img.rsplit("/", 1)[-1]
            out.append(row("calgary", cid, num(g[0]), num(g[1]), c.get("camera_location"), ", ".join(x for x in [c.get("quadrant"), "Calgary"] if x), img))
    return out


def quebec(ctx):
    out = []
    q = urlencode({"service": "wfs", "version": "2.0.0", "request": "getfeature", "typename": "ms:infos_cameras", "outputformat": "geojson", "srsName": "EPSG:4326"})
    for f in ctx.json(f"https://ws.mapserver.transports.gouv.qc.ca/swtq?{q}", timeout=60).get("features") or []:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or [None, None]
        lon, lat = num(g[0]), num(g[1])
        if ok_pos(lon, lat):   # Québec 511 shows its pictures only on its own page, so the card links there
            out.append(row("quebec", p.get("IDEcamera") or f.get("id"), lon, lat, p.get("DescriptionLocalisationEn") or p.get("DescriptionLocalisationFr"),
                           ", ".join(x for x in [p.get("NomRegionDiffusion"), "Québec"] if x), "", "", https(p.get("URL_FLUX_DONNEE"))))
    return out


# ---- the 511 v2 developer API (key per region, from the Actions secrets) ----

def keyed(ctx, region):
    host, name, _ = KEYED[region]
    key = ctx.env.get(f"OSNIT_511_{region}_KEY", "").strip()
    if not key:
        return None
    k = f"k{region.lower()}"
    out = []
    if region == "TN":   # TDOT SmartWay open data: the key goes in an Apikey header
        for c in ctx.json("https://www.tdot.tn.gov/opendata/api/public/RoadwayCameras", headers={"Apikey": key}, timeout=60) or []:
            pt = ((c.get("location") or {}).get("coordinates") or [{}])[0]
            lon, lat = num(pt.get("lng")), num(pt.get("lat"))
            img, vid = https(c.get("thumbnailUrl")), https(c.get("httpsVideoUrl"))
            if ok_pos(lon, lat) and (img or vid) and str(c.get("active")).lower() == "true":
                out.append(row(k, c.get("id"), lon, lat, c.get("title") or c.get("description"), ", ".join(x for x in [c.get("county"), name] if x), img, vid))
        return out
    if region == "OH":   # OHGO public API
        for c in (ctx.json(f"https://publicapi.ohgo.com/api/v1/cameras?{urlencode({'api-key': key, 'page-all': 'true'})}", timeout=60) or {}).get("results") or []:
            lon, lat = num(c.get("longitude")), num(c.get("latitude"))
            views = [https(v.get("largeUrl") or v.get("smallUrl")) for v in c.get("cameraViews") or []]
            views = [v for v in views if v]
            if ok_pos(lon, lat) and views:
                out.append(row(k, c.get("id"), lon, lat, c.get("location") or c.get("description"), name, views))
        return out
    data = None
    if region not in V1:
        try:
            data = ctx.json(f"https://{host}/api/v2/get/cameras?{urlencode({'key': key, 'format': 'json', 'lang': 'en'})}", timeout=60)
        except Exception:
            data = None
    if data is None:   # the older getcameras API (511NY, CTroads, and any site without v2)
        for c in ctx.json(f"https://{host}/api/getcameras?{urlencode({'key': key, 'format': 'json'})}", timeout=60) or []:
            lon, lat = num(c.get("Longitude")), num(c.get("Latitude"))
            img = https(c.get("Url"))
            if ok_pos(lon, lat) and img and not c.get("Disabled") and not c.get("Blocked"):
                out.append(row(k, c.get("ID"), lon, lat, c.get("Name"), ", ".join(x for x in [c.get("RoadwayName"), name] if x), img, https(c.get("VideoUrl"))))
        return out
    for c in data or []:
        lon, lat = num(c.get("Longitude")), num(c.get("Latitude"))
        views = [https(v.get("Url")) for v in c.get("Views") or [] if str(v.get("Status", "Enabled")).lower() == "enabled"]
        views = [v for v in views if v]
        if ok_pos(lon, lat) and views:
            out.append(row(k, c.get("Id"), lon, lat, c.get("Location") or c.get("Name"), ", ".join(x for x in [c.get("Roadway"), name] if x), views))
    return out


def ottawa(ctx):
    out = []
    for c in (ctx.json("https://traffic.ottawa.ca/service/camera", timeout=40) or {}).get("cameras") or []:
        lon, lat, n = num(c.get("longitude")), num(c.get("latitude")), c.get("camera_number")
        if ok_pos(lon, lat) and n is not None:
            owner = "Ontario MTO, Ottawa" if c.get("cameraOwner") == "MTO" else "Ottawa"
            out.append(row("ottawa", n, lon, lat, (c.get("name") or "").replace("(MTO) ", ""), owner, f"https://traffic.ottawa.ca/camera?id={n}"))
    return out


def kentucky(ctx):
    out = []
    for a, lon, lat in arcgis(ctx, ARCGIS["kentucky"]):
        img = https(a.get("snapshot"))
        if ok_pos(lon, lat) and img and a.get("status") == "Online":
            out.append(row("kentucky", a.get("name") or a.get("id") or a.get("OBJECTID"), lon, lat, a.get("description"),
                           ", ".join(x for x in [a.get("county") and f"{a['county']} County", "Kentucky"] if x), img))
    return out


def illinois(ctx):
    """IDOT's published camera layer: its own Travel Midwest snapshots and Lake County PASSAGE's."""
    out = []
    for f in (ctx.json("https://opendata.arcgis.com/datasets/8a885da23dfb46caaa1827ad920fb5b1_0.geojson", timeout=90) or {}).get("features") or []:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or [None, None]
        lon, lat = num(g[0]), num(g[1])
        img = https(p.get("SnapShot"))
        if ok_pos(lon, lat) and img and str(p.get("TooOld")).lower() != "true":
            name = p.get("CameraLocation") or ""
            d = p.get("CameraDirection")
            out.append(row("illinois", p.get("OBJECTID"), lon, lat, name, "Illinois" + (f" · looking {d}" if d else ""), img, "", https(p.get("ImgPath"))))
    return out


def missouri(ctx):
    """MoDOT's traveler map: live streams only (its own CameraStream proxy links refuse other sites, so they are left out)."""
    out = []
    for c in ctx.json("https://traveler.modot.org/timconfig/feed/desktop/StreamingCams2.json", timeout=60) or []:
        lon, lat, vid = num(c.get("x")), num(c.get("y")), https(c.get("html"))
        if ok_pos(lon, lat) and vid.endswith(".m3u8") and not c.get("err"):
            name = (c.get("location") or "").replace("_", " ").replace(" @ ", " at ")
            out.append(row("missouri", name or vid, lon, lat, name, "Missouri", "", vid))
    return out


def southdakota(ctx):
    out = []
    for f in (ctx.json("https://sd.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson", timeout=40) or {}).get("features") or []:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or [None, None]
        lon, lat = num(g[0]), num(g[1])
        views = [https(c.get("image")) for c in p.get("cameras") or []]
        views = [v for v in views if v]
        if ok_pos(lon, lat) and views:
            out.append(row("southdakota", p.get("mrm") or p.get("name"), lon, lat, p.get("name"),
                           ", ".join(x for x in [p.get("route"), "South Dakota"] if x), views))
    return out


# ---- rest of the world ----

def hongkong(ctx):
    out = []
    for im in ET.fromstring(ctx.body("https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml", timeout=40)).iter("image"):
        t = lambda k: (im.findtext(k) or "").strip()
        lon, lat, img = num(t("longitude")), num(t("latitude")), https(t("url"))
        if ok_pos(lon, lat) and img:
            out.append(row("hongkong", t("key"), lon, lat, re.sub(r"\s*\[[^\]]+\]$", "", t("description")), ", ".join(x for x in [t("district"), "Hong Kong"] if x), img))
    return out


def nz(ctx):
    out = []
    for c in ET.fromstring(ctx.body("https://trafficnz.info/service/traffic/rest/4/cameras/all", timeout=40)).iter("camera"):
        t = lambda k: (c.findtext(k) or "").strip()
        lon, lat = num(t("longitude")), num(t("latitude"))
        if t("offline") == "true" or t("underMaintenance") == "true" or not ok_pos(lon, lat) or not t("imageUrl"):
            continue
        out.append(row("nz", t("id"), lon, lat, t("name") or t("description"), ", ".join(x for x in [c.findtext("region/name"), "New Zealand"] if x),
                       "https://www.trafficnz.info" + t("imageUrl"), "", "https://www.trafficnz.info" + t("viewUrl") if t("viewUrl") else ""))
    return out


AGENCIES = [("nyc", nyc), ("tfl", tfl), ("caltrans", caltrans), ("digitraffic", digitraffic), ("lta", lta),
            ("alertca", alertca), ("wsdot", wsdot), ("seattle", seattle), ("oregon", oregon), ("iowa", iowa),
            ("maryland", maryland), ("delaware", delaware), ("louisiana", louisiana), ("alabama", alabama), ("austin", austin),
            ("drivebc", drivebc), ("toronto", toronto), ("calgary", calgary), ("quebec", quebec),
            ("hongkong", hongkong), ("nz", nz), ("ottawa", ottawa), ("kentucky", kentucky), ("illinois", illinois),
            ("missouri", missouri), ("southdakota", southdakota)] + [(f"k{r.lower()}", (lambda r: lambda ctx: keyed(ctx, r))(r)) for r in KEYED]


def picture_key(c):
    """The same camera published twice (WSDOT lists Oregon's border cameras too): one key per picture or stream."""
    im = c[6][0] if isinstance(c[6], list) else c[6]
    u = (SOURCES[c[5]][4] + im) if im and not im.startswith("https://") else (im or c[7])
    return re.sub(r"^https://(www\.)?", "", u or "").lower()


def run(ctx):
    cams, counts, errors, needs_key, seen = [], {}, {}, [], set()
    results = {}
    t0 = time.time()
    with cf.ThreadPoolExecutor(8) as ex:
        futs = {ex.submit(fn, ctx): key for key, fn in AGENCIES}
        for f in cf.as_completed(futs):
            key = futs[f]
            try:
                results[key] = f.result()
            except Exception as e:   # one publisher down never blanks the others
                errors[key] = f"{type(e).__name__}: {str(e)[:120]}"
                results[key] = []
    for key, _ in AGENCIES:   # fixed order, so the file is stable from run to run
        rows = results.get(key)
        if rows is None:
            needs_key.append(key)
            continue
        kept = 0
        for r in rows:
            r[1], r[2] = round(r[1], 5), round(r[2], 5)
            pk = picture_key(r)
            if pk and pk in seen:
                continue
            seen.add(pk)
            cams.append(r)
            kept += 1
        counts[key] = kept
        print(f"  cameras/{key:12} {kept:5} {errors.get(key, '')}", flush=True)
    print(f"  cameras: {len(cams)} from {sum(1 for v in counts.values() if v)} publishers in {time.time() - t0:.0f}s; "
          f"waiting for a key: {', '.join(needs_key) or 'none'}", flush=True)
    if not cams:
        raise RuntimeError("no camera publisher answered: " + "; ".join(f"{k} {v}" for k, v in errors.items()))
    return {"cameras.json": {"built": iso(ctx.now), "sources": SOURCES, "cameras": cams, "counts": counts, "errors": errors,
                             "needs_key": needs_key, "note": "Official public traffic cameras only; pictures load from each publisher."}}, len(cams)

"""News agent: what the world's media reported in the last 24 hours on the topics OsNit watches (GDELT DOC 2.0 API,
open). GDELT asks for no more than one call every five seconds, so the agent waits six between topics. Headlines are
leads, not verified facts."""
import urllib.parse

from common import Ctx, iso

NAME = "news"
FILES = ["news.json"]
SOURCE = "https://api.gdeltproject.org/api/v2/doc/doc"
TOPICS = [
    ("space", "Satellites and space", '(satellite OR "space station" OR starlink OR "space debris")'),
    ("launch", "Launches", '("rocket launch" OR spacex OR "launch vehicle")'),
    ("sea", "Maritime", '(shipping OR tanker OR "cargo ship" OR "coast guard" OR "strait of hormuz")'),
    ("air", "Aviation", '("emergency landing" OR airspace OR "air traffic")'),
    ("quake", "Earthquakes and volcanoes", '(earthquake OR tsunami OR volcano OR eruption)'),
    ("storm", "Storms and wildfires", '(hurricane OR typhoon OR cyclone OR wildfire)'),
    ("gnss", "GNSS jamming and spoofing", '("gps jamming" OR "gps spoofing" OR "gnss interference")'),
    ("swx", "Space weather", '("solar flare" OR "geomagnetic storm" OR aurora)'),
]


def run(ctx: Ctx):
    topics, n, errors = [], 0, 0
    for i, (tid, label, q) in enumerate(TOPICS):
        if ctx.left() < 20:   # out of time: keep the topics already read
            errors += 1
            topics.append({"id": tid, "label": label, "items": []})
            continue
        if i:
            ctx.sleep(6)
        url = SOURCE + "?" + urllib.parse.urlencode({"query": q + " sourcelang:english", "mode": "artlist", "maxrecords": 20, "format": "json", "timespan": "24h", "sort": "datedesc"})
        try:
            arts = ctx.json(url, timeout=25, tries=2).get("articles") or []
        except Exception:
            errors += 1
            arts = []
        items, seen = [], set()
        for a in arts:
            t = (a.get("title") or "").strip()
            if not t or t.lower() in seen or not str(a.get("url", "")).startswith("https://"):
                continue
            seen.add(t.lower())
            items.append({"title": t, "url": a["url"], "domain": a.get("domain", ""), "country": a.get("sourcecountry", ""), "lang": a.get("language", ""), "seen": a.get("seendate", "")})
        topics.append({"id": tid, "label": label, "items": items[:12]})
        n += len(items[:12])
    if errors == len(TOPICS):
        raise ValueError("GDELT answered no topic")
    return {"news.json": {"status": "ok", "built": iso(ctx.now), "window": "last 24 hours", "topics": topics}}, n

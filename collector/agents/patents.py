"""Patent agent: newly granted US patents in the technologies OsNit watches, with their applicants.

The USPTO paused the PatentsView search API on 2026-03-20 when PatentsView moved to the USPTO Open Data Portal (ODP), and
the ODP needs a registered API key since 2026-06-18. So this agent reads:
  1. the ODP patent search (api.uspto.gov) when USPTO_ODP_API_KEY is set as an Actions secret, else
  2. the PatentsView PatentSearch API when PATENTSVIEW_API_KEY is set (in case USPTO brings it back), else
  3. nothing: it writes {"status": "needs_key"} and the Patents tab shows how to turn it on, with search links.
The key is sent only in a request header and never written anywhere."""
import json
from datetime import timedelta

from common import Ctx, Unavailable, iso

NAME = "patents"
FILES = ["patents.json"]
ODP = "https://api.uspto.gov/api/v1/patent/applications/search"
PV = "https://search.patentsview.org/api/v1/patent/"
SOURCE = ODP
DAYS = 28
TOPICS = [  # id, label, words in the title (any)
    ("space", "Satellites and spacecraft", ["satellite", "spacecraft", "constellation", "orbit"]),
    ("eo", "Remote sensing and Earth observation", ["synthetic aperture", "hyperspectral", "remote sensing", "earth observation"]),
    ("sea", "Maritime and AIS", ["vessel", "maritime", "ship", "automatic identification system"]),
    ("rf", "Radar and RF sensing", ["radar", "radio frequency sensing", "lidar"]),
    ("uav", "Drones and counter-drone", ["unmanned aerial", "drone", "uav"]),
    ("nav", "Navigation and timing (GNSS)", ["gnss", "global navigation satellite", "gps", "spoofing"]),
    ("ai", "AI for imagery and geospatial", ["satellite image", "aerial image", "geospatial", "imagery"]),
]


def odp(ctx: Ctx, key: str, words: list, since: str, until: str):
    q = " OR ".join(f'applicationMetaData.inventionTitle:"{w}"' for w in words)
    body = {"q": q, "rangeFilters": [{"field": "applicationMetaData.grantDate", "valueFrom": since, "valueTo": until}],
            "sort": [{"field": "applicationMetaData.grantDate", "order": "desc"}], "pagination": {"offset": 0, "limit": 25}}
    d = json.loads(ctx.get(ODP, data=json.dumps(body).encode(), headers={"X-API-KEY": key, "Content-Type": "application/json", "Accept": "application/json"}, timeout=60))
    items = []
    for r in d.get("patentFileWrapperDataBag") or []:
        m = r.get("applicationMetaData") or {}
        names = [a.get("applicantNameText") for a in (m.get("applicantBag") or []) if a.get("applicantNameText")] or ([m["firstApplicantName"]] if m.get("firstApplicantName") else [])
        if m.get("patentNumber"):
            items.append({"number": str(m["patentNumber"]), "title": m.get("inventionTitle", ""), "date": m.get("grantDate", ""), "assignees": names[:3]})
    return d.get("count", len(items)), items


def patentsview(ctx: Ctx, key: str, words: list, since: str, until: str):
    body = {"q": {"_and": [{"_gte": {"patent_date": since}}, {"_text_any": {"patent_title": " ".join(words)}}]},
            "f": ["patent_id", "patent_title", "patent_date", "assignees.assignee_organization"],
            "s": [{"patent_date": "desc"}], "o": {"size": 25}}
    d = json.loads(ctx.get(PV, data=json.dumps(body).encode(), headers={"X-Api-Key": key, "Content-Type": "application/json", "Accept": "application/json"}, timeout=60))
    items = [{"number": p.get("patent_id", ""), "title": p.get("patent_title", ""), "date": p.get("patent_date", ""),
              "assignees": [a.get("assignee_organization") for a in (p.get("assignees") or []) if a.get("assignee_organization")][:3]}
             for p in d.get("patents") or []]
    return d.get("total_hits", len(items)), items


def run(ctx: Ctx):
    k_odp, k_pv = ctx.env.get("USPTO_ODP_API_KEY", ""), ctx.env.get("PATENTSVIEW_API_KEY", "")
    if not (k_odp or k_pv):
        raise Unavailable("needs_key", "set USPTO_ODP_API_KEY (free, from the USPTO Open Data Portal) as an Actions secret")
    since, until = (ctx.now - timedelta(days=DAYS)).strftime("%Y-%m-%d"), ctx.now.strftime("%Y-%m-%d")
    reader, key, src = (odp, k_odp, "USPTO Open Data Portal") if k_odp else (patentsview, k_pv, "USPTO PatentsView")
    topics, n = [], 0
    for tid, label, words in TOPICS:
        total, items = reader(ctx, key, words, since, until)
        topics.append({"id": tid, "label": label, "query": " OR ".join(words), "total": total, "items": items})
        n += len(items)
        ctx.sleep(1.5)
    return {"patents.json": {"status": "ok", "source": src, "built": iso(ctx.now), "window": f"in the last {DAYS} days", "topics": topics}}, n

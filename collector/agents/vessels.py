"""Maritime agent: names, types, destinations and call signs of the vessels on the Finnish coastal AIS network
(Fintraffic Digitraffic, CC BY 4.0), so the page does not have to read the whole list on every visit. Positions stay live."""
from common import Ctx, iso

NAME = "vessels"
FILES = ["vessels-meta.json"]
SOURCE = "https://meri.digitraffic.fi/api/ais/v1/vessels"
# Digitraffic refuses uncompressed requests (HTTP 406) since 2020; common.http_get unpacks the gzip reply
HEADERS = {"Digitraffic-User": "OsNit/1.0", "Accept-Encoding": "gzip"}


def run(ctx: Ctx):
    arr = ctx.json(SOURCE, headers=HEADERS, timeout=90)
    m = {str(v["mmsi"]): [v.get("name", ""), v.get("shipType"), v.get("destination", ""), v.get("callSign", ""), v.get("imo"), v.get("draught")]
         for v in arr if v.get("mmsi")}
    return {"vessels-meta.json": {"built": iso(ctx.now), "vessels": m}}, len(m)

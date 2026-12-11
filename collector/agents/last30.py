"""Orbital agent: every object put in orbit in the last 30 days (CelesTrak GP, JSON); the site reads it live and falls
back to this snapshot."""
from common import Ctx, iso

NAME = "last30"
FILES = ["last30.json"]
SOURCE = "https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days&FORMAT=json"
KEEP = ("OBJECT_NAME", "OBJECT_ID", "NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION")


def run(ctx: Ctx):
    d = ctx.json(SOURCE, timeout=90)
    if not isinstance(d, list):
        raise ValueError("not a list of element sets")
    objs = [{k: o.get(k) for k in KEEP} for o in d]
    return {"last30.json": {"built": iso(ctx.now), "objects": objs}}, len(objs)

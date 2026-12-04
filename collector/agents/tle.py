"""Orbital agent: every active satellite's element set (two-line elements) from CelesTrak, for the globe's SGP4."""
from common import Ctx

NAME = "tle"
FILES = ["tle-active.txt"]
SOURCE = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle"


def run(ctx: Ctx):
    text = ctx.text(SOURCE, timeout=120)
    lines = [ln.rstrip() for ln in text.splitlines() if ln.strip()]
    sets = sum(1 for i in range(len(lines) - 2) if lines[i + 1].startswith("1 ") and lines[i + 2].startswith("2 "))
    if sets < 100:
        raise ValueError(f"only {sets} element sets: CelesTrak may be throttling")
    return {"tle-active.txt": "\n".join(lines) + "\n"}, sets

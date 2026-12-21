"""A small AIS (ITU-R M.1371) decoder for the NMEA lines an open AIS feed sends: positions from message types 1, 2, 3,
18 and 19, and names, call signs, types and voyages from types 5, 19 and 24. Multi-part sentences are joined. Stdlib only.

    for kind, mmsi, fields in decode_lines(text.splitlines()): ...
"""
from __future__ import annotations


def _bits(payload: str, fill: int = 0) -> str:
    out = []
    for ch in payload:
        v = ord(ch) - 48
        if v > 40:
            v -= 8
        if not 0 <= v < 64:
            raise ValueError("bad AIS character")
        out.append(format(v, "06b"))
    b = "".join(out)
    return b[: len(b) - fill] if fill else b


def _u(b: str, start: int, length: int):
    seg = b[start:start + length]
    return int(seg, 2) if len(seg) == length else None


def _s(b: str, start: int, length: int):
    v = _u(b, start, length)
    if v is None:
        return None
    return v - (1 << length) if v >= 1 << (length - 1) else v


def _text(b: str, start: int, length: int) -> str:
    chars = []
    for i in range(start, min(start + length, len(b) - 5), 6):
        v = int(b[i:i + 6], 2)
        chars.append(chr(v + 64) if v < 32 else chr(v))
    return "".join(chars).split("@")[0].strip()


def _pos(b: str, sog_at: int, lon_at: int, lat_at: int, cog_at: int, hdg_at: int) -> dict | None:
    lon, lat = _s(b, lon_at, 28), _s(b, lat_at, 27)
    if lon is None or lat is None:
        return None
    lon, lat = lon / 600000, lat / 600000
    if abs(lon) > 180 or abs(lat) > 90:          # 181 and 91 mean "not available"
        return None
    sog, cog, hdg = _u(b, sog_at, 10), _u(b, cog_at, 12), _u(b, hdg_at, 9)
    return {"lon": round(lon, 5), "lat": round(lat, 5), "sog": None if sog in (None, 1023) else sog / 10,
            "cog": None if cog in (None, 3600) or cog > 3600 else cog / 10, "hdg": None if hdg in (None, 511) else hdg}


def decode(payload: str, fill: int = 0):
    """(kind, mmsi, fields) for one whole message, or None. kind is "pos" or "static"."""
    b = _bits(payload, fill)
    t, mmsi = _u(b, 0, 6), _u(b, 8, 30)
    if not mmsi:
        return None
    if t in (1, 2, 3):
        p = _pos(b, 50, 61, 89, 116, 128)
        if p:
            p["nav"] = _u(b, 38, 4)
            return "pos", mmsi, p
    elif t == 18:
        p = _pos(b, 46, 57, 85, 112, 124)
        if p:
            return "pos", mmsi, p
    elif t == 19:
        p = _pos(b, 46, 57, 85, 112, 124)
        if p:
            p.update(name=_text(b, 143, 120), type=_u(b, 263, 8))
            return "pos", mmsi, p
    elif t == 5 and len(b) >= 420:
        dr = _u(b, 294, 8)
        return "static", mmsi, {"imo": _u(b, 40, 30) or None, "call": _text(b, 70, 42), "name": _text(b, 112, 120), "type": _u(b, 232, 8),
                                "draught": dr or None, "dest": _text(b, 302, 120)}
    elif t == 24:
        part = _u(b, 38, 2)
        if part == 0:
            return "static", mmsi, {"name": _text(b, 40, 120)}
        if part == 1:
            return "static", mmsi, {"type": _u(b, 40, 8), "call": _text(b, 90, 42)}
    return None


def decode_lines(lines):
    """Decode NMEA AIS lines (!AIVDM / !BSVDM / ..., with or without a leading \\tag block\\), joining multi-part messages."""
    parts: dict = {}
    for line in lines:
        line = line.strip()
        if line.startswith("\\"):               # Kystverket prefixes a tag block: \\s:...,c:...*hh\\!BSVDM,...
            end = line.find("\\", 1)
            line = line[end + 1:] if end > 0 else ""
        if not line.startswith("!") or line[3:6] not in ("VDM", "VDO"):
            continue
        f = line.split("*")[0].split(",")
        if len(f) < 7:
            continue
        try:
            total, num, seq, payload, fill = int(f[1]), int(f[2]), f[3], f[5], int(f[6] or 0)
        except ValueError:
            continue
        try:
            if total == 1:
                r = decode(payload, fill)
            else:
                key = (seq, f[4], total)
                got = parts.setdefault(key, {})
                got[num] = (payload, fill)
                if len(got) < total:
                    continue
                del parts[key]
                if sorted(got) != list(range(1, total + 1)):
                    continue
                r = decode("".join(got[i][0] for i in range(1, total + 1)), got[total][1])
        except ValueError:
            continue
        if r:
            yield r

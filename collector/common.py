"""Shared helpers for the OsNit collector agents (stdlib only).

Every agent is a module in agents/ with NAME, FILES (the snapshot files it writes in data/), SOURCE (where it reads) and
run(ctx) -> (outputs, rows), where outputs maps a file name to a dict (written as JSON) or str (written as text). ctx.get
is the only way an agent reaches the network, so the tests can hand it recorded answers instead (tests/fixtures).
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable

UA = "OsNit-collector/1.0 (+https://github.com/Logankenney/OsNit)"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def http_get(url: str, headers: dict | None = None, timeout: int = 60, data: bytes | None = None, tries: int = 3) -> bytes:
    """GET (or POST when data is given) with a polite User-Agent, gzip off, and two retries with backoff on 429/5xx."""
    h = {"User-Agent": UA, "Accept": "*/*"}
    h.update(headers or {})
    last: Exception | None = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=h, method="POST" if data is not None else "GET")
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in (429, 500, 502, 503, 504):
                raise
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
        time.sleep(3 * (attempt + 1))
    raise last if last else RuntimeError("request failed")


@dataclass
class Ctx:
    get: Callable[..., bytes] = http_get
    env: dict = field(default_factory=lambda: dict(os.environ))
    now: datetime = field(default_factory=utcnow)
    sleep: Callable[[float], None] = time.sleep

    def json(self, url: str, **kw):
        return json.loads(self.get(url, **kw).decode("utf-8"))

    def text(self, url: str, **kw) -> str:
        return self.get(url, **kw).decode("utf-8", "replace")


class Unavailable(Exception):
    """An agent cannot run (for example its key is not set): written as {"status": <status>, "note": ...}, not a failure."""

    def __init__(self, status: str, note: str):
        super().__init__(note)
        self.status, self.note = status, note
